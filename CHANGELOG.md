# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-01-23

### Added

- Initial release
- **Client Management**
  - `list_clients` - List clients with pagination and search
  - `get_client` - Get client details
  - `create_client` - Create clients with contacts
  - `search_clients` - Search by name/email
  - `delete_client` - Delete clients

- **Invoice Management**
  - `list_invoices` - List with status/client filters
  - `get_invoice` - Get invoice details
  - `create_invoice` - Create with line items
  - `send_invoice_email` - Email to client
  - `mark_invoice_sent` - Mark as sent
  - `mark_invoice_paid` - Record payment
  - `delete_invoice` - Delete invoices

- **Quote Management**
  - `list_quotes` - List with filters
  - `get_quote` - Get quote details
  - `create_quote` - Create with line items
  - `send_quote_email` - Email to client
  - `approve_quote` - Mark as approved
  - `convert_quote_to_invoice` - Convert to invoice
  - `delete_quote` - Delete quotes

- **Time Tracking**
  - `list_tasks` - List tasks
  - `get_task` - Get task details
  - `create_task` - Create tasks
  - `update_task` - Update tasks
  - `start_task` - Start timer
  - `stop_task` - Stop timer
  - `log_task_time` - Manual time logging
  - `delete_task` - Delete tasks

- **Products & Payments**
  - `list_products` - List products
  - `create_product` - Create products
  - `list_payments` - List payments
  - `get_payment` - Get payment details

- **System**
  - `test_connection` - Test API connectivity

- Multi-company support via `INVOICE_NINJA_COMPANY_ID` environment variable
- Full TypeScript implementation
- Zod schema validation for all inputs
