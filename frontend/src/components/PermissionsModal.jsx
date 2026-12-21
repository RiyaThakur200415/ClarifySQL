import { useEffect, useState } from "react";
import {
  AlertCircle,
  Building2,
  Check,
  Copy,
  History,
  Loader2,
  RefreshCw,
  Shield,
  Table2,
  UserPlus,
  Users,
  X,
} from "lucide-react";

const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const STATUS_STYLES = {
  completed:
    "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30",
  blocked_rbac:
    "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
  error:
    "bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/30",
};

export default function PermissionsModal({
  isOpen,
  onClose,
  authFetch,
  onPermissionsChanged,
}) {
  const [activeTab, setActiveTab] = useState("permissions"); // "permissions" | "users" | "logs"
  const [matrix, setMatrix] = useState([]);
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [workspace, setWorkspace] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Local state for the "+ Add Teammate" inline form inside the Users tab
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState("viewer");
  const [addingUser, setAddingUser] = useState(false);

  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState(null);
  const [error, setError] = useState("");

  const loadTabData = async (tab) => {
    setLoading(true);
    setError("");
    try {
      if (tab === "permissions") {
        const res = await authFetch(`${API_BASE}/admin/permissions`);
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || "Failed to load permissions.");
        }
        const data = await res.json();
        setMatrix(data.matrix || []);
        if (data.workspace) setWorkspace(data.workspace);
      } else if (tab === "users") {
        const res = await authFetch(`${API_BASE}/admin/users`);
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || "Failed to load users.");
        }
        const data = await res.json();
        setUsers(data.users || []);
        if (data.workspace) setWorkspace(data.workspace);
      } else if (tab === "logs") {
        const res = await authFetch(`${API_BASE}/admin/audit-logs?limit=50`);
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || "Failed to load audit logs.");
        }
        const data = await res.json();
        setLogs(data.logs || []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadTabData(activeTab);
    }
  }, [isOpen, activeTab]);

  const handleCopyJoinCode = () => {
    if (!workspace?.join_code) return;
    navigator.clipboard.writeText(workspace.join_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1500);
  };

  const handleAddTeammate = async (e) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim() || newPassword.length < 6) return;

    setAddingUser(true);
    setError("");
    try {
      const res = await authFetch(`${API_BASE}/admin/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: newName.trim(),
          email: newEmail.trim().toLowerCase(),
          password: newPassword,
          role: newRole,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Failed to add teammate.");
      }

      // Append the newly created teammate right into the table
      setUsers((prev) => [...prev, data.user]);
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("viewer");
      setShowAddForm(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setAddingUser(false);
    }
  };

  const handleToggle = async (tableName, role, currentAllowed) => {
    const nextAllowed = !currentAllowed;
    const key = `${tableName}:${role}`;
    setSavingKey(key);
    setError("");

    setMatrix((prev) =>
      prev.map((row) =>
        row.table_name === tableName ? { ...row, [role]: nextAllowed } : row
      )
    );

    try {
      const res = await authFetch(`${API_BASE}/admin/permissions`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          table_name: tableName,
          allowed: nextAllowed,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || "Failed to update permission.");
      }
      onPermissionsChanged?.();
    } catch (err) {
      setMatrix((prev) =>
        prev.map((row) =>
          row.table_name === tableName ? { ...row, [role]: currentAllowed } : row
        )
      );
      setError(err.message);
    } finally {
      setSavingKey(null);
    }
  };

  const handleRoleChange = async (userId, nextRole, prevRole) => {
    const key = `user:${userId}`;
    setSavingKey(key);
    setError("");

    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, role: nextRole } : u))
    );

    try {
      const res = await authFetch(`${API_BASE}/admin/users/${userId}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || "Failed to update user role.");
      }
    } catch (err) {
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role: prevRole } : u))
      );
      setError(err.message);
    } finally {
      setSavingKey(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-3xl max-h-[90dvh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden transition-colors">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-100 dark:border-indigo-500/30 flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                Admin Console
                {workspace?.name ? ` · ${workspace.name}` : ""}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Manage table permissions, teammates, invite code, and live audit logs.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin console"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="px-4 sm:px-6 pt-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto">
            {[
              { id: "permissions", label: "Permissions", icon: Shield },
              { id: "users", label: "Users", icon: Users },
              { id: "logs", label: "Audit Logs", icon: History },
            ].map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap cursor-pointer ${
                    active
                      ? "border-indigo-600 dark:border-indigo-400 text-indigo-700 dark:text-indigo-300"
                      : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => loadTabData(activeTab)}
            title="Refresh tab"
            className="p-1.5 mb-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 transition cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-3 py-2 text-xs text-red-700 dark:text-red-300 break-words">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400" />
              Loading {activeTab}...
            </div>
          ) : activeTab === "permissions" ? (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-sm min-w-[420px]">
                <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 sm:px-4 py-2.5 sm:py-3 font-semibold whitespace-nowrap">
                      Table
                    </th>
                    <th className="px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-center whitespace-nowrap">
                      Viewer
                    </th>
                    <th className="px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-center whitespace-nowrap">
                      Analyst
                    </th>
                    <th className="px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-center whitespace-nowrap">
                      Admin
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {matrix.map((row) => (
                    <tr
                      key={row.table_name}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-3 sm:px-4 py-2.5 sm:py-3 font-mono text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Table2 className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
                          <span>{row.table_name}</span>
                        </div>
                      </td>

                      {["viewer", "analyst"].map((role) => {
                        const allowed = row[role];
                        const isSaving =
                          savingKey === `${row.table_name}:${role}`;
                        return (
                          <td
                            key={role}
                            className="px-3 sm:px-4 py-2.5 sm:py-3 text-center whitespace-nowrap"
                          >
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() =>
                                handleToggle(row.table_name, role, allowed)
                              }
                              className={`inline-flex items-center justify-center w-11 h-6 rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                                allowed
                                  ? "bg-indigo-600"
                                  : "bg-slate-200 dark:bg-slate-700"
                              }`}
                              title={`${allowed ? "Revoke" : "Grant"} ${row.table_name} for ${role}`}
                            >
                              <span
                                className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                                  allowed
                                    ? "translate-x-2.5"
                                    : "-translate-x-2.5"
                                }`}
                              />
                            </button>
                          </td>
                        );
                      })}

                      <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-center whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                          <Check className="w-3 h-3" />
                          Full
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : activeTab === "users" ? (
            <div className="space-y-4">
              {/* Shareable Workspace Join Code + Add Teammate Trigger */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 px-4 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Building2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                      {workspace?.name || "Workspace"} Invite Code
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Share{" "}
                      <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/30">
                        {workspace?.join_code || "—"}
                      </span>{" "}
                      so teammates can join via Sign Up.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyJoinCode}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 hover:bg-indigo-100/70 dark:hover:bg-indigo-500/20 transition cursor-pointer"
                  >
                    {copiedCode ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedCode ? "Copied" : "Copy Code"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddForm((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Add Teammate
                  </button>
                </div>
              </div>

              {/* Inline Add Teammate Form */}
              {showAddForm && (
                <form
                  onSubmit={handleAddTeammate}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-3"
                >
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Add a teammate directly to {workspace?.name || "this workspace"}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Full name"
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                    />
                    <input
                      type="email"
                      required
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="Email address"
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Temp password (6+ chars)"
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                    />
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-400 cursor-pointer"
                    >
                      <option value="viewer">viewer (read-only)</option>
                      <option value="analyst">analyst (CSV + rules)</option>
                      <option value="admin">admin (full access)</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddForm(false)}
                      className="px-3 py-1.5 rounded-lg text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={addingUser}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white cursor-pointer"
                    >
                      {addingUser && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      {addingUser ? "Adding..." : "Create Account"}
                    </button>
                  </div>
                </form>
              )}

              {/* Users Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm min-w-[460px]">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 sm:px-4 py-2.5 sm:py-3 font-semibold whitespace-nowrap">
                        User
                      </th>
                      <th className="px-3 sm:px-4 py-2.5 sm:py-3 font-semibold whitespace-nowrap">
                        Email
                      </th>
                      <th className="px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-right whitespace-nowrap">
                        Role
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {users.map((u) => (
                      <tr
                        key={u.id}
                        className="hover:bg-slate-50/60 dark:hover:bg-slate-800/50"
                      >
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {u.username || "—"}
                        </td>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-slate-600 dark:text-slate-400 font-mono text-xs whitespace-nowrap">
                          {u.email}
                        </td>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right whitespace-nowrap">
                          <select
                            value={u.role}
                            disabled={savingKey === `user:${u.id}`}
                            onChange={(e) =>
                              handleRoleChange(u.id, e.target.value, u.role)
                            }
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 focus:border-indigo-400 focus:outline-none cursor-pointer disabled:opacity-60"
                          >
                            <option value="viewer">viewer</option>
                            <option value="analyst">analyst</option>
                            <option value="admin">admin</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : logs.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              No audit logs yet. Ask a question to see live entries appear here.
            </div>
          ) : (
            <div className="space-y-2.5">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-3 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold border ${
                          STATUS_STYLES[log.status] ||
                          "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        {log.status}
                      </span>
                      <span className="font-mono text-slate-700 dark:text-slate-300">
                        {log.user_email || "unknown"}
                      </span>
                      <span className="uppercase text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                        {log.user_role}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">
                      {log.latency_ms != null
                        ? `${(log.latency_ms / 1000).toFixed(2)}s · `
                        : ""}
                      {log.row_count} rows ·{" "}
                      {new Date(log.created_at).toLocaleString()}
                    </div>
                  </div>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200 break-words">
                    {log.question}
                  </p>
                  {log.sql_query && (
                    <pre className="p-2 rounded-lg bg-slate-900 dark:bg-slate-950 dark:border dark:border-slate-800 text-emerald-300 text-[11px] font-mono overflow-x-auto">
                      {log.sql_query}
                    </pre>
                  )}
                  {log.error_message && (
                    <p className="text-[11px] text-red-600 dark:text-red-400 break-words">
                      {log.error_message}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-4 sm:px-6 py-3 sm:py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Changes save directly to your database and take effect immediately.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2 sm:py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}