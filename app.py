import os
import json
import uuid
import mimetypes
import logging

from datetime import datetime, timezone
from functools import wraps

from flask import (
    Flask,
    request,
    jsonify,
    session,
    render_template
)

from werkzeug.utils import secure_filename
from supabase import create_client


# ==================================================
# CONFIGURATION
# ==================================================

app = Flask(__name__)

app.secret_key = os.environ.get("FLASK_SECRET_KEY")

if not app.secret_key:
    raise RuntimeError("FLASK_SECRET_KEY is missing.")

SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError("Supabase environment variables are missing.")

BUCKET = "marketplace-images"

app.config["MAX_CONTENT_LENGTH"] = 100 * 1024 * 1024

app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = True

app.config["PERMANENT_SESSION_LIFETIME"] = 60 * 60 * 24 * 7

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# ==================================================
# FILE TYPES AND LIMITS
# ==================================================

ALLOWED_IMAGES = {
    "jpg", "jpeg", "png", "webp", "gif"
}

ALLOWED_VIDEOS = {
    "mp4", "webm", "mov"
}

ALLOWED_DOCUMENTS = {
    "pdf", "doc", "docx"
}

MAX_IMAGE_SIZE = 10 * 1024 * 1024
MAX_VIDEO_SIZE = 50 * 1024 * 1024
MAX_DOCUMENT_SIZE = 15 * 1024 * 1024


# ==================================================
# SUPABASE CLIENTS
# ==================================================

def new_supabase_client():
    return create_client(
        SUPABASE_URL,
        SUPABASE_KEY
    )


def db_client():

    client = new_supabase_client()

    access_token = session.get("access_token")
    refresh_token = session.get("refresh_token")

    if access_token and refresh_token:
        client.auth.set_session(
            access_token,
            refresh_token
        )

    return client


def public_client():
    return new_supabase_client()


# ==================================================
# RESPONSE HELPERS
# ==================================================

def response_error(message, status=400):

    return jsonify({
        "success": False,
        "error": str(message)
    }), status


def response_success(message=None, **kwargs):

    result = {
        "success": True
    }

    if message:
        result["message"] = message

    result.update(kwargs)

    return jsonify(result)


def log_error(error):
    logger.exception("Application error: %s", error)


# ==================================================
# USER HELPERS
# ==================================================

def current_user():
    return session.get("user")


def get_user_id():

    user = current_user()

    if not user:
        return None

    return user.get("id")


def login_required_api(function):

    @wraps(function)
    def wrapper(*args, **kwargs):

        if not get_user_id():
            return response_error(
                "Please log in first.",
                401
            )

        if not session.get("access_token"):
            return response_error(
                "Your session has expired. Please log in again.",
                401
            )

        return function(*args, **kwargs)

    return wrapper


# ==================================================
# INPUT HELPERS
# ==================================================

def get_json_data():
    return request.get_json(silent=True) or {}


def get_extension(filename):

    if "." not in filename:
        return ""

    return filename.rsplit(".", 1)[-1].lower()


def parse_list(value):

    if not value:
        return []

    if isinstance(value, list):
        return value

    try:
        result = json.loads(value)

        if isinstance(result, list):
            return result

        if isinstance(result, str):
            return [result]

        return []

    except (ValueError, TypeError):
        return [value]


def format_listing(item):

    if not item:
        return {}

    item = dict(item)

    images = parse_list(
        item.get("image_url")
    )

    documents = parse_list(
        item.get("document_urls")
    )

    item["images"] = images

    item["image_url"] = (
        images[0] if images else None
    )

    item["documents"] = documents

    return item


# ==================================================
# FILE UPLOAD
# ==================================================

