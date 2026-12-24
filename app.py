import os
import uuid
from datetime import datetime, timezone
from functools import wraps

from flask import Flask, request, jsonify, session
from flask_cors import CORS
from supabase import create_client, Client

app = Flask(__name__)

app.secret_key = os.environ.get("FLASK_SECRET_KEY", "change-this-secret")

CORS(app, supports_credentials=True)

SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError("SUPABASE_URL and SUPABASE_KEY must be configured")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

BUCKET = "marketplace-images"


def response_error(message, status=400):
    return jsonify({"success": False, "error": str(message)}), status


def current_user():
    return session.get("user")


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not current_user():
            return response_error("Please login first", 401)
        return fn(*args, **kwargs)
    return wrapper


def user_id():
    user = current_user()
    return user.get("id") if user else None


def upload_file(file, folder="listings"):
    if not file or not file.filename:
        return None

    extension = os.path.splitext(file.filename)[1].lower()
    filename = f"{folder}/{uuid.uuid4().hex}{extension}"

    result = supabase.storage.from_(BUCKET).upload(
        filename,
        file.read(),
        {"content-type": file.mimetype or "application/octet-stream"}
    )

    return supabase.storage.from_(BUCKET).get_public_url(filename)


@app.get("/health")
def health():
    return jsonify({"success": True, "status": "Live"})


@app.get("/api/session")
def get_session():
    return jsonify({
        "success": True,
        "user": current_user()
    })


@app.post("/api/signup")
def signup():
    data = request.get_json(silent=True) or {}

    email = data.get("email", "").strip()
    password = data.get("password", "")
    name = data.get("name", "").strip()

    if not email or not password:
        return response_error("Email and password are required")

    try:
        result = supabase.auth.sign_up({
            "email": email,
            "password": password
        })

        auth_user = result.user
        if not auth_user:
            return response_error("Signup could not be completed")

        session["user"] = {
            "id": auth_user.id,
            "email": auth_user.email
        }

        if name:
            supabase.table("Profiles").upsert({
                "user_id": auth_user.id,
                "display_name": name
            }).execute()

        return jsonify({
            "success": True,
            "user": session["user"]
        })

    except Exception as e:
        return response_error(e)


@app.post("/api/login")
def login():
    data = request.get_json(silent=True) or {}

    try:
        result = supabase.auth.sign_in_with_password({
            "email": data.get("email", "").strip(),
            "password": data.get("password", "")
        })

        if not result.user:
            return response_error("Invalid login details", 401)

        session["user"] = {
            "id": result.user.id,
            "email": result.user.email
        }

        return jsonify({
            "success": True,
            "user": session["user"]
        })

    except Exception:
        return response_error("Login failed. Check your details.", 401)


@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify({"success": True})


@app.get("/api/listings")
def get_listings():
    try:
        result = (
            supabase.table("Listing")
            .select("*")
            .order("created_at", desc=True)
            .execute()
        )
        return jsonify({"success": True, "listings": result.data})
    except Exception as e:
        return response_error(e, 500)


@app.post("/api/listings")
@login_required
def create_listing():
    data = request.form

    try:
        title = data.get("title", "").strip()
        if not title:
            return response_error("Product title is required")

        image_urls = []
        for file in request.files.getlist("images"):
            url = upload_file(file)
            if url:
                image_urls.append(url)

        video_url = None
        video = request.files.get("video")
        if video and video.filename:
            video_url = upload_file(video, "videos")

        document_urls = []
        for file in request.files.getlist("documents"):
            url = upload_file(file, "documents")
            if url:
                document_urls.append(url)

        listing = {
            "title": title,
            "description": data.get("description", ""),
            "price": float(data.get("price") or 0),
            "category": data.get("category", "अन्य"),
            "condition": data.get("condition", ""),
            "location": data.get("location", ""),
            "phone": data.get("phone", ""),
            "image_url": image_urls[0] if image_urls else None,
            "video_url": video_url,
            "document_urls": document_urls,
            "User_id": user_id(),
            "status": "available"
        }

        result = supabase.table("Listing").insert(listing).execute()

        return jsonify({
            "success": True,
            "listing": result.data[0] if result.data else None
        })

    except Exception as e:
        return response_error(e, 500)


