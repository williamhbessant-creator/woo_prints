import json
import hmac
import logging
import os
from pathlib import Path
import secrets
from datetime import timedelta
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from flask import Flask, Response, jsonify, request, send_from_directory, session


ROOT = Path(__file__).resolve().parent
app = Flask(__name__)
app.config.update(
    SECRET_KEY=os.environ.get("SECRET_KEY"),
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Strict",
    SESSION_COOKIE_SECURE=os.environ.get("SESSION_COOKIE_SECURE", "true").lower() == "true",
    PERMANENT_SESSION_LIFETIME=timedelta(hours=12),
)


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
    required_settings = (
        project_url,
        publishable_key,
        os.environ.get("SUPABASE_SECRET_KEY", "").strip(),
        os.environ.get("ADMIN_PASSWORD", ""),
        app.secret_key,
    )
    if not all(required_settings):
        app.logger.error("One or more required Supabase or admin settings are missing.")
        return jsonify(error="Supabase or admin configuration is missing."), 503
    try:
        request = Request(
            f"{project_url}/rest/v1/store_products?select=id&limit=1",
            headers={
                "apikey": publishable_key,
                "Authorization": f"Bearer {publishable_key}",
            },
        )
        with urlopen(request, timeout=8):
            return jsonify(status="ok")
    except HTTPError as error:
        app.logger.error("Supabase health query returned HTTP %s.", error.code)
    except (URLError, TimeoutError, ValueError):
        app.logger.exception("Could not reach Supabase.")
    return jsonify(error="Supabase is unavailable or its setup SQL has not been run."), 503


def admin_is_authenticated():
    return session.get("admin_authenticated") is True


def valid_csrf_token():
    expected = session.get("csrf_token", "")
    supplied = request.headers.get("X-CSRF-Token", "")
    return bool(expected and supplied and hmac.compare_digest(expected, supplied))


@app.get("/api/admin/session")
def admin_session():
    if not admin_is_authenticated():
        return jsonify(authenticated=False)
    return jsonify(authenticated=True, csrfToken=session["csrf_token"])


@app.post("/api/admin/login")
def admin_login():
    expected_password = os.environ.get("ADMIN_PASSWORD", "")
    if not expected_password or not app.secret_key:
        app.logger.error("Admin password or Flask secret key is not configured.")
        return jsonify(error="Admin sign-in is not configured."), 503
    payload = request.get_json(silent=True)
    password = payload.get("password") if isinstance(payload, dict) else None
    if not isinstance(password, str):
        return jsonify(error="Password is required."), 400
    if not hmac.compare_digest(
        password.encode("utf-8"),
        expected_password.encode("utf-8"),
    ):
        return jsonify(error="Incorrect password."), 401
    session.clear()
    session.permanent = True
    session["admin_authenticated"] = True
    session["csrf_token"] = secrets.token_urlsafe(32)
    return jsonify(authenticated=True, csrfToken=session["csrf_token"])


@app.post("/api/admin/logout")
def admin_logout():
    if not admin_is_authenticated():
        return jsonify(error="Sign in is required."), 401
    if not valid_csrf_token():
        return jsonify(error="Invalid security token. Refresh and try again."), 403
    session.clear()
    return jsonify(status="ok")


@app.post("/api/admin/publish")
def admin_publish():
    if not admin_is_authenticated():
        return jsonify(error="Sign in is required."), 401
    if not valid_csrf_token():
        return jsonify(error="Invalid security token. Refresh and try again."), 403

    payload = request.get_json(silent=True)
    products = payload.get("products") if isinstance(payload, dict) else None
    content = payload.get("content") if isinstance(payload, dict) else None
    if not isinstance(products, list) or not isinstance(content, dict):
        return jsonify(error="Invalid store data."), 400

    project_url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    secret_key = os.environ.get("SUPABASE_SECRET_KEY", "").strip()
    if not project_url or not secret_key:
        app.logger.error("Supabase project URL or server secret key is not configured.")
        return jsonify(error="Supabase publishing is not configured."), 503

    body = json.dumps({"p_products": products, "p_content": content}).encode("utf-8")
    publish_request = Request(
        f"{project_url}/rest/v1/rpc/publish_store",
        data=body,
        headers={
            "apikey": secret_key,
            "Authorization": f"Bearer {secret_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urlopen(publish_request, timeout=15):
            return jsonify(status="ok")
    except HTTPError as error:
        try:
            parsed_error = json.loads(error.read().decode("utf-8"))
            upstream_error = parsed_error if isinstance(parsed_error, dict) else {}
        except (UnicodeDecodeError, json.JSONDecodeError):
            upstream_error = {}
        error_code = upstream_error.get("code")
        error_message = upstream_error.get("message")
        app.logger.error(
            "Supabase publish request returned HTTP %s (code %s).",
            error.code,
            error_code or "unknown",
        )
        if not isinstance(error_message, str) or not error_message:
            error_message = f"Supabase rejected the changes (HTTP {error.code})."
        elif error_code:
            error_message = f"{error_message} (code {error_code})"
        error_details = upstream_error.get("details")
        if isinstance(error_details, str) and error_details:
            error_message = f"{error_message} Details: {error_details[:300]}"
        error_hint = upstream_error.get("hint")
        if isinstance(error_hint, str) and error_hint:
            error_message = f"{error_message} Hint: {error_hint[:300]}"
        return jsonify(error=error_message), 400
    except (URLError, TimeoutError, ValueError):
        app.logger.exception("Could not publish changes to Supabase.")
        return jsonify(error="Could not reach Supabase to publish changes."), 502


@app.get("/<path:asset>")
def public_asset(asset):
    if asset not in {"style.css", "script.js", "builder/style.css", "builder/script.js"}:
        return "Not found", 404
    return send_from_directory(ROOT, asset)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "10000")), debug=False)
