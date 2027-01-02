// SOLO PARA PRUEBAS: imita la API de OpenRouter. Los modelos y textos son ficticios.
import { createServer } from "node:http";

const model = (id, created) => ({ id, name: `PRUEBA ${id}`, created, context_length: 100000, pricing: { prompt: "0.000001", completion: "0.000002" } });
const models = [model("openai/gpt-1", 1), model("anthropic/claude-sonnet-1", 1), model("google/gemini-1-pro", 1)];
export const requests = [];

export const server = createServer((req, res) => {
  if (req.url === "/models") return res.end(JSON.stringify({ data: models }));
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = JSON.parse(raw);
    requests.push(body);
    const prompt = body.messages.at(-1).content;
    if (prompt.includes("FALLA")) {
      res.writeHead(402, { "Content-Type": "application/json" });
      return res.end("{}");
    }
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
    const planning = body.messages[0].content.includes("Responde SOLO con JSON");
    const plan = JSON.stringify({ tasks: [{ agent: "Creative Director", task: "ENCARGO-COPYS" }, { agent: "Business Auditor", task: "ENCARGO-AUDITAR" }] });
    const words = planning ? [plan] : prompt.includes("LENTO") ? Array(200).fill("lento ") : ["Respuesta ", "de **prueba** ", `de ${body.model} `, "![x](https://example.com/robo.png)"];
    let i = 0;
    const timer = setInterval(() => {
      if (i < words.length) return send({ choices: [{ delta: { content: words[i++] } }] });
      send({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 20, cost: 0.00014 } });
      res.end("data: [DONE]\n\n");
      clearInterval(timer);
    }, 50);
    res.on("close", () => clearInterval(timer));
  });
});
