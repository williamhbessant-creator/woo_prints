import html
import logging
import os
import re
import threading
import time
from datetime import timedelta
from decimal import Decimal, InvalidOperation
from html.parser import HTMLParser
from pathlib import Path

import psycopg
from flask import Flask, jsonify, request, send_from_directory, session
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from werkzeug.middleware.proxy_fix import ProxyFix


ROOT = Path(__file__).resolve().parent
app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY") or os.urandom(32)
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("SESSION_COOKIE_SECURE", "").lower() == "true",
    PERMANENT_SESSION_LIFETIME=timedelta(hours=12),
    MAX_CONTENT_LENGTH=256 * 1024,
)
if os.environ.get("RENDER", "").lower() == "true":
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1)

DEFAULT_PRODUCTS = [
    {"id": 1, "name": "Hex Desk Organiser", "cat": "Desk", "price": 12, "emoji": "🗂️", "bg": "#d9e5c9", "tag": "BESTSELLER", "desc": "Tidy up your setup"},
    {"id": 2, "name": "Cable Tidy Clips (4 pack)", "cat": "Desk", "price": 5, "emoji": "🔗", "bg": "#e5d8c8", "tag": "", "desc": "Keep cables under control"},
    {"id": 3, "name": "Mini Plant Pot", "cat": "Home", "price": 8, "emoji": "🪴", "bg": "#d7e3d5", "tag": "", "desc": "A home for tiny plants"},
    {"id": 4, "name": "Articulated Flexi Lizard", "cat": "Gifts", "price": 9, "emoji": "🦎", "bg": "#dce3b9", "tag": "POPULAR", "desc": "A fun flexible desk buddy"},
    {"id": 5, "name": "Headphone Stand", "cat": "Desk", "price": 16, "emoji": "🎧", "bg": "#d8d9e8", "tag": "NEW", "desc": "Give your headphones a home"},
    {"id": 6, "name": "Phone Stand", "cat": "Gadgets", "price": 7, "emoji": "📱", "bg": "#e8d9c9", "tag": "", "desc": "A handy viewing angle"},
    {"id": 7, "name": "Geometric Tea Light Holder", "cat": "Home", "price": 11, "emoji": "🏮", "bg": "#e9d6c7", "tag": "", "desc": "A little shape and glow"},
    {"id": 8, "name": "Custom Name Keyring", "cat": "Gifts", "price": 6, "emoji": "🔑", "bg": "#d4e2e5", "tag": "CUSTOM", "desc": "Add a name or short word"},
]
DEFAULT_SITE = {
    "heroTitle": "Ideas made<br> <em>real.</em>",
    "heroIntro": "Discover clever little creations, desk upgrades, organisers and unique 3D printed gifts. Made one layer at a time.",
    "customTitle": "Dream it.<br><em>We'll print it.</em>",
    "customIntro": "Need a special size, a name added, a replacement part or something completely original? Tell us what you have in mind and we'll see what we can make.",
    "storeName": "Woo Prints",
    "storeEmail": "hello@woo-prints.example",
}
DB_READY = False
DB_LOCK = threading.Lock()
LOGIN_FAILURES = {}
LOGIN_LOCK = threading.Lock()
CATEGORIES = {"Desk", "Home", "Gadgets", "Gifts"}
EMAIL_PATTERN = re.compile(
    r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
    r"(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$"
)


def database_connection():
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL is not configured.")
    return psycopg.connect(
        database_url,
        connect_timeout=10,
        sslmode=os.environ.get("DB_SSLMODE", "require"),
        prepare_threshold=None,
        row_factory=dict_row,
    )


