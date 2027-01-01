import os
from pymongo import MongoClient, ASCENDING

MONGO_URI = os.getenv("MONGO_URI", "mongodb://127.0.0.1:27017")
DB_NAME = os.getenv("DB_NAME", "smart_attendance")

client = MongoClient(MONGO_URI)
db = client[DB_NAME]

users_col = db["users"]
departments_col = db["departments"]
classes_col = db["classes"]
sessions_col = db["sessions"]
attendance_col = db["attendance"]


def init_indexes():
    users_col.create_index([("email", ASCENDING)], unique=True)
    departments_col.create_index([("name", ASCENDING)], unique=True)
    attendance_col.create_index(
        [("session_id", ASCENDING), ("student_id", ASCENDING)],
        unique=True,
    )