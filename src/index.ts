#!/usr/bin/env node

/**
 * Invoice Ninja MCP Server
 *
 * Provides tools to interact with Invoice Ninja v5 API:
 * - Manage clients (list, create, search)
 * - Manage invoices (list, create, send, mark paid)
 * - Manage quotes (list, create, send, convert to invoice)
 * - Manage payments and products
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { InvoiceNinjaClient } from "./client.js";
import { registerClientTools } from "./tools/clients.js";
import { registerInvoiceTools } from "./tools/invoices.js";
import { registerQuoteTools } from "./tools/quotes.js";
import { registerPaymentTools } from "./tools/payments.js";
import { registerTaskTools } from "./tools/tasks.js";

// Get configuration from environment
const API_URL = process.env.INVOICE_NINJA_URL;
const API_TOKEN = process.env.INVOICE_NINJA_TOKEN;
const COMPANY_ID = process.env.INVOICE_NINJA_COMPANY_ID;

if (!API_URL || !API_TOKEN) {
  console.error("Error: INVOICE_NINJA_URL and INVOICE_NINJA_TOKEN environment variables are required");
  process.exit(1);
}

// Create API client
const apiClient = new InvoiceNinjaClient(API_URL, API_TOKEN, COMPANY_ID);

// Create MCP server
const server = new McpServer({
  name: "invoiceninja-mcp",
  version: "1.0.0",
});

// Register test connection tool
server.tool(
  "test_connection",
  "Test connection to Invoice Ninja and get company info",
  {},
  async () => {
    const result = await apiClient.testConnection();
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  }
);

// Register all tool modules
registerClientTools(server, apiClient);
registerInvoiceTools(server, apiClient);
registerQuoteTools(server, apiClient);
registerPaymentTools(server, apiClient);
registerTaskTools(server, apiClient);

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Invoice Ninja MCP server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
