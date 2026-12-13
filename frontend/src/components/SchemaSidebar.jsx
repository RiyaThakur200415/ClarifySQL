import { useRef, useState } from "react";
import {
  Database,
  ChevronRight,
  ChevronDown,
  Sparkles,
  BookOpen,
  Table2,
  Users,
  BarChart2,
  Truck,
  Calendar,
  Tag,
  Upload,
  Loader2,
  Trash2,
} from "lucide-react";

const SAMPLE_QUESTIONS = [
  { text: "Who are our best customers?", icon: Users },
  { text: "Show me sales in Springfield", icon: BarChart2 },
  { text: "Which carrier has the most delayed deliveries?", icon: Truck },
  { text: "Total completed revenue in November 2026", icon: Calendar },
];

const RULE_ICONS = [Database, Users, Truck, Tag];

const BUILTIN_TABLES = new Set([
  "customers",
  "orders",
  "payments",
  "products",
  "reviews",
  "shipments",
  "support_tickets",
]);

export default function SchemaSidebar({
  schema,
  onSelectSample,
  onUploadCsv,
  isUploadingCsv,
  onDeleteTable,
}) {
  const [openTable, setOpenTable] = useState("customers");
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file && onUploadCsv) {
      onUploadCsv(file);
    }
    e.target.value = "";
  };

  return (
    <aside className="relative w-80 bg-slate-950 text-slate-100 flex flex-col border-r border-slate-800/80 h-screen shrink-0 overflow-hidden">
      {/* Subtle top-right radial glow */}
      <div className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-[radial-gradient(circle,rgba(99,102,241,0.28),transparent_70%)]" />

      {/* Brand Header */}
      <div className="relative p-5 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-950/50">
            <Database className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-lg tracking-tight text-white">ClarifySQL</h1>
            <p className="text-xs text-slate-400">LangGraph + FAISS RAG</p>
          </div>
        </div>
      </div>

      {/* Scrollable Schema + Rules */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {/* Sample Questions */}
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            Try Asking
          </p>
          <div className="space-y-1.5">
            {SAMPLE_QUESTIONS.map(({ text, icon: Icon }) => (
              <button
                key={text}
                onClick={() => onSelectSample(text)}
                className="w-full flex items-center gap-2.5 text-left text-xs px-3 py-2.5 rounded-xl bg-slate-900/80 hover:bg-indigo-600/15 hover:text-indigo-200 border border-slate-800 hover:border-indigo-500/50 transition cursor-pointer"
              >
                <Icon className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="leading-snug">{text}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Live Tables */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-violet-400" />
              Database Tables ({schema.tables.length})
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={isUploadingCsv}
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-600/20 px-2 py-1 text-[11px] font-medium text-indigo-300 transition hover:bg-indigo-600/35 disabled:opacity-50 cursor-pointer"
            >
              {isUploadingCsv ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Upload className="w-3 h-3" />
              )}
              {isUploadingCsv ? "Uploading..." : "Upload CSV"}
            </button>
          </div>
          <div className="space-y-1.5">
            {schema.tables.map((table) => {
              const tableName = table.table_name || table.name;
              const isOpen = openTable === tableName;
              const isCustomCsv = !BUILTIN_TABLES.has(tableName);

              return (
                <div
                  key={tableName}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden"
                >
                  <div className="flex items-center justify-between px-3 py-2.5 hover:bg-slate-800/70 transition">
                    <button
                      onClick={() => setOpenTable(isOpen ? null : tableName)}
                      className="flex-1 flex items-center gap-2 text-sm font-medium text-slate-200 text-left min-w-0 cursor-pointer"
                    >
                      <Table2 className="w-4 h-4 text-indigo-400 shrink-0" />
                      <span className="truncate">{tableName}</span>
                      {isCustomCsv && (
                        <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 shrink-0">
                          CSV
                        </span>
                      )}
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                      {isCustomCsv && (
                        <button
                          type="button"
                          title={`Delete ${tableName}`}
                          onClick={() => onDeleteTable?.(tableName)}
                          className="p-1 rounded-md text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setOpenTable(isOpen ? null : tableName)}
                        className="text-slate-400 cursor-pointer"
                      >
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="px-3 pb-3 pt-1.5 space-y-1.5 border-t border-slate-800/80 bg-slate-950/40">
                      {table.columns.map((col) => (
                        <div key={col.name} className="flex items-center justify-between text-xs">
                          <span className="font-mono text-slate-300">{col.name}</span>
                          <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                            {col.type}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Business Definitions */}
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
            Business Rules
          </p>
          <div className="space-y-2">
            {schema.business_definitions.map((rule, i) => {
              const [title, ...rest] = rule.split(":");
              const body = rest.join(":").trim();
              const Icon = RULE_ICONS[i % RULE_ICONS.length];
              return (
                <div
                  key={i}
                  className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/70 border border-slate-800"
                >
                  <span className="p-1.5 rounded-lg bg-slate-800 text-slate-300 shrink-0 mt-0.5">
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold text-slate-100">{title}</p>
                    {body && <p className="text-slate-400 mt-0.5">{body}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}