import os
import uuid
import requests

from datetime import datetime, timezone
from functools import wraps

from flask import (
    Flask,
    request,
    jsonify,
    session,
    send_from_directory
)

from flask_cors import CORS
from werkzeug.utils import secure_filename


# ==========================================
# FLASK CONFIGURATION
# ==========================================

app = Flask(__name__)

app.secret_key = os.environ.get("FLASK_SECRET_KEY")

if not app.secret_key:
    raise RuntimeError("FLASK_SECRET_KEY environment variable is missing.")

app.config["MAX_CONTENT_LENGTH"] = 100 * 1024 * 1024
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = True

CORS(app, supports_credentials=True)


# ==========================================
# SUPABASE CONFIGURATION
# ==========================================

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY", "")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError("Supabase environment variables are missing.")

REST_URL = f"{SUPABASE_URL}/rest/v1"
AUTH_URL = f"{SUPABASE_URL}/auth/v1"
STORAGE_URL = f"{SUPABASE_URL}/storage/v1"


# ==========================================
# GENERAL HELPERS
# ==========================================

def json_error(message, status=400):
    return jsonify({
        "success": False,
        "error": message
    }), status


def current_token():
    return session.get("access_token")


def current_user():
    return session.get("user")


def supabase_headers(token=None):
    headers = {
        "apikey": SUPABASE_KEY,
        "Content-Type": "application/json"
    }

    token = token or current_token()

    if token:
        headers["Authorization"] = f"Bearer {token}"
    else:
        headers["Authorization"] = f"Bearer {SUPABASE_KEY}"

    return headers


def supabase_request(method, table, params=None, data=None,
                     token=None, extra_headers=None):

    headers = supabase_headers(token)

    if extra_headers:
        headers.update(extra_headers)

    url = f"{REST_URL}/{table}"

    try:
        response = requests.request(
            method,
            url,
            headers=headers,
            params=params,
            json=data,
            timeout=30
        )

        if response.status_code >= 400:
            return None, response.status_code, response.text

        if response.text:
            try:
                return response.json(), response.status_code, None
            except ValueError:
                return response.text, response.status_code, None

        return None, response.status_code, None

    except requests.RequestException as error:
        return None, 502, str(error)


def login_required(function):
    @wraps(function)
    def wrapper(*args, **kwargs):

        if not current_token() or not current_user():
            return json_error("Please login first.", 401)

        return function(*args, **kwargs)

    return wrapper


def get_user_id():
    user = current_user()

    if not user:
        return None

    return user.get("id")


def get_user_email():
    user = current_user()

    if not user:
        return None

    return user.get("email")


def storage_upload(file, folder="products"):

    if not file or not file.filename:
        return None, "No file selected."

    filename = secure_filename(file.filename)

    if not filename:
        return None, "Invalid filename."

    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    allowed = {
        "jpg", "jpeg", "png", "webp",
        "gif", "mp4", "webm", "mov", "pdf"
    }

    if extension not in allowed:
        return None, "File type not allowed."

    unique_name = f"{uuid.uuid4().hex}.{extension}"
    path = f"{folder}/{unique_name}"

    url = f"{STORAGE_URL}/object/marketplace-images/{path}"

    headers = supabase_headers()
    headers["Content-Type"] = file.mimetype or "application/octet-stream"
    headers["x-upsert"] = "false"

    try:
        response = requests.post(
            url,
            headers=headers,
            data=file.read(),
            timeout=60
        )

        if response.status_code >= 400:
            return None, response.text

        public_url = (
            f"{STORAGE_URL}/object/public/"
            f"marketplace-images/{path}"
        )

        return public_url, None

    except requests.RequestException as error:
        return None, str(error)


def get_listing(listing_id):

    data, status, error = supabase_request(
        "GET",
        '"Listing"',
        params={
            "id": f"eq.{listing_id}",
            "select": "*",
            "limit": "1"
        }
    )

    if error:
        return None

    if isinstance(data, list) and data:
        return data[0]

    return None


