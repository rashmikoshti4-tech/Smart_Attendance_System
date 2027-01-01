# Smart_Attendance_System

# Smart Attendance System

A full-stack smart attendance system with an **Admin Console** and **Student Portal** featuring live QR tokens, GPS geo-fence verification, camera face scan capture, CSV export, and **MongoDB** storage.

## Features

- **Admin Console:** Manage departments and classes, refresh live QR tokens, track the live attendance roster, manually update status, and export CSV
- **Student Portal:** Verify QR and GPS geo-fence, capture face scan via camera, and view attendance history
- **Backend API:** Python backend (`app.py`, `db.py`, `routes/attendance_routes.py`) connected to MongoDB
- **Frontend:** React, Vite, and Tailwind CSS with dark/light theme support

## Project Structure

```text
smart-attendance/
├── backend/
│   ├── routes/
│   │   └── attendance_routes.py
│   ├── .env
│   ├── app.py
│   └── db.py
└── frontend/
    └── src/
        ├── components/
        │   ├── AdminDashboard.jsx
        │   ├── AttendancePanel.jsx
        │   └── StudentDashboard.jsx
        └── styles/
            └── attendance.css
```

## Environment Setup

Create `backend/.env` with your MongoDB connection and app settings:

```env
MONGO_URI=mongodb://localhost:27017/smart_attendance
DB_NAME=smart_attendance
JWT_SECRET=your_secret_key
```

## How to Run

### 1. Backend (Python + MongoDB)

```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

## Notes

- Keep `backend/.env`, `venv/`, `.venv/`, and `node_modules/` out of Git using `.gitignore`.
