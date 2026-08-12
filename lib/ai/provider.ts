// Capa abstracta de IA (sección 3 de la especificación). Define el
// contrato que cualquier proveedor debe cumplir, para poder cambiar de
// proveedor sin modificar el resto del sistema. Sin implementación
// concreta todavía — se conecta en la fase del agente (Paso 11-12),
// después de tener autenticación, organizaciones y RLS en su lugar.

export type ChatRole = "system" | "user" | "assistant" | "tool";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface ChatTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ChatInput {
  messages: ChatMessage[];
  tools?: ChatTool[];
}

export interface ChatToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export interface ChatOutput {
  content: string;
  toolCalls?: ChatToolCall[];
}

export interface VisionInput {
  imageUrl: string;
  prompt: string;
}

export interface VisionOutput {
  description: string;
  extractedData?: Record<string, unknown>;
}

export interface AIProvider {
  chat(input: ChatInput): Promise<ChatOutput>;
  embed(input: string[]): Promise<number[][]>;
  vision(input: VisionInput): Promise<VisionOutput>;
  transcribe(audio: Blob): Promise<string>;
}
