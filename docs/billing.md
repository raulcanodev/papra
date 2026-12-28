# Charging for Paqui

An organization is free until an admin activates the payment. From then on nobody in it can use Paqui (web, API or MCP: the server answers 402 `billing.payment_required`) until its owner pays in the Stripe form that opens inside the app. Code: `apps/paqui-server/src/modules/billing` and `apps/paqui-client/src/modules/billing`.

## Set up Stripe

1. Create a product with a recurring price. Discounts are Stripe coupons.
2. Set `STRIPE_API_SECRET_KEY` and `STRIPE_PUBLISHABLE_KEY` on the server.
3. Save the customer portal settings once in the Stripe dashboard: customers change their card or cancel there.
4. Optional: `STRIPE_TAX_RATE_ID`, a Stripe tax rate (`txr_...`) added to every invoice, for VAT.
5. Optional: a webhook to `/api/stripe/webhook` with its `STRIPE_WEBHOOK_SECRET` (events `customer.subscription.created`, `.updated` and `.deleted`). Without it the app asks Stripe after paying, before a new checkout, and when the paid period is over. While the secret is not set, the webhook refuses every event.

## Charge an organization

Admin, Organizations, open it, section "Cobro": choose the price and the discount, and activate. There too the discount changes later and the organization goes back to free. Going back to free does not cancel a subscription that is already being charged: cancel it in Stripe.

| Status | Means |
| --- | --- |
| `free` | Nobody asked it to pay |
| `pending` | Has to pay and has not: blocked |
| `active` | Pays |
| `past_due` | A renewal failed and Stripe is retrying: still open |

The owner sees the amount, the next charge and the invoices to download in Settings, Suscripción. Only the owner can pay: the other members are told who has to.