def upload_file(
    file,
    folder,
    allowed_extensions,
    max_size
):

    if not file or not file.filename:
        return None, "No file selected."

    original_filename = secure_filename(
        file.filename
    )

    extension = get_extension(
        original_filename
    )

    if extension not in allowed_extensions:
        return None, "This file type is not allowed."

    content = file.read(max_size + 1)

    if not content:
        return None, "The selected file is empty."

    if len(content) > max_size:
        return None, "The selected file exceeds the size limit."

    user_id = get_user_id()

    if not user_id:
        return None, "Please log in first."

    path = (
        f"{user_id}/"
        f"{folder}/"
        f"{uuid.uuid4().hex}.{extension}"
    )

    try:

        client = db_client()

        content_type = (
            file.mimetype
            or mimetypes.guess_type(original_filename)[0]
            or "application/octet-stream"
        )

        client.storage.from_(BUCKET).upload(
            path,
            content,
            {
                "content-type": content_type
            }
        )

        public_url = (
            client.storage
            .from_(BUCKET)
            .get_public_url(path)
        )

        return public_url, None

    except Exception as error:

        log_error(error)

        return None, "File upload failed. Please try again."


# ==================================================
# LISTING HELPERS
# ==================================================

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


def listing_owner(listing):

    if not listing:
        return None

    return str(
        listing.get("User_id") or ""
    )


# ==================================================
# CHAT HELPERS
# ==================================================

def get_chat_messages(
    user_id,
    other_user_id,
    listing_id=None
):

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

    if listing_id:

        first_query = first_query.eq(
            "listing_id",
            listing_id
        )

        second_query = second_query.eq(
            "listing_id",
            listing_id
        )

    first = (
        first_query
        .order("created_at", desc=False)
        .limit(100)
        .execute()
    )

    second = (
        second_query
        .order("created_at", desc=False)
        .limit(100)
        .execute()
    )

    messages = (
        (first.data or [])
        + (second.data or [])
    )

    messages.sort(
        key=lambda item: item.get("created_at") or ""
    )

    return messages[-100:]


def mark_messages_read(messages, user_id):

    unread_ids = [
        message["id"]
        for message in messages
        if (
            message.get("id")
            and str(message.get("receiver_id")) == str(user_id)
            and not message.get("read_at")
        )
    ]

    if not unread_ids:
        return

    read_time = datetime.now(
        timezone.utc
    ).isoformat()

    (
        db_client()
        .table("Messages")
        .update({
            "read_at": read_time
        })
        .in_("id", unread_ids)
        .eq("receiver_id", user_id)
        .execute()
    )


# ==================================================
# HOME PAGE
# ==================================================

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/health")
def health():
    return response_success(status="running")


# ==================================================
# SESSION
# ==================================================

@app.route("/api/session", methods=["GET"])
def api_session():

    return jsonify({
        "success": True,
        "logged_in": bool(current_user()),
        "user": current_user()
    })


# ==================================================
# SIGNUP
# ==================================================

@app.route("/api/signup", methods=["POST"])
def signup():

    data = get_json_data()

    name = (
        data.get("name")
        or data.get("display_name")
        or ""
    ).strip()

    email = (
        data.get("email") or ""
    ).strip().lower()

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
            return response_error(
                "Account creation could not be completed."
            )

        session.clear()

        if result.session:

            session.permanent = True

            session["user"] = {
                "id": user.id,
                "email": user.email,
                "name": name
            }

            session["access_token"] = (
                result.session.access_token
            )

            session["refresh_token"] = (
                result.session.refresh_token
            )

        return jsonify({
            "success": True,
            "message": "Account created successfully.",
            "user": session.get("user"),
            "confirmation_required": (
                result.session is None
            )
        })

    except Exception as error:

        log_error(error)

        return response_error(
            "Signup failed. Please check your details and try again.",
            400
        )


# ==================================================
# LOGIN
# ==================================================

@app.route("/api/login", methods=["POST"])
def login():

    data = get_json_data()

    email = (
        data.get("email") or ""
    ).strip().lower()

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
            return response_error(
                "Login failed.",
                401
            )

        metadata = user.user_metadata or {}

        name = (
            metadata.get("display_name")
            or metadata.get("name")
            or ""
        )

        session.clear()
        session.permanent = True

        session["user"] = {
            "id": user.id,
            "email": user.email,
            "name": name
        }

        session["access_token"] = (
            result.session.access_token
        )

        session["refresh_token"] = (
            result.session.refresh_token
        )

        return jsonify({
            "success": True,
            "message": "Login successful.",
            "user": session["user"]
        })

    except Exception as error:

        log_error(error)

        return response_error(
            "Invalid email or password.",
            401
        )


# ==================================================
# LOGOUT
# ==================================================

