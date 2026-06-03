# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- **Email / mark-sent / approve / convert tools used non-existent routes.** These
  hit endpoints that don't exist in the Invoice Ninja v5 API and failed with
  `404 Method not supported for this route`:
  - `send_invoice_email` / `send_quote_email` posted to `/invoices/{id}/email` and
    `/quotes/{id}/email`. v5 has no such routes — now uses the documented
    `POST /api/v1/emails` (`entity` / `entity_id` / `template`).
  - `mark_invoice_sent` used `PUT /invoices/{id}?mark_sent=true`, which only tells
    `update()` to skip events and never actually marks the invoice sent. Now uses
    the action route `GET /invoices/{id}/mark_sent`.
  - `approve_quote` used `PUT /quotes/{id}?approve=true` (no such query flag). Now
    uses `GET /quotes/{id}/approve`.
  - `convert_quote_to_invoice` used `POST /quotes/{id}/convert`. The action route is
    a GET — now uses `GET /quotes/{id}/convert_to_invoice`.
- **Status filters on list endpoints were silently ignored.** `list_invoices`,
  `list_quotes`, and `list_tasks` sent a `status` query param, but Invoice Ninja v5
  filters these via `client_status`, so the API ignored the filter and returned
  unfiltered results. Filters now use `client_status` with the values the API
  actually accepts:
  - Invoices: `all`, `draft`, `paid`, `unpaid`, `overdue`, `cancelled`
    (previously listed `sent`/`viewed`/`partial`, which the API does not accept —
    use `unpaid`/`overdue` instead).
  - Quotes: `all`, `draft`, `sent`, `approved`, `converted`, `expired`, `upcoming`.
  - Tasks: `all`, `invoiced`, `uninvoiced`, `is_running`
    (previously `logged`/`running`/`invoiced`).

### Added

- List endpoints now surface `pagination` metadata (`total`, `current_page`,
  `total_pages`, `per_page`) from the API's `meta.pagination`, so callers can tell
  whether more pages exist instead of inferring from a single page's length.
- `list_invoices` and `list_quotes` now include a human-readable `status` label
  alongside the raw `status_id`.

### Changed

- Delete tool descriptions and messages now clarify that deletes are soft deletes
  (restorable from the Invoice Ninja UI), not permanent.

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
