import os
import uuid
import json
import requests
from flask import Flask, request, jsonify, session, render_template
from werkzeug.utils import secure_filename

app = Flask(__name__)

app.secret_key = os.environ.get("FLASK_SECRET_KEY", "change-this-secret")

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY", "")
BUCKET = "marketplace-images"

MAX_CONTENT_LENGTH = 55 * 1024 * 1024
app.config["MAX_CONTENT_LENGTH"] = MAX_CONTENT_LENGTH

IMAGE_EXTENSIONS = {"jpg", "jpeg", "png", "webp", "gif"}
VIDEO_EXTENSIONS = {"mp4", "webm", "mov"}

def headers(token=None):
    token = token or SUPABASE_KEY
    return {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json"
    }

def current_user():
    return session.get("user")

def storage_upload(file, folder):
    user = current_user()
    if not user:
        return None, "Please login first"

    filename = secure_filename(file.filename or "")
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    if not ext:
        return None, "Invalid file"

    unique_name = f"{uuid.uuid4().hex}.{ext}"
    path = f"{user['id']}/{folder}/{unique_name}"

    token = session.get("access_token")
    url = f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{path}"

    upload_headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {token}",
        "Content-Type": file.mimetype or "application/octet-stream",
        "x-upsert": "false"
    }

    response = requests.post(
        url,
        headers=upload_headers,
        data=file.read(),
        timeout=120
    )

    if response.status_code not in (200, 201):
        return None, response.text

    public_url = f"{SUPABASE_URL}/storage/v1/object/public/{BUCKET}/{path}"
    return public_url, None


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/signup", methods=["POST"])
def signup():
    data = request.json or {}

    response = requests.post(
        f"{SUPABASE_URL}/auth/v1/signup",
        headers=headers(),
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
        headers=headers(),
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
    user = current_user()
    return jsonify({
        "logged_in": bool(user),
        "user": user
    })


@app.route("/api/listings")
def listings():
    url = f'{SUPABASE_URL}/rest/v1/Listing'
    params = {
        "select": "*",
        "status": "eq.active",
        "order": "created_at.desc"
    }

    response = requests.get(
        url,
        headers=headers(),
        params=params,
        timeout=30
    )

    return jsonify(response.json()), response.status_code


@app.route("/api/my-listings")
def my_listings():
    user = current_user()
    if not user:
        return jsonify({"error": "Please login"}), 401

    response = requests.get(
        f'{SUPABASE_URL}/rest/v1/Listing',
        headers=headers(session.get("access_token")),
        params={
            "select": "*",
            "User_id": f"eq.{user['id']}",
            "order": "created_at.desc"
        },
        timeout=30
    )

    return jsonify(response.json()), response.status_code


@app.route("/api/upload-images", methods=["POST"])
def upload_images():
    if not current_user():
        return jsonify({"error": "Please login"}), 401

    files = request.files.getlist("images")

    if not files or len(files) > 5:
        return jsonify({"error": "Select 1 to 5 photos"}), 400

    uploaded = []

    for file in files:
        if not file.filename:
            continue

        ext = file.filename.rsplit(".", 1)[-1].lower()

        if ext not in IMAGE_EXTENSIONS:
            return jsonify({"error": "Unsupported photo format"}), 400

        file.seek(0, os.SEEK_END)
        size = file.tell()
        file.seek(0)

        if size > 5 * 1024 * 1024:
            return jsonify({"error": "Each photo must be under 5 MB"}), 400

        image_url, error = storage_upload(file, "listings")

        if error:
            return jsonify({"error": error}), 400

        uploaded.append(image_url)

    return jsonify({"images": uploaded})


@app.route("/api/upload-video", methods=["POST"])
def upload_video():
    if not current_user():
        return jsonify({"error": "Please login"}), 401

    file = request.files.get("video")

    if not file or not file.filename:
        return jsonify({"error": "Select a video"}), 400

    ext = file.filename.rsplit(".", 1)[-1].lower()

    if ext not in VIDEO_EXTENSIONS:
        return jsonify({"error": "Only MP4, WebM and MOV videos are allowed"}), 400

    file.seek(0, os.SEEK_END)
    size = file.tell()
    file.seek(0)

    if size > 25 * 1024 * 1024:
        return jsonify({"error": "Video must be under 25 MB"}), 400

    video_url, error = storage_upload(file, "videos")

    if error:
        return jsonify({"error": error}), 400

    return jsonify({"video_url": video_url})


@app.route("/api/add-listing", methods=["POST"])
def add_listing():
    user = current_user()

    if not user:
        return jsonify({"error": "Please login"}), 401

    data = request.json or {}

    images = data.get("images", [])

    if not isinstance(images, list):
        images = []

    payload = {
        "title": data.get("title", ""),
        "description": data.get("description", ""),
        "price": data.get("price", 0),
        "category": data.get("category", ""),
        "image_url": json.dumps(images),
        "video_url": data.get("video_url"),
        "User_id": user["id"],
        "phone": data.get("phone", ""),
        "location": data.get("location", ""),
        "condition": data.get("condition", ""),
        "status": "active"
    }

    response = requests.post(
        f'{SUPABASE_URL}/rest/v1/Listing',
        headers={
            **headers(session.get("access_token")),
            "Prefer": "return=representation"
        },
        json=payload,
        timeout=30
    )

    return jsonify(response.json()), response.status_code


@app.route("/api/update-listing/<listing_id>", methods=["PATCH"])
def update_listing(listing_id):
    user = current_user()

    if not user:
        return jsonify({"error": "Please login"}), 401

    data = request.json or {}

    allowed = [
        "title", "description", "price", "category",
        "image_url", "video_url", "phone", "location", "condition"
    ]

    payload = {key: data[key] for key in allowed if key in data}

    response = requests.patch(
        f'{SUPABASE_URL}/rest/v1/Listing',
        headers={
            **headers(session.get("access_token")),
            "Prefer": "return=representation"
        },
        params={
            "id": f"eq.{listing_id}",
            "User_id": f"eq.{user['id']}"
        },
        json=payload,
        timeout=30
    )

    return jsonify(response.json()), response.status_code


@app.route("/api/update-status/<listing_id>", methods=["PATCH"])
def update_status(listing_id):
    user = current_user()

    if not user:
        return jsonify({"error": "Please login"}), 401

    data = request.json or {}
    status = data.get("status")

    if status not in ("active", "sold"):
        return jsonify({"error": "Invalid status"}), 400

    response = requests.patch(
        f'{SUPABASE_URL}/rest/v1/Listing',
        headers={
            **headers(session.get("access_token")),
            "Prefer": "return=representation"
        },
        params={
            "id": f"eq.{listing_id}",
            "User_id": f"eq.{user['id']}"
        },
        json={"status": status},
        timeout=30
    )

    return jsonify(response.json()), response.status_code


@app.route("/api/delete-listing/<listing_id>", methods=["DELETE"])
def delete_listing(listing_id):
    user = current_user()

    if not user:
        return jsonify({"error": "Please login"}), 401

    response = requests.delete(
        f'{SUPABASE_URL}/rest/v1/Listing',
        headers=headers(session.get("access_token")),
        params={
            "id": f"eq.{listing_id}",
            "User_id": f"eq.{user['id']}"
        },
        timeout=30
    )

    return jsonify({"success": response.status_code in (200, 204)}), response.status_code


@app.errorhandler(413)
def too_large(error):
    return jsonify({"error": "Upload is too large"}), 413


if __name__ == "__main__":
    app.run()
