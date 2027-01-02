import type { ChatMessage } from "./types";

export function toMarkdown(title: string, messages: ChatMessage[]): string {
  const blocks = messages.map((m) => {
    const who = m.role === "user" ? "Tú" : (m.model ?? "Asistente");
    const note = m.status === "error" ? `\n\n> Error: ${m.error}` : m.status === "stopped" ? "\n\n> Respuesta detenida." : "";
    return `## ${who}\n\n${m.content}${note}`;
  });
  return `# ${title}\n\n${blocks.join("\n\n")}\n`;
}

export const exportFileName = (title: string, ext: string) =>
  (title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 60) || "conversacion") + "." + ext;
