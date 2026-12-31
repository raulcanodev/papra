# @paqui/tool-catalog

The single source of truth of the tools Paqui exposes to AI clients. A tool is defined once here (name, description for the model, zod input, risk level, API key permission, and what it does through the Paqui REST API) and consumed by two transports:

- **MCP server** (`@paqui/mcp-server`): finds and runs every tool over HTTP with an API key, behind a few MCP tools that never change (see its README). The risk decides which of them runs it, so what people are asked to approve.
- **In-app assistant** (`apps/paqui-server`, `ai-assistant/tools/catalog-tools.ts`): runs it in-process with the user's own session. `read` tools run immediately, the others become approval cards.

Because both go through the REST API, every rule (membership, validation, numbering, Verifactu) lives in one place, and a tool added here shows up in both.

## Adding a tool

1. Create or extend a module in `src/domains` with `defineOrganizationTool` (or `defineGlobalTool`). Do not declare `organizationId`: the transport supplies it.
2. Take and return human units (euros, percentages, quantities); convert at the edge with `src/units.ts`.
3. Choose the `risk` honestly: `write` can be changed back, `delete` removes something, and `send` is final or reaches other people (issuing an invoice, emailing, inviting). `send` and `delete` always ask for approval.
4. Write the title and the description with the words somebody would look for: MCP clients find tools by them. What people call it and the name does not say goes in `packages/mcp-server/src/tools/synonyms.ts`.
5. Name the `permission` an API key needs, and open the matching route with `requireAuthentication({ apiKeyPermissions: [...] })`.
6. Register it in `src/catalog.ts`, run `pnpm test` and `pnpm docs` to refresh the table below.

## Tools

<!-- tools:start -->

