import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";

// Interfaz de herramienta del agente (sección 37 del documento).
export type Role =
  | "owner"
  | "admin"
  | "manager"
  | "accountant"
  | "employee"
  | "viewer";

export interface AgentContext {
  supabase: SupabaseClient;
  organizationId: string;
  userId: string;
}

export interface ToolResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface AgentTool<TInput = any> {
  name: string;
  description: string;
  inputSchema: z.ZodType<TInput>;
  requiredRoles: Role[];
  execute(input: TInput, context: AgentContext): Promise<ToolResult>;
}