@app.route("/api/logout", methods=["POST"])
def logout():

    session.clear()

    return response_success(
        "Logged out successfully."
    )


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

        log_error(error)

        return response_error(
            "Could not load products.",
            500
        )


# ==================================================
# CREATE LISTING
# ==================================================

@app.route("/api/listings", methods=["POST"])
@login_required_api
def add_listing():

    try:

        data = request.form

        title = (
            data.get("title") or ""
        ).strip()

        description = (
            data.get("description") or ""
        ).strip()

        category = (
            data.get("category") or ""
        ).strip()

        if not title or not category:
            return response_error(
                "Title and category are required."
            )

        if len(title) > 200:
            return response_error(
                "Product title is too long."
            )

        if len(description) > 10000:
            return response_error(
                "Product description is too long."
            )

        try:

            price = float(data.get("price"))

            if price < 0:
                raise ValueError()

        except (ValueError, TypeError):

            return response_error(
                "Please enter a valid price."
            )

        images = []

        for file in request.files.getlist("images"):

            if file and file.filename:

                image_url, error = upload_file(
                    file,
                    "images",
                    ALLOWED_IMAGES,
                    MAX_IMAGE_SIZE
                )

                if error:
                    return response_error(error)

                images.append(image_url)

        video_url = None

        video = request.files.get("video")

        if video and video.filename:

            video_url, error = upload_file(
                video,
                "videos",
                ALLOWED_VIDEOS,
                MAX_VIDEO_SIZE
            )

            if error:
                return response_error(error)

        documents = []

        for file in request.files.getlist("documents"):

            if file and file.filename:

                document_url, error = upload_file(
                    file,
                    "documents",
                    ALLOWED_DOCUMENTS,
                    MAX_DOCUMENT_SIZE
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

        created = (
            result.data[0]
            if result.data
            else None
        )

        return jsonify({
            "success": True,
            "message": "Product published successfully.",
            "listing": (
                format_listing(created)
                if created else {}
            )
        })

    except Exception as error:

        log_error(error)

        return response_error(
            "Could not publish the product.",
            500
        )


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

        log_error(error)

        return response_error(
            "Could not load your listings.",
            500
        )


# ==================================================
# MARK LISTING SOLD / UNSOLD
# ==================================================

def update_listing_status(listing_id, new_status):

    listing = get_listing(listing_id)

    if not listing:
        return response_error(
            "Product not found.",
            404
        )

    if listing_owner(listing) != str(get_user_id()):
        return response_error(
            "You can only update your own product.",
            403
        )

    result = (
        db_client()
        .table("Listing")
        .update({
            "status": new_status,
            "updated_at": datetime.now(
                timezone.utc
            ).isoformat()
        })
        .eq("id", listing_id)
        .eq("User_id", get_user_id())
        .execute()
    )

    if not result.data:
        return response_error(
            "Could not update product status.",
            400
        )

    return response_success(
        "Product status updated.",
        listing=format_listing(result.data[0])
    )


@app.route(
    "/api/listings/<listing_id>/sold",
    methods=["POST"]
)
@login_required_api
def mark_listing_sold(listing_id):

    try:
        return update_listing_status(
            listing_id,
            "sold"
        )

    except Exception as error:

        log_error(error)

        return response_error(
            "Could not mark this product as sold.",
            500
        )


@app.route(
    "/api/listings/<listing_id>/unsold",
    methods=["POST"]
)
@login_required_api
def mark_listing_unsold(listing_id):

    try:
        return update_listing_status(
            listing_id,
            "active"
        )

    except Exception as error:

        log_error(error)

        return response_error(
            "Could not mark this product as unsold.",
            500
        )


# ==================================================
# DELETE LISTING
# ==================================================

@app.route(
    "/api/listings/<listing_id>",
    methods=["DELETE"]
)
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
                "Product not found or permission denied.",
                404
            )

        return response_success(
            "Product deleted successfully."
        )

    except Exception as error:

        log_error(error)

        return response_error(
            "Could not delete this product.",
            500
        )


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

        log_error(error)

        return response_error(
            "Could not load your profile.",
            500
        )


# ==================================================
# PROFILE UPDATE
# ==================================================

