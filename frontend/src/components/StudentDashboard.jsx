import { useEffect, useRef, useState } from "react";
import axios from "axios";

const API = axios.create({ baseURL: "http://127.0.0.1:5000/api" });
API.interceptors.request.use((cfg) => {
  const t = localStorage.getItem("token");
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

export default function StudentDashboard({ user, onLogout }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  const [theme, setTheme] = useState(
    () => document.documentElement.getAttribute("data-theme") || localStorage.getItem("theme") || "dark"
  );

  const [sessionId, setSessionId] = useState("");
  const [qrToken, setQrToken] = useState("");
  const [step, setStep] = useState("idle"); // idle | scanned | verified
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [cameraOn, setCameraOn] = useState(false);
  const [busy, setBusy] = useState(false);

  const [history, setHistory] = useState([]);
  const [summary, setSummary] = useState({ total: 0, present: 0, percentage: 0 });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));

  const loadHistory = async () => {
    const endpoints = [
      "/student/attendance/history",
      "/attendance/history",
      "/student/history",
    ];

    for (const url of endpoints) {
      try {
        const { data } = await API.get(url);
        setHistory(data.records || data.history || data.items || []);
        setSummary(data.summary || { total: 0, present: 0, percentage: 0 });
        return;
      } catch (ex) {
        if (ex.response?.status !== 404) {
          return;
        }
      }
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const getCoords = () =>
    new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => reject(new Error("GPS location allow karo."))
      );
    });

  const scanQr = async (e) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    setBusy(true);
    try {
      const coords = await getCoords();
      const { data } = await API.post("/attendance/scan-qr", {
        qr_token: qrToken.trim(),
        ...coords,
      });
      setSessionId(data.session_id);
      setStep("scanned");
      setMsg(`QR verified (${Math.round(data.distance_m)}m). Have face scan karo.`);
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message || "QR scan failed");
    } finally {
      setBusy(false);
    }
  };

  const applyManualSessionId = () => {
    setErr("");
    setMsg("");
    const trimmed = sessionId.trim();
    if (!trimmed) {
      setErr("Pela Session ID nakho.");
      return;
    }
    setSessionId(trimmed);
    setStep((prev) => (prev === "verified" ? "verified" : "scanned"));
    setMsg(`Session ID "${trimmed}" set thai gayu. Have Step 02 ma camera start kari face verify karo.`);
  };

  const startCamera = async () => {
    setErr("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
    } catch {
      setErr("Camera access allow karo.");
    }
  };

  const stopCamera = () => {
    const stream = videoRef.current?.srcObject;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  };

  useEffect(() => () => stopCamera(), []);

  const verifyFace = async () => {
    setErr("");
    setMsg("");
    if (!sessionId.trim()) {
      setErr("Pela QR scan karo athva Session ID nakho.");
      return;
    }
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !cameraOn) {
      setErr("Pela camera start karo.");
      return;
    }
    setBusy(true);
    try {
      canvas.width = video.videoWidth || 320;
      canvas.height = video.videoHeight || 240;
      canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageBase64 = canvas.toDataURL("image/jpeg", 0.85);

      const coords = await getCoords();
      const { data } = await API.post("/attendance/verify-face", {
        session_id: sessionId.trim(),
        image_base64: imageBase64,
        ...coords,
      });
      setStep("verified");
      setMsg(data.message || "Attendance marked PRESENT.");
      stopCamera();
      await loadHistory();
    } catch (ex) {
      setErr(ex.response?.data?.error || ex.message || "Face verification failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <header className="att-card px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl att-pill-accent flex items-center justify-center text-sm font-bold">
            {user?.name?.charAt(0)?.toUpperCase() || "S"}
          </div>
          <div>
            <h2 className="text-sm font-semibold tracking-tight">{user?.name || "Student"}</h2>
            <p className="text-[11px] att-muted-text font-mono">
              {user?.roll_no ? `${user.roll_no} • ` : ""}
              {user?.department || "Dept"} • Sem {user?.semester || "-"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium cursor-pointer transition"
          >
            {theme === "dark" ? "Light Mode" : "Dark Mode"}
          </button>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onLogout?.();
            }}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium cursor-pointer transition"
          >
            Logout
          </button>
        </div>
      </header>

      {/* Main Grid: Step 1 QR + Step 2 Face */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Step 1: QR & Geo Scan */}
        <form onSubmit={scanQr} className="lg:col-span-6 att-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-[0.16em] att-accent-text">
                Step 01 • Geo-Fence
              </span>
              <h3 className="text-sm font-semibold tracking-tight mt-0.5">Scan Live QR Token</h3>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                step === "verified"
                  ? "bg-emerald-500/15 text-emerald-400"
                  : step === "scanned"
                  ? "att-pill-accent"
                  : "bg-[var(--bg-elevated)] att-muted-text"
              }`}
            >
              {step === "verified" ? "Verified" : step === "scanned" ? "QR Done" : "Pending"}
            </span>
          </div>

          <div className="space-y-2.5">
            <input
              required
              className="att-input font-mono text-xs"
              placeholder="Paste QR Token (e.g. sessionId token)"
              value={qrToken}
              onChange={(e) => setQrToken(e.target.value)}
            />
            <button type="submit" disabled={busy} className="att-btn-primary disabled:opacity-50">
              {busy ? "Verifying GPS..." : "Verify QR & GPS"}
            </button>
          </div>

          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium att-muted-text">Active Session ID</label>
              {sessionId && (
                <button
                  type="button"
                  onClick={() => {
                    setSessionId("");
                    setStep("idle");
                    setMsg("");
                  }}
                  className="text-[11px] att-accent-text hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <input
                className="att-input font-mono text-xs flex-1"
                placeholder="Auto-filled after QR scan (or paste manually)"
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
              />
              <button
                type="button"
                onClick={applyManualSessionId}
                disabled={!sessionId.trim()}
                className="shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent)] px-3 py-2 text-xs font-semibold cursor-pointer transition disabled:opacity-40"
              >
                Use ID
              </button>
            </div>
          </div>
        </form>

        {/* Step 2: Face Verification */}
        <div className="lg:col-span-6 att-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-[0.16em] att-accent-text">
                Step 02 • Biometric
              </span>
              <h3 className="text-sm font-semibold tracking-tight mt-0.5">Face Scan Verification</h3>
            </div>
            <button
              type="button"
              onClick={cameraOn ? stopCamera : startCamera}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium cursor-pointer transition"
            >
              {cameraOn ? "Stop Camera" : "Start Camera"}
            </button>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] aspect-video flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${cameraOn ? "block" : "hidden"}`}
            />
            {!cameraOn && (
              <p className="text-xs att-muted-text px-4 text-center">
                Camera off che. Face verify karva &ldquo;Start Camera&rdquo; dabavo.
              </p>
            )}
            <canvas ref={canvasRef} className="hidden" />
          </div>

          <button
            type="button"
            onClick={verifyFace}
            disabled={busy || !cameraOn}
            className="att-btn-primary disabled:opacity-45"
          >
            {busy ? "Matching Face..." : "Capture & Mark Present"}
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {msg && (
        <div className="att-card px-4 py-3 text-xs font-medium border-emerald-500/40 text-emerald-400">
          {msg}
        </div>
      )}
      {err && (
        <div className="att-card px-4 py-3 text-xs font-medium border-rose-500/40 text-rose-400">
          {err}
        </div>
      )}

      {/* Attendance Summary & History */}
      <div className="att-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold tracking-tight">My Attendance History</h3>
            <p className="text-[11px] att-muted-text">Latest verified sessions</p>
          </div>
          <button
            type="button"
            onClick={loadHistory}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium cursor-pointer transition"
          >
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="att-kpi">
            <p className="text-[10px] font-semibold uppercase tracking-wider att-muted-text">Sessions</p>
            <p className="text-lg font-bold mt-0.5">{summary.total}</p>
          </div>
          <div className="att-kpi">
            <p className="text-[10px] font-semibold uppercase tracking-wider att-accent-text">Present</p>
            <p className="text-lg font-bold mt-0.5">{summary.present}</p>
          </div>
          <div className="att-kpi">
            <p className="text-[10px] font-semibold uppercase tracking-wider att-muted-text">Attendance</p>
            <p className="text-lg font-bold mt-0.5">{summary.percentage}%</p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)] att-muted-text">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Class</th>
                <th className="py-2.5 px-3 font-semibold">Method</th>
                <th className="py-2.5 px-3 font-semibold">Distance</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {history.map((r, i) => (
                <tr key={r.id || r.session_id || i} className="hover:bg-[var(--bg-elevated)] transition-colors">
                  <td className="py-2.5 px-3 font-medium">{r.class_name || r.code || r.session_id}</td>
                  <td className="py-2.5 px-3 uppercase att-muted-text">{r.method || "-"}</td>
                  <td className="py-2.5 px-3 font-mono att-muted-text">
                    {r.distance_m != null ? `${Math.round(r.distance_m)}m` : "-"}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        r.status === "present"
                          ? "bg-emerald-500/15 text-emerald-400"
                          : r.status === "pending"
                          ? "bg-amber-500/15 text-amber-400"
                          : "bg-rose-500/15 text-rose-400"
                      }`}
                    >
                      {r.status || "absent"}
                    </span>
                  </td>
                </tr>
              ))}
              {history.length === 0 && (
                <tr>
                  <td colSpan="4" className="py-7 text-center att-muted-text">
                    Haju sudhi koi attendance record nathi.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}