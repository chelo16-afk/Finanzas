// Recorrido completo contra Supabase LOCAL y un OpenRouter simulado.
// Requiere: npx supabase start, npm run build y Playwright disponible. Uso: node tests/e2e/run.mjs
import assert from "node:assert/strict";
import { execSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";
import { requests, server } from "./mock-openrouter.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const env = JSON.parse(execSync("npx supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString());
assert.match(env.API_URL, /^http:\/\/(127\.0\.0\.1|localhost)/, "El recorrido solo corre contra Supabase local.");
const admin = createClient(env.API_URL, env.SECRET_KEY, { auth: { persistSession: false } });

const email = `e2e-${Date.now()}@example.com`;
const password = crypto.randomUUID();
const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (error) throw error;
await admin.from("members").insert({ user_id: created.user.id }).throwOnError();

await new Promise((r) => server.listen(4010, r));
const app = spawn("node_modules/.bin/next", ["start", "-p", "3100"], {
  stdio: ["ignore", "ignore", "inherit"],
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: env.API_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY: env.SECRET_KEY,
    OPENROUTER_API_KEY: "prueba",
    OPENROUTER_BASE_URL: "http://127.0.0.1:4010",
  },
});
const base = "http://localhost:3100";
const shots = process.env.SHOTS_DIR;
if (shots) mkdirSync(shots, { recursive: true });
let browser;
const step = (s) => console.log("✓", s);

