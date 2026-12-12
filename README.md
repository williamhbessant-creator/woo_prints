# Woo Prints

Woo Prints serves a product storefront and a Supabase-authenticated editor. Supabase stores the shared catalogue and page content; Row Level Security restricts publishing to the designated admin user.

## Configure Supabase

1. In Supabase, create an Auth user for the shop owner under **Authentication → Users**. Confirm the email if prompted, then copy that user's UUID.
2. Open `supabase/setup.sql`, replace `REPLACE_WITH_AUTH_USER_UUID` with the user's UUID, then run the file in the Supabase SQL Editor. This creates the tables, demo products, RLS policies, and atomic publish function.
3. Find the project URL in **Project Settings → API** and the **Publishable key** under **API Keys**.

## Deploy on Render

1. In the Render service's **Environment** settings, add:
   - `SUPABASE_URL` — the project URL, such as `https://your-project.supabase.co`
   - `SUPABASE_PUBLISHABLE_KEY` — the `sb_publishable_...` key
2. Remove the old `DATABASE_URL` and `ADMIN_PASSWORD` variables if they are still set. Do not use a Supabase secret/service-role key in the browser app.
3. Deploy the latest commit. Render serves the storefront at `/` and the editor at `/builder/`.
4. Sign in to the editor with the Supabase Auth email and password created in step 1.

The project URL and publishable key are delivered to the browser and are intended to be public. Database access is protected by the RLS policies in `supabase/setup.sql`; do not disable RLS or replace the publishable key with a secret key.

## Run locally

Use Python 3.12 or newer:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:SUPABASE_URL = "https://your-project.supabase.co"
$env:SUPABASE_PUBLISHABLE_KEY = "sb_publishable_..."
python app.py
```

Open `http://localhost:10000/` for the storefront and `http://localhost:10000/builder/` for the editor.
