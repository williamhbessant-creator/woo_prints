# Woo Prints

Woo Prints serves a product storefront and a password-protected editor. Supabase stores the shared catalogue and page content. The editor password and Supabase secret key are used only by the Flask server; neither is sent to the browser.

## Configure Supabase

1. Run `supabase/setup.sql` in the Supabase SQL Editor. It creates the tables, demo products, public read policies, and server-only publishing function. No Auth user or UUID replacement is needed.
2. In **Project Settings → API**, copy the project URL, the **Publishable key**, and a **Secret key**. If your project only shows a legacy `service_role` key, that can be used as the server secret.

## Deploy on Render

In the Render service's **Environment** settings, add:

- `SUPABASE_URL` — the project URL, such as `https://your-project.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY` — the `sb_publishable_...` key, used for public storefront reads
- `SUPABASE_SECRET_KEY` — the `sb_secret_...` key (or legacy `service_role` key); keep this private on the server
- `ADMIN_PASSWORD` — the password used to sign in to the editor
- `SECRET_KEY` — a long random value used to secure admin sessions
- `SESSION_COOKIE_SECURE` — `true` on Render; the Blueprint configures this automatically

Remove the old `DATABASE_URL` if it is still set. Set `ADMIN_PASSWORD` to the password you want to use; choose a long, unique password. Never put the Supabase secret/service-role key in browser code or use it as the publishable key.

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
python app.py
```

Open `http://localhost:10000/` for the storefront and `http://localhost:10000/builder/` for the editor.
