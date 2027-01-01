import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { QRCodeSVG } from "qrcode.react";

const API = axios.create({ baseURL: "http://127.0.0.1:5000/api" });
API.interceptors.request.use((cfg) => {
  const t = localStorage.getItem("token");
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

export default function AdminDashboard() {
  const qrRef = useRef(null);

  const [departments, setDepartments] = useState([]);
  const [deptName, setDeptName] = useState("");

  const [filterDept, setFilterDept] = useState("");
  const [filterSem, setFilterSem] = useState("");

  const [classes, setClasses] = useState([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [className, setClassName] = useState("");
  const [classCode, setClassCode] = useState("");
  const [classDept, setClassDept] = useState("");
  const [classSem, setClassSem] = useState(1);
  const [radius, setRadius] = useState(100);

  const [sessionId, setSessionId] = useState("");
  const [sessionStatus, setSessionStatus] = useState("closed");
  const [qrToken, setQrToken] = useState("");
  const [copied, setCopied] = useState(false);
  const [copiedSession, setCopiedSession] = useState(false);
  const [secs, setSecs] = useState(45);

  const [counts, setCounts] = useState({ total: 0, scanned: 0, pending: 0, present: 0, absent: 0 });
  const [rows, setRows] = useState([]);
  const [statusMsg, setStatusMsg] = useState("");

  const handleQrMove = (e) => {
    const el = qrRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty("--rx", `${(-y * 16).toFixed(1)}deg`);
    el.style.setProperty("--ry", `${(x * 16).toFixed(1)}deg`);
  };

  const handleQrLeave = () => {
    const el = qrRef.current;
    if (!el) return;
    el.style.setProperty("--rx", "5deg");
    el.style.setProperty("--ry", "-5deg");
  };

  const loadDepartments = async () => {
    try {
      const { data } = await API.get("/admin/departments");
      const list = data.departments || [];
      setDepartments(list);
      if (!classDept && list.length > 0) setClassDept(list[0].name);
    } catch (ex) {
      setStatusMsg(ex.response?.data?.error || "Departments load failed");
    }
  };

  const addDepartment = async (e) => {
    e.preventDefault();
    if (!deptName.trim()) return;
    setStatusMsg("");
    try {
      await API.post("/admin/departments", { name: deptName.trim() });
      const created = deptName.trim();
      setDeptName("");
      setStatusMsg(`Department "${created}" add thai gayu.`);
      await loadDepartments();
      setClassDept(created);
    } catch (ex) {
      setStatusMsg(ex.response?.data?.error || "Department add failed");
    }
  };

  const loadClasses = async (dept = filterDept, sem = filterSem) => {
    try {
      const params = {};
      if (dept) params.department = dept;
      if (sem) params.semester = sem;
      const { data } = await API.get("/admin/classes", { params });
      const list = data.classes || [];
      setClasses(list);
      if (list.length > 0) {
        if (!list.some((c) => c.id === selectedClassId)) {
          setSelectedClassId(list[0].id);
        }
      } else {
        setSelectedClassId("");
        setSessionId("");
        setQrToken("");
        setRows([]);
      }
    } catch (ex) {
      setStatusMsg(ex.response?.data?.error || "Admin access required (403)");
    }
  };

  const createClass = async (e) => {
    e.preventDefault();
    setStatusMsg("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { data } = await API.post("/admin/classes", {
            name: className,
            code: classCode,
            department: classDept,
            semester: Number(classSem) || 1,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            radius_meters: Number(radius) || 100,
          });
          setClassName("");
          setClassCode("");
          setStatusMsg(`Class "${data.name}" banai gayu.`);
          await loadClasses(filterDept, filterSem);
          setSelectedClassId(data.class_id);
        } catch (ex) {
          setStatusMsg(ex.response?.data?.error || "Class create failed");
        }
      },
      () => setStatusMsg("Class banavva GPS location allow karo.")
    );
  };

  const startSession = async (cid = selectedClassId) => {
    if (!cid) return;
    try {
      const { data } = await API.post("/admin/sessions/start", { class_id: cid });
      setSessionId(data.session_id || "");
      setSessionStatus("open");
      setQrToken(data.qr_token || "");
      setCopied(false);
      setCopiedSession(false);
      setSecs(data.expires_in || 45);
    } catch (ex) {
      setStatusMsg(ex.response?.data?.error || "Session start failed");
    }
  };

  const ensureActiveSession = async (cid = selectedClassId) => {
    if (!cid) return;
    try {
      const { data } = await API.get(`/admin/classes/${cid}/active-session`);
      if (data.session_id) {
        setSessionId(data.session_id);
        setSessionStatus(data.status || "open");
        setQrToken(data.qr_token || "");
        setSecs(data.expires_in || 45);
      } else {
        await startSession(cid);
      }
    } catch {
      await startSession(cid);
    }
  };

  const copyToken = async () => {
    if (!qrToken) return;
    try {
      await navigator.clipboard.writeText(qrToken);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setStatusMsg("Clipboard block che — box mathi manually copy karo.");
    }
  };

  const copySessionId = async () => {
    if (!sessionId) return;
    try {
      await navigator.clipboard.writeText(sessionId);
      setCopiedSession(true);
      setTimeout(() => setCopiedSession(false), 2000);
    } catch {
      setStatusMsg("Clipboard block che — Session ID box mathi manually copy karo.");
    }
  };

  const loadSheet = async (sid = sessionId) => {
    if (!sid) return;
    try {
      const { data } = await API.get(`/admin/sessions/${sid}/sheet`);
      setSessionStatus(data.session_status || "open");
      setCounts(data.counts || { total: 0, scanned: 0, pending: 0, present: 0, absent: 0 });
      setRows(data.rows || []);
    } catch {
      // silent during polling
    }
  };

  const markStudent = async (studentId, status) => {
    if (!sessionId) return;
    await API.post(`/admin/sessions/${sessionId}/mark`, { student_id: studentId, status });
    await loadSheet(sessionId);
  };

  const deleteStudent = async (studentId, name) => {
    const ok = window.confirm(`"${name}" ne permanently delete karvu che?`);
    if (!ok) return;
    setStatusMsg("");
    try {
      await API.delete(`/admin/students/${studentId}`);
      setStatusMsg(`Student "${name}" delete thai gayo.`);
      await loadSheet(sessionId);
    } catch (ex) {
      setStatusMsg(ex.response?.data?.error || "Student delete failed");
    }
  };

  const finalizeSession = async () => {
    if (!sessionId) return;
    await API.post(`/admin/sessions/${sessionId}/finalize`);
    setQrToken("");
    setSessionStatus("closed");
    setStatusMsg("Attendance finalize thai gayu ane session close.");
    await loadSheet(sessionId);
  };

  const exportCsv = () => {
    const header = "roll_no,name,department,semester,status,method,distance_m";
    const lines = rows.map((r) =>
      [r.roll_no, r.name, r.department, r.semester, r.status, r.method, r.distance_m ?? ""].join(",")
    );
    const blob = new Blob([[header, ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance_${sessionId || "sheet"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    loadDepartments();
    loadClasses("", "");
  }, []);

  useEffect(() => {
    loadClasses(filterDept, filterSem);
  }, [filterDept, filterSem]);

  useEffect(() => {
    if (!selectedClassId) return;
    ensureActiveSession(selectedClassId);
  }, [selectedClassId]);

  useEffect(() => {
    const tick = setInterval(() => setSecs((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(tick);
  }, [qrToken]);

  useEffect(() => {
    if (!sessionId) return;
    loadSheet(sessionId);
    const poll = setInterval(() => loadSheet(sessionId), 4000);
    return () => clearInterval(poll);
  }, [sessionId]);

  return (
    <div className="space-y-4">
      {/* Top Command Bar */}
      <div className="att-card p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <form onSubmit={addDepartment} className="flex flex-1 gap-2">
          <input
            className="att-input flex-1"
            placeholder="New Department (e.g. CE, IT, BCA)"
            value={deptName}
            onChange={(e) => setDeptName(e.target.value)}
          />
          <button
            type="submit"
            className="shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:brightness-110 px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            + Add Dept
          </button>
        </form>
        {statusMsg && (
          <p className="rounded-xl att-pill-accent px-3.5 py-2 text-xs font-medium">
            {statusMsg}
          </p>
        )}
      </div>

      {/* Create Class Bar */}
      <form onSubmit={createClass} className="att-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] att-muted-text">
            Create Class • Dept, Sem & GPS Fence
          </h3>
          <span className="text-[11px] att-accent-text font-mono">GPS Auto-Lock</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
          <select className="att-input" value={classDept} onChange={(e) => setClassDept(e.target.value)} required>
            <option value="">Dept</option>
            {departments.map((d) => (
              <option key={d.id} value={d.name}>{d.name}</option>
            ))}
          </select>
          <select className="att-input" value={classSem} onChange={(e) => setClassSem(e.target.value)}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
              <option key={s} value={s}>Sem {s}</option>
            ))}
          </select>
          <input required className="att-input" placeholder="Class Name" value={className} onChange={(e) => setClassName(e.target.value)} />
          <input required className="att-input" placeholder="Code" value={classCode} onChange={(e) => setClassCode(e.target.value)} />
          <input type="number" min="10" className="att-input" placeholder="Radius (m)" value={radius} onChange={(e) => setRadius(e.target.value)} />
          <button type="submit" className="att-btn-primary">Create Class</button>
        </div>
      </form>

      {/* Main Bento Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: 3D QR Stage & Session Controls */}
        <div className="lg:col-span-5 att-card p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <select className="att-input" value={filterDept} onChange={(e) => setFilterDept(e.target.value)}>
              <option value="">All Depts</option>
              {departments.map((d) => (
                <option key={d.id} value={d.name}>{d.name}</option>
              ))}
            </select>
            <select className="att-input" value={filterSem} onChange={(e) => setFilterSem(e.target.value)}>
              <option value="">All Sems</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={s}>Sem {s}</option>
              ))}
            </select>
          </div>

          <select className="att-input font-medium" value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.department ? `${c.department} S${c.semester} — ` : ""}{c.name} ({c.code})
              </option>
            ))}
          </select>

          <div className="flex flex-col items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full att-pill-accent px-3.5 py-1 text-[11px] font-semibold">
              <span className="h-2 w-2 rounded-full bg-current" />
              {qrToken && sessionStatus === "open" ? `LIVE • ${secs}s LEFT` : "SESSION CLOSED"}
            </span>

            <div className="qr-stage-3d" onMouseMove={handleQrMove} onMouseLeave={handleQrLeave}>
              <div ref={qrRef} className="att-qr-frame">
                {qrToken && sessionStatus === "open" ? (
                  <QRCodeSVG value={qrToken} size={184} />
                ) : (
                  <div className="h-[184px] w-[184px] flex items-center justify-center text-xs text-slate-500">
                    No active QR
                  </div>
                )}
              </div>
            </div>
          </div>

          {sessionId && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium att-muted-text">Active Session ID</span>
                <button
                  type="button"
                  onClick={copySessionId}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11px] font-medium cursor-pointer"
                >
                  {copiedSession ? "Copied!" : "Copy"}
                </button>
              </div>
              <input readOnly value={sessionId} onFocus={(e) => e.target.select()} className="att-input font-mono text-xs" />
            </div>
          )}

          {qrToken && sessionStatus === "open" && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium att-muted-text">QR Token (45s)</span>
                <button
                  type="button"
                  onClick={copyToken}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11px] font-medium cursor-pointer"
                >
                  {copied ? "Copied!" : "Copy"}
                </button>
              </div>
              <input readOnly value={qrToken} onFocus={(e) => e.target.select()} className="att-input font-mono text-xs" />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button type="button" onClick={() => startSession()} className="att-btn-primary">
              Refresh QR
            </button>
            <button
              type="button"
              onClick={finalizeSession}
              className="w-full rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-2.5 text-xs font-semibold text-emerald-400 cursor-pointer transition"
            >
              Finalize & Close
            </button>
          </div>
        </div>

        {/* Right: KPI Tiles & Live Roster */}
        <div className="lg:col-span-7 att-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold tracking-tight">Live Attendance Roster</h3>
              <p className="text-[11px] att-muted-text">Auto-sync every 4 seconds</p>
            </div>
            <button
              type="button"
              onClick={exportCsv}
              disabled={rows.length === 0}
              className="att-btn-primary !w-auto px-4 py-2 disabled:opacity-40"
            >
              Export CSV
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="att-kpi">
              <p className="text-[10px] font-semibold uppercase tracking-wider att-muted-text">Total</p>
              <p className="text-lg font-bold mt-0.5">{counts.total}</p>
            </div>
            <div className="att-kpi">
              <p className="text-[10px] font-semibold uppercase tracking-wider att-accent-text">Scanned</p>
              <p className="text-lg font-bold mt-0.5">{counts.scanned}</p>
            </div>
            <div className="att-kpi">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">Pending</p>
              <p className="text-lg font-bold mt-0.5 text-amber-400">{counts.pending}</p>
            </div>
            <div className="att-kpi">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">Present</p>
              <p className="text-lg font-bold mt-0.5 text-emerald-400">{counts.present}</p>
            </div>
            <div className="att-kpi">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-400">Absent</p>
              <p className="text-lg font-bold mt-0.5 text-rose-400">{counts.absent}</p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)] att-muted-text">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Roll</th>
                  <th className="py-2.5 px-3 font-semibold">Student</th>
                  <th className="py-2.5 px-3 font-semibold">Mode</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {rows.map((r) => (
                  <tr key={r.student_id} className="hover:bg-[var(--bg-elevated)] transition-colors">
                    <td className="py-2.5 px-3 font-mono att-muted-text">{r.roll_no || "-"}</td>
                    <td className="py-2.5 px-3 font-medium">{r.name}</td>
                    <td className="py-2.5 px-3 uppercase att-muted-text">{r.method}</td>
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
                        {r.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => markStudent(r.student_id, "present")}
                          className="rounded-lg border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-1 text-emerald-400 cursor-pointer"
                        >
                          Present
                        </button>
                        <button
                          type="button"
                          onClick={() => markStudent(r.student_id, "absent")}
                          className="rounded-lg border border-rose-500/35 bg-rose-500/15 hover:bg-rose-500/25 px-2.5 py-1 text-rose-400 cursor-pointer"
                        >
                          Absent
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteStudent(r.student_id, r.name)}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-rose-500/50 hover:text-rose-400 px-2.5 py-1 att-muted-text cursor-pointer transition"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan="5" className="py-8 text-center att-muted-text">
                      Aa department/semester mate students nathi.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}