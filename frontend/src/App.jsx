import { useEffect, useState } from "react";
import {
  BarChart2,
  Code2,
  HelpCircle,
  Layers,
  Languages,
  Loader2,
  MessageSquare,
  Send,
  ShieldCheck,
} from "lucide-react";
import SchemaSidebar from "./components/SchemaSidebar";
import VoiceRecorder from "./components/VoiceRecorder";
import ResultCard from "./components/ResultCard";

const API_BASE = "http://127.0.0.1:8000";

export default function App() {
  const [schema, setSchema] = useState({ tables: [], business_definitions: [] });
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedAnswers, setSelectedAnswers] = useState({});

  useEffect(() => {
    fetch(`${API_BASE}/schema`)
      .then((res) => res.json())
      .then((data) => setSchema(data))
      .catch(() => console.error("Could not load schema from backend."));
  }, []);

  const handleAsk = async (questionText, voiceMeta = null) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    setInput("");
    setMessages((prev) => [
      ...prev,
      { role: "user", text: trimmed, voiceMeta },
    ]);
    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      const data = await res.json();

      if (data.status === "needs_clarification") {
        setSelectedAnswers({});
        setMessages((prev) => [
          ...prev,
          { role: "clarification", data, resolved: false },
        ]);
      } else if (data.status === "chat") {
        setMessages((prev) => [...prev, { role: "chat", text: data.reply }]);
      } else {
        setMessages((prev) => [...prev, { role: "result", data }]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "error", text: `Backend error: ${err.message}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleClarifySubmit = async (msgIndex, clarificationData) => {
    const answers = clarificationData.questions.map((q) => ({
      question: q.question,
      answer: selectedAnswers[q.question],
    }));

    if (answers.some((a) => !a.answer)) {
      alert("Please select an option for each question.");
      return;
    }

    setMessages((prev) =>
      prev.map((m, idx) => (idx === msgIndex ? { ...m, resolved: true, chosen: answers } : m))
    );
    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/clarify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          thread_id: clarificationData.thread_id,
          answers,
        }),
      });
      const data = await res.json();
      setMessages((prev) => [...prev, { role: "result", data }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "error", text: `Clarification error: ${err.message}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleVoiceTranscribed = (voiceData) => {
    handleAsk(voiceData.english_text, {
      language: voiceData.detected_language,
      original: voiceData.original_transcript,
    });
  };

  return (
    <div className="relative flex h-screen overflow-hidden bg-slate-50 text-slate-900">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-48 -top-56 h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(circle,rgba(129,140,248,0.14),transparent_70%)]" />
        <div className="absolute -bottom-64 -right-48 h-[38rem] w-[38rem] rounded-full bg-[radial-gradient(circle,rgba(168,85,247,0.1),transparent_70%)]" />
      </div>
      <SchemaSidebar schema={schema} onSelectSample={(q) => handleAsk(q)} />

      <main className="relative flex h-screen min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-6 py-4 backdrop-blur-sm">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 p-2 text-indigo-600">
              <BarChart2 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-semibold text-slate-800">Analytics Assistant</h2>
              <p className="text-xs text-slate-500">
                Ask by text or voice in any language—ambiguous queries are clarified before running SQL.
              </p>
            </div>
          </div>
          <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Read-Only SQLite Guardrails Active
          </span>
        </header>

        {/* Chat Area */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col space-y-5">
            {messages.length === 0 && (
              <div className="my-auto space-y-8 py-8 text-center">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 420 230"
                  className="mx-auto h-auto w-full max-w-[420px]"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <defs>
                    <linearGradient id="database-gradient" x1="152" y1="58" x2="263" y2="168" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#818CF8" />
                      <stop offset="1" stopColor="#7C3AED" />
                    </linearGradient>
                    <radialGradient id="database-glow" cx="0" cy="0" r="1" gradientTransform="matrix(0 100 -120 0 210 116)" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#A5B4FC" stopOpacity=".4" />
                      <stop offset="1" stopColor="#C4B5FD" stopOpacity="0" />
                    </radialGradient>
                    <filter id="card-shadow" x="0" y="0" width="100%" height="100%">
                      <feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="#475569" floodOpacity=".12" />
                    </filter>
                  </defs>
                  <ellipse cx="210" cy="117" rx="120" ry="100" fill="url(#database-glow)" />
                  <g filter="url(#card-shadow)">
                    <rect x="28" y="77" width="112" height="82" rx="16" fill="white" fillOpacity=".86" stroke="#E2E8F0" />
                    <rect x="280" y="77" width="112" height="82" rx="16" fill="white" fillOpacity=".86" stroke="#E2E8F0" />
                  </g>
                  <g>
                    <rect x="48" y="117" width="12" height="24" rx="4" fill="#C7D2FE" />
                    <rect x="67" y="105" width="12" height="36" rx="4" fill="#A5B4FC" />
                    <rect x="86" y="94" width="12" height="47" rx="4" fill="#818CF8" />
                    <rect x="105" y="110" width="12" height="31" rx="4" fill="#6366F1" />
                    <path d="M47 147H120" stroke="#E2E8F0" strokeWidth="2" strokeLinecap="round" />
                  </g>
                  <g>
                    <path d="M300 129C311 125 315 107 327 112C338 117 342 133 353 121C362 111 366 101 378 104" stroke="#818CF8" strokeWidth="3" strokeLinecap="round" />
                    <circle cx="327" cy="112" r="3" fill="white" stroke="#6366F1" strokeWidth="2" />
                    <circle cx="353" cy="121" r="3" fill="white" stroke="#6366F1" strokeWidth="2" />
                    <path d="M304 98h20M304 106h11" stroke="#CBD5E1" strokeWidth="3" strokeLinecap="round" />
                    <path d="M357 87h3l2 9h11l2-7h-14" stroke="#6366F1" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    <circle cx="365" cy="99" r="1.5" fill="#6366F1" />
                    <circle cx="373" cy="99" r="1.5" fill="#6366F1" />
                    <path d="M300 143h78" stroke="#E2E8F0" strokeWidth="2" strokeLinecap="round" />
                  </g>
                  <g filter="url(#card-shadow)">
                    <path d="M155 75C155 65.6 179.6 58 210 58C240.4 58 265 65.6 265 75V151C265 160.4 240.4 168 210 168C179.6 168 155 160.4 155 151V75Z" fill="url(#database-gradient)" />
                    <ellipse cx="210" cy="75" rx="55" ry="17" fill="#A5B4FC" />
                    <path d="M155 101C155 110.4 179.6 118 210 118C240.4 118 265 110.4 265 101M155 126C155 135.4 179.6 143 210 143C240.4 143 265 135.4 265 126" stroke="#C7D2FE" strokeOpacity=".7" strokeWidth="2" />
                  </g>
                  <path d="M187 75h46M187 101h46M187 126h46" stroke="white" strokeOpacity=".6" strokeWidth="2" strokeLinecap="round" />
                  <circle cx="145" cy="52" r="4" fill="#A5B4FC" />
                  <circle cx="273" cy="171" r="5" fill="#C4B5FD" />
                  <path d="m287 55 3 6 6 3-6 3-3 6-3-6-6-3 6-3 3-6Z" fill="#A5B4FC" />
                </svg>

                <div className="space-y-2">
                  <p className="text-xl font-semibold tracking-tight text-slate-800">
                    Ask a question about your e-commerce data
                  </p>
                  <p className="text-sm text-slate-500">
                    Try a vague question like <em>&quot;Who are our best customers?&quot;</em> or click the mic to speak.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 text-left sm:grid-cols-3">
                  <div className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                      <MessageSquare className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-800">Clarifies your intent</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">Asks follow-ups for ambiguous queries</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                      <Code2 className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-800">Generates safe SQL</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">Using your e-commerce schema</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                      <Layers className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-800">Delivers analytics</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">Answers, tables, and insights</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {messages.map((msg, idx) => {
              if (msg.role === "user") {
                return (
                  <div key={idx} className="flex justify-end">
                    <div className="bg-indigo-600 text-white px-4 py-3 rounded-2xl rounded-tr-sm max-w-xl shadow-sm space-y-1">
                      {msg.voiceMeta && (
                        <div className="flex items-center gap-1.5 text-xs text-indigo-100 border-b border-indigo-500/60 pb-1">
                          <Languages className="w-3.5 h-3.5" />
                          <span>
                            {msg.voiceMeta.language}: &quot;{msg.voiceMeta.original}&quot;
                          </span>
                        </div>
                      )}
                      <p className="text-sm">{msg.text}</p>
                    </div>
                  </div>
                );
              }

              if (msg.role === "clarification") {
                const { data, resolved, chosen } = msg;
                return (
                  <div
                    key={idx}
                    className="bg-amber-50 border border-amber-200 rounded-2xl p-5 space-y-4 shadow-sm"
                  >
                    <div className="flex items-start gap-2.5">
                      <HelpCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <h3 className="font-semibold text-amber-900 text-sm">
                          Clarification Needed
                        </h3>
                        <p className="text-xs text-amber-800 mt-0.5">{data.reason}</p>
                      </div>
                    </div>

                    {resolved ? (
                      <div className="text-xs text-amber-900 bg-amber-100/70 rounded-xl p-3 space-y-1">
                        {chosen.map((c, i) => (
                          <p key={i}>
                            <strong>{c.question}</strong> → {c.answer}
                          </p>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {data.questions.map((q, qIdx) => (
                          <div key={qIdx} className="space-y-2">
                            <p className="text-sm font-medium text-slate-800">{q.question}</p>
                            <div className="flex flex-wrap gap-2">
                              {q.options.map((opt) => {
                                const active = selectedAnswers[q.question] === opt;
                                return (
                                  <button
                                    key={opt}
                                    onClick={() =>
                                      setSelectedAnswers((prev) => ({
                                        ...prev,
                                        [q.question]: opt,
                                      }))
                                    }
                                    className={`text-xs px-3.5 py-2 rounded-xl border transition cursor-pointer ${
                                      active
                                        ? "bg-indigo-600 text-white border-indigo-600"
                                        : "bg-white hover:bg-indigo-50 text-slate-700 border-slate-300"
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}

                        <button
                          onClick={() => handleClarifySubmit(idx, data)}
                          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition cursor-pointer"
                        >
                          Confirm & Run Query
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              if (msg.role === "chat") {
                return (
                  <div
                    key={idx}
                    className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm text-sm text-slate-800 leading-relaxed"
                  >
                    {msg.text}
                  </div>
                );
              }

              if (msg.role === "result") {
                return <ResultCard key={idx} data={msg.data} />;
              }

              return (
                <div key={idx} className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                  {msg.text}
                </div>
              );
            })}

            {loading && (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                Thinking...
              </div>
            )}
          </div>
        </div>

        {/* Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk(input);
          }}
          className="border-t border-slate-200/80 bg-white/70 p-4 backdrop-blur-sm"
        >
          <div className="mx-auto flex max-w-4xl items-center gap-2 rounded-2xl border border-slate-200/90 bg-white p-2 shadow-lg shadow-slate-200/70">
            <VoiceRecorder onTranscribed={handleVoiceTranscribed} disabled={loading} />
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question (e.g., 'Who are our best customers?')..."
              className="min-w-0 flex-1 border-0 bg-transparent px-3 py-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-0"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-5 h-5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}