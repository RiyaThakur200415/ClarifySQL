import { useEffect, useState } from "react";
import { AlertCircle, Check, Loader2, Shield, Table2, X } from "lucide-react";

const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export default function PermissionsModal({
  isOpen,
  onClose,
  authFetch,
  onPermissionsChanged,
}) {
  const [matrix, setMatrix] = useState([]);
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    const loadPermissions = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await authFetch(`${API_BASE}/admin/permissions`);
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || "Failed to load permissions.");
        }
        const data = await res.json();
        setMatrix(data.matrix || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    loadPermissions();
  }, [isOpen]);

  const handleToggle = async (tableName, role, currentAllowed) => {
    const nextAllowed = !currentAllowed;
    const key = `${tableName}:${role}`;
    setSavingKey(key);
    setError("");

    // Optimistic update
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
      // Revert optimistic update on failure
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

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 truncate">
                Role Permission Matrix
              </h2>
              <p className="text-xs text-slate-500">
                Control which database tables each role can see and query.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close permissions modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 break-words">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              Loading permission matrix...
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-sm min-w-[420px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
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
                <tbody className="divide-y divide-slate-100">
                  {matrix.map((row) => (
                    <tr key={row.table_name} className="hover:bg-slate-50/60">
                      <td className="px-3 sm:px-4 py-2.5 sm:py-3 font-mono text-xs font-medium text-slate-800 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Table2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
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
                                allowed ? "bg-indigo-600" : "bg-slate-200"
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
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <Check className="w-3 h-3" />
                          Full
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-4 sm:px-6 py-3 sm:py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <p className="text-[11px] text-slate-500">
            Changes save directly to <code className="font-mono">auth.db</code>{" "}
            and take effect immediately.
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