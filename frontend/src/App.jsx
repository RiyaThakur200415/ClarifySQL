import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  Code2,
  Layers,
  Loader2,
  LogOut,
  MessageSquare,
  RotateCcw,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import SchemaSidebar from "./components/SchemaSidebar";
import VoiceRecorder from "./components/VoiceRecorder";
import ResultCard from "./components/ResultCard";
import AuthScreen from "./components/AuthScreen";
import PermissionsModal from "./components/PermissionsModal";

const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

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

  useEffect(() => {
    if (token) {
      fetchSchema();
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

  return (
    <div className="h-screen flex bg-slate-50 text-slate-900 overflow-hidden">
      {/* Left Sidebar */}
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

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col relative overflow-hidden bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-indigo-50/70 via-white to-violet-50/40">
        {/* Header */}
        <header className="h-16 px-6 border-b border-slate-200/80 bg-white/80 backdrop-blur-md flex items-center justify-between shrink-0 z-10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center">
              <BarChart3 className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <h1 className="text-sm font-semibold text-slate-900">
                Analytics Assistant
              </h1>
              <p className="text-xs text-slate-500">
                Ask by text or voice in any language—ambiguous queries are clarified before running SQL.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {messages.length > 0 && (
              <button
                onClick={handleNewChat}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 shadow-xs transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                New Chat
              </button>
            )}
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Read-Only SQLite Guardrails Active
            </div>
            {user.role === "admin" && (
              <button
                type="button"
                onClick={() => setShowPermissions(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-colors cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" />
                Permissions
              </button>
            )}
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold uppercase tracking-wide bg-indigo-50 text-indigo-700 border border-indigo-200">
              {user.role}
            </span>
            <button
              onClick={handleLogout}
              title={`Signed in as ${user.email}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-white hover:bg-red-50 text-slate-600 hover:text-red-600 border border-slate-200 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </header>

        {/* Scrollable Chat Area (scrollbar stays at extreme right) */}
        <main className="flex-1 overflow-y-auto px-6 py-6">
          <div className="max-w-4xl mx-auto space-y-5">
            {messages.length === 0 ? (
              /* Empty State */
              <div className="pt-12 pb-6 flex flex-col items-center text-center">
                <div className="mb-6 flex items-center gap-3">
                  <div className="w-16 h-14 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-center">
                    <BarChart3 className="w-7 h-7 text-indigo-500" />
                  </div>
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-md flex items-center justify-center">
                    <Layers className="w-8 h-8 text-white" />
                  </div>
                  <div className="w-16 h-14 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-center">
                    <Sparkles className="w-7 h-7 text-indigo-500" />
                  </div>
                </div>

                <h2 className="text-xl font-semibold text-slate-900">
                  Ask a question about your e-commerce data
                </h2>
                <p className="text-sm text-slate-500 mt-1.5">
                  Try a vague question like{" "}
                  <span className="italic text-slate-600">
                    "Who are our best customers?"
                  </span>{" "}
                  or click the mic to speak.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-8 w-full max-w-2xl text-left">
                  <div className="bg-white/90 border border-slate-200/80 rounded-2xl p-4 shadow-xs flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center shrink-0">
                      <MessageSquare className="w-4 h-4 text-indigo-600" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-800">
                        Clarifies your intent
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Asks follow-ups for ambiguous queries
                      </p>
                    </div>
                  </div>

                  <div className="bg-white/90 border border-slate-200/80 rounded-2xl p-4 shadow-xs flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center shrink-0">
                      <Code2 className="w-4 h-4 text-indigo-600" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-800">
                        Generates safe SQL
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Using your e-commerce schema
                      </p>
                    </div>
                  </div>

                  <div className="bg-white/90 border border-slate-200/80 rounded-2xl p-4 shadow-xs flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center shrink-0">
                      <Layers className="w-4 h-4 text-indigo-600" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-800">
                        Delivers analytics
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Answers, tables, and insights
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* Message Stream */
              messages.map((msg, idx) => {
                if (msg.role === "user") {
                  return (
                    <div key={idx} className="flex justify-end">
                      <div className="bg-indigo-600 text-white px-4 py-2.5 rounded-2xl rounded-br-sm text-sm shadow-sm max-w-xl">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                if (msg.role === "csv_uploaded") {
                  return (
                    <div
                      key={idx}
                      className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                          </div>
                          <div>
                            <h3 className="text-sm font-semibold text-slate-900">
                              Dataset Ready: {msg.tableName}
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Added to SQLite and indexed in FAISS for semantic search.
                            </p>
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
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
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-slate-50 border border-slate-200 text-slate-700 font-medium"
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
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-indigo-50/70 hover:bg-indigo-100/80 text-indigo-700 border border-indigo-200/70 transition-colors cursor-pointer text-left"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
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
                      className="bg-white border border-amber-200/90 rounded-2xl p-5 shadow-sm space-y-4"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-amber-700 text-xs font-semibold uppercase tracking-wider">
                          <Sparkles className="w-4 h-4" />
                          Clarification Needed
                        </div>
                        {msg.reason && (
                          <p className="text-xs text-slate-500 mt-1">
                            {msg.reason}
                          </p>
                        )}
                      </div>

                      {msg.questions.map((qItem, qIdx) => (
                        <div key={qIdx} className="space-y-2">
                          <p className="text-sm text-slate-800 font-medium">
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
                                      ? "bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed"
                                      : "bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 border-indigo-200 cursor-pointer"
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
                      className="bg-white border border-slate-200/80 rounded-2xl px-5 py-4 shadow-sm text-sm text-slate-700 leading-relaxed"
                    >
                      {msg.content}
                    </div>
                  );
                }

                if (msg.role === "error") {
                  return (
                    <div
                      key={idx}
                      className="bg-red-50 border border-red-200 rounded-2xl px-5 py-3.5 text-sm text-red-700"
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
              <div className="bg-white border border-slate-200/80 rounded-2xl px-5 py-4 shadow-xs inline-flex items-center gap-2.5 text-xs text-slate-600">
                <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />
                Analyzing schema &amp; generating SQL...
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </main>

        {/* Bottom Input Bar */}
        <footer className="px-6 py-4 bg-gradient-to-t from-white via-white/90 to-transparent shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="max-w-3xl mx-auto flex items-center gap-2 bg-white border border-slate-200 rounded-2xl p-2 shadow-sm focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:border-indigo-400 transition-all"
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
                  ? "Listening... click the red square when done"
                  : voiceStatus === "transcribing"
                  ? "Transcribing & translating audio..."
                  : "Ask a question (e.g., 'Who are our best customers?')..."
              }
              className="flex-1 bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none px-2"
              disabled={loading || voiceStatus !== "idle"}
            />
            <button
              type="submit"
              disabled={!input.trim() || loading || voiceStatus !== "idle"}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Send className="w-3.5 h-3.5" />
              Send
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