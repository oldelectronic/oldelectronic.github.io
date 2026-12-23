import os
import json
import uuid
import mimetypes
from functools import wraps

from flask import (
    Flask, request, jsonify, session,
    render_template, redirect, url_for
)
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename
from supabase import create_client, Client


# --------------------------------------------------
# APP CONFIGURATION
# --------------------------------------------------

app = Flask(__name__)

app.secret_key = os.environ.get("FLASK_SECRET_KEY", "change-this-secret")

app.config["MAX_CONTENT_LENGTH"] = 100 * 1024 * 1024

SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError("SUPABASE_URL and SUPABASE_KEY are required.")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

BUCKET = "marketplace-images"

ALLOWED_IMAGES = {"jpg", "jpeg", "png", "webp", "gif"}
ALLOWED_VIDEOS = {"mp4", "webm", "mov"}

# Fix: the "Product Documents" file picker in the frontend
# (index.html) has accept=".pdf,.doc,.docx", so users can choose Word
# files there. The backend only allowed "pdf", so a .doc/.docx upload
# would always fail with "File type is not allowed." even though the
# browser let the user pick it. Added "doc" and "docx" so the two
# sides agree.
ALLOWED_DOCUMENTS = {"pdf", "doc", "docx"}


# --------------------------------------------------
# GENERAL HELPERS
# --------------------------------------------------

def response_error(message, status=400):
    return jsonify({"success": False, "error": str(message)}), status


def current_user():
    return session.get("user")


def get_user_id():
    user = current_user()
    return user.get("id") if user else None


