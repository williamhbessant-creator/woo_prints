# Woo Prints

Woo Prints is a Flask app serving the storefront and a password-protected editor. Product and page changes are stored in PostgreSQL so every visitor sees the same published shop.

## Deploy on Render with Supabase

1. Create a Supabase project and copy its PostgreSQL connection string from **Project Settings → Database → Connection string → Session pooler**. Use the URI format and encode any special characters in the database password.
2. Push this project to your GitHub repository, then create a Render **Blueprint** from that repository.
3. When prompted, set `DATABASE_URL` to the Supabase session-pooler URI and choose a strong `ADMIN_PASSWORD`. Render generates the `SECRET_KEY`.
4. Deploy the Blueprint. Render builds the Python app and serves the public storefront at `/`; the editor is at `/builder/`.
5. Sign in to the editor using the `ADMIN_PASSWORD` you set. Publishing stores products and page copy in Supabase.

The Supabase database schema and initial demo products are created automatically on first use. Keep the Supabase database password and Render environment variables private. The cart is a demo cart stored in each visitor's browser; checkout is not connected to payments.

## Run locally

Use Python 3.12 or newer and a PostgreSQL database:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:DATABASE_URL = "your-postgresql-connection-string"
$env:ADMIN_PASSWORD = "choose-a-local-password"
$env:SECRET_KEY = "choose-a-long-random-secret"
python app.py
```

Open `http://localhost:10000/` for the storefront and `http://localhost:10000/builder/` for the editor.