def initialize_database():
    global DB_READY
    if DB_READY:
        return
    with DB_LOCK:
        if DB_READY:
            return
        with database_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    CREATE TABLE IF NOT EXISTS store_products (
                        id BIGINT PRIMARY KEY,
                        name TEXT NOT NULL,
                        category TEXT NOT NULL,
                        price NUMERIC(10, 2) NOT NULL,
                        emoji TEXT NOT NULL,
                        background TEXT NOT NULL,
                        badge TEXT NOT NULL,
                        description TEXT NOT NULL,
                        sort_order INTEGER NOT NULL
                    )
                    """
                )
                cursor.execute(
                    """
                    CREATE TABLE IF NOT EXISTS store_content (
                        id SMALLINT PRIMARY KEY CHECK (id = 1),
                        content JSONB NOT NULL
                    )
                    """
                )
                cursor.execute("SELECT EXISTS (SELECT 1 FROM store_products) AS has_products")
                if not cursor.fetchone()["has_products"]:
                    cursor.executemany(
                        """
                        INSERT INTO store_products
                            (id, name, category, price, emoji, background, badge, description, sort_order)
                        VALUES (%(id)s, %(name)s, %(cat)s, %(price)s, %(emoji)s, %(bg)s, %(tag)s, %(desc)s, %(order)s)
                        ON CONFLICT (id) DO NOTHING
                        """,
                        [{**product, "order": index} for index, product in enumerate(DEFAULT_PRODUCTS)],
                    )
                cursor.execute(
                    "INSERT INTO store_content (id, content) VALUES (1, %s) ON CONFLICT (id) DO NOTHING",
                    (Jsonb(DEFAULT_SITE),),
                )
        DB_READY = True


class HeadingSanitizer(HTMLParser):
    ALLOWED_TAGS = {"br", "em", "strong"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in self.ALLOWED_TAGS:
            self.parts.append(f"<{tag}>")

    def handle_endtag(self, tag):
        if tag in self.ALLOWED_TAGS and tag != "br":
            self.parts.append(f"</{tag}>")

    def handle_data(self, data):
        self.parts.append(html.escape(data))


def clean_heading(value, field):
    if not isinstance(value, str) or not value.strip() or len(value) > 240:
        raise ValueError(f"{field} must contain between 1 and 240 characters.")
    parser = HeadingSanitizer()
    parser.feed(value)
    parser.close()
    cleaned = "".join(parser.parts)
    if not html.unescape(re.sub(r"<[^>]*>", "", cleaned)).strip():
        raise ValueError(f"{field} cannot be empty.")
    return cleaned


def clean_text(value, field, limit):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit:
        raise ValueError(f"{field} must contain between 1 and {limit} characters.")
    return value.strip()


def validate_site(value):
    if not isinstance(value, dict):
        raise ValueError("Page content must be an object.")
    store_email = clean_text(value.get("storeEmail"), "Store email", 254)
    if not EMAIL_PATTERN.fullmatch(store_email):
        raise ValueError("Store email must be a valid email address.")
    return {
        "heroTitle": clean_heading(value.get("heroTitle"), "Hero title"),
        "heroIntro": clean_text(value.get("heroIntro"), "Hero introduction", 1000),
        "customTitle": clean_heading(value.get("customTitle"), "Custom title"),
        "customIntro": clean_text(value.get("customIntro"), "Custom introduction", 1000),
        "storeName": clean_text(value.get("storeName"), "Store name", 80),
        "storeEmail": store_email,
    }


def validate_products(value):
    if not isinstance(value, list) or len(value) > 200:
        raise ValueError("Products must be a list of no more than 200 items.")
    products = []
    seen_ids = set()
    for index, item in enumerate(value):
        if not isinstance(item, dict):
            raise ValueError(f"Product {index + 1} must be an object.")
        product_id = item.get("id")
        if isinstance(product_id, bool) or not isinstance(product_id, int) or not 1 <= product_id <= 9007199254740991:
            raise ValueError(f"Product {index + 1} has an invalid ID.")
        if product_id in seen_ids:
            raise ValueError("Product IDs must be unique.")
        seen_ids.add(product_id)
        category = item.get("cat")
        if not isinstance(category, str) or category not in CATEGORIES:
            raise ValueError(f"Product {index + 1} has an invalid category.")
        try:
            price = Decimal(str(item.get("price")))
        except (InvalidOperation, ValueError):
            raise ValueError(f"Product {index + 1} has an invalid price.") from None
        if not price.is_finite() or price < 0 or price > Decimal("9999999.99"):
            raise ValueError(f"Product {index + 1} price must be between £0 and £9,999,999.99.")
        background = item.get("bg")
        if not isinstance(background, str) or not re.fullmatch(r"#[0-9A-Fa-f]{6}", background):
            raise ValueError(f"Product {index + 1} has an invalid card colour.")
        badge = item.get("tag", "")
        if not isinstance(badge, str) or len(badge) > 30:
            raise ValueError(f"Product {index + 1} badge must be 30 characters or fewer.")
        products.append({
            "id": product_id,
            "name": clean_text(item.get("name"), f"Product {index + 1} name", 120),
            "cat": category,
            "price": price.quantize(Decimal("0.01")),
            "emoji": clean_text(item.get("emoji"), f"Product {index + 1} emoji", 16),
            "bg": background,
            "tag": badge.strip(),
            "desc": clean_text(item.get("desc"), f"Product {index + 1} description", 240),
        })
    return products


def store_payload():
    initialize_database()
    with database_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT id, name, category, price, emoji, background, badge, description
                FROM store_products ORDER BY sort_order, id
                """
            )
            products = [
                {
                    "id": row["id"], "name": row["name"], "cat": row["category"],
                    "price": float(row["price"]), "emoji": row["emoji"],
                    "bg": row["background"], "tag": row["badge"], "desc": row["description"],
                }
                for row in cursor.fetchall()
            ]
            cursor.execute("SELECT content FROM store_content WHERE id = 1")
            site = cursor.fetchone()["content"]
    return {"products": products, "site": site}


