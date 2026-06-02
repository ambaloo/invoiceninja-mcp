import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { InvoiceNinjaClient } from "../client.js";
import { extractPagination } from "../schemas/common.js";

export function registerPaymentTools(server: McpServer, client: InvoiceNinjaClient) {
  // List payments
  server.tool(
    "list_payments",
    "List payments with optional filters",
    {
      per_page: z.number().min(1).max(100).default(20).describe("Results per page"),
      page: z.number().min(1).default(1).describe("Page number"),
      client_id: z.string().optional().describe("Filter by client ID"),
    },
    async (params) => {
      const query = new URLSearchParams();
      query.set("per_page", String(params.per_page));
      query.set("page", String(params.page));
      if (params.client_id) query.set("client_id", params.client_id);

      const data = await client.get<{
        data: Array<{
          id: string;
          number: string;
          client_id: string;
          amount: number;
          date: string;
          transaction_reference: string;
        }>;
        meta?: unknown;
      }>(`/payments?${query}`);

      const payments = data.data.map((p) => ({
        id: p.id,
        number: p.number,
        client_id: p.client_id,
        amount: p.amount,
        date: p.date,
        reference: p.transaction_reference,
      }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { payments, count: payments.length, pagination: extractPagination(data.meta) },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Get single payment
  server.tool(
    "get_payment",
    "Get details of a specific payment",
    {
      payment_id: z.string().describe("Payment ID (hashed string)"),
    },
    async ({ payment_id }) => {
      const data = await client.get<{ data: unknown }>(`/payments/${payment_id}`);
      return {
        content: [{ type: "text", text: JSON.stringify(data.data, null, 2) }],
      };
    }
  );

  // List products
  server.tool(
    "list_products",
    "List available products/services",
    {
      per_page: z.number().min(1).max(100).default(50).describe("Results per page"),
      page: z.number().min(1).default(1).describe("Page number"),
      filter: z.string().optional().describe("Search filter"),
    },
    async (params) => {
      const query = new URLSearchParams();
      query.set("per_page", String(params.per_page));
      query.set("page", String(params.page));
      if (params.filter) query.set("filter", params.filter);

      const data = await client.get<{
        data: Array<{
          id: string;
          product_key: string;
          notes: string;
          cost: number;
        }>;
        meta?: unknown;
      }>(`/products?${query}`);

      const products = data.data.map((p) => ({
        id: p.id,
        product_key: p.product_key,
        description: p.notes,
        price: p.cost,
      }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { products, count: products.length, pagination: extractPagination(data.meta) },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Create product
  server.tool(
    "create_product",
    "Create a new product/service",
    {
      product_key: z.string().describe("Product SKU/identifier"),
      notes: z.string().describe("Product description"),
      cost: z.number().describe("Product price"),
      quantity: z.number().optional().default(1).describe("Default quantity"),
      tax_name1: z.string().optional().describe("Tax name"),
      tax_rate1: z.number().optional().describe("Tax rate percentage"),
    },
    async (params) => {
      const data = await client.post<{
        data: { id: string; product_key: string; cost: number };
      }>("/products", params);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                message: `Product "${data.data.product_key}" created successfully`,
                product_id: data.data.id,
                price: data.data.cost,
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
