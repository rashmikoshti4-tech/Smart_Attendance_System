import os
from datetime import datetime, timedelta, timezone
import bcrypt
import jwt
from dotenv import load_dotenv
from flask import Flask, jsonify, make_response, request
from flask_cors import CORS
from pymongo.errors import DuplicateKeyError
from db import init_indexes, users_col
from routes.attendance_routes import att_bp

load_dotenv()

ALLOWED_ORIGINS = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
}

app = Flask(__name__)

CORS(
    app,
    resources={r"/api/*": {"origins": list(ALLOWED_ORIGINS)}},
    allow_headers=["Content-Type", "Authorization"],
    methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    supports_credentials=False,
)


def _cors_origin():
    origin = request.headers.get("Origin", "")
    return origin if origin in ALLOWED_ORIGINS else "http://localhost:5173"


@app.before_request
def handle_preflight():
    if request.method == "OPTIONS":
        resp = make_response("", 204)
        resp.headers["Access-Control-Allow-Origin"] = _cors_origin()
        resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        resp.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
        resp.headers["Access-Control-Max-Age"] = "86400"
        return resp


@app.after_request
def add_cors_headers(resp):
    resp.headers["Access-Control-Allow-Origin"] = _cors_origin()
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
    return resp


JWT_SECRET = os.getenv("JWT_SECRET", "dev-secret-change-me")
JWT_EXP_HOURS = 12

app.register_blueprint(att_bp)


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "message": "Smart Attendance API is running"})


@app.route("/api/auth/register", methods=["POST"])
def register():
    data = request.get_json() or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    role = data.get("role", "student")  # 'admin' or 'student'
    roll_no = (data.get("roll_no") or "").strip()
    department = (data.get("department") or "").strip()
    semester_raw = data.get("semester")

    if not name or not email or not password:
        return jsonify({"error": "Name, email, and password are required"}), 400
    if role not in ("student", "admin"):
        return jsonify({"error": "Role must be student or admin"}), 400

    semester = None
    if role == "student":
        if not department:
            return jsonify({"error": "Department is required for students"}), 400
        try:
            semester = int(semester_raw or 1)
        except (ValueError, TypeError):
            return jsonify({"error": "Semester must be a number (1-8)"}), 400

    password_hash = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

    try:
        res = users_col.insert_one({
            "name": name,
            "email": email,
            "password_hash": password_hash,
            "role": role,
            "roll_no": roll_no if role == "student" else None,
            "department": department if role == "student" else None,
            "semester": semester,
            "created_at": datetime.now(timezone.utc),
        })
    except DuplicateKeyError:
        return jsonify({"error": "Email already registered"}), 409

    return jsonify({"message": "User registered", "user_id": str(res.inserted_id)}), 201


@app.route("/api/auth/login", methods=["POST"])
def login():
    data = request.get_json() or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    user = users_col.find_one({"email": email})
    if not user:
        return jsonify({"error": "Invalid email or password"}), 401

    if not bcrypt.checkpw(password.encode("utf-8"), user["password_hash"].encode("utf-8")):
        return jsonify({"error": "Invalid email or password"}), 401

    payload = {
        "user_id": str(user["_id"]),
        "name": user["name"],
        "role": user["role"],
        "department": user.get("department"),
        "semester": user.get("semester"),
        "exp": datetime.now(timezone.utc) + timedelta(hours=JWT_EXP_HOURS),
    }
    token = jwt.encode(payload, JWT_SECRET, algorithm="HS256")

    return jsonify({
        "token": token,
        "user": {
            "id": str(user["_id"]),
            "name": user["name"],
            "email": user["email"],
            "role": user["role"],
            "roll_no": user.get("roll_no"),
            "department": user.get("department"),
            "semester": user.get("semester"),
        },
    })


if __name__ == "__main__":
    init_indexes()
    port = int(os.getenv("PORT", 5000))
    app.run(debug=True, use_reloader=False, port=port)