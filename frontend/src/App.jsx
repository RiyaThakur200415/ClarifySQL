import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  Code2,
  Layers,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  RotateCcw,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import SchemaSidebar from "./components/SchemaSidebar";
import VoiceRecorder from "./components/VoiceRecorder";
import ResultCard from "./components/ResultCard";
import AuthScreen from "./components/AuthScreen";
import PermissionsModal from "./components/PermissionsModal";
import CompanyProfilePage from "./components/CompanyProfilePage";

const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

function getWorkspaceInitials(name = "WS") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "WS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function App() {
  const [token, setToken] = useState(() =>
    localStorage.getItem("clarifysql_token")
  );
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("clarifysql_user"));
    } catch {
      return null;
    }
  });

  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState("idle"); // "idle" | "listening" | "transcribing"
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [showPermissions, setShowPermissions] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Switch between main chat workspace and full-page Company Profile
  const [activeView, setActiveView] = useState("chat"); // "chat" | "company"
  const [workspace, setWorkspace] = useState(null);

  // Load saved color mode from localStorage (defaults to "light" on first visit)
  const [theme, setTheme] = useState(
    () => localStorage.getItem("clarifysql_theme") || "light"
  );

  // Sync Tailwind's "dark" class on <html> so every dark:* style updates instantly
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem("clarifysql_theme", theme);
  }, [theme]);

  const toggleTheme = () =>
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));

  const [threadId, setThreadId] = useState(() => crypto.randomUUID());
  const [schema, setSchema] = useState({
    tables: [],
    business_definitions: [],
  });

  // Persist pinned queries in browser localStorage across refreshes and New Chat
  const [pinnedQueries, setPinnedQueries] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("clarifysql_pinned_queries") || "[]"
      );
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem(
      "clarifysql_pinned_queries",
      JSON.stringify(pinnedQueries)
    );
  }, [pinnedQueries]);

  const togglePinQuery = (question) => {
    if (!question) return;
    setPinnedQueries((prev) =>
      prev.includes(question)
        ? prev.filter((q) => q !== question)
        : [question, ...prev]
    );
  };

  const messagesEndRef = useRef(null);

  const handleAuthSuccess = (newToken, newUser) => {
    localStorage.setItem("clarifysql_token", newToken);
    localStorage.setItem("clarifysql_user", JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    localStorage.removeItem("clarifysql_token");
    localStorage.removeItem("clarifysql_user");
    setToken(null);
    setUser(null);
    setMessages([]);
    setSchema({ tables: [], business_definitions: [] });
    setSidebarOpen(false);
    setActiveView("chat");
    setWorkspace(null);
    setThreadId(crypto.randomUUID());
  };

  const authFetch = async (url, options = {}) => {
    const res = await fetch(url, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: `Bearer ${token}`,
      },
    });
    if (res.status === 401) {
      handleLogout();
      throw new Error("Session expired. Please sign in again.");
    }
    return res;
  };

  const fetchSchema = async () => {
    try {
      const res = await authFetch(`${API_BASE}/schema`);
      if (!res.ok) throw new Error("Failed to load schema");
      const data = await res.json();
      setSchema({
        tables: data.tables || [],
        business_definitions: data.business_definitions || [],
      });
    } catch (err) {
      console.error("Schema fetch error:", err);
    }
  };

  const fetchWorkspace = async () => {
    try {
      const res = await authFetch(`${API_BASE}/workspace`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.workspace) setWorkspace(data.workspace);
    } catch (err) {
      console.error("Workspace fetch error:", err);
    }
  };

  useEffect(() => {
    if (token) {
      fetchSchema();
      fetchWorkspace();
    }
  }, [token]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const handleNewChat = () => {
    setMessages([]);
    setInput("");
    setThreadId(crypto.randomUUID());
  };

  // Build recent conversation history for multi-turn follow-up queries
  const buildHistory = () => {
    const turns = [];
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      if (msg.role === "result") {
        const prevUser = [...messages]
          .slice(0, i)
          .reverse()
          .find((m) => m.role === "user");
        turns.push({
          question: prevUser?.content || "",
          sql: msg.data?.sql || "",
          answer: msg.data?.explanation || "",
        });
      }
    }
    return turns.slice(-3);
  };

  const pushApiResponse = (data) => {
    if (data.status === "needs_clarification") {
      setMessages((prev) => [
        ...prev,
        {
          role: "clarification",
          reason: data.reason || "",
          questions: data.questions || [],
          selectedAnswers: {},
          resolved: false,
        },
      ]);
    } else if (data.status === "chat") {
      setMessages((prev) => [
        ...prev,
        {
          role: "chat",
          content: data.reply || "Hello! How can I help you today?",
        },
      ]);
    } else {
      setMessages((prev) => [
        ...prev,
        {
          role: "result",
          data,
        },
      ]);
    }
  };

  const handleSend = async (overrideText) => {
    const query = (
      typeof overrideText === "string" ? overrideText : input
    ).trim();
    if (!query || loading) return;

    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: query }]);
    setLoading(true);

    try {
      const res = await authFetch(`${API_BASE}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: query,
          thread_id: threadId,
          history: buildHistory(),
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || `Server error (${res.status})`);
      }

      const data = await res.json();
      pushApiResponse(data);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "error",
          content: `Request failed: ${err.message}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleClarifyOption = async (msgIndex, questionText, option) => {
    if (loading) return;

    const targetMsg = messages[msgIndex];
    if (!targetMsg || targetMsg.resolved) return;

    const nextAnswers = {
      ...(targetMsg.selectedAnswers || {}),
      [questionText]: option,
    };

    const allAnswered = targetMsg.questions.every(
      (q) => nextAnswers[q.question]
    );

    if (!allAnswered) {
      setMessages((prev) =>
        prev.map((m, idx) =>
          idx === msgIndex ? { ...m, selectedAnswers: nextAnswers } : m
        )
      );
      return;
    }

    const answersPayload = targetMsg.questions.map((q) => ({
      question: q.question,
      answer: nextAnswers[q.question],
    }));
    const summaryText = answersPayload.map((a) => a.answer).join(" • ");

    setMessages((prev) => [
      ...prev.map((m, idx) =>
        idx === msgIndex
          ? { ...m, selectedAnswers: nextAnswers, resolved: true }
          : m
      ),
      { role: "user", content: summaryText },
    ]);
    setLoading(true);

    try {
      const res = await authFetch(`${API_BASE}/clarify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          thread_id: threadId,
          answers: answersPayload,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || `Server error (${res.status})`);
      }

      const data = await res.json();
      pushApiResponse(data);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "error",
          content: `Clarification failed: ${err.message}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleUploadCsv = async (file) => {
    if (!file) return;
    setUploadingCsv(true);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await authFetch(`${API_BASE}/upload-csv`, {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || `Upload failed (${res.status})`);
      }

      const data = await res.json();

      setSchema({
        tables: data.tables || [],
        business_definitions: data.business_definitions || [],
      });

      const uploadedTable = (data.tables || []).find(
        (t) => (t.table_name || t.name) === data.table_name
      );
      const cols = uploadedTable?.columns || [];

      const textCol = cols.find(
        (c) => (c.type || "").toUpperCase() === "TEXT"
      )?.name;
      const numCol = cols.find(
        (c) =>
          ["INTEGER", "REAL", "NUMBER"].includes(
            (c.type || "").toUpperCase()
          ) &&
          !c.name.toLowerCase().endsWith("id") &&
          !c.name.toLowerCase().endsWith("year")
      )?.name;

      const suggestions = [
        textCol && numCol
          ? `Compare total ${numCol} by ${textCol} in ${data.table_name}`
          : `Show top 10 rows from ${data.table_name}`,
        textCol
          ? `How many records are in each ${textCol} in ${data.table_name}?`
          : `Count total rows in ${data.table_name}`,
        numCol
          ? `What is the average and maximum ${numCol} in ${data.table_name}?`
          : `Summarize ${data.table_name}`,
      ];

      setMessages((prev) => [
        ...prev,
        {
          role: "csv_uploaded",
          tableName: data.table_name,
          rowCount: data.row_count,
          columns: cols,
          suggestions,
        },
      ]);
      setSidebarOpen(false);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "error",
          content: `CSV upload error: ${err.message}`,
        },
      ]);
    } finally {
      setUploadingCsv(false);
    }
  };

  const handleDeleteTable = async (tableName) => {
    try {
      const res = await authFetch(
        `${API_BASE}/table/${encodeURIComponent(tableName)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || `Delete failed (${res.status})`);
      }
      const data = await res.json();
      setSchema({
        tables: data.tables || [],
        business_definitions: data.business_definitions || [],
      });
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "error",
          content: `Delete error: ${err.message}`,
        },
      ]);
    }
  };

  const handleAddRule = async (title, definition) => {
    try {
      const res = await authFetch(`${API_BASE}/rules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, definition }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || `Failed to add rule (${res.status})`);
      }
      const data = await res.json();
      setSchema({
        tables: data.tables || [],
        business_definitions: data.business_definitions || [],
      });
      return true;
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "error", content: `Rule error: ${err.message}` },
      ]);
      return false;
    }
  };

  const handleDeleteRule = async (ruleIndex) => {
    try {
      const res = await authFetch(`${API_BASE}/rules/${ruleIndex}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(
          errData.detail || `Failed to delete rule (${res.status})`
        );
      }
      const data = await res.json();
      setSchema({
        tables: data.tables || [],
        business_definitions: data.business_definitions || [],
      });
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "error", content: `Rule error: ${err.message}` },
      ]);
    }
  };

  if (!token || !user) {
    return <AuthScreen onAuthSuccess={handleAuthSuccess} />;
  }

  // Full-page executive Company Profile view when user clicks the corner avatar
  if (activeView === "company") {
    return (
      <CompanyProfilePage
        authFetch={authFetch}
        user={user}
        onBack={() => setActiveView("chat")}
        onWorkspaceUpdated={(updatedOrg) => {
          setWorkspace(updatedOrg);
          const nextUser = { ...user, org_name: updatedOrg.name };
          setUser(nextUser);
          localStorage.setItem("clarifysql_user", JSON.stringify(nextUser));
        }}
      />
    );
  }

  return (
    <div className="h-dvh flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden relative transition-colors">
      {/* Desktop Sidebar (always visible on lg+) */}
      <div className="hidden lg:flex h-full shrink-0">
        <SchemaSidebar
          schema={schema}
          onSelectSample={handleSend}
          onUploadCsv={handleUploadCsv}
          isUploadingCsv={uploadingCsv}
          onDeleteTable={handleDeleteTable}
          onAddRule={handleAddRule}
          onDeleteRule={handleDeleteRule}
          pinnedQueries={pinnedQueries}
          onUnpinQuery={togglePinQuery}
          userRole={user?.role}
        />
      </div>

      {/* Mobile / Tablet Slide-In Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-50 flex h-full max-w-[85vw]">
            <SchemaSidebar
              schema={schema}
              onSelectSample={(q) => {
                handleSend(q);
                setSidebarOpen(false);
              }}
              onUploadCsv={handleUploadCsv}
              isUploadingCsv={uploadingCsv}
              onDeleteTable={handleDeleteTable}
              onAddRule={handleAddRule}
              onDeleteRule={handleDeleteRule}
              pinnedQueries={pinnedQueries}
              onUnpinQuery={togglePinQuery}
              userRole={user?.role}
            />
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close menu"
              className="absolute top-3 right-3 p-1.5 rounded-lg bg-slate-800/80 text-white hover:bg-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace (switches smoothly between light gradient and dark slate) */}
      <div className="flex-1 flex flex-col relative overflow-hidden bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-indigo-50/70 via-white to-violet-50/40 dark:from-slate-900 dark:via-slate-950 dark:to-indigo-950/30 min-w-0 transition-colors">
        {/* Header */}
        <header className="min-h-14 sm:h-16 px-3 sm:px-6 py-2 border-b border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md flex items-center justify-between gap-2 shrink-0 z-10 transition-colors">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-100 dark:border-indigo-900 items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                Analytics Assistant
              </h1>
              <p className="hidden md:block text-xs text-slate-500 dark:text-slate-400 truncate">
                Ask by text or voice in any language—ambiguous queries are clarified before running SQL.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Light / Dark Mode Toggle Button */}
            <button
              type="button"
              onClick={toggleTheme}
              title={
                theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              aria-label="Toggle color mode"
              className="inline-flex items-center justify-center p-1.5 sm:px-2.5 sm:py-1.5 rounded-full text-xs font-medium bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-amber-300 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
            >
              {theme === "dark" ? (
                <Sun className="w-3.5 h-3.5" />
              ) : (
                <Moon className="w-3.5 h-3.5" />
              )}
            </button>

            {messages.length > 0 && (
              <button
                onClick={handleNewChat}
                title="New Chat"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-medium bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-xs transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span className="hidden sm:inline">New Chat</span>
              </button>
            )}
            <div className="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Read-Only SQLite Guardrails Active
            </div>
            {user.role === "admin" && (
              <button
                type="button"
                onClick={() => setShowPermissions(true)}
                title="Permissions"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-medium bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 transition-colors cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Permissions</span>
              </button>
            )}
            <span className="px-2 sm:px-2.5 py-1 rounded-full text-[10px] sm:text-xs font-semibold uppercase tracking-wide bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
              {user.role}
            </span>
            <button
              onClick={handleLogout}
              title={`Signed in as ${user.email}`}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-medium bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/50 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>

            {/* Clickable Company Workspace Profile Avatar */}
            <button
              type="button"
              onClick={() => setActiveView("company")}
              title={`${workspace?.name || user?.org_name || "Company"} Profile`}
              aria-label="Open company profile"
              className="w-8 h-8 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 hover:ring-2 hover:ring-indigo-500/40 transition shrink-0 cursor-pointer flex items-center justify-center bg-gradient-to-br from-blue-600 to-indigo-700 text-white text-[11px] font-bold shadow-xs"
            >
              {workspace?.logo_url ? (
                <img
                  src={workspace.logo_url}
                  alt={workspace.name || "Company"}
                  className="w-full h-full object-cover"
                />
              ) : (
                getWorkspaceInitials(workspace?.name || user?.org_name)
              )}
            </button>
          </div>
        </header>

        {/* Scrollable Chat Area */}
        <main className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 sm:py-6">
          <div className="max-w-4xl mx-auto space-y-4 sm:space-y-5">
            {messages.length === 0 ? (
              <div className="pt-8 sm:pt-12 pb-6 flex flex-col items-center text-center px-2">
                <div className="mb-5 sm:mb-6 flex items-center gap-2.5 sm:gap-3">
                  <div className="w-12 h-11 sm:w-16 sm:h-14 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-center">
                    <BarChart3 className="w-6 h-6 sm:w-7 sm:h-7 text-indigo-500 dark:text-indigo-400" />
                  </div>
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-md flex items-center justify-center">
                    <Layers className="w-7 h-7 sm:w-8 sm:h-8 text-white" />
                  </div>
                  <div className="w-12 h-11 sm:w-16 sm:h-14 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-center">
                    <Sparkles className="w-6 h-6 sm:w-7 sm:h-7 text-indigo-500 dark:text-indigo-400" />
                  </div>
                </div>

                <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-100">
                  Ask a question about your e-commerce data
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 max-w-md">
                  Try a vague question like{" "}
                  <span className="italic text-slate-600 dark:text-slate-300">
                    "Who are our best customers?"
                  </span>{" "}
                  or click the mic to speak.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-6 sm:mt-8 w-full max-w-2xl text-left">
                  <div className="bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 flex items-center justify-center shrink-0">
                      <MessageSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Clarifies your intent
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Asks follow-ups for ambiguous queries
                      </p>
                    </div>
                  </div>

                  <div className="bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 flex items-center justify-center shrink-0">
                      <Code2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Generates safe SQL
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Using your e-commerce schema
                      </p>
                    </div>
                  </div>

                  <div className="bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 flex items-center justify-center shrink-0">
                      <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Delivers analytics
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Answers, tables, and insights
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                if (msg.role === "user") {
                  return (
                    <div key={idx} className="flex justify-end">
                      <div className="bg-indigo-600 text-white px-4 py-2.5 rounded-2xl rounded-br-sm text-sm shadow-sm max-w-[85%] sm:max-w-xl break-words">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                if (msg.role === "csv_uploaded") {
                  return (
                    <div
                      key={idx}
                      className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                          </div>
                          <div>
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              Dataset Ready: {msg.tableName}
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              Added to SQLite and indexed in FAISS for semantic search.
                            </p>
                          </div>
                        </div>
                        <span className="self-start px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                          {msg.rowCount} rows · {msg.columns.length} columns
                        </span>
                      </div>

                      {msg.columns.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                            Detected Columns
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {msg.columns.map((col, cIdx) => {
                              const colName =
                                typeof col === "string" ? col : col.name;
                              const colType =
                                typeof col === "string" ? "" : col.type;
                              return (
                                <span
                                  key={cIdx}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium"
                                >
                                  {colName}
                                  {colType && (
                                    <span className="text-[10px] font-mono text-slate-400 uppercase">
                                      {colType}
                                    </span>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                          Suggested Questions
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {msg.suggestions.map((q, qIdx) => (
                            <button
                              key={qIdx}
                              onClick={() => handleSend(q)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-indigo-50/70 dark:bg-indigo-950/60 hover:bg-indigo-100/80 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800 transition-colors cursor-pointer text-left"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
                              {q}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                }

                if (msg.role === "clarification") {
                  return (
                    <div
                      key={idx}
                      className="bg-white dark:bg-slate-900 border border-amber-200/90 dark:border-amber-800/70 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 text-xs font-semibold uppercase tracking-wider">
                          <Sparkles className="w-4 h-4" />
                          Clarification Needed
                        </div>
                        {msg.reason && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            {msg.reason}
                          </p>
                        )}
                      </div>

                      {msg.questions.map((qItem, qIdx) => (
                        <div key={qIdx} className="space-y-2">
                          <p className="text-sm text-slate-800 dark:text-slate-100 font-medium">
                            {qItem.question}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {(qItem.options || []).map((opt, oIdx) => {
                              const isSelected =
                                msg.selectedAnswers?.[qItem.question] === opt;
                              return (
                                <button
                                  key={oIdx}
                                  disabled={msg.resolved || loading}
                                  onClick={() =>
                                    handleClarifyOption(
                                      idx,
                                      qItem.question,
                                      opt
                                    )
                                  }
                                  className={`px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors ${
                                    isSelected
                                      ? "bg-indigo-600 text-white border-indigo-600"
                                      : msg.resolved
                                      ? "bg-slate-50 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed"
                                      : "bg-indigo-50/70 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 cursor-pointer"
                                  }`}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                }

                if (msg.role === "chat") {
                  return (
                    <div
                      key={idx}
                      className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl px-4 sm:px-5 py-3.5 sm:py-4 shadow-sm text-sm text-slate-700 dark:text-slate-200 leading-relaxed break-words"
                    >
                      {msg.content}
                    </div>
                  );
                }

                if (msg.role === "error") {
                  return (
                    <div
                      key={idx}
                      className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-2xl px-4 sm:px-5 py-3.5 text-xs sm:text-sm text-red-700 dark:text-red-300 break-words"
                    >
                      {msg.content}
                    </div>
                  );
                }

                if (msg.role === "result") {
                  const prevUser = [...messages]
                    .slice(0, idx)
                    .reverse()
                    .find((m) => m.role === "user");
                  const qText = prevUser?.content || "";
                  return (
                    <ResultCard
                      key={idx}
                      data={msg.data}
                      question={qText}
                      isPinned={pinnedQueries.includes(qText)}
                      onTogglePin={togglePinQuery}
                    />
                  );
                }

                return null;
              })
            )}

            {loading && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl px-4 sm:px-5 py-3.5 sm:py-4 shadow-xs inline-flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <Loader2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 animate-spin" />
                Analyzing schema &amp; generating SQL...
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </main>

        {/* Bottom Input Bar */}
        <footer className="px-3 sm:px-6 py-3 sm:py-4 bg-gradient-to-t from-white via-white/90 to-transparent dark:from-slate-950 dark:via-slate-950/90 dark:to-transparent shrink-0 transition-colors">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="max-w-3xl mx-auto flex items-center gap-1.5 sm:gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl p-1.5 sm:p-2 shadow-sm focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:border-indigo-400 transition-all"
          >
            <VoiceRecorder
              onTranscribed={(payload) => {
                const text =
                  typeof payload === "string"
                    ? payload
                    : payload?.english_text ||
                      payload?.original_transcript ||
                      "";
                if (text) handleSend(text);
              }}
              disabled={loading}
              token={token}
              onStatusChange={setVoiceStatus}
            />
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                voiceStatus === "listening"
                  ? "Listening... click red square when done"
                  : voiceStatus === "transcribing"
                  ? "Transcribing & translating..."
                  : "Ask a question..."
              }
              className="flex-1 min-w-0 bg-transparent text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none px-1.5 sm:px-2"
              disabled={loading || voiceStatus !== "idle"}
            />
            <button
              type="submit"
              disabled={!input.trim() || loading || voiceStatus !== "idle"}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 dark:disabled:bg-indigo-900/60 text-white transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </footer>
      </div>

      <PermissionsModal
        isOpen={showPermissions}
        onClose={() => setShowPermissions(false)}
        authFetch={authFetch}
        onPermissionsChanged={fetchSchema}
      />
    </div>
  );
}