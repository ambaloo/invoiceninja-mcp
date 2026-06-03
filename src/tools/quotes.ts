import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { InvoiceNinjaClient } from "../client.js";
import {
  LineItemSchema,
  QUOTE_STATUS_LABELS,
  statusLabel,
  extractPagination,
} from "../schemas/common.js";

export function registerQuoteTools(server: McpServer, client: InvoiceNinjaClient) {
  // List quotes
  server.tool(
    "list_quotes",
    "List quotes with optional filters",
    {
      per_page: z.number().min(1).max(100).default(20).describe("Results per page"),
      page: z.number().min(1).default(1).describe("Page number"),
      client_id: z.string().optional().describe("Filter by client ID"),
      status: z
        .enum(["all", "draft", "sent", "approved", "converted", "expired", "upcoming"])
        .optional()
        .describe("Filter by status"),
    },
    async (params) => {
      const query = new URLSearchParams();
      query.set("per_page", String(params.per_page));
      query.set("page", String(params.page));
      if (params.client_id) query.set("client_id", params.client_id);
      // Invoice Ninja v5 filters quotes via the `client_status` query param, not `status`.
      if (params.status) query.set("client_status", params.status);

      const data = await client.get<{
        data: Array<{
          id: string;
          number: string;
          client_id: string;
          amount: number;
          status_id: string;
          date: string;
          valid_until: string;
        }>;
        meta?: unknown;
      }>(`/quotes?${query}`);

      const quotes = data.data.map((q) => ({
        id: q.id,
        number: q.number,
        client_id: q.client_id,
        amount: q.amount,
        status_id: q.status_id,
        status: statusLabel(QUOTE_STATUS_LABELS, q.status_id),
        date: q.date,
        valid_until: q.valid_until,
      }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { quotes, count: quotes.length, pagination: extractPagination(data.meta) },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Get single quote
  server.tool(
    "get_quote",
    "Get details of a specific quote",
    {
      quote_id: z.string().describe("Quote ID (hashed string)"),
    },
    async ({ quote_id }) => {
      const data = await client.get<{ data: unknown }>(`/quotes/${quote_id}`);
      return {
        content: [{ type: "text", text: JSON.stringify(data.data, null, 2) }],
      };
    }
  );

  // Create quote
  server.tool(
    "create_quote",
    "Create a new quote/estimate",
    {
      client_id: z.string().describe("Client ID (hashed string)"),
      line_items: z.array(LineItemSchema).min(1).describe("Quote line items"),
      date: z.string().optional().describe("Quote date (YYYY-MM-DD), defaults to today"),
      valid_until: z.string().optional().describe("Quote expiry date (YYYY-MM-DD)"),
      po_number: z.string().optional().describe("Purchase order number"),
      public_notes: z.string().optional().describe("Notes visible to client"),
      private_notes: z.string().optional().describe("Internal notes"),
      discount: z.number().optional().describe("Quote-level discount percentage"),
      partial: z.number().optional().describe("Partial/deposit amount"),
    },
    async (params) => {
      const data = await client.post<{
        data: { id: string; number: string; amount: number; client_id: string };
      }>("/quotes", params);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Quote #${data.data.number} created successfully`,
                quote_id: data.data.id,
                quote_number: data.data.number,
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

  // Send quote by email
  server.tool(
    "send_quote_email",
    "Send a quote to the client by email",
    {
      quote_id: z.string().describe("Quote ID (hashed string)"),
    },
    async ({ quote_id }) => {
      // Use the documented POST /api/v1/emails endpoint (no /quotes/{id}/email route exists).
      await client.post("/emails", {
        entity: "quote",
        entity_id: quote_id,
        template: "email_template_quote",
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Quote ${quote_id} sent successfully`,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Convert quote to invoice
  server.tool(
    "convert_quote_to_invoice",
    "Convert an approved quote to an invoice",
    {
      quote_id: z.string().describe("Quote ID (hashed string)"),
    },
    async ({ quote_id }) => {
      // Convert is a GET action route in v5 (not POST /quotes/{id}/convert).
      const data = await client.get<{
        data: { id: string; number: string; amount: number };
      }>(`/quotes/${quote_id}/convert_to_invoice`);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Quote converted to invoice #${data.data.number}`,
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

  // Mark quote as approved
  server.tool(
    "approve_quote",
    "Mark a quote as approved",
    {
      quote_id: z.string().describe("Quote ID (hashed string)"),
    },
    async ({ quote_id }) => {
      // Approve is a GET action route in v5; there is no ?approve=true query flag.
      const data = await client.get<{ data: { id: string; status_id: string } }>(
        `/quotes/${quote_id}/approve`
      );
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Quote ${quote_id} approved`,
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

  // Delete quote
  server.tool(
    "delete_quote",
    "Delete a quote (soft delete; can be restored from the Invoice Ninja UI)",
    {
      quote_id: z.string().describe("Quote ID (hashed string)"),
    },
    async ({ quote_id }) => {
      await client.delete(`/quotes/${quote_id}`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Quote ${quote_id} deleted (soft delete; restorable)`,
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
