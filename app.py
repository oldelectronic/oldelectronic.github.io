import os
from flask import Flask, render_template, request, jsonify, session
from supabase import create_client

app = Flask(__name__)

secret = os.environ.get("FLASK_SECRET_KEY")
if not secret:
    raise RuntimeError("FLASK_SECRET_KEY environment variable is required")

app.secret_key = secret
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SECURE=True,
    SESSION_COOKIE_SAMESITE="Lax"
)

SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError("Supabase environment variables are required")


def get_db():
    return create_client(SUPABASE_URL, SUPABASE_KEY)


def get_user_db():
    token = session.get("access_token")
    if not token:
        return None

    db = get_db()
    db.postgrest.auth(token)
    return db


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/signup", methods=["POST"])
def signup():
    data = request.get_json() or {}
    try:
        result = get_db().auth.sign_up({
            "email": data.get("email", ""),
            "password": data.get("password", "")
        })
        return jsonify({"message": "Signup request successful"})
    except Exception:
        return jsonify({"error": "Signup failed. Check your details."}), 400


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

        return jsonify({"message": "Login successful"})
    except Exception:
        return jsonify({"error": "Login failed. Check your email and password."}), 401


@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"message": "Logged out"})


@app.route("/api/listings", methods=["GET"])
def listings():
    try:
        result = get_db().table("Listing").select("*").eq(
            "status", "active"
        ).order("created_at", desc=True).execute()

        return jsonify(result.data)
    except Exception:
        return jsonify({"error": "Could not load listings"}), 400


@app.route("/api/my-listings", methods=["GET"])
def my_listings():
    db = get_user_db()
    if not db:
        return jsonify({"error": "Please log in"}), 401

    try:
        result = db.table("Listing").select("*").eq(
            "User_id", session["user_id"]
        ).order("created_at", desc=True).execute()

        return jsonify(result.data)
    except Exception:
        return jsonify({"error": "Could not load your listings"}), 400


@app.route("/api/add-listing", methods=["POST"])
def add_listing():
    db = get_user_db()
    if not db:
        return jsonify({"error": "Please log in"}), 401

    data = request.get_json() or {}

    required = ["title", "price", "category"]
    if any(not data.get(field) for field in required):
        return jsonify({"error": "Title, price and category are required"}), 400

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

        result = db.table("Listing").insert(listing).execute()
        return jsonify({"message": "Listing added", "data": result.data})
    except Exception:
        return jsonify({"error": "Could not add listing"}), 400


@app.route("/api/update-status/<listing_id>", methods=["POST"])
def update_status(listing_id):
    db = get_user_db()
    if not db:
        return jsonify({"error": "Please log in"}), 401

    data = request.get_json() or {}
    status = data.get("status")

    if status not in ["active", "sold"]:
        return jsonify({"error": "Invalid status"}), 400

    try:
        result = db.table("Listing").update({
            "status": status
        }).eq("id", listing_id).eq(
            "User_id", session["user_id"]
        ).execute()

        return jsonify({"message": "Status updated"})
    except Exception:
        return jsonify({"error": "Could not update status"}), 400


@app.route("/api/delete-listing/<listing_id>", methods=["DELETE"])
def delete_listing(listing_id):
    db = get_user_db()
    if not db:
        return jsonify({"error": "Please log in"}), 401

    try:
        db.table("Listing").delete().eq(
            "id", listing_id
        ).eq("User_id", session["user_id"]).execute()

        return jsonify({"message": "Listing deleted"})
    except Exception:
        return jsonify({"error": "Could not delete listing"}), 400


if __name__ == "__main__":
    app.run()