def login_required_api(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        if not get_user_id():
            return response_error("Please log in first.", 401)
        return function(*args, **kwargs)
    return wrapper


def get_extension(filename):
    return filename.rsplit(".", 1)[-1].lower() if "." in filename else ""


def upload_file(file, folder, allowed, max_size=50 * 1024 * 1024):
    if not file or not file.filename:
        return None, "No file selected."

    filename = secure_filename(file.filename)
    extension = get_extension(filename)

    if extension not in allowed:
        return None, "File type is not allowed."

    content = file.read(max_size + 1)

    if len(content) > max_size:
        return None, "File is too large."

    if not content:
        return None, "Empty file."

    user_id = get_user_id()
    if not user_id:
        return None, "Please log in first."

    path = f"{user_id}/{folder}/{uuid.uuid4().hex}.{extension}"

    try:
        content_type = file.mimetype or mimetypes.guess_type(filename)[0]
        result = supabase.storage.from_(BUCKET).upload(
            path,
            content,
            {"content-type": content_type or "application/octet-stream"}
        )

        public_url = supabase.storage.from_(BUCKET).get_public_url(path)
        return public_url, None

    except Exception as error:
        return None, str(error)


def parse_images(value):
    if not value:
        return []

    if isinstance(value, list):
        return value

    try:
        result = json.loads(value)
        return result if isinstance(result, list) else [result]
    except Exception:
        return [value]


def format_listing(item):
    item = dict(item)

    images = parse_images(item.get("image_url"))

    item["images"] = images
    item["image_url"] = images[0] if images else None

    return item


def get_listing(listing_id):
    result = (
        supabase.table("Listing")
        .select("*")
        .eq("id", listing_id)
        .maybe_single()
        .execute()
    )
    return result.data


# --------------------------------------------------
# MAIN PAGE
# --------------------------------------------------

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/health")
def health():
    return jsonify({"success": True, "status": "running"})


# --------------------------------------------------
# SESSION
# --------------------------------------------------

@app.route("/api/session", methods=["GET"])
def api_session():
    user = current_user()

    return jsonify({
        "logged_in": bool(user),
        "user": user
    })


# --------------------------------------------------
# SIGNUP
# --------------------------------------------------

@app.route("/api/signup", methods=["POST"])
def signup():
    data = request.get_json(silent=True) or {}

    name = (data.get("name") or data.get("display_name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not name or not email or not password:
        return response_error("Please complete all fields.")

    if len(password) < 6:
        return response_error("Password must contain at least 6 characters.")

    try:
        result = supabase.auth.sign_up({
            "email": email,
            "password": password,
            "options": {
                "data": {
                    "name": name,
                    "display_name": name
                }
            }
        })

        user = result.user

        if not user:
            return response_error("Signup could not be completed.")

        if result.session:
            session["user"] = {
                "id": user.id,
                "email": user.email,
                "name": name
            }
            session["access_token"] = result.session.access_token
            session["refresh_token"] = result.session.refresh_token

        return jsonify({
            "success": True,
            "message": "Account created successfully.",
            "user": session.get("user")
        })

    except Exception as error:
        return response_error(error)


# --------------------------------------------------
# LOGIN
# --------------------------------------------------

@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}

    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not email or not password:
        return response_error("Email and password are required.")

    try:
        result = supabase.auth.sign_in_with_password({
            "email": email,
            "password": password
        })

        user = result.user

        if not user:
            return response_error("Login failed.", 401)

        metadata = user.user_metadata or {}

        session["user"] = {
            "id": user.id,
            "email": user.email,
            "name": metadata.get("display_name") or metadata.get("name") or ""
        }

        session["access_token"] = result.session.access_token
        session["refresh_token"] = result.session.refresh_token

        return jsonify({
            "success": True,
            "message": "Login successful.",
            "user": session["user"]
        })

    except Exception as error:
        return response_error(error, 401)


# --------------------------------------------------
# LOGOUT
# --------------------------------------------------

@app.route("/api/logout", methods=["POST"])
def logout():
    try:
        access_token = session.get("access_token")

        if access_token:
            supabase.auth.sign_out()

    except Exception:
        pass

    session.clear()

    return jsonify({"success": True, "message": "Logged out."})


# --------------------------------------------------
# LISTINGS: GET ALL
# --------------------------------------------------

@app.route("/api/listings", methods=["GET"])
def listings():
    try:
        result = (
            supabase.table("Listing")
            .select("*")
            .order("created_at", desc=True)
            .execute()
        )

        items = [format_listing(item) for item in (result.data or [])]

        return jsonify({"success": True, "listings": items})

    except Exception as error:
        return response_error(error, 500)


# --------------------------------------------------
# LISTINGS: CREATE
# --------------------------------------------------

@app.route("/api/listings", methods=["POST"])
@login_required_api
def add_listing():
    try:
        data = request.form

        title = (data.get("title") or "").strip()
        description = (data.get("description") or "").strip()
        price = data.get("price")
        category = data.get("category")
        condition = data.get("condition")
        location = data.get("location")
        phone = data.get("phone")

        if not title or not price or not category:
            return response_error("Title, price and category are required.")

        try:
            price = float(price)
            if price < 0:
                return response_error("Invalid price.")
        except ValueError:
            return response_error("Please enter a valid price.")

        images = []

        for file in request.files.getlist("images"):
            if file and file.filename:
                image_url, error = upload_file(
                    file, "images", ALLOWED_IMAGES
                )

                if error:
                    return response_error(error)

                images.append(image_url)

        video_url = None
        video = request.files.get("video")

        if video and video.filename:
            video_url, error = upload_file(
                video, "videos", ALLOWED_VIDEOS
            )

            if error:
                return response_error(error)

        documents = []

        for file in request.files.getlist("documents"):
            if file and file.filename:
                document_url, error = upload_file(
                    file, "documents", ALLOWED_DOCUMENTS
                )

                if error:
                    return response_error(error)

                documents.append(document_url)

        record = {
            "title": title,
            "description": description,
            "price": price,
            "category": category,
            "condition": condition,
            "location": location,
            "phone": phone,
            "image_url": json.dumps(images),
            "video_url": video_url,
            "document_urls": json.dumps(documents),
            "User_id": get_user_id(),
            "status": "active"
        }

        result = (
            supabase.table("Listing")
            .insert(record)
            .execute()
        )

        created = result.data[0] if result.data else {}

        return jsonify({
            "success": True,
            "message": "Listing published successfully.",
            "listing": format_listing(created) if created else {}
        })

    except Exception as error:
        return response_error(error, 500)


# --------------------------------------------------
# MY LISTINGS
# --------------------------------------------------

@app.route("/api/my-listings", methods=["GET"])
@login_required_api
def my_listings():
    try:
        result = (
            supabase.table("Listing")
            .select("*")
            .eq("User_id", get_user_id())
            .order("created_at", desc=True)
            .execute()
        )

        items = [format_listing(item) for item in (result.data or [])]

        return jsonify({"success": True, "listings": items})

    except Exception as error:
        return response_error(error, 500)


# --------------------------------------------------
# DELETE LISTING
# --------------------------------------------------

@app.route("/api/listings/<listing_id>", methods=["DELETE"])
@login_required_api
def delete_listing(listing_id):
    try:
        result = (
            supabase.table("Listing")
            .delete()
            .eq("id", listing_id)
            .eq("User_id", get_user_id())
            .execute()
        )

        # Fix: previously this always answered "Listing deleted." even
        # when nothing matched (wrong id, or a listing that belongs to
        # someone else) - the .eq("User_id", ...) silently deletes 0
        # rows in that case instead of raising an error, so the old
        # code was reporting success for a delete that didn't happen.
        if not result.data:
            return response_error(
                "Listing not found, or you don't have permission to delete it.",
                404
            )

        return jsonify({
            "success": True,
            "message": "Listing deleted."
        })

    except Exception as error:
        return response_error(error, 500)


# --------------------------------------------------
# PROFILE: GET
# --------------------------------------------------

@app.route("/api/profile", methods=["GET"])
@login_required_api
def get_profile():
    try:
        result = (
            supabase.table("Profiles")
            .select("*")
            .eq("user_id", get_user_id())
            .maybe_single()
            .execute()
        )

        return jsonify({
            "success": True,
            "profile": result.data or {}
        })

    except Exception as error:
        return response_error(error, 500)


# --------------------------------------------------
# PROFILE: UPDATE
# --------------------------------------------------

@app.route("/api/profile", methods=["POST"])
@login_required_api
def update_profile():
    try:
        data = request.get_json(silent=True) or {}

        record = {
            "user_id": get_user_id(),
            "display_name": data.get("display_name", ""),
            "phone": data.get("phone", ""),
            "location": data.get("location", "")
        }

        result = (
            supabase.table("Profiles")
            .upsert(record, on_conflict="user_id")
            .execute()
        )

        return jsonify({
            "success": True,
            "message": "Profile saved.",
            "profile": result.data[0] if result.data else record
        })

    except Exception as error:
        return response_error(error, 500)


# --------------------------------------------------
# SELLER PROFILE
# --------------------------------------------------

@app.route("/api/seller/<user_id>", methods=["GET"])
def seller_profile(user_id):
    try:
        result = (
            supabase.table("Profiles")
            .select("user_id,display_name,phone,location,avatar_url")
            .eq("user_id", user_id)
            .maybe_single()
            .execute()
        )

        return jsonify({
            "success": True,
            "profile": result.data or {}
        })

    except Exception as error:
        return response_error(error, 500)


# --------------------------------------------------
# CART
# --------------------------------------------------

@app.route("/api/cart", methods=["GET", "POST", "DELETE"])
@login_required_api
def cart():
    return response_error(
        "Cart database table and its columns have not been configured yet.",
        501
    )


# --------------------------------------------------
# WISHLIST
# --------------------------------------------------

@app.route("/api/wishlist", methods=["GET", "POST", "DELETE"])
@login_required_api
def wishlist():
    return response_error(
        "Wishlist database table and its columns have not been configured yet.",
        501
    )


# --------------------------------------------------
# ORDERS
# --------------------------------------------------

@app.route("/api/orders", methods=["GET", "POST"])
@login_required_api
def orders():
    return response_error(
        "Orders database table and its columns have not been configured yet.",
        501
    )


# --------------------------------------------------
# REVIEWS
# --------------------------------------------------

@app.route("/api/reviews", methods=["GET", "POST"])
def reviews():
    return response_error(
        "Reviews database table has not been configured yet.",
        501
    )


# --------------------------------------------------
# CHAT
# --------------------------------------------------

@app.route("/api/chat", methods=["GET", "POST"])
@login_required_api
def chat():
    return response_error(
        "Chat database table has not been configured yet.",
        501
    )


# --------------------------------------------------
# ERROR HANDLERS
# --------------------------------------------------

@app.errorhandler(404)
def not_found(error):
    return jsonify({"success": False, "error": "Page not found."}), 404


@app.errorhandler(413)
def file_too_large(error):
    return response_error("Uploaded files exceed the allowed size.", 413)


@app.errorhandler(500)
def internal_error(error):
    return response_error("Internal server error.", 500)


# --------------------------------------------------
# START SERVER
# --------------------------------------------------

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))