@app.route("/api/profile", methods=["POST"])
@login_required_api
def update_profile():

    try:

        data = get_json_data()

        record = {
            "user_id": get_user_id(),
            "display_name": (
                data.get("display_name") or ""
            ).strip(),
            "phone": (
                data.get("phone") or ""
            ).strip(),
            "location": (
                data.get("location") or ""
            ).strip()
        }

        result = (
            db_client()
            .table("Profiles")
            .upsert(
                record,
                on_conflict="user_id"
            )
            .execute()
        )

        profile = (
            result.data[0]
            if result.data
            else record
        )

        return jsonify({
            "success": True,
            "message": "Profile saved successfully.",
            "profile": profile
        })

    except Exception as error:

        log_error(error)

        return response_error(
            "Could not save your profile.",
            500
        )


# ==================================================
# SELLER PROFILE
# ==================================================

@app.route(
    "/api/seller/<user_id>",
    methods=["GET"]
)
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

        log_error(error)

        return response_error(
            "Could not load seller profile.",
            500
        )


# ==================================================
# CART GET
# ==================================================

@app.route("/api/cart", methods=["GET"])
@login_required_api
def get_cart():

    try:

        result = (
            db_client()
            .table("Cart")
            .select(
                "id,user_id,listing_id,quantity,created_at"
            )
            .eq("user_id", get_user_id())
            .order("created_at", desc=True)
            .execute()
        )

        cart_items = []

        for row in (result.data or []):

            listing = get_listing(
                row["listing_id"]
            )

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

        log_error(error)

        return response_error(
            "Could not load your cart.",
            500
        )


# ==================================================
# CART ADD
# ==================================================

