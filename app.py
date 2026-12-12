import json
import logging
import os
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from flask import Flask, Response, jsonify, send_from_directory


ROOT = Path(__file__).resolve().parent
app = Flask(__name__)


@app.get("/")
def storefront():
    return send_from_directory(ROOT, "index.html")


@app.get("/builder")
@app.get("/builder/")
def builder():
    return send_from_directory(ROOT / "builder", "index.html")


@app.get("/api/config.js")
def public_config():
    project_url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    publishable_key = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "").strip()
    if not project_url or not publishable_key:
        return "window.WOO_PRINTS_SUPABASE = null;", 503, {"Content-Type": "text/javascript"}

    config = json.dumps(
        {"url": project_url, "publishableKey": publishable_key},
        ensure_ascii=True,
    )
    response = Response(
        f"window.WOO_PRINTS_SUPABASE = {config};",
        mimetype="text/javascript",
    )
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/health")
def health():
    project_url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    publishable_key = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "").strip()
    if not project_url or not publishable_key:
        app.logger.error("Supabase project URL or publishable key is not configured.")
        return jsonify(error="Supabase configuration is missing."), 503
    try:
        request = Request(
            f"{project_url}/rest/v1/store_products?select=id&limit=1",
            headers={"apikey": publishable_key},
        )
        with urlopen(request, timeout=8):
            return jsonify(status="ok")
    except HTTPError as error:
        app.logger.error("Supabase health query returned HTTP %s.", error.code)
    except (URLError, TimeoutError, ValueError):
        app.logger.exception("Could not reach Supabase.")
    return jsonify(error="Supabase is unavailable or its setup SQL has not been run."), 503


@app.get("/<path:asset>")
def public_asset(asset):
    if asset not in {"style.css", "script.js", "builder/style.css", "builder/script.js"}:
        return "Not found", 404
    return send_from_directory(ROOT, asset)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "10000")), debug=False)