@app.get("/api/my-listings")
@login_required
def my_listings():
    try:
        result = (
            supabase.table("Listing")
            .select("*")
            .eq("User_id", user_id())
            .order("created_at", desc=True)
            .execute()
        )
        return jsonify({"success": True, "listings": result.data})
    except Exception as e:
        return response_error(e, 500)


@app.delete("/api/listings/<listing_id>")
@login_required
def delete_listing(listing_id):
    try:
        supabase.table("Listing").delete().eq(
            "id", listing_id
        ).eq("User_id", user_id()).execute()

        return jsonify({"success": True})
    except Exception as e:
        return response_error(e, 500)


def update_listing_status(listing_id, status):
    try:
        result = (
            supabase.table("Listing")
            .update({
                "status": status,
                "updated_at": datetime.now(timezone.utc).isoformat()
            })
            .eq("id", listing_id)
            .eq("User_id", user_id())
            .execute()
        )

        if not result.data:
            return response_error("Listing not found or not yours", 404)

        return jsonify({"success": True, "listing": result.data[0]})

    except Exception as e:
        return response_error(e, 500)


@app.post("/api/listings/<listing_id>/sold")
@login_required
def mark_sold(listing_id):
    return update_listing_status(listing_id, "sold")


@app.post("/api/listings/<listing_id>/unsold")
@login_required
def mark_unsold(listing_id):
    return update_listing_status(listing_id, "available")


@app.get("/api/profile")
@login_required
def get_profile():
    try:
        result = (
            supabase.table("Profiles")
            .select("*")
            .eq("user_id", user_id())
            .limit(1)
            .execute()
        )

        profile = result.data[0] if result.data else {}

        return jsonify({
            "success": True,
            "profile": profile
        })

    except Exception as e:
        return response_error(e, 500)


@app.post("/api/profile")
@login_required
def save_profile():
    data = request.get_json(silent=True) or {}

    try:
        profile = {
            "user_id": user_id(),
            "display_name": data.get("display_name", ""),
            "phone": data.get("phone", ""),
            "location": data.get("location", "")
        }

        result = (
            supabase.table("Profiles")
            .upsert(profile, on_conflict="user_id")
            .execute()
        )

        return jsonify({
            "success": True,
            "profile": result.data[0] if result.data else profile
        })

    except Exception as e:
        return response_error(e, 500)


@app.post("/api/profile/photo")
@login_required
def upload_profile_photo():
    try:
        photo = request.files.get("photo")

        if not photo or not photo.filename:
            return response_error("Select a profile photo")

        avatar_url = upload_file(photo, "profiles")

        result = (
            supabase.table("Profiles")
            .upsert({
                "user_id": user_id(),
                "avatar_url": avatar_url
            }, on_conflict="user_id")
            .execute()
        )

        return jsonify({
            "success": True,
            "avatar_url": avatar_url
        })

    except Exception as e:
        return response_error(e, 500)


@app.get("/api/seller/<seller_id>")
def get_seller(seller_id):
    try:
        result = (
            supabase.table("Profiles")
            .select("user_id,display_name,location,avatar_url")
            .eq("user_id", seller_id)
            .limit(1)
            .execute()
        )

        return jsonify({
            "success": True,
            "profile": result.data[0] if result.data else {}
        })

    except Exception as e:
        return response_error(e, 500)


@app.get("/api/cart")
@login_required
def get_cart():
    try:
        result = (
            supabase.table("Cart")
            .select("*")
            .eq("user_id", user_id())
            .execute()
        )
        return jsonify({"success": True, "cart": result.data})
    except Exception as e:
        return response_error(e, 500)


