import { useState } from "react";
import {
  BarChart2,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  Database,
  Sparkles,
  Table2,
  Tag,
  Truck,
  Users,
} from "lucide-react";

const SAMPLE_QUESTIONS = [
  { text: "Who are our best customers?", Icon: Users },
  { text: "Show me sales in Springfield", Icon: BarChart2 },
  { text: "Which carrier has the most delayed deliveries?", Icon: Truck },
  { text: "Total completed revenue in November 2026", Icon: Calendar },
];

const RULE_ICONS = [Database, Users, Truck, Tag];

function splitRule(rule) {
  const separatorIndex = rule.indexOf(":");
  if (separatorIndex === -1) return { title: rule, explanation: "" };

  return {
    title: rule.slice(0, separatorIndex).trim(),
    explanation: rule.slice(separatorIndex + 1).trim(),
  };
}

function normalizeColumnType(type) {
  const normalizedType = type.toUpperCase();
  if (normalizedType.includes("INT")) return "INTEGER";
  if (normalizedType.includes("REAL") || normalizedType.includes("FLOAT") || normalizedType.includes("DOUBLE")) return "REAL";
  if (normalizedType.includes("TEXT") || normalizedType.includes("CHAR") || normalizedType.includes("CLOB")) return "TEXT";
  return type;
}

function BusinessRule({ rule, index }) {
  const { title, explanation } = splitRule(rule);
  const Icon = RULE_ICONS[index % RULE_ICONS.length];

  return (
    <li className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-900/80 p-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-indigo-300">
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span className="leading-relaxed">
        <strong className="font-semibold text-white">{title}</strong>
        {explanation && <span className="text-slate-400">: {explanation}</span>}
      </span>
    </li>
  );
}

export default function SchemaSidebar({ schema, onSelectSample }) {
  const [openTable, setOpenTable] = useState("orders");

  return (
    <aside className="flex h-screen w-80 shrink-0 flex-col border-r border-slate-800 bg-slate-950 text-slate-100">
      {/* Brand Header */}
      <div className="relative isolate overflow-hidden border-b border-slate-800 p-5">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(99,102,241,0.2),transparent_70%)]" />
        <div className="relative flex items-center gap-2.5">
          <div className="rounded-xl bg-indigo-600 p-2 shadow-lg shadow-indigo-950/40">
            <Database className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-lg tracking-tight">ClarifySQL</h1>
            <p className="text-xs text-slate-400">LangGraph + FAISS RAG</p>
          </div>
        </div>
      </div>

      {/* Scrollable Schema + Rules */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {/* Sample Questions */}
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
            Try Asking
          </p>
          <div className="space-y-1.5">
            {SAMPLE_QUESTIONS.map(({ text, Icon }) => (
              <button
                key={text}
                onClick={() => onSelectSample(text)}
                className="flex w-full items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2.5 text-left text-xs text-slate-300 transition hover:border-indigo-500/50 hover:bg-slate-900 hover:text-indigo-200 cursor-pointer"
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                <span>{text}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Live Tables */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Database Tables ({schema.tables.length})
          </p>
          <div className="space-y-1">
            {schema.tables.map((table) => {
              const isOpen = openTable === table.name;
              return (
                <div key={table.name} className="rounded-xl border border-slate-800 bg-slate-900/70">
                  <button
                    onClick={() => setOpenTable(isOpen ? null : table.name)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition hover:bg-slate-800/70 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Table2 className="h-4 w-4 text-indigo-400" />
                      {table.name}
                    </span>
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="space-y-1 border-t border-slate-800/80 px-3 pb-2.5 pt-2">
                      {table.columns.map((col) => (
                        <div key={col.name} className="flex items-center justify-between gap-2 text-xs text-slate-300">
                          <span className="font-mono">{col.name}</span>
                          <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                            {normalizeColumnType(col.type)}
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
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
            Business Rules
          </p>
          <ul className="space-y-2 text-xs">
            {schema.business_definitions.map((rule, i) => (
              <BusinessRule key={i} rule={rule} index={i} />
            ))}
          </ul>
        </div>
      </div>
    </aside>
  );
}