# ==========================================
# HOME PAGE
# ==========================================

@app.route("/")
def home():
    return send_from_directory(".", "index.html")


@app.route("/health")
def health():
    return jsonify({
        "success": True,
        "status": "online",
        "service": "Old Electronic Marketplace"
    })


# ==========================================
# AUTHENTICATION
# ==========================================

@app.route("/api/signup", methods=["POST"])
def signup():

    data = request.get_json(silent=True) or {}

    email = data.get("email", "").strip().lower()
    password = data.get("password", "")
    name = data.get("name", data.get("display_name", "")).strip()

    if not email or not password:
        return json_error("Email and password are required.")

    if len(password) < 8:
        return json_error("Password must contain at least 8 characters.")

    try:
        response = requests.post(
            f"{AUTH_URL}/signup",
            headers=supabase_headers(None),
            json={
                "email": email,
                "password": password,
                "data": {
                    "display_name": name
                }
            },
            timeout=30
        )

        result = response.json()

        if response.status_code >= 400:
            return jsonify({
                "success": False,
                "error": result.get("msg")
                         or result.get("message")
                         or result.get("error_description")
                         or "Signup failed."
            }), response.status_code

        user = result.get("user") or result

        if result.get("access_token"):
            session["access_token"] = result["access_token"]
            session["user"] = user

        return jsonify({
            "success": True,
            "user": user,
            "message": "Account created successfully."
        })

    except requests.RequestException as error:
        return json_error(str(error), 502)


@app.route("/api/login", methods=["POST"])
def login():

    data = request.get_json(silent=True) or {}

    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not email or not password:
        return json_error("Email and password are required.")

    try:
        response = requests.post(
            f"{AUTH_URL}/token?grant_type=password",
            headers=supabase_headers(None),
            json={
                "email": email,
                "password": password
            },
            timeout=30
        )

        result = response.json()

        if response.status_code >= 400:
            return jsonify({
                "success": False,
                "error": result.get("msg")
                         or result.get("message")
                         or "Invalid login details."
            }), response.status_code

        session["access_token"] = result.get("access_token")
        session["user"] = result.get("user")

        return jsonify({
            "success": True,
            "user": result.get("user"),
            "message": "Login successful."
        })

    except requests.RequestException as error:
        return json_error(str(error), 502)


@app.route("/api/session", methods=["GET"])
def check_session():

    if not current_token():
        return jsonify({
            "success": True,
            "authenticated": False,
            "user": None
        })

    return jsonify({
        "success": True,
        "authenticated": True,
        "user": current_user()
    })


@app.route("/api/logout", methods=["POST"])
def logout():

    token = current_token()

    if token:
        try:
            requests.post(
                f"{AUTH_URL}/logout",
                headers=supabase_headers(token),
                timeout=15
            )
        except requests.RequestException:
            pass

    session.clear()

    return jsonify({
        "success": True,
        "message": "Logged out successfully."
    })


# ==========================================
# PRODUCTS
# ==========================================

@app.route("/api/listings", methods=["GET"])
def listings():

    params = {
        "select": "*",
        "order": "created_at.desc"
    }

    category = request.args.get("category")
    search = request.args.get("search")

    if category:
        params["category"] = f"eq.{category}"

    if search:
        safe_search = search.replace(",", "")
        params["title"] = f"ilike.*{safe_search}*"

    data, status, error = supabase_request(
        "GET",
        '"Listing"',
        params=params
    )

    if error:
        return json_error(error, status)

    return jsonify({
        "success": True,
        "listings": data or [],
        "products": data or []
    })


@app.route("/api/listings/<listing_id>", methods=["GET"])
def listing_detail(listing_id):

    product = get_listing(listing_id)

    if not product:
        return json_error("Product not found.", 404)

    return jsonify({
        "success": True,
        "listing": product,
        "product": product
    })


