from datetime import timedelta
from decimal import Decimal, InvalidOperation
import hmac
import json
import logging
import os
from pathlib import Path
import secrets
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from uuid import uuid4

import stripe
from flask import Flask, Response, jsonify, request, send_from_directory, session


ROOT = Path(__file__).resolve().parent
MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024
app = Flask(__name__)
app.config.update(
    SECRET_KEY=os.environ.get("SECRET_KEY"),
    MAX_CONTENT_LENGTH=MAX_PRODUCT_IMAGE_BYTES + 1024 * 1024,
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
    public_base_url = os.environ.get("PUBLIC_BASE_URL", "").strip().rstrip("/")
    required_settings = (
        project_url,
        publishable_key,
        os.environ.get("SUPABASE_SECRET_KEY", "").strip(),
        os.environ.get("ADMIN_PASSWORD", ""),
        app.secret_key,
        os.environ.get("STRIPE_SECRET_KEY", "").strip(),
        public_base_url,
    )
    if not all(required_settings):
        app.logger.error("One or more required Supabase, Stripe, or admin settings are missing.")
        return jsonify(error="Supabase, Stripe, or admin configuration is missing."), 503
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


@app.post("/api/checkout/session")
def create_checkout_session():
    stripe_secret_key = os.environ.get("STRIPE_SECRET_KEY", "").strip()
    public_base_url = os.environ.get("PUBLIC_BASE_URL", "").strip().rstrip("/")
    project_url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    publishable_key = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "").strip()
    if not stripe_secret_key or not public_base_url or not project_url or not publishable_key:
        app.logger.error("Stripe or Supabase checkout settings are missing.")
        return jsonify(error="Checkout is not configured yet."), 503
    try:
        base_url = urlsplit(public_base_url)
    except ValueError:
        base_url = None
    local_http = (
        base_url is not None
        and base_url.scheme == "http"
        and base_url.hostname in {"localhost", "127.0.0.1"}
    )
    if base_url is None or not base_url.netloc or (base_url.scheme != "https" and not local_http):
        app.logger.error("PUBLIC_BASE_URL must use HTTPS, except for local development.")
        return jsonify(error="Checkout return URL must use HTTPS."), 503

    payload = request.get_json(silent=True)
    cart_items = payload.get("cart") if isinstance(payload, dict) else None
    if not isinstance(cart_items, list) or not cart_items or len(cart_items) > 50:
        return jsonify(error="Your bag is empty or invalid."), 400

    quantities = {}
    for item in cart_items:
        if not isinstance(item, dict):
            return jsonify(error="Your bag contains an invalid item."), 400
        product_id = item.get("id")
        quantity = item.get("quantity")
        if type(product_id) is not int or product_id <= 0 or type(quantity) is not int or quantity < 1:
            return jsonify(error="Your bag contains an invalid item."), 400
        quantities[product_id] = quantities.get(product_id, 0) + quantity
        if quantities[product_id] > 99:
            return jsonify(error="Maximum quantity per product is 99."), 400

    catalog_request = Request(
        f"{project_url}/rest/v1/store_products?select=id,name,description,price",
        headers={
            "apikey": publishable_key,
            "Authorization": f"Bearer {publishable_key}",
        },
    )
    try:
        with urlopen(catalog_request, timeout=8) as response:
            catalog = json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        app.logger.error("Supabase checkout catalogue request returned HTTP %s.", error.code)
        return jsonify(error="Could not verify product prices. Please try again."), 502
    except (URLError, TimeoutError, ValueError):
        app.logger.exception("Could not load product prices for checkout.")
        return jsonify(error="Could not verify product prices. Please try again."), 502
    if not isinstance(catalog, list):
        app.logger.error("Supabase returned an invalid product catalogue for checkout.")
        return jsonify(error="Could not verify product prices. Please try again."), 502

    products_by_id = {
        row["id"]: row
        for row in catalog
        if isinstance(row, dict) and type(row.get("id")) is int
    }
    line_items = []
    for product_id, quantity in quantities.items():
        product = products_by_id.get(product_id)
        if product is None:
            return jsonify(error="A product in your bag is no longer available. Refresh the shop and try again."), 400
        try:
            price = Decimal(str(product["price"]))
        except (KeyError, InvalidOperation, ValueError):
            app.logger.error("Product %s has an invalid price in Supabase.", product_id)
            return jsonify(error="A product has an invalid price. Please contact the shop."), 502
        if not price.is_finite() or price <= 0:
            return jsonify(error="A product in your bag cannot be purchased. Please contact the shop."), 400

        product_data = {"name": str(product["name"])}
        description = product.get("description")
        if isinstance(description, str) and description:
            product_data["description"] = description
        line_items.append(
            {
                "price_data": {
                    "currency": "gbp",
                    "unit_amount": int(price * 100),
                    "product_data": product_data,
                },
                "quantity": quantity,
            }
        )

    stripe.api_key = stripe_secret_key
    try:
        checkout_session = stripe.checkout.Session.create(
            mode="payment",
            allowed_payment_method_types=["card"],
            line_items=line_items,
            shipping_address_collection={"allowed_countries": ["GB"]},
            shipping_options=[
                {
                    "shipping_rate_data": {
                        "type": "fixed_amount",
                        "fixed_amount": {"amount": 200, "currency": "gbp"},
                        "display_name": "UK delivery",
                    }
                }
            ],
            success_url=f"{public_base_url}/?checkout=success&session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{public_base_url}/?checkout=cancelled",
        )
    except stripe.StripeError as error:
        app.logger.error("Stripe Checkout session creation failed: %s", error)
        return jsonify(error="Stripe could not start checkout. Please try again."), 502
    return jsonify(url=checkout_session.url)


