import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  Camera,
  Check,
  Copy,
  Database,
  Globe,
  History,
  KeyRound,
  Loader2,
  Mail,
  Pencil,
  Shield,
  Users,
  X,
} from "lucide-react";

const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

function getInitials(name = "WS") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "WS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function CompanyProfilePage({
  authFetch,
  user,
  onBack,
  onWorkspaceUpdated,
}) {
  const [workspace, setWorkspace] = useState(null);
  const [stats, setStats] = useState({
    member_count: 0,
    table_count: 0,
    query_count: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savedToast, setSavedToast] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Edit mode state (Admins only)
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    logo_url: "",
    industry: "",
    website: "",
    contact_email: "",
    description: "",
  });

  const fileInputRef = useRef(null);
  const isAdmin = user?.role === "admin";

  const loadWorkspace = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await authFetch(`${API_BASE}/workspace`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Failed to load workspace profile.");
      }
      setWorkspace(data.workspace);
      setStats(data.stats || { member_count: 0, table_count: 0, query_count: 0 });
      setForm({
        name: data.workspace?.name || "",
        logo_url: data.workspace?.logo_url || "",
        industry: data.workspace?.industry || "",
        website: data.workspace?.website || "",
        contact_email: data.workspace?.contact_email || "",
        description: data.workspace?.description || "",
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, []);

  const handleCopyCode = () => {
    if (!workspace?.join_code) return;
    navigator.clipboard.writeText(workspace.join_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1500);
  };

  // Convert a small logo image (<= 200 KB) to base64 so it persists in Neon Postgres
  const handleLogoFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image file (PNG, JPG, WebP, or SVG).");
      return;
    }
    if (file.size > 200 * 1024) {
      setError("Image must be under 200 KB. Try a smaller file or paste an image URL.");
      return;
    }
    setError("");
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({ ...prev, logo_url: String(reader.result || "") }));
      setEditing(true);
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;

    setSaving(true);
    setError("");
    try {
      const res = await authFetch(`${API_BASE}/workspace`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Failed to update workspace.");
      }
      setWorkspace(data.workspace);
      setEditing(false);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
      onWorkspaceUpdated?.(data.workspace);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const activeLogo = editing ? form.logo_url : workspace?.logo_url;
  const activeName = workspace?.name || user?.org_name || "Workspace";

  return (
    <div className="min-h-dvh w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      {/* Crisp Executive Top Bar */}
      <header className="sticky top-0 z-20 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-100/80 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Analytics
            </button>
            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate hidden sm:inline">
              Company Profile
            </span>
          </div>

          {isAdmin && !loading && (
            <div className="flex items-center gap-2">
              {savedToast && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 px-2.5 py-1 rounded-full">
                  <Check className="w-3.5 h-3.5" />
                  Saved
                </span>
              )}
              {!editing ? (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Profile
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setError("");
                    setForm({
                      name: workspace?.name || "",
                      logo_url: workspace?.logo_url || "",
                      industry: workspace?.industry || "",
                      website: workspace?.website || "",
                      contact_email: workspace?.contact_email || "",
                      description: workspace?.description || "",
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {error && (
          <div className="flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-4 py-3 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="py-24 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400" />
            Loading company profile...
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-6">
            {/* Hero Identity Card */}
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
              <div className="h-28 sm:h-32 w-full bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-900 relative">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(99,102,241,0.35),transparent_55%)]" />
              </div>

              <div className="px-5 sm:px-8 pb-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 sm:-mt-12 mb-4">
                  <div className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0">
                    {activeLogo ? (
                      <img
                        src={activeLogo}
                        alt={activeName}
                        className="w-full h-full rounded-2xl object-cover bg-white dark:bg-slate-800 border-4 border-white dark:border-slate-900 shadow-md"
                      />
                    ) : (
                      <div className="w-full h-full rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 border-4 border-white dark:border-slate-900 shadow-md flex items-center justify-center text-white text-2xl sm:text-3xl font-bold tracking-tight">
                        {getInitials(activeName)}
                      </div>
                    )}

                    {isAdmin && (
                      <>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleLogoFile}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          title="Upload company logo (max 200 KB)"
                          className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition cursor-pointer"
                        >
                          <Camera className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Active Workspace
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                      <Shield className="w-3 h-3" />
                      {user?.role}
                    </span>
                  </div>
                </div>

                {editing ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                        Company Name
                      </label>
                      <input
                        type="text"
                        required
                        value={form.name}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, name: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                        Industry
                      </label>
                      <input
                        type="text"
                        value={form.industry}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, industry: e.target.value }))
                        }
                        placeholder="e.g., E-Commerce, FinTech, SaaS"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                        Logo Image URL (or click camera icon to upload)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={form.logo_url}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, logo_url: e.target.value }))
                          }
                          placeholder="https://example.com/logo.png"
                          className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        {form.logo_url && (
                          <button
                            type="button"
                            onClick={() =>
                              setForm((p) => ({ ...p, logo_url: "" }))
                            }
                            className="px-3 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 hover:bg-red-100 dark:hover:bg-red-500/20 cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                      {activeName}
                    </h1>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5" />
                      {workspace?.industry || "Analytics Workspace"}
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* Live Workspace KPI Row */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { label: "Team Members", value: stats.member_count, icon: Users },
                { label: "Accessible Tables", value: stats.table_count, icon: Database },
                { label: "Logged Queries", value: stats.query_count, icon: History },
              ].map(({ label, value, icon: Icon }) => (
                <div
                  key={label}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-5 py-4 flex items-center justify-between shadow-xs"
                >
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {label}
                    </p>
                    <p className="text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
                      {value}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
              ))}
            </section>

            {/* Details + Workspace Access Split */}
            <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 shadow-xs">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white pb-3 border-b border-slate-100 dark:border-slate-800">
                  Organization Details
                </h2>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    About
                  </label>
                  {editing ? (
                    <textarea
                      rows={3}
                      value={form.description}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, description: e.target.value }))
                      }
                      placeholder="Brief summary of your company or analytics team..."
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                    />
                  ) : (
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {workspace?.description ||
                        "No company description added yet. Admins can click Edit Profile to add details."}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      <Globe className="w-3.5 h-3.5" />
                      Website
                    </label>
                    {editing ? (
                      <input
                        type="text"
                        value={form.website}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, website: e.target.value }))
                        }
                        placeholder="https://yourcompany.com"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    ) : workspace?.website ? (
                      <a
                        href={
                          workspace.website.startsWith("http")
                            ? workspace.website
                            : `https://${workspace.website}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline break-all"
                      >
                        {workspace.website}
                      </a>
                    ) : (
                      <p className="text-sm text-slate-400 dark:text-slate-500">
                        Not provided
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      <Mail className="w-3.5 h-3.5" />
                      Contact Email
                    </label>
                    {editing ? (
                      <input
                        type="email"
                        value={form.contact_email}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            contact_email: e.target.value,
                          }))
                        }
                        placeholder="team@yourcompany.com"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    ) : workspace?.contact_email ? (
                      <a
                        href={`mailto:${workspace.contact_email}`}
                        className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline break-all"
                      >
                        {workspace.contact_email}
                      </a>
                    ) : (
                      <p className="text-sm text-slate-400 dark:text-slate-500">
                        Not provided
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      Created
                    </label>
                    <p className="text-sm text-slate-700 dark:text-slate-300">
                      {workspace?.created_at
                        ? new Date(workspace.created_at).toLocaleDateString(
                            undefined,
                            {
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                            }
                          )
                        : "—"}
                    </p>
                  </div>
                </div>

                {editing && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white transition cursor-pointer"
                    >
                      {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      {saving ? "Saving..." : "Save Changes"}
                    </button>
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-xs h-fit">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white pb-3 border-b border-slate-100 dark:border-slate-800">
                  Workspace Access
                </h2>

                {isAdmin && workspace?.join_code ? (
                  <div className="space-y-2.5">
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <KeyRound className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                      Teammate Invite Code
                    </label>
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 px-3 py-2.5">
                      <span className="font-mono text-sm font-bold tracking-wider text-indigo-700 dark:text-indigo-300">
                        {workspace.join_code}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 cursor-pointer"
                      >
                        {copiedCode ? (
                          <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {copiedCode ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Anyone who enters this code during Sign Up joins{" "}
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {activeName}
                      </span>{" "}
                      as a read-only Viewer.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    You are a{" "}
                    <span className="font-semibold uppercase text-slate-700 dark:text-slate-200">
                      {user?.role}
                    </span>{" "}
                    in this workspace. Contact your workspace Admin to update
                    company details or invite teammates.
                  </p>
                )}
              </div>
            </section>
          </form>
        )}
      </main>
    </div>
  );
}