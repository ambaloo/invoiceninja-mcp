import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { InvoiceNinjaClient } from "../client.js";
import { ContactSchema, extractPagination } from "../schemas/common.js";

export function registerClientTools(server: McpServer, client: InvoiceNinjaClient) {
  // List clients
  server.tool(
    "list_clients",
    "List all clients with optional search filter",
    {
      per_page: z.number().min(1).max(100).default(20).describe("Results per page"),
      page: z.number().min(1).default(1).describe("Page number"),
      filter: z.string().optional().describe("Search filter (name, email, etc.)"),
    },
    async (params) => {
      const query = new URLSearchParams();
      query.set("per_page", String(params.per_page));
      query.set("page", String(params.page));
      if (params.filter) query.set("filter", params.filter);

      const data = await client.get<{
        data: Array<{ id: string; name: string; contacts: Array<{ email: string }> }>;
        meta?: unknown;
      }>(`/clients?${query}`);

      // Format output for readability
      const clients = data.data.map((c) => ({
        id: c.id,
        name: c.name,
        email: c.contacts?.[0]?.email || "N/A",
      }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { clients, count: clients.length, pagination: extractPagination(data.meta) },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Get single client
  server.tool(
    "get_client",
    "Get details of a specific client",
    {
      client_id: z.string().describe("Client ID (hashed string)"),
    },
    async ({ client_id }) => {
      const data = await client.get<{ data: unknown }>(`/clients/${client_id}`);
      return {
        content: [{ type: "text", text: JSON.stringify(data.data, null, 2) }],
      };
    }
  );

  // Create client
  server.tool(
    "create_client",
    "Create a new client",
    {
      name: z.string().describe("Client/company name"),
      contacts: z.array(ContactSchema).min(1).describe("Client contacts (at least one required)"),
      address1: z.string().optional().describe("Street address"),
      address2: z.string().optional().describe("Address line 2"),
      city: z.string().optional().describe("City"),
      state: z.string().optional().describe("State/Province"),
      postal_code: z.string().optional().describe("Postal/ZIP code"),
      country_id: z.string().optional().describe("Country ID"),
      phone: z.string().optional().describe("Phone number"),
      website: z.string().optional().describe("Website URL"),
      vat_number: z.string().optional().describe("VAT/Tax number"),
      public_notes: z.string().optional().describe("Notes visible to client"),
      private_notes: z.string().optional().describe("Internal notes"),
      currency_id: z.string().optional().describe("Currency ID (e.g., '1' for USD)"),
    },
    async (params) => {
      const data = await client.post<{ data: { id: string; name: string } }>("/clients", params);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Client "${data.data.name}" created successfully`,
                client_id: data.data.id,
                client: data.data,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Search clients
  server.tool(
    "search_clients",
    "Search clients by name or email",
    {
      query: z.string().describe("Search query"),
    },
    async ({ query }) => {
      const data = await client.get<{ data: Array<{ id: string; name: string; contacts: Array<{ email: string }> }> }>(
        `/clients?filter=${encodeURIComponent(query)}`
      );

      const clients = data.data.map((c) => ({
        id: c.id,
        name: c.name,
        email: c.contacts?.[0]?.email || "N/A",
      }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ clients, count: clients.length }, null, 2),
          },
        ],
      };
    }
  );

  // Delete client
  server.tool(
    "delete_client",
    "Delete a client (soft delete; can be restored from the Invoice Ninja UI)",
    {
      client_id: z.string().describe("Client ID (hashed string)"),
    },
    async ({ client_id }) => {
      await client.delete(`/clients/${client_id}`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Client ${client_id} deleted (soft delete; restorable)`,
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
