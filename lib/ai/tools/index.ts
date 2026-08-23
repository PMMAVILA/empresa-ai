import type { AgentTool } from "./types";
import { createCustomer, findCustomers } from "./customers";
import { createSupplier, findSuppliers } from "./suppliers";
import { createProduct, findProducts, updateProduct } from "./products";
import { createTransaction, findTransactions, updateTransaction } from "./transactions";
import { recordInventoryMovement, getInventoryStatus } from "./inventory";
import { sendEmail, previewEmail, listRecentEmails } from "./email";
import { createCalendarEvent } from "./calendar";
import { findDocuments } from "./documents";
import { findPhotos } from "./photos";
import { createReport } from "./reports";
import { checkAlerts } from "./alerts";
import { createTask, findTasks, completeTask } from "./tasks";
import { recordPayment } from "./payments";
import { setPreference } from "./preferences";
import { createCommunityPost, findCommunityPosts, replyToCommunityPost } from "./community";
import { createLocation, findLocations } from "./locations";
import { crearBitacora, anotarEnBitacora, consultarBitacora } from "./bitacoras";

export * from "./types";

export const tools: AgentTool[] = [
  createCustomer,
  findCustomers,
  createSupplier,
  findSuppliers,
  createProduct,
  findProducts,
  updateProduct,
  createTransaction,
  findTransactions,
  updateTransaction,
  recordInventoryMovement,
  getInventoryStatus,
  sendEmail,
  previewEmail,
  listRecentEmails,
  createCalendarEvent,
  findDocuments,
  findPhotos,
  createReport,
  checkAlerts,
  createTask,
  findTasks,
  completeTask,
  recordPayment,
  setPreference,
  createCommunityPost,
  findCommunityPosts,
  replyToCommunityPost,
  createLocation,
  findLocations,
  crearBitacora,
  anotarEnBitacora,
  consultarBitacora,
];

export function getTool(name: string): AgentTool | undefined {
  return tools.find((t) => t.name === name);
}
