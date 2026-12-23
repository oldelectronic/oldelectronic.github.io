import os
import json
import uuid
import mimetypes
from functools import wraps

from flask import Flask, request, jsonify, session, render_template
from werkzeug.utils import secure_filename
from supabase import create_client


# ==================================================
# CONFIGURATION
# ==================================================

app = Flask(__name__)

app.secret_key = os.environ.get("FLASK_SECRET_KEY")

if not app.secret_key:
    raise RuntimeError("FLASK_SECRET_KEY is missing.")

app.config["MAX_CONTENT_LENGTH"] = 100 * 1024 * 1024
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = True

SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError("Supabase environment variables are missing.")

BUCKET = "marketplace-images"

ALLOWED_IMAGES = {"jpg", "jpeg", "png", "webp", "gif"}
ALLOWED_VIDEOS = {"mp4", "webm", "mov"}
ALLOWED_DOCUMENTS = {"pdf", "doc", "docx"}


# ==================================================
# SUPABASE CLIENTS
# ==================================================

def new_supabase_client():
    return create_client(SUPABASE_URL, SUPABASE_KEY)


def db_client():
    access_token = session.get("access_token")
    refresh_token = session.get("refresh_token")

    client = new_supabase_client()

    if access_token and refresh_token:
        client.auth.set_session(access_token, refresh_token)

    return client


def public_client():
    return new_supabase_client()


# ==================================================
# HELPERS
# ==================================================

def response_error(message, status=400):
    return jsonify({
        "success": False,
        "error": str(message)
    }), status


def current_user():
    return session.get("user")


def get_user_id():
    user = current_user()
    return user.get("id") if user else None


def login_required_api(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        if not get_user_id() or not session.get("access_token"):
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
        client = db_client()

        content_type = (
            file.mimetype
            or mimetypes.guess_type(filename)[0]
            or "application/octet-stream"
        )

        client.storage.from_(BUCKET).upload(
            path,
            content,
            {"content-type": content_type}
        )

        public_url = client.storage.from_(BUCKET).get_public_url(path)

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

        if isinstance(result, list):
            return result

        return [result]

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
        db_client()
        .table("Listing")
        .select("*")
        .eq("id", listing_id)
        .maybe_single()
        .execute()
    )

    return result.data


def get_chat_messages(user_id, other_user_id, listing_id=None):

    client = db_client()

    first_query = (
        client.table("Messages")
        .select("*")
        .eq("sender_id", user_id)
        .eq("receiver_id", other_user_id)
    )

    second_query = (
        client.table("Messages")
        .select("*")
        .eq("sender_id", other_user_id)
        .eq("receiver_id", user_id)
    )

    if listing_id is not None:
        first_query = first_query.eq("listing_id", listing_id)
        second_query = second_query.eq("listing_id", listing_id)

    first = first_query.order("created_at", desc=False).limit(100).execute()
    second = second_query.order("created_at", desc=False).limit(100).execute()

    messages = (first.data or []) + (second.data or [])

    messages.sort(key=lambda item: item.get("created_at") or "")

    return messages[-100:]


# ==================================================
# HOME PAGE
# ==================================================

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/health")
def health():
    return jsonify({
        "success": True,
        "status": "running"
    })


# ==================================================
# SESSION
# ==================================================

@app.route("/api/session", methods=["GET"])
def api_session():

    return jsonify({
        "logged_in": bool(current_user()),
        "user": current_user()
    })


# ==================================================
# SIGNUP
# ==================================================

