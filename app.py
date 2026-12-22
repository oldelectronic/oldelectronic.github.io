import os
import uuid
import json
import requests

from flask import Flask, request, jsonify, session, render_template
from werkzeug.utils import secure_filename


# ---------------- APP CONFIGURATION ----------------

app = Flask(__name__)

app.secret_key = os.environ.get("FLASK_SECRET_KEY")

if not app.secret_key:
    raise RuntimeError("FLASK_SECRET_KEY is missing in environment variables")

app.config["MAX_CONTENT_LENGTH"] = 60 * 1024 * 1024
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = True

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY", "")

BUCKET = "marketplace-images"

IMAGE_EXTENSIONS = {"jpg", "jpeg", "png", "webp", "gif"}
VIDEO_EXTENSIONS = {"mp4", "webm", "mov"}
PDF_EXTENSIONS = {"pdf"}


if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError("Supabase environment variables are missing")


# ---------------- AUTHENTICATION HELPERS ----------------

def auth_headers(token=None):
    bearer = token if token else SUPABASE_KEY

    return {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {bearer}",
        "Content-Type": "application/json"
    }


def user():
    return session.get("user")


def login_required():
    if not user() or not session.get("access_token"):
        return jsonify({
            "error": "Please login again"
        }), 401

    return None


def db_request(method, table, token=None, params=None, data=None, extra=None):

    headers = auth_headers(token)

    if extra:
        headers.update(extra)

    try:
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
        except ValueError:
            result = {}

        return result, response.status_code

    except requests.RequestException as error:
        return {
            "error": "Database connection failed",
            "details": str(error)
        }, 503


def clean_text(value):
    if value is None:
        return ""

    return str(value).strip()


def normalize_urls(value):
    if value is None:
        return []

    if isinstance(value, list):
        return value

    if isinstance(value, str):
        try:
            decoded = json.loads(value)

            if isinstance(decoded, list):
                return decoded

            if decoded:
                return [decoded]

        except (ValueError, TypeError):
            if value.strip():
                return [value.strip()]

    return []


# ---------------- HOME ----------------

@app.route("/")
def home():
    return render_template("index.html")


# ---------------- AUTH ----------------

@app.route("/api/signup", methods=["POST"])
def signup():

    data = request.get_json(silent=True) or {}

    email = clean_text(data.get("email"))
    password = data.get("password")

    if not email or not password:
        return jsonify({
            "error": "Email and password are required"
        }), 400

    try:
        response = requests.post(
            f"{SUPABASE_URL}/auth/v1/signup",
            headers=auth_headers(),
            json={
                "email": email,
                "password": password
            },
            timeout=30
        )

        return jsonify(response.json()), response.status_code

    except requests.RequestException:
        return jsonify({
            "error": "Signup service unavailable"
        }), 503


@app.route("/api/login", methods=["POST"])
def login():

    data = request.get_json(silent=True) or {}

    email = clean_text(data.get("email"))
    password = data.get("password")

    if not email or not password:
        return jsonify({
            "error": "Email and password are required"
        }), 400

    try:
        response = requests.post(
            f"{SUPABASE_URL}/auth/v1/token?grant_type=password",
            headers=auth_headers(),
            json={
                "email": email,
                "password": password
            },
            timeout=30
        )

        result = response.json()

        if response.status_code == 200:

            access_token = result.get("access_token")
            current_user = result.get("user")

            if not access_token or not current_user:
                return jsonify({
                    "error": "Login response is incomplete"
                }), 401

            session.clear()
            session["access_token"] = access_token
            session["user"] = current_user
            session.permanent = True

        return jsonify(result), response.status_code

    except requests.RequestException:
        return jsonify({
            "error": "Login service unavailable"
        }), 503


@app.route("/api/logout", methods=["POST"])
def logout():

    session.clear()

    return jsonify({
        "success": True
    })


@app.route("/api/session")
def get_session():

    return jsonify({
        "logged_in": bool(user() and session.get("access_token")),
        "user": user()
    })


# ---------------- PRODUCTS ----------------

@app.route("/api/listings", methods=["GET"])
def listings():

    params = {
        "select": "*",
        "status": "eq.active",
        "order": "created_at.desc"
    }

    search = clean_text(request.args.get("search"))
    category = clean_text(request.args.get("category"))

    if category:
        params["category"] = f"eq.{category}"

    result, status = db_request(
        "GET",
        "Listing",
        params=params
    )

    if status >= 400:
        return jsonify(result), status

    if not isinstance(result, list):
        return jsonify([])

    if search:
        search_lower = search.lower()

        result = [
            item for item in result
            if search_lower in (
                clean_text(item.get("title")) + " " +
                clean_text(item.get("description"))
            ).lower()
        ]

    return jsonify(result)