@app.route("/api/listings", methods=["POST"])
@login_required
def create_listing():

    data = request.form

    title = data.get("title", "").strip()
    description = data.get("description", "").strip()
    price = data.get("price")
    category = data.get("category")

    if not title or not price or not category:
        return json_error("Title, price and category are required.")

    try:
        price = float(price)

        if price < 0:
            return json_error("Invalid price.")

    except (ValueError, TypeError):
        return json_error("Invalid price.")

    image_urls = []
    video_url = None
    document_urls = []

    for file in request.files.getlist("images"):
        uploaded, error = storage_upload(file)

        if error:
            return json_error(error, 400)

        image_urls.append(uploaded)

    video = request.files.get("video")

    if video and video.filename:
        video_url, error = storage_upload(video)

        if error:
            return json_error(error, 400)

    for file in request.files.getlist("documents"):
        uploaded, error = storage_upload(file)

        if error:
            return json_error(error, 400)

        document_urls.append(uploaded)

    image_url = image_urls[0] if image_urls else None

    product = {
        "title": title,
        "description": description,
        "price": price,
        "category": category,
        "image_url": image_url,
        "User_id": get_user_id(),
        "phone": data.get("phone"),
        "location": data.get("location"),
        "status": "Unsold",
        "condition": data.get("condition"),
        "video_url": video_url,
        "document_urls": document_urls
    }

    result, status, error = supabase_request(
        "POST",
        '"Listing"',
        params={"select": "*"},
        data=product,
        extra_headers={"Prefer": "return=representation"}
    )

    if error:
        return json_error(error, status)

    return jsonify({
        "success": True,
        "message": "Product published successfully.",
        "listing": result[0] if isinstance(result, list) and result else result
    }), 201


@app.route("/api/my-listings", methods=["GET"])
@login_required
def my_listings():

    user_id = get_user_id()

    data, status, error = supabase_request(
        "GET",
        '"Listing"',
        params={
            "select": "*",
            "User_id": f"eq.{user_id}",
            "order": "created_at.desc"
        }
    )

    if error:
        return json_error(error, status)

    return jsonify({
        "success": True,
        "listings": data or [],
        "products": data or []
    })


@app.route("/api/listings/<listing_id>", methods=["PATCH"])
@login_required
def update_listing(listing_id):

    product = get_listing(listing_id)

    if not product:
        return json_error("Product not found.", 404)

    if str(product.get("User_id")) != str(get_user_id()):
        return json_error("You cannot edit this product.", 403)

    data = request.get_json(silent=True) or {}

    allowed_fields = [
        "title",
        "description",
        "price",
        "category",
        "condition",
        "phone",
        "location"
    ]

    updates = {
        key: data[key]
        for key in allowed_fields
        if key in data
    }

    if not updates:
        return json_error("No changes provided.")

    result, status, error = supabase_request(
        "PATCH",
        '"Listing"',
        params={
            "id": f"eq.{listing_id}",
            "select": "*"
        },
        data=updates,
        extra_headers={"Prefer": "return=representation"}
    )

    if error:
        return json_error(error, status)

    return jsonify({
        "success": True,
        "listing": result
    })


@app.route("/api/listings/<listing_id>", methods=["DELETE"])
@login_required
def delete_listing(listing_id):

    product = get_listing(listing_id)

    if not product:
        return json_error("Product not found.", 404)

    if str(product.get("User_id")) != str(get_user_id()):
        return json_error("You cannot delete this product.", 403)

    result, status, error = supabase_request(
        "DELETE",
        '"Listing"',
        params={"id": f"eq.{listing_id}"}
    )

    if error:
        return json_error(error, status)

    return jsonify({
        "success": True,
        "message": "Product deleted."
    })


# ==========================================
# SOLD / UNSOLD
# ==========================================

