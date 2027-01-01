import math, os, time
from datetime import datetime, timezone
from functools import wraps
from dotenv import load_dotenv
import jwt
from bson import ObjectId
from bson.errors import InvalidId
from flask import Blueprint, jsonify, request
from pymongo.errors import DuplicateKeyError
from db import attendance_col, classes_col, departments_col, sessions_col, users_col

load_dotenv()

att_bp = Blueprint("att", __name__, url_prefix="/api")
JWT_SECRET = os.getenv("JWT_SECRET", "dev-secret-change-me")


def auth_required(role=None):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if request.method == "OPTIONS":
                return "", 204
            auth = request.headers.get("Authorization", "")
            if not auth.startswith("Bearer "):
                return jsonify({"error": "Missing token"}), 401
            try:
                data = jwt.decode(auth.split(" ", 1)[1], JWT_SECRET, algorithms=["HS256"])
            except Exception:
                return jsonify({"error": "Invalid token"}), 401
            if role and (data.get("role") or "").strip().lower() != role.lower():
                return jsonify({"error": "Forbidden"}), 403
            request.user = data
            return fn(*args, **kwargs)
        return wrapper
    return decorator


def haversine_m(lat1, lon1, lat2, lon2):
    R = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def _obj_id(val):
    try:
        return ObjectId(val)
    except (InvalidId, TypeError):
        return None


# --- Admin: Departments ---
@att_bp.route("/admin/departments", methods=["GET", "POST", "OPTIONS"])
@auth_required("admin")
def departments():
    if request.method == "GET":
        items = [{"id": str(d["_id"]), "name": d.get("name")} for d in departments_col.find().sort("name", 1)]
        return jsonify({"departments": items})

    d = request.get_json() or {}
    name = (d.get("name") or "").strip()
    if not name:
        return jsonify({"error": "Department name required"}), 400
    try:
        did = departments_col.insert_one({"name": name, "created_by": request.user["user_id"]}).inserted_id
    except DuplicateKeyError:
        return jsonify({"error": "Department already exists"}), 409
    return jsonify({"id": str(did), "name": name}), 201


# --- Admin: Classes (Dept + Sem + Subject + GPS) ---
@att_bp.route("/admin/classes", methods=["GET", "POST", "OPTIONS"])
@auth_required("admin")
def classes_handler():
    if request.method == "GET":
        query = {}
        if request.args.get("department"):
            query["department"] = request.args["department"].strip()
        if request.args.get("semester"):
            query["semester"] = int(request.args["semester"])
        items = []
        for c in classes_col.find(query):
            items.append({
                "id": str(c["_id"]),
                "name": c.get("name"),
                "code": c.get("code"),
                "department": c.get("department", ""),
                "semester": c.get("semester", 1),
                "radius_meters": c.get("geo_center", {}).get("radius_meters", 100),
            })
        return jsonify({"classes": items})

    d = request.get_json() or {}
    name = (d.get("name") or "").strip()
    code = (d.get("code") or "").strip()
    department = (d.get("department") or "").strip()
    semester = int(d.get("semester", 1))
    lat = float(d.get("lat", 0))
    lng = float(d.get("lng", 0))
    radius = int(d.get("radius_meters", 100))
    if not name or not code or not department:
        return jsonify({"error": "Department, name, and code required"}), 400

    cid = classes_col.insert_one({
        "name": name,
        "code": code,
        "department": department,
        "semester": semester,
        "geo_center": {"lat": lat, "lng": lng, "radius_meters": radius},
        "created_by": request.user["user_id"],
    }).inserted_id
    return jsonify({"class_id": str(cid), "name": name, "code": code}), 201


