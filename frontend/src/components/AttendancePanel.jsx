import { useEffect, useState } from "react";
import axios from "axios";
import { QRCodeSVG } from "qrcode.react";

const API = axios.create({ baseURL: "http://127.0.0.1:5000/api" });
API.interceptors.request.use((cfg) => {
  const t = localStorage.getItem("token");
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

export function AdminQrBox({ classId }) {
  const [qr, setQr] = useState("");
  const fetchQr = async () => {
    const { data } = await API.post("/admin/sessions/start", { class_id: classId });
    setQr(data.qr_token);
  };
  useEffect(() => {
    if (!classId) return;
    fetchQr();
    const id = setInterval(fetchQr, 40000); // dar 40s e navo QR
    return () => clearInterval(id);
  }, [classId]);

  return (
    <div className="p-4 rounded-xl bg-white shadow flex flex-col items-center gap-3">
      <h3 className="font-semibold text-slate-800">Live Attendance QR</h3>
      {qr && <QRCodeSVG value={qr} size={190} />}
      <button onClick={fetchQr} className="px-3 py-1.5 rounded bg-indigo-600 text-white text-sm">
        Refresh QR
      </button>
    </div>
  );
}

export function StudentCheckIn({ qrToken }) {
  const [msg, setMsg] = useState("");
  const mark = () => {
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { data } = await API.post("/student/attendance/mark", {
            qr_token: qrToken,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          });
          setMsg(`✅ ${data.message} (${data.distance_m}m)`);
        } catch (e) {
          setMsg(`❌ ${e.response?.data?.error || "Failed"}`);
        }
      },
      () => setMsg("❌ GPS permission required")
    );
  };
  return (
    <div className="p-4 rounded-xl bg-white shadow space-y-2">
      <button onClick={mark} className="w-full py-2 rounded bg-emerald-600 text-white font-medium">
        Mark Attendance (GPS + QR)
      </button>
      {msg && <p className="text-sm text-slate-700">{msg}</p>}
    </div>
  );
}