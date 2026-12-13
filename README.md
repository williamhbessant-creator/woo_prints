# Woo Prints

Woo Prints serves a product storefront, an OpenAI-powered shopping assistant, and a password-protected editor. Supabase stores the shared catalogue and page content. The editor password, Supabase secret key, and OpenAI key are used only by the Flask server; none are sent to the browser.

## Configure Supabase

1. Run `supabase/setup.sql` in the Supabase SQL Editor. It creates or updates the tables, row-level-secured customer order history, public read policies, server-only publishing function, and public `product-images` Storage bucket. It does not seed or modify product rows, so it is safe to rerun. Publishing now updates products by ID and removes only products removed from the builder catalogue. No Auth user or UUID replacement is needed.
2. In **Project Settings → API**, copy the project URL, the **Publishable key**, and a **Secret key**. If your project only shows a legacy `service_role` key, that can be used as the server secret.
3. In Stripe, open **Developers → API keys** and copy the **Secret key**. Start with a test key (`sk_test_...`); activate your Stripe account before switching to a live key.

## Customer accounts

The storefront supports optional customer accounts using Supabase Auth email/password sign-up. Customers can sign in, sign out, reset their password, and see paid orders placed while signed in; guest checkout remains available. Past guest orders are not linked to accounts. In Supabase, enable the **Email** sign-in provider and add your storefront origin (for example `https://your-shop.onrender.com`) and local origin (`http://localhost:10000`) under **Authentication → URL Configuration → Redirect URLs**. Email confirmation and password reset links return to the storefront. If confirmation emails are enabled, customers must confirm their address before signing in.

To record paid orders, create a Stripe webhook endpoint pointing to `https://your-shop.onrender.com/api/stripe/webhook` and subscribe to `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Add the endpoint’s signing secret (`whsec_...`) as `STRIPE_WEBHOOK_SECRET` in Render. For local testing, forward those events to `http://localhost:10000/api/stripe/webhook` with the Stripe CLI and use its signing secret. Re-run `supabase/setup.sql` after updating this feature. Orders appear after Stripe’s webhook confirms payment; customers must be signed in before checkout for the order to be associated with their account.

## Deploy on Render

In the Render service's **Environment** settings, add:

- `SUPABASE_URL` — the project URL, such as `https://your-project.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY` — the `sb_publishable_...` key, used for public storefront reads
- `SUPABASE_SECRET_KEY` — the `sb_secret_...` key (or legacy `service_role` key); keep this private on the server
- `ADMIN_PASSWORD` — the password used to sign in to the editor
- `SECRET_KEY` — a long random value used to secure admin sessions
- `SESSION_COOKIE_SECURE` — `true` on Render; the Blueprint configures this automatically
- `STRIPE_SECRET_KEY` — your Stripe secret key (`sk_test_...` while testing, then `sk_live_...` for real payments)
- `STRIPE_WEBHOOK_SECRET` — the signing secret for your Stripe webhook endpoint (`whsec_...`)
- `PUBLIC_BASE_URL` — the public HTTPS address of the shop; the Blueprint defaults to `https://woo-prints.onrender.com`
- `OPENAI_API_KEY` — your OpenAI API key; keep it private in Render
- `OPENAI_MODEL` — the OpenAI model ID to use, such as `gpt-6-luna`. If left unset locally, the app defaults to `gpt-6-luna`.

Remove the old `DATABASE_URL` if it is still set. Set `ADMIN_PASSWORD` to the password you want to use; choose a long, unique password. Never put the Supabase secret/service-role key in browser code or use it as the publishable key.

Stripe Checkout charges in GBP, collects a UK shipping address, and adds £2 UK delivery. Product names and prices are validated against Supabase on the server before checkout starts. Customers are redirected to Stripe Checkout and back to the shop after payment. Paid account orders are saved through the signed Stripe webhook; guest orders remain visible in the Stripe Dashboard only. Order fulfillment is manual.

Product photos can be uploaded from the editor as JPEG, PNG, or WebP files up to 5 MB. They are stored in the public Supabase Storage bucket; uploads are handled by the server using the private Supabase secret key. Only upload product photos, not private images. Existing products show a photo placeholder until you edit each product and upload its photo.

FAQ questions and answers can be changed, added, or removed in **Builder → Page content → Frequently asked questions**, then published with **Save & publish**.

The floating AI shopping assistant answers from the live product catalogue and FAQs. It cannot look up orders or payments. Chat messages are sent to OpenAI and are not stored by this app; set an API usage budget in your OpenAI account to control costs.

To change the assistant model, set `OPENAI_MODEL` in the Render service's **Environment** settings to a model ID available to your OpenAI API account, then save and redeploy.

Start with your `sk_test_...` key and a Stripe test card such as `4242 4242 4242 4242` (any future expiry and any CVC). Replace it with your `sk_live_...` key only after testing and activating your Stripe account. Automatic tax calculation and webhook-based order fulfillment are not configured.

Deploy the latest commit. Render serves the storefront at `/` and the password-only editor at `/builder/`.

## Run locally

Use Python 3.12 or newer:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:SUPABASE_URL = "https://your-project.supabase.co"
$env:SUPABASE_PUBLISHABLE_KEY = "sb_publishable_..."
$env:SUPABASE_SECRET_KEY = "sb_secret_..."
$env:ADMIN_PASSWORD = "choose-a-long-unique-password"
$env:SECRET_KEY = "choose-a-long-random-session-secret"
$env:SESSION_COOKIE_SECURE = "false"
$env:STRIPE_SECRET_KEY = "sk_test_..."
$env:STRIPE_WEBHOOK_SECRET = "whsec_..."
$env:PUBLIC_BASE_URL = "http://localhost:10000"
$env:OPENAI_API_KEY = "your-openai-api-key"
python app.py
```

Open `http://localhost:10000/` for the storefront and `http://localhost:10000/builder/` for the editor.