# --- Admin: Start QR Session ---
@att_bp.route("/admin/sessions/start", methods=["POST", "OPTIONS"])
@auth_required("admin")
def start_session():
    d = request.get_json() or {}
    cid = _obj_id(d.get("class_id"))
    if not cid:
        return jsonify({"error": "Invalid class_id"}), 400
    cls = classes_col.find_one({"_id": cid})
    if not cls:
        return jsonify({"error": "Class not found"}), 404

    now = int(time.time())
    sid = sessions_col.insert_one({
        "class_id": cid,
        "department": cls.get("department", ""),
        "semester": cls.get("semester", 1),
        "status": "open",
        "created_by": request.user["user_id"],
        "created_at": datetime.now(timezone.utc),
    }).inserted_id
    qr_token = jwt.encode({"sid": str(sid), "exp": now + 45}, JWT_SECRET, algorithm="HS256")
    return jsonify({"session_id": str(sid), "qr_token": qr_token, "expires_in": 45})


# --- Student: Scan Only (QR or Face -> pending) ---
@att_bp.route("/student/attendance/scan", methods=["POST", "OPTIONS"])
@auth_required("student")
def scan_attendance():
    d = request.get_json() or {}
    method = d.get("method", "qr")  # "qr" | "face"
    if method not in ("qr", "face"):
        return jsonify({"error": "Only qr or face scan allowed"}), 400

    sid = None
    if method == "qr":
        try:
            payload = jwt.decode(d.get("qr_token", ""), JWT_SECRET, algorithms=["HS256"])
            sid = _obj_id(payload.get("sid"))
        except Exception:
            return jsonify({"error": "QR expired or invalid"}), 400
    else:
        sid = _obj_id(d.get("session_id"))
        if not d.get("face_verified"):
            return jsonify({"error": "Face verification failed"}), 400

    if not sid:
        return jsonify({"error": "Invalid session"}), 400
    sess = sessions_col.find_one({"_id": sid, "status": "open"})
    if not sess:
        return jsonify({"error": "Session closed"}), 400

    cls = classes_col.find_one({"_id": sess["class_id"]})
    center = cls.get("geo_center", {"lat": 0, "lng": 0, "radius_meters": 100})
    dist = haversine_m(d.get("lat", 0), d.get("lng", 0), center["lat"], center["lng"])
    if dist > center["radius_meters"]:
        return jsonify({"error": "Outside classroom range"}), 403

    try:
        attendance_col.insert_one({
            "session_id": sid,
            "class_id": sess["class_id"],
            "student_id": request.user["user_id"],
            "status": "pending",       # Admin finalize kare tyare present/absent thase
            "method": method,
            "distance_m": round(dist, 1),
            "scanned_at": datetime.now(timezone.utc),
            "updated_by": None,
        })
    except DuplicateKeyError:
        return jsonify({"error": "Already scanned for this session"}), 409

    return jsonify({"message": "Scan submitted (Pending admin approval)", "distance_m": round(dist, 1)}), 201


# --- Admin: Full Roster Sheet (Scanned / Pending / Present / Absent) ---
@att_bp.route("/admin/sessions/<session_id>/sheet", methods=["GET", "OPTIONS"])
@auth_required("admin")
def session_sheet(session_id):
    sid = _obj_id(session_id)
    if not sid:
        return jsonify({"error": "Invalid session_id"}), 400
    sess = sessions_col.find_one({"_id": sid})
    if not sess:
        return jsonify({"error": "Session not found"}), 404

    student_query = {"role": "student"}
    if sess.get("department"):
        student_query["department"] = sess["department"]
    if sess.get("semester"):
        student_query["semester"] = sess["semester"]

    students = list(users_col.find(student_query))
    att_map = {str(a["student_id"]): a for a in attendance_col.find({"session_id": sid})}

    rows = []
    counts = {"total": len(students), "scanned": 0, "present": 0, "absent": 0, "pending": 0}
    for s in students:
        uid = str(s["_id"])
        rec = att_map.get(uid)
        status = rec.get("status", "absent") if rec else "absent"
        method = rec.get("method") if rec else None
        if method in ("qr", "face"):
            counts["scanned"] += 1
        if status in counts:
            counts[status] += 1
        rows.append({
            "student_id": uid,
            "name": s.get("name", ""),
            "roll_no": s.get("roll_no", ""),
            "department": s.get("department", ""),
            "semester": s.get("semester", ""),
            "status": status,
            "method": method or "-",
            "distance_m": rec.get("distance_m") if rec else None,
        })

    return jsonify({"session_status": sess.get("status"), "counts": counts, "rows": rows})


