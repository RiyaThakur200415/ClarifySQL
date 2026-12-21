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
  Plus,
} from "lucide-react";

const SAMPLE_QUESTIONS = [
  { text: "Who are our best customers?", icon: Users },
  { text: "Show me sales in Springfield", icon: BarChart2 },
  { text: "Which carrier has the most delayed deliveries?", icon: Truck },
  { text: "Total completed revenue in November 2026", icon: Calendar },
];

const RULE_ICONS = [Database, Users, Truck, Tag];

// Built-in e-commerce tables are protected from deletion; anything else is a custom CSV
const BUILTIN_TABLES = new Set([
  "customers",
  "orders",
  "payments",
  "products",
  "reviews",
  "shipments",
  "support_tickets",
]);

// Number of default business rules loaded at backend startup (protected from deletion)
const BUILTIN_RULE_COUNT = 4;

export default function SchemaSidebar({
  schema,
  onSelectSample,
  onUploadCsv,
  isUploadingCsv,
  onDeleteTable,
  onAddRule,
  onDeleteRule,
  userRole = "viewer",
}) {
  const [openTable, setOpenTable] = useState("customers");

  // Local state for the "+ Add Rule" inline form
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [ruleTitle, setRuleTitle] = useState("");
  const [ruleDef, setRuleDef] = useState("");
  const [savingRule, setSavingRule] = useState(false);

  const fileInputRef = useRef(null);

  const canEdit = userRole === "analyst" || userRole === "admin";
  const isAdmin = userRole === "admin";

  // Trigger CSV upload and clear input value so the same file can be re-uploaded if needed
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file && onUploadCsv) {
      onUploadCsv(file);
    }
    e.target.value = "";
  };

  // Submit a new business rule to POST /rules and reset the form on success
  const handleSaveRule = async (e) => {
    e.preventDefault();
    if (!ruleTitle.trim() || !ruleDef.trim() || !onAddRule) return;
    setSavingRule(true);
    const ok = await onAddRule(ruleTitle, ruleDef);
    setSavingRule(false);
    if (ok) {
      setRuleTitle("");
      setRuleDef("");
      setShowRuleForm(false);
    }
  };

  return (
    // h-dvh avoids clipping behind mobile browser bars; light/dark paired base surface
    <aside className="relative w-80 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col border-r border-slate-200 dark:border-slate-800/80 h-dvh shrink-0 overflow-hidden transition-colors">
      {/* Subtle top-right radial glow (lighter in Light Mode so it stays clean) */}
      <div className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-[radial-gradient(circle,rgba(99,102,241,0.12),transparent_70%)] dark:bg-[radial-gradient(circle,rgba(99,102,241,0.28),transparent_70%)]" />

      {/* Brand Header */}
      <div className="relative p-5 border-b border-slate-200 dark:border-slate-800/80">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/20 dark:shadow-indigo-950/50">
            <Database className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-lg tracking-tight text-slate-900 dark:text-white">
              ClarifySQL
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              LangGraph + FAISS RAG
            </p>
          </div>
        </div>
      </div>

      {/* Scrollable Sidebar Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {/* Sample Questions */}
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
            Try Asking
          </p>
          <div className="space-y-1.5">
            {SAMPLE_QUESTIONS.map(({ text, icon: Icon }) => (
              <button
                key={text}
                onClick={() => onSelectSample(text)}
                className="w-full flex items-center gap-2.5 text-left text-xs px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/80 text-slate-700 dark:text-slate-100 hover:bg-indigo-50 dark:hover:bg-indigo-600/15 hover:text-indigo-700 dark:hover:text-indigo-200 border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-500/50 transition cursor-pointer"
              >
                <Icon className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="leading-snug">{text}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Live Database Tables + CSV Upload */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400" />
              Database Tables ({schema.tables.length})
            </p>
            {canEdit && (
              <>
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
                  className="flex items-center gap-1 rounded-lg border border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-600/20 px-2 py-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 transition hover:bg-indigo-100 dark:hover:bg-indigo-600/35 disabled:opacity-50 cursor-pointer"
                >
                  {isUploadingCsv ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Upload className="w-3 h-3" />
                  )}
                  {isUploadingCsv ? "Uploading..." : "Upload CSV"}
                </button>
              </>
            )}
          </div>

          <div className="space-y-1.5">
            {schema.tables.map((table) => {
              const tableName = table.table_name || table.name;
              const isOpen = openTable === tableName;
              const isCustomCsv = !BUILTIN_TABLES.has(tableName);

              return (
                <div
                  key={tableName}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 overflow-hidden"
                >
                  <div className="flex items-center justify-between px-3 py-2.5 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition">
                    <button
                      onClick={() => setOpenTable(isOpen ? null : tableName)}
                      className="flex-1 flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200 text-left min-w-0 cursor-pointer"
                    >
                      <Table2 className="w-4 h-4 text-indigo-500 dark:text-indigo-400 shrink-0" />
                      <span className="truncate">{tableName}</span>
                      {isCustomCsv && (
                        <span className="rounded-full bg-emerald-50 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-500/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                          CSV
                        </span>
                      )}
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                      {isCustomCsv && isAdmin && (
                        <button
                          type="button"
                          title={`Delete ${tableName}`}
                          onClick={() => onDeleteTable?.(tableName)}
                          className="p-1 rounded-md text-slate-400 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-500/10 transition cursor-pointer"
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
                    <div className="px-3 pb-3 pt-1.5 space-y-1.5 border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-950/40">
                      {table.columns.map((col) => (
                        <div
                          key={col.name}
                          className="flex items-center justify-between text-xs"
                        >
                          <span className="font-mono text-slate-700 dark:text-slate-300">
                            {col.name}
                          </span>
                          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-300">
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

        {/* Business Definitions + Custom Rule Editor */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Business Rules
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowRuleForm((prev) => !prev)}
                className="flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-600/20 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 transition hover:bg-emerald-100 dark:hover:bg-emerald-600/35 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Add Rule
              </button>
            )}
          </div>

          {/* Inline form for adding a domain rule that gets embedded into FAISS */}
          {canEdit && showRuleForm && (
            <form
              onSubmit={handleSaveRule}
              className="mb-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2"
            >
              <input
                type="text"
                value={ruleTitle}
                onChange={(e) => setRuleTitle(e.target.value)}
                placeholder="Rule name (e.g., High ROI)"
                className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <textarea
                rows={2}
                value={ruleDef}
                onChange={(e) => setRuleDef(e.target.value)}
                placeholder="Definition (e.g., revenue_generated / ad_spend > 3)"
                className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 resize-none"
              />
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowRuleForm(false)}
                  className="px-2.5 py-1 rounded-lg text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRule || !ruleTitle.trim() || !ruleDef.trim()}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white cursor-pointer"
                >
                  {savingRule ? "Indexing..." : "Save Rule"}
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2">
            {schema.business_definitions.map((rule, i) => {
              const [title, ...rest] = rule.split(":");
              const body = rest.join(":").trim();
              const Icon = RULE_ICONS[i % RULE_ICONS.length];
              const isCustomRule = i >= BUILTIN_RULE_COUNT;

              return (
                <div
                  key={i}
                  className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="p-1.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 mt-0.5">
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <div className="text-xs leading-relaxed min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {title}
                      </p>
                      {body && (
                        <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                          {body}
                        </p>
                      )}
                    </div>
                  </div>
                  {isCustomRule && canEdit && (
                    <button
                      type="button"
                      title="Delete custom rule"
                      onClick={() => onDeleteRule?.(i)}
                      className="p-1 rounded-md text-slate-400 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-500/10 transition shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}