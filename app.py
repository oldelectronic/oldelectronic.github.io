import os
import uuid
import json
import requests

from flask import Flask, request, jsonify, session, render_template
from werkzeug.utils import secure_filename

app = Flask(__name__)
app.secret_key = os.environ.get("FLASK_SECRET_KEY", "change-this-secret")

app.config["MAX_CONTENT_LENGTH"] = 60 * 1024 * 1024

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY", "")
BUCKET = "marketplace-images"

IMAGE_EXTENSIONS = {"jpg", "jpeg", "png", "webp", "gif"}
VIDEO_EXTENSIONS = {"mp4", "webm", "mov"}
PDF_EXTENSIONS = {"pdf"}


def auth_headers(token=None):
    return {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {token or SUPABASE_KEY}",
        "Content-Type": "application/json"
    }


def user():
    return session.get("user")


def login_required():
    if not user():
        return jsonify({"error": "Please login first"}), 401
    return None


def db_request(method, table, token=None, params=None, data=None, extra=None):
    headers = auth_headers(token)
    if extra:
        headers.update(extra)

    response = requests.request(
        method,
        f"{SUPABASE_URL}/rest/v1/{table}",
        headers=headers,
        params=params,
        json=data,
        timeout=45
    )

    try:
        result = response.json()
    except Exception:
        result = {}

    return result, response.status_code


@app.route("/")
def home():
    return render_template("index.html")


# ---------------- AUTH ----------------

@app.route("/api/signup", methods=["POST"])
def signup():
    data = request.json or {}

    response = requests.post(
        f"{SUPABASE_URL}/auth/v1/signup",
        headers=auth_headers(),
        json={
            "email": data.get("email"),
            "password": data.get("password")
        },
        timeout=30
    )

    return jsonify(response.json()), response.status_code


@app.route("/api/login", methods=["POST"])
def login():
    data = request.json or {}

    response = requests.post(
        f"{SUPABASE_URL}/auth/v1/token?grant_type=password",
        headers=auth_headers(),
        json={
            "email": data.get("email"),
            "password": data.get("password")
        },
        timeout=30
    )

    result = response.json()

    if response.status_code == 200:
        session["access_token"] = result.get("access_token")
        session["user"] = result.get("user")

    return jsonify(result), response.status_code


@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"success": True})


@app.route("/api/session")
def get_session():
    return jsonify({
        "logged_in": bool(user()),
        "user": user()
    })


# ---------------- PRODUCTS ----------------

@app.route("/api/listings")
def listings():
    params = {
        "select": "*",
        "status": "eq.active",
        "order": "created_at.desc"
    }

    search = request.args.get("search", "").strip()
    category = request.args.get("category", "").strip()

    if category:
        params["category"] = f"eq.{category}"

    result, status = db_request(
        "GET", "Listing", params=params
    )

    if status >= 400:
        return jsonify(result), status

    if search:
        search_lower = search.lower()
        result = [
            item for item in result
            if search_lower in (
                str(item.get("title", "")) + " " +
                str(item.get("description", ""))
            ).lower()
        ]

    return jsonify(result)


@app.route("/api/my-listings")
def my_listings():
    error = login_required()
    if error:
        return error

    result, status = db_request(
        "GET",
        "Listing",
        token=session.get("access_token"),
        params={
            "select": "*",
            "User_id": f"eq.{user()['id']}",
            "order": "created_at.desc"
        }
    )

    return jsonify(result), status


# ---------------- FILE UPLOAD ----------------

def upload_file(file, folder, allowed, max_size):
    if not file or not file.filename:
        return None, "File missing"

    filename = secure_filename(file.filename)
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    if ext not in allowed:
        return None, "Unsupported file format"

    file.seek(0, os.SEEK_END)
    size = file.tell()
    file.seek(0)

    if size > max_size:
        return None, "File size limit exceeded"

    uid = user()["id"]
    path = f"{uid}/{folder}/{uuid.uuid4().hex}.{ext}"

    response = requests.post(
        f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{path}",
        headers={
            "apikey": SUPABASE_KEY,
            "Authorization": f"Bearer {session.get('access_token')}",
            "Content-Type": file.mimetype or "application/octet-stream",
            "x-upsert": "false"
        },
        data=file.read(),
        timeout=120
    )

    if response.status_code not in (200, 201):
        return None, response.text

    public_url = (
        f"{SUPABASE_URL}/storage/v1/object/public/{BUCKET}/{path}"
    )

    return public_url, None