# --- Admin: Toggle Single Student Present / Absent ---
@att_bp.route("/admin/sessions/<session_id>/mark", methods=["POST", "OPTIONS"])
@auth_required("admin")
def admin_mark_student(session_id):
    sid = _obj_id(session_id)
    if not sid:
        return jsonify({"error": "Invalid session_id"}), 400
    sess = sessions_col.find_one({"_id": sid})
    if not sess:
        return jsonify({"error": "Session not found"}), 404

    d = request.get_json() or {}
    student_id = (d.get("student_id") or "").strip()
    status = d.get("status")
    if not student_id or status not in ("present", "absent"):
        return jsonify({"error": "student_id and status (present/absent) required"}), 400

    attendance_col.update_one(
        {"session_id": sid, "student_id": student_id},
        {
            "$set": {
                "class_id": sess["class_id"],
                "status": status,
                "updated_by": request.user["user_id"],
                "updated_at": datetime.now(timezone.utc),
            },
            "$setOnInsert": {"method": "manual"},
        },
        upsert=True,
    )
    return jsonify({"message": f"Marked {status}"})


# --- Admin: Finalize Session (Approve pending -> present, rest -> absent, close) ---
@att_bp.route("/admin/sessions/<session_id>/finalize", methods=["POST", "OPTIONS"])
@auth_required("admin")
def finalize_session(session_id):
    sid = _obj_id(session_id)
    if not sid:
        return jsonify({"error": "Invalid session_id"}), 400
    sess = sessions_col.find_one({"_id": sid})
    if not sess:
        return jsonify({"error": "Session not found"}), 404

    attendance_col.update_many(
        {"session_id": sid, "status": "pending"},
        {"$set": {"status": "present", "updated_by": request.user["user_id"], "updated_at": datetime.now(timezone.utc)}},
    )

    student_query = {"role": "student"}
    if sess.get("department"):
        student_query["department"] = sess["department"]
    if sess.get("semester"):
        student_query["semester"] = sess["semester"]

    for s in users_col.find(student_query, {"_id": 1}):
        uid = str(s["_id"])
        attendance_col.update_one(
            {"session_id": sid, "student_id": uid},
            {"$setOnInsert": {
                "class_id": sess["class_id"],
                "status": "absent",
                "method": "manual",
                "updated_by": request.user["user_id"],
                "created_at": datetime.now(timezone.utc),
            }},
            upsert=True,
        )

    sessions_col.update_one({"_id": sid}, {"$set": {"status": "closed", "finalized_at": datetime.now(timezone.utc)}})
    return jsonify({"message": "Attendance finalized and session closed"})

@att_bp.route("/admin/classes/<class_id>/active-session", methods=["GET", "OPTIONS"])
@auth_required("admin")
def active_session(class_id):
    cid = _obj_id(class_id)
    if not cid:
        return jsonify({"error": "Invalid class_id"}), 400
    sess = sessions_col.find_one({"class_id": cid, "status": "open"}, sort=[("created_at", -1)])
    if not sess:
        return jsonify({"session": None})
    now = int(time.time())
    sid = str(sess["_id"])
    qr_token = jwt.encode({"sid": sid, "exp": now + 45}, JWT_SECRET, algorithm="HS256")
    return jsonify({
        "session_id": sid,
        "status": sess.get("status", "open"),
        "qr_token": qr_token,
        "expires_in": 45,
    })

    # --- Admin: Delete Student (and their attendance records) ---
@att_bp.route("/admin/students/<student_id>", methods=["DELETE", "OPTIONS"])
@auth_required("admin")
def delete_student(student_id):
    oid = _obj_id(student_id)
    if not oid:
        return jsonify({"error": "Invalid student_id"}), 400

    res = users_col.delete_one({"_id": oid, "role": "student"})
    if res.deleted_count == 0:
        return jsonify({"error": "Student not found"}), 404

    # Student na attendance records (string ke ObjectId banne format) clean karo
    attendance_col.delete_many({"student_id": {"$in": [student_id, oid]}})
    return jsonify({"message": "Student deleted successfully"}), 200