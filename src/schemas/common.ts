import { z } from "zod";

// Contact schema for clients
export const ContactSchema = z.object({
  first_name: z.string().optional().describe("Contact first name"),
  last_name: z.string().optional().describe("Contact last name"),
  email: z.string().email().optional().describe("Contact email"),
  phone: z.string().optional().describe("Contact phone"),
  send_email: z.boolean().optional().default(true).describe("Send emails to this contact"),
});

// Line item schema for invoices and quotes
export const LineItemSchema = z.object({
  product_key: z.string().describe("Product identifier/SKU"),
  notes: z.string().describe("Line item description"),
  cost: z.number().describe("Unit price"),
  quantity: z.number().default(1).describe("Quantity"),
  discount: z.number().optional().default(0).describe("Discount percentage"),
  tax_name1: z.string().optional().describe("Tax name"),
  tax_rate1: z.number().optional().describe("Tax rate percentage"),
});

// Pagination schema
export const PaginationSchema = z.object({
  per_page: z.number().min(1).max(100).default(20).describe("Results per page"),
  page: z.number().min(1).default(1).describe("Page number"),
});

// Types
export type Contact = z.infer<typeof ContactSchema>;
export type LineItem = z.infer<typeof LineItemSchema>;
export type Pagination = z.infer<typeof PaginationSchema>;

// status_id -> human-readable label mappings (Invoice Ninja v5 model constants)
export const INVOICE_STATUS_LABELS: Record<string, string> = {
  "1": "draft",
  "2": "sent",
  "3": "partial",
  "4": "paid",
  "5": "cancelled",
  "6": "reversed",
};

export const QUOTE_STATUS_LABELS: Record<string, string> = {
  "1": "draft",
  "2": "sent",
  "3": "approved",
  "4": "converted",
};

export function statusLabel(
  map: Record<string, string>,
  statusId: string | number | undefined
): string | undefined {
  if (statusId === undefined || statusId === null) return undefined;
  return map[String(statusId)];
}

// Invoice Ninja paginates index endpoints and returns totals under meta.pagination.
// Surface them so callers can tell whether more pages exist instead of guessing
// from the length of a single page.
export interface PaginationMeta {
  total?: number;
  count?: number;
  per_page?: number;
  current_page?: number;
  total_pages?: number;
}

export function extractPagination(meta: unknown): PaginationMeta | undefined {
  const pagination = (meta as { pagination?: Record<string, unknown> } | undefined)?.pagination;
  if (!pagination) return undefined;
  const num = (v: unknown) => (v === undefined || v === null ? undefined : Number(v));
  return {
    total: num(pagination.total),
    count: num(pagination.count),
    per_page: num(pagination.per_page),
    current_page: num(pagination.current_page),
    total_pages: num(pagination.total_pages),
  };
}