@app.route("/api/listings/<listing_id>/status", methods=["PATCH"])
@login_required
def update_listing_status(listing_id):

    product = get_listing(listing_id)

    if not product:
        return json_error("Product not found.", 404)

    if str(product.get("User_id")) != str(get_user_id()):
        return json_error("Only the owner can change status.", 403)

    data = request.get_json(silent=True) or {}
    new_status = data.get("status")

    if new_status not in ["Sold", "Unsold"]:
        return json_error("Status must be Sold or Unsold.")

    result, status, error = supabase_request(
        "PATCH",
        '"Listing"',
        params={
            "id": f"eq.{listing_id}",
            "select": "*"
        },
        data={"status": new_status},
        extra_headers={"Prefer": "return=representation"}
    )

    if error:
        return json_error(error, status)

    return jsonify({
        "success": True,
        "message": "Status updated.",
        "listing": result
    })


# ==========================================
# PROFILE
# ==========================================

@app.route("/api/profile", methods=["GET"])
@login_required
def get_profile():

    user_id = get_user_id()

    data, status, error = supabase_request(
        "GET",
        "Profiles",
        params={
            "user_id": f"eq.{user_id}",
            "select": "*",
            "limit": "1"
        }
    )

    if error:
        return json_error(error, status)

    profile = data[0] if data else {}

    return jsonify({
        "success": True,
        "profile": profile
    })


@app.route("/api/profile", methods=["POST", "PATCH"])
@login_required
def save_profile():

    user_id = get_user_id()

    name = request.form.get("display_name")
    phone = request.form.get("phone")
    location = request.form.get("location")

    avatar_url = None

    picture = request.files.get("avatar")

    if picture and picture.filename:
        avatar_url, error = storage_upload(
            picture,
            folder="profiles"
        )

        if error:
            return json_error(error)

    profile = {
        "user_id": user_id,
        "display_name": name,
        "phone": phone,
        "location": location
    }

    if avatar_url:
        profile["avatar_url"] = avatar_url

    existing, status, error = supabase_request(
        "GET",
        "Profiles",
        params={
            "user_id": f"eq.{user_id}",
            "select": "user_id"
        }
    )

    if error:
        return json_error(error, status)

    if existing:
        result, status, error = supabase_request(
            "PATCH",
            "Profiles",
            params={
                "user_id": f"eq.{user_id}",
                "select": "*"
            },
            data=profile,
            extra_headers={"Prefer": "return=representation"}
        )
    else:
        result, status, error = supabase_request(
            "POST",
            "Profiles",
            params={"select": "*"},
            data=profile,
            extra_headers={"Prefer": "return=representation"}
        )

    if error:
        return json_error(error, status)

    return jsonify({
        "success": True,
        "message": "Profile saved.",
        "profile": result
    })


# ==========================================
# CART
# ==========================================

@app.route("/api/cart", methods=["GET"])
@login_required
def get_cart():

    data, status, error = supabase_request(
        "GET",
        "Cart",
        params={
            "user_id": f"eq.{get_user_id()}",
            "select": "*"
        }
    )

    if error:
        return json_error(error, status)

    return jsonify({
        "success": True,
        "cart": data or [],
        "items": data or []
    })


@app.route("/api/cart", methods=["POST"])
@login_required
def add_cart():

    data = request.get_json(silent=True) or {}

    product_id = data.get("product_id") or data.get("listing_id")

    if not product_id:
        return json_error("Product ID is required.")

    product = get_listing(product_id)

    if not product:
        return json_error("Product not found.", 404)

    if str(product.get("User_id")) == str(get_user_id()):
        return json_error("You cannot add your own product.")

    result, status, error = supabase_request(
        "POST",
        "Cart",
        params={"select": "*"},
        data={
            "user_id": get_user_id(),
            "product_id": product_id
        },
        extra_headers={"Prefer": "return=representation"}
    )

    if error:
        return json_error(error, status)

    return jsonify({
        "success": True,
        "cart": result
    }), 201


@app.route("/api/cart/<item_id>", methods=["DELETE"])
@login_required
def remove_cart(item_id):

    result, status, error = supabase_request(
        "DELETE",
        "Cart",
        params={
            "id": f"eq.{item_id}",
            "user_id": f"eq.{get_user_id()}"
        }
    )

    if error:
        return json_error(error, status)

    return jsonify({
        "success": True,
        "message": "Cart item removed."
    })


# ==========================================
# CHAT
# ==========================================

