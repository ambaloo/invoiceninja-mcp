import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { InvoiceNinjaClient } from "../client.js";
import {
  LineItemSchema,
  INVOICE_STATUS_LABELS,
  statusLabel,
  extractPagination,
} from "../schemas/common.js";

export function registerInvoiceTools(server: McpServer, client: InvoiceNinjaClient) {
  // List invoices
  server.tool(
    "list_invoices",
    "List invoices with optional filters",
    {
      per_page: z.number().min(1).max(100).default(20).describe("Results per page"),
      page: z.number().min(1).default(1).describe("Page number"),
      client_id: z.string().optional().describe("Filter by client ID"),
      status: z
        .enum(["all", "draft", "paid", "unpaid", "overdue", "cancelled"])
        .optional()
        .describe(
          "Filter by status. Note: 'unpaid' covers sent + partial, 'overdue' is unpaid past the due date."
        ),
    },
    async (params) => {
      const query = new URLSearchParams();
      query.set("per_page", String(params.per_page));
      query.set("page", String(params.page));
      if (params.client_id) query.set("client_id", params.client_id);
      // Invoice Ninja v5 filters invoices via the `client_status` query param
      // (named values), not `status`.
      if (params.status) query.set("client_status", params.status);

      const data = await client.get<{
        data: Array<{
          id: string;
          number: string;
          client_id: string;
          amount: number;
          balance: number;
          status_id: string;
          date: string;
        }>;
        meta?: unknown;
      }>(`/invoices?${query}`);

      const invoices = data.data.map((inv) => ({
        id: inv.id,
        number: inv.number,
        client_id: inv.client_id,
        amount: inv.amount,
        balance: inv.balance,
        status_id: inv.status_id,
        status: statusLabel(INVOICE_STATUS_LABELS, inv.status_id),
        date: inv.date,
      }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { invoices, count: invoices.length, pagination: extractPagination(data.meta) },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Get single invoice
  server.tool(
    "get_invoice",
    "Get details of a specific invoice",
    {
      invoice_id: z.string().describe("Invoice ID (hashed string)"),
    },
    async ({ invoice_id }) => {
      const data = await client.get<{ data: unknown }>(`/invoices/${invoice_id}`);
      return {
        content: [{ type: "text", text: JSON.stringify(data.data, null, 2) }],
      };
    }
  );

  // Create invoice
  server.tool(
    "create_invoice",
    "Create a new invoice",
    {
      client_id: z.string().describe("Client ID (hashed string)"),
      line_items: z.array(LineItemSchema).min(1).describe("Invoice line items"),
      due_date: z.string().optional().describe("Due date (YYYY-MM-DD)"),
      date: z.string().optional().describe("Invoice date (YYYY-MM-DD), defaults to today"),
      po_number: z.string().optional().describe("Purchase order number"),
      public_notes: z.string().optional().describe("Notes visible to client"),
      private_notes: z.string().optional().describe("Internal notes"),
      discount: z.number().optional().describe("Invoice-level discount percentage"),
      partial: z.number().optional().describe("Partial/deposit amount"),
      partial_due_date: z.string().optional().describe("Partial payment due date"),
    },
    async (params) => {
      const data = await client.post<{
        data: { id: string; number: string; amount: number; client_id: string };
      }>("/invoices", params);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Invoice #${data.data.number} created successfully`,
                invoice_id: data.data.id,
                invoice_number: data.data.number,
                amount: data.data.amount,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Send invoice by email
  server.tool(
    "send_invoice_email",
    "Send an invoice to the client by email",
    {
      invoice_id: z.string().describe("Invoice ID (hashed string)"),
      template: z
        .enum(["initial", "reminder1", "reminder2", "reminder3", "custom1"])
        .optional()
        .describe("Email template to use"),
    },
    async ({ invoice_id, template }) => {
      // Invoice Ninja v5 has no POST /invoices/{id}/email route. The documented
      // way to email an entity is POST /api/v1/emails with entity/entity_id/template.
      const templateMap: Record<string, string> = {
        initial: "email_template_invoice",
        reminder1: "email_template_reminder1",
        reminder2: "email_template_reminder2",
        reminder3: "email_template_reminder3",
        custom1: "email_template_custom1",
      };
      await client.post("/emails", {
        entity: "invoice",
        entity_id: invoice_id,
        template: templateMap[template ?? "initial"],
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Invoice ${invoice_id} sent successfully`,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Mark invoice as sent
  server.tool(
    "mark_invoice_sent",
    "Mark an invoice as sent (changes status without sending email)",
    {
      invoice_id: z.string().describe("Invoice ID (hashed string)"),
    },
    async ({ invoice_id }) => {
      // Marking sent is an action route (GET /invoices/{id}/mark_sent), not a query
      // flag on update — ?mark_sent=true only tells update() to skip events.
      const data = await client.get<{ data: { id: string; status_id: string } }>(
        `/invoices/${invoice_id}/mark_sent`
      );
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Invoice ${invoice_id} marked as sent`,
                status_id: data.data.status_id,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Mark invoice as paid (create payment)
  server.tool(
    "mark_invoice_paid",
    "Record a payment for an invoice (marks it as paid)",
    {
      invoice_id: z.string().describe("Invoice ID (hashed string)"),
      payment_date: z.string().optional().describe("Payment date (YYYY-MM-DD), defaults to today"),
      payment_type_id: z.string().optional().describe("Payment method ID"),
      transaction_reference: z.string().optional().describe("Transaction reference/note"),
      amount: z.number().optional().describe("Payment amount (defaults to full balance)"),
    },
    async ({ invoice_id, payment_date, payment_type_id, transaction_reference, amount }) => {
      // First get the invoice to get client_id and balance
      const invoice = await client.get<{
        data: { client_id: string; balance: number; amount: number };
      }>(`/invoices/${invoice_id}`);

      const paymentAmount = amount ?? invoice.data.balance;

      const payment = {
        client_id: invoice.data.client_id,
        amount: paymentAmount,
        date: payment_date || new Date().toISOString().split("T")[0],
        type_id: payment_type_id || "1", // Default to bank transfer (PaymentType ID 1 in v5)
        transaction_reference,
        invoices: [{ invoice_id, amount: paymentAmount }],
      };

      const data = await client.post<{ data: { id: string; amount: number } }>("/payments", payment);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Payment of ${paymentAmount} recorded for invoice ${invoice_id}`,
                payment_id: data.data.id,
                amount: data.data.amount,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Delete invoice
  server.tool(
    "delete_invoice",
    "Delete an invoice (soft delete; can be restored from the Invoice Ninja UI)",
    {
      invoice_id: z.string().describe("Invoice ID (hashed string)"),
    },
    async ({ invoice_id }) => {
      await client.delete(`/invoices/${invoice_id}`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Invoice ${invoice_id} deleted (soft delete; restorable)`,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );
}
