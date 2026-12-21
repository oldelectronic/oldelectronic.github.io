import os
import json
import uuid
import requests

from flask import Flask, render_template, request, jsonify, session
from supabase import create_client
from werkzeug.utils import secure_filename
from urllib.parse import quote

app = Flask(__name__)

secret = os.environ.get("FLASK_SECRET_KEY")
if not secret:
    raise RuntimeError("FLASK_SECRET_KEY environment variable is required")

app.secret_key = secret

app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SECURE=True,
    SESSION_COOKIE_SAMESITE="Lax",
    MAX_CONTENT_LENGTH=25 * 1024 * 1024
)

SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError("Supabase environment variables are required")

BUCKET_NAME = "marketplace-images"

ALLOWED_EXTENSIONS = {
    "jpg", "jpeg", "png", "webp", "gif"
}


def get_db():
    return create_client(SUPABASE_URL, SUPABASE_KEY)


def get_user_db():
    token = session.get("access_token")

    if not token:
        return None

    db = get_db()
    db.postgrest.auth(token)

    return db


def allowed_file(filename):
    return (
        "." in filename
        and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS
    )


def upload_file_to_storage(file, folder):
    token = session.get("access_token")
    user_id = session.get("user_id")

    if not token or not user_id:
        raise ValueError("Please log in")

    if not file or not file.filename:
        raise ValueError("No file selected")

    if not allowed_file(file.filename):
        raise ValueError("Unsupported image format")

    extension = file.filename.rsplit(".", 1)[1].lower()

    content_types = {
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "png": "image/png",
        "webp": "image/webp",
        "gif": "image/gif"
    }

    filename = secure_filename(str(uuid.uuid4()) + "." + extension)
    storage_path = f"{user_id}/{folder}/{filename}"

    file_data = file.read()

    if len(file_data) > 5 * 1024 * 1024:
        raise ValueError("Each image must be 5 MB or smaller")

    encoded_path = quote(storage_path, safe="/")

    url = (
        f"{SUPABASE_URL}/storage/v1/object/"
        f"{BUCKET_NAME}/{encoded_path}"
    )

    headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {token}",
        "Content-Type": content_types[extension],
        "x-upsert": "false"
    }

    response = requests.post(
        url,
        headers=headers,
        data=file_data,
        timeout=30
    )

    if response.status_code not in (200, 201):
        raise ValueError("Image upload failed")

    public_url = (
        f"{SUPABASE_URL}/storage/v1/object/public/"
        f"{BUCKET_NAME}/{encoded_path}"
    )

    return public_url


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/signup", methods=["POST"])
def signup():
    data = request.get_json() or {}

    try:
        get_db().auth.sign_up({
            "email": data.get("email", ""),
            "password": data.get("password", "")
        })

        return jsonify({
            "message": "Signup request successful"
        })

    except Exception:
        return jsonify({
            "error": "Signup failed. Check your details."
        }), 400


@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json() or {}

    try:
        result = get_db().auth.sign_in_with_password({
            "email": data.get("email", ""),
            "password": data.get("password", "")
        })

        session["access_token"] = result.session.access_token
        session["user_id"] = result.user.id
        session["email"] = result.user.email

        return jsonify({
            "message": "Login successful",
            "email": result.user.email
        })

    except Exception:
        return jsonify({
            "error": "Login failed. Check your email and password."
        }), 401


@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()

    return jsonify({
        "message": "Logged out"
    })


@app.route("/api/listings", methods=["GET"])
def listings():
    try:
        result = get_db().table("Listing").select("*").eq(
            "status", "active"
        ).order("created_at", desc=True).execute()

        return jsonify(result.data)

    except Exception:
        return jsonify({
            "error": "Could not load listings"
        }), 400


@app.route("/api/my-listings", methods=["GET"])
def my_listings():
    db = get_user_db()

    if not db:
        return jsonify({
            "error": "Please log in"
        }), 401

    try:
        result = db.table("Listing").select("*").eq(
            "User_id", session["user_id"]
        ).order("created_at", desc=True).execute()

        return jsonify(result.data)

    except Exception:
        return jsonify({
            "error": "Could not load your listings"
        }), 400


@app.route("/api/upload-images", methods=["POST"])
def upload_images():
    if not session.get("access_token"):
        return jsonify({
            "error": "Please log in"
        }), 401

    files = request.files.getlist("images")

    if not files or len(files) > 5:
        return jsonify({
            "error": "Select between 1 and 5 images"
        }), 400

    uploaded_urls = []

    try:
        for file in files:
            image_url = upload_file_to_storage(
                file,
                "listings"
            )

            uploaded_urls.append(image_url)

        return jsonify({
            "message": "Images uploaded",
            "image_urls": uploaded_urls
        })

    except Exception as error:
        return jsonify({
            "error": str(error)
        }), 400


@app.route("/api/add-listing", methods=["POST"])
def add_listing():
    db = get_user_db()

    if not db:
        return jsonify({
            "error": "Please log in"
        }), 401

    data = request.get_json() or {}

    required = ["title", "price", "category"]

    if any(not data.get(field) for field in required):
        return jsonify({
            "error": "Title, price and category are required"
        }), 400

    image_urls = data.get("image_urls", [])

    if not isinstance(image_urls, list) or len(image_urls) > 5:
        return jsonify({
            "error": "Maximum 5 images are allowed"
        }), 400

    try:
        listing = {
            "title": data["title"],
            "description": data.get("description", ""),
            "price": data["price"],
            "category": data["category"],
            "condition": data.get("condition", ""),
            "location": data.get("location", ""),
            "phone": data.get("phone", ""),
            "status": "active",
            "User_id": session["user_id"]
        }

        if image_urls:
            listing["image_url"] = json.dumps(image_urls)

        result = db.table("Listing").insert(
            listing
        ).execute()

        return jsonify({
            "message": "Listing added",
            "data": result.data
        })

    except Exception:
        return jsonify({
            "error": "Could not add listing"
        }), 400


@app.route("/api/update-status/<listing_id>", methods=["POST"])
def update_status(listing_id):
    db = get_user_db()

    if not db:
        return jsonify({
            "error": "Please log in"
        }), 401

    data = request.get_json() or {}
    status = data.get("status")

    if status not in ["active", "sold"]:
        return jsonify({
            "error": "Invalid status"
        }), 400

    try:
        db.table("Listing").update({
            "status": status
        }).eq(
            "id", listing_id
        ).eq(
            "User_id", session["user_id"]
        ).execute()

        return jsonify({
            "message": "Status updated"
        })

    except Exception:
        return jsonify({
            "error": "Could not update status"
        }), 400


@app.route("/api/delete-listing/<listing_id>", methods=["DELETE"])
def delete_listing(listing_id):
    db = get_user_db()

    if not db:
        return jsonify({
            "error": "Please log in"
        }), 401

    try:
        db.table("Listing").delete().eq(
            "id", listing_id
        ).eq(
            "User_id", session["user_id"]
        ).execute()

        return jsonify({
            "message": "Listing deleted"
        })

    except Exception:
        return jsonify({
            "error": "Could not delete listing"
        }), 400


if __name__ == "__main__":
    app.run()