@app.route("/api/cart", methods=["POST"])
@login_required_api
def add_to_cart():

    try:

        data = get_json_data()

        listing_id = data.get("listing_id")

        if not listing_id:
            return response_error(
                "Product ID is required."
            )

        try:

            quantity = int(
                data.get("quantity", 1)
            )

            if quantity < 1 or quantity > 99:
                raise ValueError()

        except (ValueError, TypeError):

            return response_error(
                "Invalid quantity."
            )

        listing = get_listing(listing_id)

        if not listing:
            return response_error(
                "Product not found.",
                404
            )

        if listing_owner(listing) == str(get_user_id()):
            return response_error(
                "You cannot add your own product to cart."
            )

        if listing.get("status") == "sold":
            return response_error(
                "This product has already been sold."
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

            new_quantity = (
                existing.data["quantity"] + quantity
            )

            new_quantity = min(new_quantity, 99)

            (
                client.table("Cart")
                .update({
                    "quantity": new_quantity
                })
                .eq("id", existing.data["id"])
                .eq("user_id", get_user_id())
                .execute()
            )

        else:

            (
                client.table("Cart")
                .insert({
                    "user_id": get_user_id(),
                    "listing_id": listing_id,
                    "quantity": quantity
                })
                .execute()
            )

        return response_success(
            "Product added to cart."
        )

    except Exception as error:

        log_error(error)

        return response_error(
            "Could not add product to cart.",
            500
        )


# ==================================================
# CART REMOVE
# ==================================================

@app.route("/api/cart", methods=["DELETE"])
@login_required_api
def remove_from_cart():

    try:

        data = get_json_data()

        listing_id = data.get("listing_id")
        cart_id = data.get("cart_id")

        if not listing_id and not cart_id:
            return response_error(
                "Cart item ID is required."
            )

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

        return response_success(
            "Product removed from cart."
        )

    except Exception as error:

        log_error(error)

        return response_error(
            "Could not remove product from cart.",
            500
        )


# ==================================================
# WISHLIST
# ==================================================

@app.route(
    "/api/wishlist",
    methods=["GET", "POST", "DELETE"]
)
@login_required_api
def wishlist():

    return response_error(
        "Wishlist database integration is not configured yet.",
        501
    )


# ==================================================
# ORDERS
# ==================================================

@app.route(
    "/api/orders",
    methods=["GET", "POST"]
)
@login_required_api
def orders():

    return response_error(
        "Orders database integration is not configured yet.",
        501
    )


# ==================================================
# REVIEWS
# ==================================================

@app.route(
    "/api/reviews",
    methods=["GET", "POST"]
)
@login_required_api
def reviews():

    return response_error(
        "Reviews database integration is not configured yet.",
        501
    )


# ==================================================
# CHAT GET CONVERSATION
# ==================================================

@app.route("/api/chat", methods=["GET"])
@login_required_api
def get_chat():

    try:

        user_id = get_user_id()

        other_user_id = (
            request.args.get("user_id")
            or request.args.get("receiver_id")
            or request.args.get("peer_id")
        )

        listing_id = request.args.get("listing_id")

        if listing_id:

            listing = get_listing(listing_id)

            if not listing:
                return response_error(
                    "Product not found.",
                    404
                )

            seller_id = listing_owner(listing)

            if seller_id == str(user_id):

                if not other_user_id:
                    return response_error(
                        "Buyer user ID is required."
                    )

            else:

                if (
                    other_user_id
                    and str(other_user_id) != seller_id
                ):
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

        mark_messages_read(
            messages,
            user_id
        )

        return jsonify({
            "success": True,
            "messages": messages,
            "other_user_id": other_user_id
        })

    except Exception as error:

        log_error(error)

        return response_error(
            "Could not load messages.",
            500
        )


# ==================================================
# CHAT SEND MESSAGE
# ==================================================

@app.route("/api/chat", methods=["POST"])
@login_required_api
def send_chat_message():

    try:

        data = get_json_data()

        sender_id = get_user_id()

        receiver_id = (
            data.get("receiver_id")
            or data.get("user_id")
            or data.get("peer_id")
        )

        listing_id = data.get("listing_id")

        message = (
            data.get("message") or ""
        ).strip()

        if not message:
            return response_error(
                "Message cannot be empty."
            )

        if len(message) > 5000:
            return response_error(
                "Message is too long."
            )

        if not receiver_id and not listing_id:
            return response_error(
                "Receiver ID or product ID is required."
            )

        if listing_id:

            listing = get_listing(listing_id)

            if not listing:
                return response_error(
                    "Product not found.",
                    404
                )

            seller_id = listing_owner(listing)

            if not receiver_id:
                receiver_id = seller_id

            elif str(receiver_id) != seller_id:
                return response_error(
                    "Receiver must be the seller of this product.",
                    403
                )

        if not receiver_id:
            return response_error(
                "Receiver ID is required."
            )

        if str(sender_id) == str(receiver_id):
            return response_error(
                "You cannot message yourself."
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

        created = (
            result.data[0]
            if result.data
            else {}
        )

        return jsonify({
            "success": True,
            "message": "Message sent successfully.",
            "data": created
        })

    except Exception as error:

        log_error(error)

        return response_error(
            "Could not send message.",
            500
        )


# ==================================================
# CHAT CONVERSATION LIST
# ==================================================

@app.route(
    "/api/chat/conversations",
    methods=["GET"]
)
@login_required_api
def chat_conversations():

    try:

        user_id = get_user_id()

        result = (
            db_client()
            .table("Messages")
            .select("*")
            .or_(
                f"sender_id.eq.{user_id},receiver_id.eq.{user_id}"
            )
            .order("created_at", desc=True)
            .limit(500)
            .execute()
        )

        grouped = {}

        for message in (result.data or []):

            sender = str(message.get("sender_id"))
            receiver = str(message.get("receiver_id"))

            other_id = (
                receiver
                if sender == str(user_id)
                else sender
            )

            listing_id = message.get("listing_id") or ""

            key = f"{other_id}:{listing_id}"

            if key not in grouped:

                grouped[key] = {
                    "user_id": other_id,
                    "listing_id": listing_id or None,
                    "last_message": message,
                    "unread_count": 0
                }

            if (
                receiver == str(user_id)
                and not message.get("read_at")
            ):
                grouped[key]["unread_count"] += 1

        conversations = list(grouped.values())

        return jsonify({
            "success": True,
            "conversations": conversations
        })

    except Exception as error:

        log_error(error)

        return response_error(
            "Could not load conversations.",
            500
        )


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
        "An internal server error occurred."
    ), 500


# ==================================================
# START SERVER
# ==================================================

if __name__ == "__main__":

    app.run(
        host="0.0.0.0",
        port=int(
            os.environ.get("PORT", 5000)
        )
    )