@app.route("/api/upload-images", methods=["POST"])
def upload_images():
    error = login_required()
    if error:
        return error

    files = request.files.getlist("images")

    if not files or len(files) > 5:
        return jsonify({"error": "Select 1 to 5 photos"}), 400

    urls = []

    for file in files:
        url, error = upload_file(
            file, "listings", IMAGE_EXTENSIONS, 5 * 1024 * 1024
        )

        if error:
            return jsonify({"error": error}), 400

        urls.append(url)

    return jsonify({"images": urls})


@app.route("/api/upload-video", methods=["POST"])
def upload_video():
    error = login_required()
    if error:
        return error

    url, error = upload_file(
        request.files.get("video"),
        "videos",
        VIDEO_EXTENSIONS,
        25 * 1024 * 1024
    )

    if error:
        return jsonify({"error": error}), 400

    return jsonify({"video_url": url})


@app.route("/api/upload-pdf", methods=["POST"])
def upload_pdf():
    error = login_required()
    if error:
        return error

    url, error = upload_file(
        request.files.get("document"),
        "documents",
        PDF_EXTENSIONS,
        10 * 1024 * 1024
    )

    if error:
        return jsonify({"error": error}), 400

    return jsonify({"document_url": url})


# ---------------- ADD / EDIT PRODUCT ----------------

@app.route("/api/add-listing", methods=["POST"])
def add_listing():
    error = login_required()
    if error:
        return error

    data = request.json or {}

    payload = {
        "title": data.get("title", ""),
        "description": data.get("description", ""),
        "price": data.get("price", 0),
        "category": data.get("category", "अन्य"),
        "image_url": json.dumps(data.get("images", [])),
        "video_url": data.get("video_url"),
        "document_urls": data.get("document_urls"),
        "User_id": user()["id"],
        "phone": data.get("phone", ""),
        "location": data.get("location", ""),
        "condition": data.get("condition", ""),
        "status": "active"
    }

    result, status = db_request(
        "POST",
        "Listing",
        token=session.get("access_token"),
        data=payload,
        extra={"Prefer": "return=representation"}
    )

    return jsonify(result), status


@app.route("/api/update-listing/<listing_id>", methods=["PATCH"])
def update_listing(listing_id):
    error = login_required()
    if error:
        return error

    data = request.json or {}

    allowed = [
        "title", "description", "price", "category",
        "image_url", "video_url", "document_urls",
        "phone", "location", "condition"
    ]

    payload = {key: data[key] for key in allowed if key in data}

    result, status = db_request(
        "PATCH",
        "Listing",
        token=session.get("access_token"),
        params={
            "id": f"eq.{listing_id}",
            "User_id": f"eq.{user()['id']}"
        },
        data=payload,
        extra={"Prefer": "return=representation"}
    )

    return jsonify(result), status


@app.route("/api/update-status/<listing_id>", methods=["PATCH"])
def update_status(listing_id):
    error = login_required()
    if error:
        return error

    status_value = (request.json or {}).get("status")

    if status_value not in ("active", "sold"):
        return jsonify({"error": "Invalid status"}), 400

    result, status = db_request(
        "PATCH",
        "Listing",
        token=session.get("access_token"),
        params={
            "id": f"eq.{listing_id}",
            "User_id": f"eq.{user()['id']}"
        },
        data={"status": status_value}
    )

    return jsonify(result), status


@app.route("/api/delete-listing/<listing_id>", methods=["DELETE"])
def delete_listing(listing_id):
    error = login_required()
    if error:
        return error

    result, status = db_request(
        "DELETE",
        "Listing",
        token=session.get("access_token"),
        params={
            "id": f"eq.{listing_id}",
            "User_id": f"eq.{user()['id']}"
        }
    )

    return jsonify({"success": status in (200, 204)}), status