@app.post("/api/cart")
@login_required
def add_cart():
    data = request.get_json(silent=True) or {}

    if not data.get("listing_id"):
        return response_error("Listing ID is required")

    try:
        result = supabase.table("Cart").insert({
            "user_id": user_id(),
            "listing_id": data["listing_id"]
        }).execute()

        return jsonify({
            "success": True,
            "cart": result.data
        })

    except Exception as e:
        return response_error(e, 500)


@app.delete("/api/cart/<item_id>")
@login_required
def remove_cart(item_id):
    try:
        supabase.table("Cart").delete().eq(
            "id", item_id
        ).eq("user_id", user_id()).execute()

        return jsonify({"success": True})
    except Exception as e:
        return response_error(e, 500)


@app.get("/api/wishlist")
@login_required
def get_wishlist():
    return response_error("Wishlist backend table and schema are not configured", 501)


@app.post("/api/wishlist")
@login_required
def add_wishlist():
    return response_error("Wishlist backend table and schema are not configured", 501)


@app.delete("/api/wishlist/<item_id>")
@login_required
def remove_wishlist(item_id):
    return response_error("Wishlist backend table and schema are not configured", 501)


@app.get("/api/orders")
@login_required
def get_orders():
    return response_error("Orders backend table and schema are not configured", 501)


@app.post("/api/orders")
@login_required
def create_order():
    return response_error("Orders backend table and schema are not configured", 501)


@app.get("/api/reviews")
def get_reviews():
    return response_error("Reviews backend table and schema are not configured", 501)


@app.post("/api/reviews")
@login_required
def add_review():
    return response_error("Reviews backend table and schema are not configured", 501)


@app.get("/api/chat")
@login_required
def get_chat():
    listing_id = request.args.get("listing_id")
    peer_id = (
        request.args.get("peer_id")
        or request.args.get("user_id")
        or request.args.get("receiver_id")
    )

    if not listing_id or not peer_id:
        return response_error("Listing and chat user are required")

    try:
        result = (
            supabase.table("Messages")
            .select("*")
            .eq("listing_id", listing_id)
            .execute()
        )

        messages = [
            m for m in result.data
            if (
                m.get("sender_id") == user_id()
                and m.get("receiver_id") == peer_id
            ) or (
                m.get("sender_id") == peer_id
                and m.get("receiver_id") == user_id()
            )
        ]

        messages.sort(key=lambda x: x.get("created_at") or "")

        return jsonify({
            "success": True,
            "messages": messages
        })

    except Exception as e:
        return response_error(e, 500)


@app.post("/api/chat")
@login_required
def send_chat():
    data = request.get_json(silent=True) or {}

    receiver_id = (
        data.get("receiver_id")
        or data.get("user_id")
        or data.get("peer_id")
    )

    message = data.get("message", "").strip()
    listing_id = data.get("listing_id")

    if not receiver_id or not message or not listing_id:
        return response_error("Message, listing and receiver are required")

    if receiver_id == user_id():
        return response_error("You cannot message yourself")

    try:
        result = supabase.table("Messages").insert({
            "sender_id": user_id(),
            "receiver_id": receiver_id,
            "listing_id": listing_id,
            "message": message
        }).execute()

        return jsonify({
            "success": True,
            "message": result.data[0] if result.data else None
        })

    except Exception as e:
        return response_error(e, 500)


@app.get("/api/chat/conversations")
@login_required
def chat_conversations():
    try:
        result = (
            supabase.table("Messages")
            .select("*")
            .or_(
                f"sender_id.eq.{user_id()},receiver_id.eq.{user_id()}"
            )
            .order("created_at", desc=True)
            .execute()
        )

        conversations = {}
        for message in result.data:
            peer = (
                message["receiver_id"]
                if message["sender_id"] == user_id()
                else message["sender_id"]
            )

            key = f'{message["listing_id"]}:{peer}'

            if key not in conversations:
                conversations[key] = {
                    "listing_id": message["listing_id"],
                    "peer_id": peer,
                    "last_message": message["message"],
                    "created_at": message.get("created_at")
                }

        return jsonify({
            "success": True,
            "conversations": list(conversations.values())
        })

    except Exception as e:
        return response_error(e, 500)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))