@app.route("/api/chat", methods=["GET"])
@login_required
def get_chat():

    listing_id = request.args.get("listing_id")

    params = {
        "select": "*",
        "or": (
            f"(sender_id.eq.{get_user_id()},"
            f"receiver_id.eq.{get_user_id()})"
        ),
        "order": "created_at.asc"
    }

    if listing_id:
        params["listing_id"] = f"eq.{listing_id}"

    data, status, error = supabase_request(
        "GET",
        "Messages",
        params=params
    )

    if error:
        return json_error(error, status)

    return jsonify({
        "success": True,
        "messages": data or []
    })


@app.route("/api/chat", methods=["POST"])
@login_required
def send_chat():

    data = request.get_json(silent=True) or {}

    message = data.get("message", "").strip()
    listing_id = data.get("listing_id")

    if not message:
        return json_error("Message cannot be empty.")

    if not listing_id:
        return json_error("Product ID is required.")

    product = get_listing(listing_id)

    if not product:
        return json_error("Product not found.", 404)

    receiver_id = product.get("User_id")

    if str(receiver_id) == str(get_user_id()):
        return json_error("You cannot message yourself.")

    result, status, error = supabase_request(
        "POST",
        "Messages",
        params={"select": "*"},
        data={
            "sender_id": get_user_id(),
            "receiver_id": receiver_id,
            "listing_id": listing_id,
            "message": message
        },
        extra_headers={"Prefer": "return=representation"}
    )

    if error:
        return json_error(error, status)

    return jsonify({
        "success": True,
        "message": "Message sent.",
        "data": result
    }), 201


@app.route("/api/chat/conversations", methods=["GET"])
@login_required
def conversations():

    user_id = get_user_id()

    params = {
        "select": "*",
        "or": (
            f"(sender_id.eq.{user_id},"
            f"receiver_id.eq.{user_id})"
        ),
        "order": "created_at.desc"
    }

    data, status, error = supabase_request(
        "GET",
        "Messages",
        params=params
    )

    if error:
        return json_error(error, status)

    return jsonify({
        "success": True,
        "conversations": data or []
    })


# ==========================================
# WISHLIST
# ==========================================

@app.route("/api/wishlist", methods=["GET"])
@login_required
def get_wishlist():

    return json_error(
        "Wishlist table and its column structure must be configured first.",
        501
    )


@app.route("/api/wishlist", methods=["POST"])
@login_required
def add_wishlist():

    return json_error(
        "Wishlist table and its column structure must be configured first.",
        501
    )


@app.route("/api/wishlist/<item_id>", methods=["DELETE"])
@login_required
def remove_wishlist(item_id):

    return json_error(
        "Wishlist table and its column structure must be configured first.",
        501
    )


# ==========================================
# ORDERS
# ==========================================

@app.route("/api/orders", methods=["GET", "POST"])
@login_required
def orders():

    return json_error(
        "Orders table and checkout system must be configured first.",
        501
    )


# ==========================================
# REVIEWS
# ==========================================

@app.route("/api/reviews", methods=["GET", "POST"])
def reviews():

    return json_error(
        "Reviews table and its column structure must be configured first.",
        501
    )


# ==========================================
# NOTIFICATIONS
# ==========================================

@app.route("/api/notifications", methods=["GET"])
@login_required
def notifications():

    return jsonify({
        "success": True,
        "notifications": []
    })


# ==========================================
# ERROR HANDLERS
# ==========================================

@app.errorhandler(404)
def not_found(error):

    if request.path.startswith("/api/"):
        return json_error("API endpoint not found.", 404)

    return "Page not found.", 404


@app.errorhandler(413)
def file_too_large(error):

    return json_error("Uploaded file is too large.", 413)


@app.errorhandler(500)
def server_error(error):

    return json_error("Internal server error.", 500)


# ==========================================
# START SERVER
# ==========================================

if __name__ == "__main__":

    port = int(os.environ.get("PORT", 5000))

    app.run(
        host="0.0.0.0",
        port=port,
        debug=False
    )