def json_error(message, status):
    return jsonify(error=message), status


@app.get("/")
def storefront():
    return send_from_directory(ROOT, "index.html")


@app.get("/builder")
@app.get("/builder/")
def builder():
    return send_from_directory(ROOT / "builder", "index.html")


@app.get("/<path:asset>")
def public_asset(asset):
    if asset not in {"style.css", "script.js", "builder/style.css", "builder/script.js"}:
        return "Not found", 404
    return send_from_directory(ROOT, asset)


@app.get("/api/health")
def health():
    try:
        initialize_database()
        with database_connection() as connection:
            connection.execute("SELECT 1")
        return jsonify(status="ok")
    except (psycopg.Error, RuntimeError):
        app.logger.exception("Health check could not reach the database.")
        return json_error("Database is not configured or is unavailable.", 503)


@app.get("/api/store")
def get_store():
    try:
        return jsonify(store_payload())
    except (psycopg.Error, RuntimeError):
        app.logger.exception("Could not load storefront data.")
        return json_error("Store data is temporarily unavailable.", 503)


@app.get("/api/auth")
def auth_status():
    return jsonify(authenticated=bool(session.get("admin")))


def login_throttled(ip):
    now = time.time()
    with LOGIN_LOCK:
        expired = [address for address, (_, started) in LOGIN_FAILURES.items() if now - started >= 900]
        for address in expired:
            LOGIN_FAILURES.pop(address, None)
        attempts = LOGIN_FAILURES.get(ip, (0, now))[0]
        return attempts >= 5


@app.post("/api/login")
def login():
    body = request.get_json(silent=True) if request.is_json else None
    if not isinstance(body, dict) or not isinstance(body.get("password"), str):
        return json_error("Enter your admin password.", 400)
    ip = request.remote_addr or "unknown"
    if login_throttled(ip):
        return json_error("Too many failed sign-in attempts. Try again in 15 minutes.", 429)
    admin_password = os.environ.get("ADMIN_PASSWORD")
    if not admin_password:
        return json_error("Admin sign-in is not configured.", 503)
    import hmac

    if not hmac.compare_digest(body["password"].encode("utf-8"), admin_password.encode("utf-8")):
        with LOGIN_LOCK:
            attempts, first_attempt = LOGIN_FAILURES.get(ip, (0, time.time()))
            LOGIN_FAILURES[ip] = (attempts + 1, first_attempt)
        return json_error("The password is incorrect.", 401)
    with LOGIN_LOCK:
        LOGIN_FAILURES.pop(ip, None)
    session.clear()
    session["admin"] = True
    session.permanent = True
    return jsonify(authenticated=True)


@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify(authenticated=False)


@app.post("/api/publish")
def publish():
    if not session.get("admin"):
        return json_error("Please sign in to publish changes.", 401)
    body = request.get_json(silent=True) if request.is_json else None
    if not isinstance(body, dict):
        return json_error("A JSON request body is required.", 400)
    try:
        products = validate_products(body.get("products"))
        site = validate_site(body.get("site"))
    except ValueError as error:
        return json_error(str(error), 400)
    try:
        initialize_database()
        with database_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute("DELETE FROM store_products")
                cursor.executemany(
                    """
                    INSERT INTO store_products
                        (id, name, category, price, emoji, background, badge, description, sort_order)
                    VALUES (%(id)s, %(name)s, %(cat)s, %(price)s, %(emoji)s, %(bg)s, %(tag)s, %(desc)s, %(order)s)
                    """,
                    [{**product, "order": index} for index, product in enumerate(products)],
                )
                cursor.execute(
                    """
                    INSERT INTO store_content (id, content) VALUES (1, %s)
                    ON CONFLICT (id) DO UPDATE SET content = EXCLUDED.content
                    """,
                    (Jsonb(site),),
                )
    except (psycopg.Error, RuntimeError):
        app.logger.exception("Could not publish storefront changes.")
        return json_error("Publish failed. Your saved store data was not changed.", 503)
    return jsonify(published=True)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "10000")), debug=False)