@app.route("/api/my-listings", methods=["GET"])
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

    if "." not in filename:
        return None, "Invalid filename"

    ext = filename.rsplit(".", 1)[-1].lower()

    if ext not in allowed:
        return None, "Unsupported file format"

    file.seek(0, os.SEEK_END)
    size = file.tell()
    file.seek(0)

    if size <= 0:
        return None, "Empty file"

    if size > max_size:
        return None, "File size limit exceeded"

    current_user = user()

    if not current_user:
        return None, "Please login again"

    token = session.get("access_token")

    if not token:
        return None, "Please login again"

    uid = current_user["id"]

    path = f"{uid}/{folder}/{uuid.uuid4().hex}.{ext}"

    try:

        response = requests.post(
            f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{path}",
            headers={
                "apikey": SUPABASE_KEY,
                "Authorization": f"Bearer {token}",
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

    except requests.RequestException as error:

        return None, str(error)


# ---------------- IMAGE UPLOAD ----------------

@app.route("/api/upload-images", methods=["POST"])
def upload_images():

    error = login_required()

    if error:
        return error

    files = request.files.getlist("images")

    if not files or len(files) > 5:
        return jsonify({
            "error": "Select 1 to 5 photos"
        }), 400

    urls = []

    for file in files:

        url, upload_error = upload_file(
            file,
            "listings",
            IMAGE_EXTENSIONS,
            5 * 1024 * 1024
        )

        if upload_error:
            return jsonify({
                "error": upload_error
            }), 400

        urls.append(url)

    # Both formats are returned for frontend compatibility.

    return jsonify({
        "images": urls,
        "image_url": urls,
        "url": urls[0] if urls else ""
    })


# ---------------- VIDEO UPLOAD ----------------

@app.route("/api/upload-video", methods=["POST"])
def upload_video():

    error = login_required()

    if error:
        return error

    url, upload_error = upload_file(
        request.files.get("video"),
        "videos",
        VIDEO_EXTENSIONS,
        25 * 1024 * 1024
    )

    if upload_error:
        return jsonify({
            "error": upload_error
        }), 400

    return jsonify({
        "video_url": url,
        "url": url
    })


# ---------------- PDF UPLOAD ----------------

@app.route("/api/upload-pdf", methods=["POST"])
def upload_pdf():

    error = login_required()

    if error:
        return error

    # Accept both singular and plural frontend field names.

    document = (
        request.files.get("document")
        or request.files.get("documents")
    )

    url, upload_error = upload_file(
        document,
        "documents",
        PDF_EXTENSIONS,
        10 * 1024 * 1024
    )

    if upload_error:
        return jsonify({
            "error": upload_error
        }), 400

    return jsonify({
        "document_url": url,
        "url": url
    })


# ---------------- ADD LISTING ----------------

@app.route("/api/add-listing", methods=["POST"])
def add_listing():

    error = login_required()

    if error:
        return error

    data = request.get_json(silent=True) or {}

    title = clean_text(data.get("title"))

    if not title:
        return jsonify({
            "error": "Product title is required"
        }), 400

    # Frontend may send image_url or images.

    image_values = data.get("images")

    if image_values is None:
        image_values = data.get("image_url", [])

    images = normalize_urls(image_values)

    document_values = normalize_urls(
        data.get("document_urls")
    )

    payload = {
        "title": title,
        "description": clean_text(data.get("description")),
        "price": data.get("price", 0),
        "category": data.get("category", "अन्य"),
        "image_url": json.dumps(images),
        "video_url": data.get("video_url"),
        "document_urls": json.dumps(document_values),
        "User_id": user()["id"],
        "phone": clean_text(data.get("phone")),
        "location": clean_text(data.get("location")),
        "condition": clean_text(data.get("condition")),
        "status": "active"
    }

    result, status = db_request(
        "POST",
        "Listing",
        token=session.get("access_token"),
        data=payload,
        extra={
            "Prefer": "return=representation"
        }
    )

    return jsonify(result), status


# ---------------- UPDATE LISTING ----------------

@app.route("/api/update-listing/<listing_id>", methods=["PATCH"])
def update_listing(listing_id):

    error = login_required()

    if error:
        return error

    data = request.get_json(silent=True) or {}

    allowed = [
        "title",
        "description",
        "price",
        "category",
        "video_url",
        "phone",
        "location",
        "condition"
    ]

    payload = {
        key: data[key]
        for key in allowed
        if key in data
    }

    if "image_url" in data:
        payload["image_url"] = json.dumps(
            normalize_urls(data["image_url"])
        )

    if "images" in data:
        payload["image_url"] = json.dumps(
            normalize_urls(data["images"])
        )

    if "document_urls" in data:
        payload["document_urls"] = json.dumps(
            normalize_urls(data["document_urls"])
        )

    if not payload:
        return jsonify({
            "error": "No valid fields to update"
        }), 400

    result, status = db_request(
        "PATCH",
        "Listing",
        token=session.get("access_token"),
        params={
            "id": f"eq.{listing_id}",
            "User_id": f"eq.{user()['id']}"
        },
        data=payload,
        extra={
            "Prefer": "return=representation"
        }
    )

    return jsonify(result), status


# ---------------- MARK SOLD / UPDATE STATUS ----------------

@app.route("/api/update-status/<listing_id>", methods=["PATCH"])
def update_status(listing_id):

    error = login_required()

    if error:
        return error

    data = request.get_json(silent=True) or {}

    status_value = data.get("status")

    if status_value not in ("active", "sold"):
        return jsonify({
            "error": "Invalid status"
        }), 400

    result, status = db_request(
        "PATCH",
        "Listing",
        token=session.get("access_token"),
        params={
            "id": f"eq.{listing_id}",
            "User_id": f"eq.{user()['id']}"
        },
        data={
            "status": status_value
        },
        extra={
            "Prefer": "return=representation"
        }
    )

    return jsonify(result), status


# ---------------- DELETE LISTING ----------------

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
        },
        extra={
            "Prefer": "return=representation"
        }
    )

    if status >= 400:
        return jsonify(result), status

    return jsonify({
        "success": True
    }), 200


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

    data = request.get_json(silent=True) or {}

    if not data.get("listing_id"):
        return jsonify({
            "error": "Listing ID is required"
        }), 400

    result, status = db_request(
        "POST",
        "Cart",
        token=session.get("access_token"),
        data={
            "user_id": user()["id"],
            "listing_id": data.get("listing_id"),
            "quantity": data.get("quantity", 1)
        },
        extra={
            "Prefer": "return=representation"
        }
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

    if status >= 400:
        return jsonify(result), status

    return jsonify({
        "success": True
    })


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

    data = request.get_json(silent=True) or {}

    if not data.get("listing_id"):
        return jsonify({
            "error": "Listing ID is required"
        }), 400

    result, status = db_request(
        "POST",
        "Orders",
        token=session.get("access_token"),
        data={
            "buyer_id": user()["id"],
            "listing_id": data.get("listing_id"),
            "quantity": data.get("quantity", 1),
            "total_price": data.get("total_price"),
            "delivery_address": clean_text(
                data.get("delivery_address")
            ),
            "status": "pending"
        },
        extra={
            "Prefer": "return=representation"
        }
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
        params={
            "select": "*",
            "user_id": f"eq.{user()['id']}"
        }
    )

    return jsonify(result), status


@app.route("/api/wishlist", methods=["POST"])
def add_wishlist():

    error = login_required()

    if error:
        return error

    data = request.get_json(silent=True) or {}

    if not data.get("listing_id"):
        return jsonify({
            "error": "Listing ID is required"
        }), 400

    result, status = db_request(
        "POST",
        "Wishlist",
        token=session.get("access_token"),
        data={
            "user_id": user()["id"],
            "listing_id": data.get("listing_id")
        },
        extra={
            "Prefer": "return=representation"
        }
    )

    return jsonify(result), status


# ---------------- REVIEWS ----------------

@app.route("/api/reviews", methods=["GET"])
def get_reviews():

    listing_id = request.args.get("listing_id")

    if not listing_id:
        return jsonify({
            "error": "Listing ID is required"
        }), 400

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

    data = request.get_json(silent=True) or {}

    rating = data.get("rating")

    if (
        not isinstance(rating, int)
        or isinstance(rating, bool)
        or rating < 1
        or rating > 5
    ):
        return jsonify({
            "error": "Rating must be from 1 to 5"
        }), 400

    if not data.get("listing_id"):
        return jsonify({
            "error": "Listing ID is required"
        }), 400

    result, status = db_request(
        "POST",
        "Reviews",
        token=session.get("access_token"),
        data={
            "user_id": user()["id"],
            "listing_id": data.get("listing_id"),
            "rating": rating,
            "comment": clean_text(data.get("comment"))
        },
        extra={
            "Prefer": "return=representation"
        }
    )

    return jsonify(result), status


# ---------------- ERROR HANDLERS ----------------

@app.errorhandler(413)
def file_too_large(error):

    return jsonify({
        "error": "Uploaded file is too large"
    }), 413


@app.errorhandler(404)
def not_found(error):

    return jsonify({
        "error": "Requested page or API was not found"
    }), 404


@app.errorhandler(500)
def internal_error(error):

    return jsonify({
        "error": "Internal server error"
    }), 500


# ---------------- START APP ----------------

if __name__ == "__main__":
    app.run()
# ==========================================
# OLD ELECTRONIC - PROFILE API
# ==========================================

from flask import request, jsonify, session
import uuid


@app.route("/api/profile", methods=["GET"])
@login_required
def get_my_profile():
    try:
        user = session.get("user") or {}
        user_id = user.get("id")

        if not user_id:
            return jsonify({"error": "User not logged in"}), 401

        result = db_request(
            "GET",
            "Profiles",
            token=session.get("access_token"),
            params={"user_id": f"eq.{user_id}", "select": "*"}
        )

        if isinstance(result, list) and result:
            return jsonify(result[0])

        return jsonify({
            "user_id": user_id,
            "display_name": "",
            "phone": "",
            "location": "",
            "avatar_url": ""
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/profile", methods=["POST", "PATCH"])
@login_required
def save_my_profile():
    try:
        user = session.get("user") or {}
        user_id = user.get("id")

        if not user_id:
            return jsonify({"error": "User not logged in"}), 401

        data = request.get_json(silent=True) or {}

        payload = {
            "user_id": user_id,
            "display_name": str(data.get("display_name", "")).strip(),
            "phone": str(data.get("phone", "")).strip(),
            "location": str(data.get("location", "")).strip(),
            "updated_at": "now()"
        }

        result = db_request(
            "POST",
            "Profiles",
            token=session.get("access_token"),
            params={"on_conflict": "user_id"},
            data=payload,
            extra={"Prefer": "resolution=merge-duplicates,return=representation"}
        )

        return jsonify({
            "success": True,
            "profile": result
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/upload-profile-photo", methods=["POST"])
@login_required
def upload_profile_photo():
    try:
        user = session.get("user") or {}
        user_id = user.get("id")

        if not user_id:
            return jsonify({"error": "User not logged in"}), 401

        photo = request.files.get("photo")

        if not photo or not photo.filename:
            return jsonify({"error": "Please select a photo"}), 400

        allowed = {"jpg", "jpeg", "png", "webp", "gif"}
        extension = photo.filename.rsplit(".", 1)[-1].lower()

        if extension not in allowed:
            return jsonify({"error": "Only image files are allowed"}), 400

        filename = f"{uuid.uuid4()}.{extension}"

        upload_result = upload_file(
            photo,
            "profiles",
            filename
        )

        photo_url = (
            upload_result.get("url")
            or upload_result.get("image_url")
            or upload_result.get("file_url")
        )

        if not photo_url:
            return jsonify({"error": "Photo upload failed"}), 500

        result = db_request(
            "POST",
            "Profiles",
            token=session.get("access_token"),
            params={"on_conflict": "user_id"},
            data={
                "user_id": user_id,
                "avatar_url": photo_url
            },
            extra={"Prefer": "resolution=merge-duplicates,return=representation"}
        )

        return jsonify({
            "success": True,
            "avatar_url": photo_url,
            "profile": result
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/seller/<user_id>", methods=["GET"])
def get_seller_profile(user_id):
    try:
        profile = db_request(
            "GET",
            "Profiles",
            params={
                "user_id": f"eq.{user_id}",
                "select": "*"
            }
        )

        seller_listings = db_request(
            "GET",
            "Listing",
            params={
                "User_id": f"eq.{user_id}",
                "status": "eq.active",
                "select": "*",
                "order": "created_at.desc"
            }
        )

        return jsonify({
            "profile": profile[0] if isinstance(profile, list) and profile else {},
            "listings": seller_listings if isinstance(seller_listings, list) else []
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500
