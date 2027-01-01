import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import AdminDashboard from "./components/AdminDashboard";
import StudentDashboard from "./components/StudentDashboard";
import "./styles/attendance.css";

const API = axios.create({ baseURL: "http://127.0.0.1:5000/api" });

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem("theme") || "dark");
  const [mode, setMode] = useState("login");
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem("user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [role, setRole] = useState("student");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rollNo, setRollNo] = useState("");
  const [department, setDepartment] = useState("CE");
  const [semester, setSemester] = useState(1);

  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
    setMsg("");
    setErr("");
  }, []);

  useEffect(() => {
    const id = API.interceptors.response.use(
      (res) => res,
      (error) => {
        if (error.response?.status === 401) logout();
        return Promise.reject(error);
      }
    );
    return () => API.interceptors.response.eject(id);
  }, [logout]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMsg("");
    setErr("");
    setLoading(true);
    try {
      if (mode === "register") {
        const payload = {
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          role,
        };
        if (role === "student") {
          payload.roll_no = rollNo.trim();
          payload.department = department.trim();
          payload.semester = Number(semester) || 1;
        }
        await API.post("/auth/register", payload);
        setMsg("Account banai gayu. Have login karo.");
        setMode("login");
        setPassword("");
      } else {
        const { data } = await API.post("/auth/login", {
          email: email.trim().toLowerCase(),
          password,
        });
        localStorage.setItem("token", data.token);
        localStorage.setItem("user", JSON.stringify(data.user));
        setUser(data.user);
      }
    } catch (ex) {
      setErr(ex.response?.data?.error || "Request failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen">
      {/* 3D Ambient Mesh Background */}
      <div className="mesh-bg">
        <div className="mesh-grid" />
        <div className="mesh-orb mesh-orb-1" />
        <div className="mesh-orb mesh-orb-2" />
        <div className="mesh-orb mesh-orb-3" />
      </div>

      <div className="relative z-10 min-h-screen">
        {user ? (
          <div className="p-4 sm:p-6">
            <div className="mx-auto max-w-6xl space-y-5">
              {user.role === "admin" ? (
                <>
                  <header className="att-card px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-xl bg-linear-to-br from-emerald-400 to-teal-600 flex items-center justify-center text-sm font-bold text-zinc-950 shadow-lg shadow-emerald-500/20">
                        {user.name?.charAt(0)?.toUpperCase() || "A"}
                      </div>
                      <div>
                        <h2 className="text-sm font-semibold tracking-tight">{user.name}</h2>
                        <div className="flex items-center gap-1.5">
                          <span className="live-dot" />
                          <p className="text-[10px] font-semibold uppercase tracking-widest att-accent-text">
                            Admin Console
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={toggleTheme}
                        className="att-btn-ghost px-3 py-1.5"
                      >
                        {theme === "dark" ? "Light Mode" : "Dark Mode"}
                      </button>
                      <button
                        type="button"
                        onClick={logout}
                        className="att-btn-ghost px-3 py-1.5"
                      >
                        Logout
                      </button>
                    </div>
                  </header>
                  <AdminDashboard />
                </>
              ) : (
                <StudentDashboard user={user} onLogout={logout} />
              )}
            </div>
          </div>
        ) : (
          <div className="min-h-screen flex items-center justify-center p-4">
            <div className="w-full max-w-md att-card p-6 sm:p-7 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-lg font-bold tracking-tight">Smart Attendance</h1>
                  <p className="text-xs att-muted-text">Geo-fenced QR & Face Verification</p>
                </div>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="att-btn-ghost px-2.5 py-1.5"
                >
                  {theme === "dark" ? "Light" : "Dark"}
                </button>
              </div>

<div className="grid grid-cols-2 gap-2 p-1 rounded-xl border border-(--border-subtle) bg-(--bg-input)">
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setErr("");
                    setMsg("");
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold cursor-pointer transition ${
                    mode === "login"
                      ? "bg-emerald-500 text-zinc-950 shadow-sm"
                      : "att-muted-text"
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("register");
                    setErr("");
                    setMsg("");
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold cursor-pointer transition ${
                    mode === "register"
                      ? "bg-emerald-500 text-zinc-950 shadow-sm"
                      : "att-muted-text"
                  }`}
                >
                  Register
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                {mode === "register" && (
                  <>
                    <input
                      required
                      className="att-input"
                      placeholder="Full Name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                    <select className="att-input" value={role} onChange={(e) => setRole(e.target.value)}>
                      <option value="student">Student</option>
                      <option value="admin">Admin</option>
                    </select>
                    {role === "student" && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          required
                          className="att-input"
                          placeholder="Roll No"
                          value={rollNo}
                          onChange={(e) => setRollNo(e.target.value)}
                        />
                        <input
                          required
                          className="att-input"
                          placeholder="Dept (CE)"
                          value={department}
                          onChange={(e) => setDepartment(e.target.value)}
                        />
                        <select
                          className="att-input"
                          value={semester}
                          onChange={(e) => setSemester(e.target.value)}
                        >
                          {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                            <option key={s} value={s}>
                              Sem {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </>
                )}

                <input
                  required
                  type="email"
                  className="att-input"
                  placeholder="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <input
                  required
                  type="password"
                  className="att-input"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />

                <button type="submit" disabled={loading} className="att-btn-primary disabled:opacity-50">
                  {loading ? "Please wait..." : mode === "login" ? "Sign In" : "Create Account"}
                </button>
              </form>

              {msg && (
                <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-500">
                  {msg}
                </p>
              )}
              {err && (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
                  {err}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}