| Tool | Risk | API key permission | What it does |
| --- | --- | --- | --- |
| `list_organizations` | read | `organizations:read` | List the Paqui organizations (workspaces) accessible to the current user or API key. |
| `get_organization` | read | `organizations:read` | Get the current organization: name and metadata. |
| `get_account_setup` | read | `organizations:read` | FIRST tool to call when the user wants to set up Paqui. |
| `create_organization` | write | `organizations:create` | Create the workspace of a business. |
| `rename_organization` | write | `organizations:update` | Change the name of the workspace (the trade name shown in the app). |
| `get_setup_status` | read | `invoices:read` | Everything an organization needs before invoicing, with what is already there and what is missing: fiscal data, invoice numbering, tax rates, design and payment details, customers and products. |
| `complete_setup` | write | `organizations:update` | Finish the setup: the app stops showing the setup steps and opens the workspace. |
| `search_workspace` | read | `organizations:read` | Deep search across the whole workspace at once: contacts (by name, tax ID, email, city, notes), issued invoices (number, customer, notes, line descriptions), received invoices (number, supplier, line descriptions), products (name, description) and documents (name, content). |
| `get_business_summary` | read | `invoices:read` | How the business did in ANY period: billed (base, VAT, total), collected, still unpaid, expenses by category, profit, best customers and suppliers. |
| `get_yearly_metrics` | read | `invoices:read` | The figures of a whole year month by month against the previous one: revenue, number of invoices, profit, what customers still owe and how much of it is overdue, best customers and sales by representative. |
| `list_documents` | read | `documents:read` | Search and page through the documents of the organization by name or extracted content. |
| `get_document` | read | `documents:read` | Get a document with its metadata, tags and extracted text content. |
| `get_document_statistics` | read | `documents:read` | Document counts and storage usage of the organization. |
| `update_document` | write | `documents:update` | Rename a document, change its text content or its document date. |
| `list_tags` | read | `tags:read` | List all the tags of the organization with their IDs. |
| `create_tag` | write | `tags:create` | Create a tag. |
| `add_tag_to_document` | write | `documents:update` | Attach an existing tag to a document. |
| `remove_tag_from_document` | delete | `documents:update` | Detach a tag from a document. |
| `list_contacts` | read | `contacts:read` | List the address book of the organization. |
| `get_contact` | read | `contacts:read` | Get one contact with all its fiscal and contact data and its custom properties. |
| `create_contact` | write | `contacts:create` | Create a customer, supplier and/or sales representative. |
| `create_contacts` | write | `contacts:create` | Create up to 100 contacts at once, e.g. |
| `update_contact` | write | `contacts:update` | Change some fields of a contact. |
| `delete_contact` | delete | `contacts:delete` | Archive a contact: it disappears from the address book but the invoices already issued to or from it are kept intact. |
| `list_products` | read | `products:read` | List products and services: our own catalog (contactId null) and the products that belong to a supplier or a customer (contactId and contactName). |
| `create_product` | write | `products:create` | Add a product or service to the catalog. |
| `create_products` | write | `products:create` | Add up to 100 products or services at once, e.g. |
| `update_product` | write | `products:update` | Change some fields of a product. |
| `delete_product` | delete | `products:delete` | Archive a product: it leaves the catalog, existing invoices keep their lines. |
| `list_price_lists` | read | `products:read` | List the price lists (tarifas) for groups of customers. |
| `get_price_list` | read | `products:read` | Get a price list with its prices, margins and the customers it applies to. |
| `get_contact_prices` | read | `products:read` | The prices a given customer pays, from the price list that applies to them. |
| `create_price_list` | write | `products:create` | Create an empty price list (tarifa). |
| `update_price_list` | write | `products:update` | Change the name, description, general discount or default flag of a price list. |
| `set_price_list_prices` | write | `products:update` | Set the price of one or several products in a price list. |
| `adjust_price_list` | write | `products:update` | Raise or cut EVERY price of a list by a percentage, e.g. |
| `set_contact_price_list` | write | `contacts:update` | Choose the price list of a customer. |
| `delete_price_list` | delete | `products:delete` | Archive a price list: its customers go back to the default prices. |
| `list_tax_rates` | read | `products:read` | List the VAT rates available when invoicing (e.g. |
| `create_tax_rate` | write | `products:create` | Add a tax rate. |
| `update_tax_rate` | write | `products:update` | Change the name, the rate or the default flag of a tax rate. |
| `delete_tax_rate` | delete | `products:delete` | Archive a tax rate so it is no longer offered. |
| `list_invoices` | read | `invoices:read` | List issued-by-us invoices (facturas emitidas), newest first, with the customer name. |
| `get_invoice` | read | `invoices:read` | Get one invoice with its lines, customer, totals inputs and status. |
| `get_invoice_download_link` | read | `invoices:read` | Get a link to download the PDF of an issued invoice or a proforma, to print it or keep it. |
| `list_invoice_series` | read | `invoices:read` | List the numbering series (e.g. |
| `create_invoice_draft` | write | `invoices:create` | Create a DRAFT invoice, or a quote (proforma) with isProforma. |
| `convert_proforma` | write | `invoices:create` | Turn an accepted proforma into a DRAFT invoice with the same lines. |
| `import_issued_invoice` | write | `invoices:create` | Register an invoice the organization ALREADY issued before or outside the app, from its uploaded paper (documentId): it keeps the printed number, counts as income for the taxes and is NOT sent to Verifactu nor numbered again. |
| `update_invoice_draft` | write | `invoices:update` | Change a DRAFT invoice. |
| `delete_draft_invoice` | delete | `invoices:delete` | Delete an invoice that is still a draft. |
| `delete_imported_invoice` | delete | `invoices:delete` | Remove an invoice that was imported from an external document and registered as a sale by mistake. |
| `issue_invoice` | send | `invoices:update` | Make a draft FINAL: it gets the next number of its series, is archived as a PDF and registered for Verifactu when enabled. |
| `send_invoice_email` | send | `invoices:update` | Email the invoice PDF to the customer (issues it first if it is still a draft). |
| `mark_invoice_paid` | write | `invoices:update` | Record that the customer has paid an issued invoice. |
| `create_invoice_series` | write | `invoices:create` | Create another numbering series. |
| `update_invoice_series` | write | `invoices:update` | Change a numbering series: its prefix, the next number, the digits or whether it is the default. |
| `get_invoice_branding` | read | `invoices:read` | Get how the invoices look: accent color, text at the foot, payment details (IBAN) and whether they print the payment method. |
| `update_invoice_branding` | write | `invoices:update` | Change how the invoices look and what they say about payment. |
| `list_delivery_notes` | read | `invoices:read` | List what was delivered to customers (albaranes). |
| `get_delivery_note` | read | `invoices:read` | Get one delivery note (albarán) with its lines and customer. |
| `get_delivery_note_download_link` | read | `invoices:read` | Get a link to the PDF of a delivery note (albarán), to print it or keep it: no prices, and the boxes for the carrier and the customer to sign. |
| `create_delivery_note` | write | `invoices:create` | Record a delivery to a customer (albarán). |
| `update_delivery_note` | write | `invoices:update` | Change a delivery note that is not invoiced yet. |
| `delete_delivery_note` | delete | `invoices:delete` | Delete a delivery note that is not on an invoice. |
| `invoice_delivery_notes` | write | `invoices:create` | Turn pending delivery notes into DRAFT invoices, one per customer, with the prices of the catalog or of the customer price list. |
| `list_due_dates` | read | `invoices:read` | What is to be collected (receivable: customers owe us) and to be paid (payable: we owe suppliers), by due date, one row per instalment with the contact and the invoice number. |
| `set_due_date_status` | write | `invoices:update` | Mark ONE instalment as paid, returned by the bank or pending again. |
| `get_reminder_settings` | read | `invoices:read` | Get whether due dates are reminded by email, to whom and how many days before. |
| `update_reminder_settings` | write | `invoices:update` | Change the reminders of due dates. |
| `list_purchase_invoices` | read | `purchases:read` | List invoices RECEIVED from suppliers (facturas recibidas / gastos), newest first. |
| `get_purchase_invoice` | read | `purchases:read` | Get one received invoice with its lines and supplier. |
| `extract_purchase_from_document` | read | `purchases:create` | Use AI to read an uploaded PDF/image of a supplier invoice, ticket or delivery note and return a prefilled draft (kind, number, dates, lines, category, metadata with the extra printed data) and the supplier resolution: matched to an existing contact (by tax id or name), create (not a contact yet: create it with the data read), or ask (no name readable: ask the user). |
| `create_purchase_invoice` | write | `purchases:create` | Register an invoice received from a supplier (a deductible expense). |
| `update_purchase_invoice` | write | `purchases:update` | Change some fields of a received invoice. |
| `set_purchase_invoice_status` | write | `purchases:update` | Mark a received invoice as paid, or back to pending. |
| `delete_purchase_invoice` | delete | `purchases:delete` | Permanently delete a received invoice. |
| `get_fiscal_profile` | read | `invoices:read` | Get the fiscal identity of the organization: legal name, NIF, address, legal form (autónomo or sociedad), VAT regime, income tax method, default IRPF withholding and accountant email. |
| `update_fiscal_profile` | write | `invoices:update` | Change fiscal data of the organization. |
| `get_quarterly_taxes` | read | `taxes:read` | Estimate the Spanish quarterly taxes of the organization from its issued and received invoices: IVA (modelo 303), IRPF instalment (130), withholdings (111, 115) or corporate tax instalment (202), with the filing deadline. |
| `send_quarter_to_accountant` | send | `invoices:update` | Email the accountant (gestoría) the books of a quarter: the tax estimate plus the issued and received invoices. |
| `get_calendar` | read | `calendar:read` | Read the fiscal calendar of the organization for a year: Spanish tax filing deadlines published by the AEAT (fetched live, so they are current) and the public holidays of the region set in the fiscal profile. |
| `list_team_members` | read | `organizations:read` | List who has access to the organization, with their role (owner, admin or member). |
| `list_team_invitations` | read | `organizations:read` | List the people invited to the organization and whether they accepted. |
| `invite_team_member` | send | `organizations:update` | Invite someone to the organization by email. |
| `get_spanish_tax_reference` | read | — | Orientation map of Spanish taxes and invoicing: IVA, IRPF for autónomos, retenciones, impuesto de sociedades, calendar of models, invoice rules, Verifactu, Seguridad Social, deductible expenses, EU operations, record keeping. |

<!-- tools:end -->
