import type { AgentTool } from "./types";
import { createCustomer, findCustomers } from "./customers";
import { createSupplier, findSuppliers } from "./suppliers";
import { createProduct, findProducts } from "./products";
import { createTransaction, findTransactions } from "./transactions";
import { recordInventoryMovement, getInventoryStatus } from "./inventory";

export * from "./types";

export const tools: AgentTool[] = [
  createCustomer,
  findCustomers,
  createSupplier,
  findSuppliers,
  createProduct,
  findProducts,
  createTransaction,
  findTransactions,
  recordInventoryMovement,
  getInventoryStatus,
];

export function getTool(name: string): AgentTool | undefined {
  return tools.find((t) => t.name === name);
}