@app.get("/api/checkout/session/<session_id>")
def checkout_session_status(session_id):
    stripe_secret_key = os.environ.get("STRIPE_SECRET_KEY", "").strip()
    if not stripe_secret_key:
        return jsonify(error="Checkout is not configured yet."), 503
    if not session_id.startswith("cs_") or len(session_id) > 255:
        return jsonify(error="Invalid checkout session."), 400
    stripe.api_key = stripe_secret_key
    try:
        checkout_session = stripe.checkout.Session.retrieve(session_id)
    except stripe.StripeError as error:
        app.logger.error("Could not verify Stripe Checkout session: %s", error)
        return jsonify(error="Could not verify your payment."), 502
    return jsonify(
        paid=checkout_session.payment_status == "paid",
        status=checkout_session.status,
    )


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


@app.post("/api/admin/upload-image")
def admin_upload_image():
    if not admin_is_authenticated():
        return jsonify(error="Sign in is required."), 401
    if not valid_csrf_token():
        return jsonify(error="Invalid security token. Refresh and try again."), 403

    image = request.files.get("image")
    if image is None:
        return jsonify(error="Choose a product photo first."), 400
    contents = image.stream.read(MAX_PRODUCT_IMAGE_BYTES + 1)
    if not contents:
        return jsonify(error="The selected photo is empty."), 400
    if len(contents) > MAX_PRODUCT_IMAGE_BYTES:
        return jsonify(error="Photos must be 5 MB or smaller."), 413

    if contents.startswith(b"\xff\xd8\xff"):
        extension, content_type = "jpg", "image/jpeg"
    elif contents.startswith(b"\x89PNG\r\n\x1a\n"):
        extension, content_type = "png", "image/png"
    elif contents[:4] == b"RIFF" and contents[8:12] == b"WEBP":
        extension, content_type = "webp", "image/webp"
    else:
        return jsonify(error="Use a JPEG, PNG, or WebP photo."), 415

    project_url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    secret_key = os.environ.get("SUPABASE_SECRET_KEY", "").strip()
    if not project_url or not secret_key:
        app.logger.error("Supabase project URL or server secret key is not configured.")
        return jsonify(error="Photo uploads are not configured."), 503

    object_name = f"{uuid4().hex}.{extension}"
    upload_request = Request(
        f"{project_url}/storage/v1/object/product-images/{object_name}",
        data=contents,
        headers={
            "apikey": secret_key,
            "Authorization": f"Bearer {secret_key}",
            "Content-Type": content_type,
            "Cache-Control": "max-age=3600",
        },
        method="POST",
    )
    try:
        with urlopen(upload_request, timeout=20):
            pass
    except HTTPError as error:
        app.logger.error("Supabase Storage upload returned HTTP %s.", error.code)
        return jsonify(error="Supabase could not save the photo. Check the Storage setup."), 502
    except (URLError, TimeoutError, ValueError):
        app.logger.exception("Could not upload product photo to Supabase Storage.")
        return jsonify(error="Could not reach Supabase Storage."), 502

    public_url = f"{project_url}/storage/v1/object/public/product-images/{object_name}"
    return jsonify(url=public_url)


@app.get("/<path:asset>")
def public_asset(asset):
    if asset not in {"style.css", "photos.css", "script.js", "builder/style.css", "builder/faq.css", "builder/script.js"}:
        return "Not found", 404
    return send_from_directory(ROOT, asset)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "10000")), debug=False)
