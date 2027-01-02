export type ModelInfo = {
  id: string;
  name: string;
  created: number;
  contextLength: number;
  promptPrice: number; // USD por token
  completionPrice: number;
};

export type ModelFamily = "gpt" | "claude" | "grok" | "gemini" | "deepseek";

export type Agent = {
  id: string;
  name: string;
  description: string;
  instructions: string;
  model_family: ModelFamily;
  model_id: string | null;
  use_business_context: boolean;
};

export type Project = { id: string; name: string; context: string };
export type Prompt = { id: string; title: string; content: string; category?: string };

export type ChatMessage = {
  id: string;
  turn_id: string;
  role: "user" | "assistant";
  content: string;
  model: string | null;
  status: "complete" | "stopped" | "error";
  error: string | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  cost_usd: number | null;
  cost_estimated: boolean;
};

export type ConversationKind = "chat" | "compare";

/** Eventos NDJSON que /api/chat envía al navegador. */
export type StreamEvent =
  | { type: "start"; conversationId: string; turnId: string; models: string[] }
  | { type: "step"; model: string }
  | { type: "delta"; model: string; text: string }
  | { type: "done"; message: ChatMessage }
  | { type: "fatal"; error: string };