@app.route("/api/signup", methods=["POST"])
def signup():

    data = request.get_json(silent=True) or {}

    name = (
        data.get("name")
        or data.get("display_name")
        or ""
    ).strip()

    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not name or not email or not password:
        return response_error("Please complete all fields.")

    if len(password) < 6:
        return response_error(
            "Password must contain at least 6 characters."
        )

    try:
        client = new_supabase_client()

        result = client.auth.sign_up({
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

        session.clear()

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


# ==================================================
# LOGIN
# ==================================================

@app.route("/api/login", methods=["POST"])
def login():

    data = request.get_json(silent=True) or {}

    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not email or not password:
        return response_error(
            "Email and password are required."
        )

    try:
        client = new_supabase_client()

        result = client.auth.sign_in_with_password({
            "email": email,
            "password": password
        })

        user = result.user

        if not user or not result.session:
            return response_error("Login failed.", 401)

        metadata = user.user_metadata or {}

        session.clear()

        session["user"] = {
            "id": user.id,
            "email": user.email,
            "name": (
                metadata.get("display_name")
                or metadata.get("name")
                or ""
            )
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


# ==================================================
# LOGOUT
# ==================================================

@app.route("/api/logout", methods=["POST"])
def logout():

    session.clear()

    return jsonify({
        "success": True,
        "message": "Logged out."
    })


# ==================================================
# GET ALL LISTINGS
# ==================================================

@app.route("/api/listings", methods=["GET"])
def listings():

    try:
        result = (
            public_client()
            .table("Listing")
            .select("*")
            .order("created_at", desc=True)
            .execute()
        )

        items = [
            format_listing(item)
            for item in (result.data or [])
        ]

        return jsonify({
            "success": True,
            "listings": items
        })

    except Exception as error:
        return response_error(error, 500)


# ==================================================
# CREATE LISTING
# ==================================================

@app.route("/api/listings", methods=["POST"])
@login_required_api
def add_listing():

    try:
        data = request.form

        title = (data.get("title") or "").strip()
        description = (data.get("description") or "").strip()
        price = data.get("price")
        category = data.get("category")

        if not title or not price or not category:
            return response_error(
                "Title, price and category are required."
            )

        try:
            price = float(price)

            if price < 0:
                return response_error("Invalid price.")

        except (ValueError, TypeError):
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
            "condition": data.get("condition"),
            "location": data.get("location"),
            "phone": data.get("phone"),
            "image_url": json.dumps(images),
            "video_url": video_url,
            "document_urls": json.dumps(documents),
            "User_id": get_user_id(),
            "status": "active"
        }

        result = (
            db_client()
            .table("Listing")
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


# ==================================================
# MY LISTINGS
# ==================================================

@app.route("/api/my-listings", methods=["GET"])
@login_required_api
def my_listings():

    try:
        result = (
            db_client()
            .table("Listing")
            .select("*")
            .eq("User_id", get_user_id())
            .order("created_at", desc=True)
            .execute()
        )

        items = [
            format_listing(item)
            for item in (result.data or [])
        ]

        return jsonify({
            "success": True,
            "listings": items
        })

    except Exception as error:
        return response_error(error, 500)


# ==================================================
# DELETE LISTING
# ==================================================

@app.route("/api/listings/<listing_id>", methods=["DELETE"])
@login_required_api
def delete_listing(listing_id):

    try:
        result = (
            db_client()
            .table("Listing")
            .delete()
            .eq("id", listing_id)
            .eq("User_id", get_user_id())
            .execute()
        )

        if not result.data:
            return response_error(
                "Listing not found or permission denied.",
                404
            )

        return jsonify({
            "success": True,
            "message": "Listing deleted."
        })

    except Exception as error:
        return response_error(error, 500)


# ==================================================
# PROFILE GET
# ==================================================

@app.route("/api/profile", methods=["GET"])
@login_required_api
def get_profile():

    try:
        result = (
            db_client()
            .table("Profiles")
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


# ==================================================
# PROFILE UPDATE
# ==================================================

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
            db_client()
            .table("Profiles")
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


# ==================================================
# SELLER PROFILE
# ==================================================

@app.route("/api/seller/<user_id>", methods=["GET"])
def seller_profile(user_id):

    try:
        result = (
            public_client()
            .table("Profiles")
            .select(
                "user_id,display_name,phone,location,avatar_url"
            )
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


# ==================================================
# CART: GET
# ==================================================

@app.route("/api/cart", methods=["GET"])
@login_required_api
def get_cart():

    try:
        result = (
            db_client()
            .table("Cart")
            .select("id,user_id,listing_id,quantity,created_at")
            .eq("user_id", get_user_id())
            .order("created_at", desc=True)
            .execute()
        )

        cart_items = []

        for row in (result.data or []):
            listing = get_listing(row["listing_id"])

            if listing:
                item = format_listing(listing)
                item["cart_id"] = row["id"]
                item["quantity"] = row["quantity"]
                cart_items.append(item)

        return jsonify({
            "success": True,
            "cart": cart_items,
            "items": cart_items
        })

    except Exception as error:
        return response_error(error, 500)


# ==================================================
# CART: ADD ITEM
# ==================================================

@app.route("/api/cart", methods=["POST"])
@login_required_api
def add_to_cart():

    try:
        data = request.get_json(silent=True) or {}
        listing_id = data.get("listing_id")

        try:
            quantity = int(data.get("quantity", 1))
            if quantity < 1:
                return response_error("Invalid quantity.")
        except (ValueError, TypeError):
            return response_error("Invalid quantity.")

        if not listing_id:
            return response_error("Product ID is required.")

        listing = get_listing(listing_id)

        if not listing:
            return response_error("Product not found.", 404)

        if str(listing.get("User_id")) == str(get_user_id()):
            return response_error(
                "You cannot add your own listing to cart."
            )

        client = db_client()

        existing = (
            client.table("Cart")
            .select("*")
            .eq("user_id", get_user_id())
            .eq("listing_id", listing_id)
            .maybe_single()
            .execute()
        )

        if existing.data:
            new_quantity = existing.data["quantity"] + quantity

            client.table("Cart").update({
                "quantity": new_quantity
            }).eq(
                "id", existing.data["id"]
            ).eq(
                "user_id", get_user_id()
            ).execute()

        else:
            client.table("Cart").insert({
                "user_id": get_user_id(),
                "listing_id": listing_id,
                "quantity": quantity
            }).execute()

        return jsonify({
            "success": True,
            "message": "Product added to cart."
        })

    except Exception as error:
        return response_error(error, 500)


# ==================================================
# CART: REMOVE ITEM
# ==================================================

@app.route("/api/cart", methods=["DELETE"])
@login_required_api
def remove_from_cart():

    try:
        data = request.get_json(silent=True) or {}

        listing_id = data.get("listing_id")
        cart_id = data.get("cart_id")

        if not listing_id and not cart_id:
            return response_error("Cart item ID is required.")

        query = (
            db_client()
            .table("Cart")
            .delete()
            .eq("user_id", get_user_id())
        )

        if cart_id:
            query = query.eq("id", cart_id)
        else:
            query = query.eq("listing_id", listing_id)

        query.execute()

        return jsonify({
            "success": True,
            "message": "Product removed from cart."
        })

    except Exception as error:
        return response_error(error, 500)


# ==================================================
# WISHLIST
# ==================================================

@app.route("/api/wishlist", methods=["GET", "POST", "DELETE"])
@login_required_api
def wishlist():

    return response_error(
        "Wishlist database table has not been configured yet.",
        501
    )


# ==================================================
# ORDERS
# ==================================================

@app.route("/api/orders", methods=["GET", "POST"])
@login_required_api
def orders():

    return response_error(
        "Orders database table has not been configured yet.",
        501
    )


# ==================================================
# REVIEWS
# ==================================================

@app.route("/api/reviews", methods=["GET", "POST"])
@login_required_api
def reviews():

    return response_error(
        "Reviews database table has not been configured yet.",
        501
    )


# ==================================================
# CHAT: GET CONVERSATION
# ==================================================

@app.route("/api/chat", methods=["GET"])
@login_required_api
def get_chat():

    try:
        user_id = get_user_id()

        other_user_id = (
            request.args.get("user_id")
            or request.args.get("receiver_id")
        )

        listing_id = request.args.get("listing_id")

        if listing_id:
            listing = get_listing(listing_id)

            if not listing:
                return response_error("Product not found.", 404)

            seller_id = str(listing.get("User_id"))

            if seller_id == str(user_id):
                if not other_user_id:
                    return response_error(
                        "Buyer user ID is required."
                    )
            else:
                if other_user_id and str(other_user_id) != seller_id:
                    return response_error(
                        "Invalid conversation for this product.",
                        403
                    )

                other_user_id = seller_id

        if not other_user_id:
            return response_error(
                "Please provide user_id or listing_id."
            )

        if str(other_user_id) == str(user_id):
            return response_error(
                "You cannot chat with yourself."
            )

        messages = get_chat_messages(
            user_id,
            other_user_id,
            listing_id
        )

        # Mark received messages as read.
        unread_ids = [
            message["id"]
            for message in messages
            if (
                str(message.get("receiver_id")) == str(user_id)
                and not message.get("read_at")
            )
        ]

        if unread_ids:
            (
                db_client()
                .table("Messages")
                .update({"read_at": "now()"})
                .in_("id", unread_ids)
                .eq("receiver_id", user_id)
                .execute()
            )

        return jsonify({
            "success": True,
            "messages": messages,
            "other_user_id": other_user_id
        })

    except Exception as error:
        return response_error(error, 500)


# ==================================================
# CHAT: SEND MESSAGE
# ==================================================

@app.route("/api/chat", methods=["POST"])
@login_required_api
def send_chat_message():

    try:
        data = request.get_json(silent=True) or {}

        sender_id = get_user_id()

        receiver_id = (
            data.get("receiver_id")
            or data.get("user_id")
        )

        listing_id = data.get("listing_id")
        message = (data.get("message") or "").strip()

        if not message:
            return response_error("Message cannot be empty.")

        if len(message) > 5000:
            return response_error(
                "Message is too long. Maximum 5000 characters."
            )

        if not receiver_id and not listing_id:
            return response_error(
                "Receiver ID or product ID is required."
            )

        if listing_id:
            listing = get_listing(listing_id)

            if not listing:
                return response_error("Product not found.", 404)

            seller_id = str(listing.get("User_id"))

            if not receiver_id:
                receiver_id = seller_id

            elif str(receiver_id) != seller_id:
                return response_error(
                    "Receiver must be the seller of this product.",
                    403
                )

        if not receiver_id:
            return response_error("Receiver ID is required.")

        if str(sender_id) == str(receiver_id):
            return response_error(
                "You cannot send a message to yourself."
            )

        record = {
            "sender_id": sender_id,
            "receiver_id": receiver_id,
            "message": message
        }

        if listing_id:
            record["listing_id"] = listing_id

        result = (
            db_client()
            .table("Messages")
            .insert(record)
            .execute()
        )

        created = result.data[0] if result.data else {}

        return jsonify({
            "success": True,
            "message": "Message sent successfully.",
            "data": created
        })

    except Exception as error:
        return response_error(error, 500)


# ==================================================
# ERROR HANDLERS
# ==================================================

@app.errorhandler(404)
def not_found(error):

    return jsonify({
        "success": False,
        "error": "Page not found."
    }), 404


@app.errorhandler(413)
def file_too_large(error):

    return response_error(
        "Uploaded files exceed the allowed size.",
        413
    )


@app.errorhandler(500)
def internal_error(error):

    return response_error(
        "Internal server error.",
        500
    )


# ==================================================
# START SERVER
# ==================================================

if __name__ == "__main__":

    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", 5000))
    )