# ---------------- CART ----------------

@app.route("/api/cart", methods=["GET"])
def get_cart():
    error = login_required()
    if error:
        return error

    result, status = db_request(
        "GET",
        "Cart",
        token=session.get("access_token"),
        params={
            "select": "*",
            "user_id": f"eq.{user()['id']}"
        }
    )

    return jsonify(result), status


@app.route("/api/cart", methods=["POST"])
def add_cart():
    error = login_required()
    if error:
        return error

    data = request.json or {}

    result, status = db_request(
        "POST",
        "Cart",
        token=session.get("access_token"),
        data={
            "user_id": user()["id"],
            "listing_id": data.get("listing_id"),
            "quantity": data.get("quantity", 1)
        },
        extra={"Prefer": "return=representation"}
    )

    return jsonify(result), status


@app.route("/api/cart/<item_id>", methods=["DELETE"])
def remove_cart(item_id):
    error = login_required()
    if error:
        return error

    result, status = db_request(
        "DELETE",
        "Cart",
        token=session.get("access_token"),
        params={
            "id": f"eq.{item_id}",
            "user_id": f"eq.{user()['id']}"
        }
    )

    return jsonify({"success": status in (200, 204)}), status


# ---------------- ORDERS ----------------

@app.route("/api/orders", methods=["GET"])
def get_orders():
    error = login_required()
    if error:
        return error

    result, status = db_request(
        "GET",
        "Orders",
        token=session.get("access_token"),
        params={
            "select": "*",
            "buyer_id": f"eq.{user()['id']}",
            "order": "created_at.desc"
        }
    )

    return jsonify(result), status


@app.route("/api/orders", methods=["POST"])
def create_order():
    error = login_required()
    if error:
        return error

    data = request.json or {}

    result, status = db_request(
        "POST",
        "Orders",
        token=session.get("access_token"),
        data={
            "buyer_id": user()["id"],
            "listing_id": data.get("listing_id"),
            "quantity": data.get("quantity", 1),
            "total_price": data.get("total_price"),
            "delivery_address": data.get("delivery_address", ""),
            "status": "pending"
        },
        extra={"Prefer": "return=representation"}
    )

    return jsonify(result), status


# ---------------- WISHLIST ----------------

@app.route("/api/wishlist", methods=["GET"])
def get_wishlist():
    error = login_required()
    if error:
        return error

    result, status = db_request(
        "GET",
        "Wishlist",
        token=session.get("access_token"),
        params={"select": "*", "user_id": f"eq.{user()['id']}"}
    )

    return jsonify(result), status


@app.route("/api/wishlist", methods=["POST"])
def add_wishlist():
    error = login_required()
    if error:
        return error

    data = request.json or {}

    result, status = db_request(
        "POST",
        "Wishlist",
        token=session.get("access_token"),
        data={
            "user_id": user()["id"],
            "listing_id": data.get("listing_id")
        },
        extra={"Prefer": "return=representation"}
    )

    return jsonify(result), status


# ---------------- REVIEWS ----------------

@app.route("/api/reviews", methods=["GET"])
def get_reviews():
    listing_id = request.args.get("listing_id")

    result, status = db_request(
        "GET",
        "Reviews",
        params={
            "select": "*",
            "listing_id": f"eq.{listing_id}",
            "order": "created_at.desc"
        }
    )

    return jsonify(result), status


@app.route("/api/reviews", methods=["POST"])
def add_review():
    error = login_required()
    if error:
        return error

    data = request.json or {}
    rating = data.get("rating")

    if not isinstance(rating, int) or rating < 1 or rating > 5:
        return jsonify({"error": "Rating must be from 1 to 5"}), 400

    result, status = db_request(
        "POST",
        "Reviews",
        token=session.get("access_token"),
        data={
            "user_id": user()["id"],
            "listing_id": data.get("listing_id"),
            "rating": rating,
            "comment": data.get("comment", "")
        },
        extra={"Prefer": "return=representation"}
    )

    return jsonify(result), status


@app.errorhandler(413)
def file_too_large(error):
    return jsonify({"error": "Uploaded file is too large"}), 413


if __name__ == "__main__":
    app.run()