try {
  for (let i = 0; ; i++) {
    if (await fetch(`${base}/login`).then((r) => r.ok).catch(() => false)) break;
    assert.ok(i < 60, "La app no arrancó");
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.equal((await fetch(`${base}/api/models`)).status, 401);
  step("la API rechaza sin sesión");

  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => /TypeError|ReferenceError/.test(m.text()) && problems.push(m.text()));
  page.on("dialog", (d) => d.accept());

  await page.goto(base);
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(`${base}/`);
  step("inicio de sesión");

  await page.goto(`${base}/agents`);
  assert.equal(await page.locator("details").count(), 8); // "Nuevo agente" + 7 predeterminados
  step("7 agentes predeterminados");

  await page.goto(`${base}/context`);
  await page.getByRole("textbox", { name: "Contexto compartido" }).fill("CONTEXTO-DE-PRUEBA");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByText("Cambios guardados.").waitFor();
  await page.goto(`${base}/prompts`);
  await page.getByText("Nuevo prompt").click();
  await page.getByLabel("Título").fill("Prompt de prueba");
  await page.getByLabel("Prompt", { exact: true }).fill("Hola desde la biblioteca");
  await page.getByRole("button", { name: "Crear prompt" }).click();
  await page.getByText("Cambios guardados.").waitFor();
  await page.goto(`${base}/projects`);
  await page.getByText("Nuevo proyecto").click();
  await page.getByLabel("Nombre").fill("Proyecto de prueba");
  await page.getByLabel("Contexto del proyecto").fill("CONTEXTO-PROYECTO");
  await page.getByRole("button", { name: "Crear proyecto" }).click();
  await page.getByText("Cambios guardados.").waitFor();
  step("contexto, prompt y proyecto guardados");

  await page.goto(`${base}/`);
  await page.getByLabel("Agente").selectOption({ label: "Operations Manager" });
  await page.getByLabel("Proyecto").selectOption({ label: "Proyecto de prueba" });
  await page.getByLabel("Insertar prompt").selectOption({ label: "Prompt de prueba" });
  await page.getByRole("button", { name: "Enviar" }).click();
  await page.waitForURL(/\/c\//);
  await page.getByText("100 + 20 tokens").waitFor();
  const first = requests.at(-1);
  assert.equal(first.model, "anthropic/claude-sonnet-1");
  for (const s of ["Operations Manager", "CONTEXTO-DE-PRUEBA", "CONTEXTO-PROYECTO"]) assert.ok(first.messages[0].content.includes(s), s);
  assert.equal(await page.locator(".markdown img").count(), 0);
  await page.locator(`nav a[href="${new URL(page.url()).pathname}"]`).waitFor();
  step("chat con agente, contexto y proyecto; sin imágenes remotas");

  const chatUrl = page.url();
  await page.getByLabel("Mensaje").fill("segunda pregunta");
  await page.getByRole("button", { name: "Enviar" }).click();
  await page.getByText("100 + 20 tokens").nth(1).waitFor();
  assert.deepEqual(requests.at(-1).messages.map((m) => m.role), ["system", "user", "assistant", "user"]);
  await page.reload();
  assert.equal(await page.getByText("100 + 20 tokens").count(), 2);
  step("historial persistente y enviado al modelo");

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "MD" }).click();
  const markdown = readFileSync(await (await download).path(), "utf8");
  assert.ok(markdown.includes("segunda pregunta") && markdown.includes("Respuesta de **prueba**"));
  step("exportación Markdown");
  if (shots) await page.screenshot({ path: `${shots}/chat.png` });

  await page.getByLabel("Mensaje").fill("LENTO");
  await page.getByRole("button", { name: "Enviar" }).click();
  await page.locator("article").getByText("lento lento").waitFor();
  await page.getByRole("button", { name: "Detener" }).click();
  await page.getByText("Respuesta detenida.").waitFor({ timeout: 15000 });
  await page.getByText("(estimado)").waitFor();
  step("detener guarda la respuesta parcial y estima el costo");

  const before = requests.length;
  await page.getByLabel("Mensaje").fill("LENTO inmediato");
  await page.getByRole("button", { name: "Enviar" }).click();
  await page.getByRole("button", { name: "Detener" }).click();
  await page.waitForTimeout(3000);
  assert.ok(requests.length - before <= 1, "Detener no debe reenviar el mensaje");
  await page.reload();
  assert.ok((await page.getByText("LENTO inmediato", { exact: true }).count()) <= 1);
  step("detener de inmediato no reenvía");

  await page.getByLabel("Mensaje").fill("FALLA");
  await page.getByRole("button", { name: "Enviar" }).click();
  await page.getByText("no tiene saldo").waitFor();
  step("error del proveedor visible");

  await page.goto(`${base}/`);
  await page.getByLabel("Comparar").check();
  await page.getByRole("button", { name: "Elegir modelos" }).click();
  await page.getByRole("button", { name: /openai\/gpt-1/ }).click();
  await page.getByRole("button", { name: /google\/gemini-1-pro/ }).click();
  await page.keyboard.press("Escape");
  await page.getByLabel("Mensaje").fill("compara");
  await page.getByRole("button", { name: "Enviar" }).click();
  await page.waitForURL((u) => u.pathname.startsWith("/c/") && u.href !== chatUrl);
  await page.getByText("100 + 20 tokens").nth(1).waitFor();
  assert.equal(await page.locator("article").count(), 2);
  if (shots) await page.screenshot({ path: `${shots}/compare.png` });
  step("comparación de dos modelos");

  const beforeOffice = requests.length;
  await page.goto(`${base}/office`);
  await page.getByLabel("Mensaje").fill("que anuncios publico hoy");
  await page.getByRole("button", { name: "Enviar" }).click();
  await page.waitForURL(/\/c\//);
  await page.getByText("Jarvis · reporte").waitFor();
  await page.getByText("100 + 20 tokens").last().waitFor({ state: "attached" });
  await page.reload();
  const calls4 = requests.slice(beforeOffice);
  assert.equal(calls4.length, 4, "plan + 2 especialistas + reporte");
  assert.ok(calls4[2].messages.at(-1).content.includes("Trabajo de Creative Director"), "el auditor ve el trabajo previo");
  assert.ok(calls4[3].messages.at(-1).content.includes("Trabajo de Business Auditor"), "el reporte ve todo");
  assert.equal(await page.locator("details article").count(), 3);
  assert.equal(await page.locator("article").count(), 4);
  assert.equal(await page.getByLabel("Agente").count(), 0);
  if (shots) await page.screenshot({ path: `${shots}/office.png` });
  await page.getByLabel("Mensaje").fill("hazlo mas corto");
  await page.getByRole("button", { name: "Enviar" }).click();
  await page.getByText("Jarvis · reporte").nth(1).waitFor();
  const second = requests.at(-4);
  assert.ok(second.messages.some((m) => m.role === "assistant"), "Jarvis recuerda su reporte anterior");
  step("Oficina: Jarvis reparte, los agentes trabajan y reporta");

  await page.goto(`${base}/settings`);
  await page.getByLabel("Límite diario (USD)").fill("0");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.getByText("Cambios guardados.").waitFor();
  const calls = requests.length;
  await page.goto(`${base}/`);
  await page.getByLabel("Mensaje").fill("no debe salir");
  await page.getByRole("button", { name: "Enviar" }).click();
  await page.getByText("límite de gasto diario").waitFor();
  assert.equal(requests.length, calls);
  step("el límite de gasto bloquea antes de llamar al modelo");

  await page.goto(`${base}/usage`);
  assert.ok((await page.locator("tbody tr").count()) >= 2);
  assert.ok(!(await page.locator("main").innerText()).includes("Hoy\n$0.00 USD"), "el total de hoy debe ser mayor que cero");
  if (shots) await page.screenshot({ path: `${shots}/usage.png` });
  step("consumo por conversación");

  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`${base}/`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.getByRole("button", { name: "Abrir menú" }).click();
  await page.getByRole("button", { name: "Cambiar tema" }).click();
  if (shots) await page.screenshot({ path: `${shots}/mobile.png` });
  step("móvil sin desbordamiento, menú y tema");

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(chatUrl);
  await page.locator("summary").click();
  await page.getByRole("button", { name: "Eliminar" }).click();
  await page.waitForURL(/\/\?ok=1/);
  step("eliminar conversación");

  assert.deepEqual(problems, []);
  console.log("Recorrido completo: OK");
} catch (e) {
  const p = browser?.contexts()[0]?.pages()[0];
  if (shots && p) await p.screenshot({ path: `${shots}/failure.png` });
  if (p) console.log(p.url(), await p.locator("main").innerText());
  console.log(requests.map((r) => [r.model, r.messages.length]));
  throw e;
} finally {
  await browser?.close();
  app.kill();
  server.close();
}
