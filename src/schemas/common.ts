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
