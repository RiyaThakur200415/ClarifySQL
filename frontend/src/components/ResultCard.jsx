import { useState } from "react";
import {
  Code2,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  BarChart3,
  TrendingUp,
  Table2,
  Download,
  ShieldCheck,
  Clock,
  RefreshCw,
  PieChart as PieIcon,
  Bookmark,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
  Legend,
} from "recharts";

const CHART_COLORS = [
  "#4f46e5", // Indigo
  "#10b981", // Emerald
  "#8b5cf6", // Violet
  "#0ea5e9", // Sky
  "#f59e0b", // Amber
  "#ec4899", // Pink
];

export default function ResultCard({ data, question, isPinned, onTogglePin }) {
  const [showSql, setShowSql] = useState(false);
  const [copied, setCopied] = useState(false);
  const [chartType, setChartType] = useState("bar");

  const {
    matched_tables = [],
    sql,
    explanation,
    columns = [],
    rows = [],
    error,
    latency_ms,
    retries = 0,
  } = data;

  const copySql = () => {
    navigator.clipboard.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  // Client-side RFC-4180 CSV export so commas/quotes in cells don't break Excel columns
  const exportCsv = () => {
    if (!rows.length) return;

    const escapeCell = (val) => {
      if (val === null || val === undefined) return "";
      const str = String(val);
      return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };

    const header = columns.map(escapeCell).join(",");
    const body = rows.map((row) =>
      columns.map((col) => escapeCell(row[col])).join(",")
    );
    const csvContent = [header, ...body].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `clarifysql_results_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Detect label column and non-ID / non-year numeric metric columns for charting
  const labelCol = columns.find((col) => typeof rows[0]?.[col] === "string");
  const numericCols = columns.filter(
    (col) =>
      typeof rows[0]?.[col] === "number" &&
      col.toLowerCase() !== "id" &&
      !col.toLowerCase().endsWith("_id") &&
      col.toLowerCase() !== "year" &&
      !col.toLowerCase().endsWith("_year")
  );
  const canChart =
    rows.length >= 2 && rows.length <= 20 && labelCol && numericCols.length > 0;
  const isSingleKpi =
    rows.length === 1 && columns.length >= 1 && columns.length <= 4;

  // Total across all slices for the donut center and percentage shares
  const pieTotal = canChart
    ? rows.reduce((sum, r) => sum + (Number(r[numericCols[0]]) || 0), 0)
    : 0;

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-5 shadow-sm space-y-4">
      {/* Execution Trace Strip + Pin Button */}
      <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-slate-100">
        {sql && !error && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5" />
            sqlglot Verified
          </span>
        )}
        {matched_tables.length > 0 && (
          <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
            FAISS: {matched_tables.length}{" "}
            {matched_tables.length === 1 ? "table" : "tables"}
          </span>
        )}
        {latency_ms != null && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
            <Clock className="w-3 h-3" />
            {(latency_ms / 1000).toFixed(2)}s
          </span>
        )}
        {retries > 0 && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
            <RefreshCw className="w-3 h-3" />
            Self-corrected ({retries}x)
          </span>
        )}
        {question && onTogglePin && (
          <button
            type="button"
            onClick={() => onTogglePin(question)}
            title={isPinned ? "Unpin query" : "Pin query to sidebar"}
            className={`ml-auto inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full border transition-colors cursor-pointer ${
              isPinned
                ? "bg-indigo-600 text-white border-indigo-600"
                : "bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-600"
            }`}
          >
            <Bookmark className={`w-3 h-3 ${isPinned ? "fill-current" : ""}`} />
            {isPinned ? "Pinned" : "Pin"}
          </button>
        )}
      </div>

      {/* RAG Matched Tables + Summary */}
      <div className="space-y-2">
        {matched_tables.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500">
              FAISS RAG Tables:
            </span>
            {matched_tables.map((t) => (
              <span
                key={t}
                className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono"
              >
                {t}
              </span>
            ))}
          </div>
        )}
        <p className="text-slate-800 text-sm leading-relaxed break-words">
          {explanation}
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs break-words">
          Query Error: {error}
        </div>
      )}

      {/* Single-Row KPI Stat Cards */}
      {isSingleKpi && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {columns.map((col) => {
            const rawVal = rows[0][col];
            const displayVal =
              typeof rawVal === "number"
                ? rawVal.toLocaleString(undefined, { maximumFractionDigits: 2 })
                : rawVal ?? "—";
            return (
              <div
                key={col}
                className="rounded-xl bg-gradient-to-br from-indigo-50/80 to-white border border-indigo-100 px-4 py-3"
              >
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {col.replace(/_/g, " ")}
                </p>
                <p className="text-xl sm:text-2xl font-bold text-indigo-700 mt-1">
                  {displayVal}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Collapsible SQL Preview */}
      {sql && (
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 bg-slate-50">
            <button
              onClick={() => setShowSql(!showSql)}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              {showSql ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
              <Code2 className="w-4 h-4 text-indigo-600" />
              Generated SQL
            </button>
            <button
              onClick={copySql}
              className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          {showSql && (
            <pre className="p-3 bg-slate-900 text-emerald-300 text-xs font-mono overflow-x-auto">
              {sql}
            </pre>
          )}
        </div>
      )}

      {/* Data Table */}
      {rows.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Table2 className="w-4 h-4 text-slate-500" />
              Results ({rows.length} {rows.length === 1 ? "row" : "rows"})
            </div>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 hover:text-indigo-700 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 transition-colors cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  {columns.map((col) => (
                    <th
                      key={col}
                      className="px-3 sm:px-4 py-2 sm:py-2.5 font-semibold whitespace-nowrap"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row, i) => (
                  <tr key={i} className="hover:bg-slate-50/70">
                    {columns.map((col) => (
                      <td
                        key={col}
                        className="px-3 sm:px-4 py-2 sm:py-2.5 text-slate-700 whitespace-nowrap"
                      >
                        {row[col] === null ? "—" : String(row[col])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        !error && (
          <p className="text-xs text-slate-500">
            Query ran successfully and returned 0 rows.
          </p>
        )
      )}

      {/* Auto-Chart with Bar/Line/Pie Switcher */}
      {canChart && (
        <div className="pt-2 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <BarChart3 className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                Visual Breakdown ({numericCols.join(" vs. ")} by {labelCol})
              </span>
            </div>
            <div className="self-start sm:self-auto flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setChartType("bar")}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                  chartType === "bar"
                    ? "bg-white text-indigo-600 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                Bar
              </button>
              <button
                type="button"
                onClick={() => setChartType("line")}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                  chartType === "line"
                    ? "bg-white text-indigo-600 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                Line
              </button>
              {numericCols.length === 1 && (
                <button
                  type="button"
                  onClick={() => setChartType("pie")}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                    chartType === "pie"
                      ? "bg-white text-indigo-600 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <PieIcon className="w-3.5 h-3.5" />
                  Pie
                </button>
              )}
            </div>
          </div>

          <div
            className={`${
              chartType === "pie" ? "min-h-64" : "h-56 sm:h-60"
            } w-full bg-slate-50 rounded-xl p-2.5 sm:p-4 border border-slate-200`}
          >
            {chartType === "pie" && numericCols.length === 1 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
                <div className="relative h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Tooltip
                        formatter={(val) => [
                          Number(val).toLocaleString(undefined, {
                            maximumFractionDigits: 2,
                          }),
                          numericCols[0].replace(/_/g, " "),
                        ]}
                        contentStyle={{
                          borderRadius: "10px",
                          border: "1px solid #e2e8f0",
                          fontSize: "12px",
                        }}
                      />
                      <Pie
                        data={rows}
                        dataKey={numericCols[0]}
                        nameKey={labelCol}
                        cx="50%"
                        cy="50%"
                        innerRadius={56}
                        outerRadius={86}
                        paddingAngle={3}
                        cornerRadius={5}
                      >
                        {rows.map((_, rIdx) => (
                          <Cell
                            key={rIdx}
                            fill={CHART_COLORS[rIdx % CHART_COLORS.length]}
                          />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>

                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Total
                    </span>
                    <span className="text-lg font-bold text-slate-800">
                      {pieTotal.toLocaleString(undefined, {
                        maximumFractionDigits: 1,
                      })}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pr-1 max-h-48 sm:max-h-none overflow-y-auto">
                  {rows.map((row, rIdx) => {
                    const val = Number(row[numericCols[0]]) || 0;
                    const pct = pieTotal
                      ? ((val / pieTotal) * 100).toFixed(1)
                      : "0.0";
                    return (
                      <div
                        key={rIdx}
                        className="flex items-center gap-2 text-xs min-w-0"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              CHART_COLORS[rIdx % CHART_COLORS.length],
                          }}
                        />
                        <span className="text-slate-700 break-words min-w-0">
                          <span className="font-medium">{row[labelCol]}</span>
                          <span className="text-slate-500 font-mono">
                            {" — "}
                            {val.toLocaleString(undefined, {
                              maximumFractionDigits: 1,
                            })}{" "}
                            <span className="text-slate-400">({pct}%)</span>
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                {chartType === "bar" ? (
                  <BarChart data={rows}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="#e2e8f0"
                      vertical={false}
                    />
                    <XAxis
                      dataKey={labelCol}
                      tick={{ fontSize: 11, fill: "#64748b" }}
                    />
                    <YAxis
                      width={44}
                      tick={{ fontSize: 11, fill: "#64748b" }}
                    />
                    <Tooltip cursor={{ fill: "#f1f5f9" }} />
                    {numericCols.length > 1 && <Legend />}
                    {numericCols.map((col, idx) => (
                      <Bar
                        key={col}
                        dataKey={col}
                        fill={CHART_COLORS[idx % CHART_COLORS.length]}
                        radius={[6, 6, 0, 0]}
                      >
                        {numericCols.length === 1 &&
                          rows.map((_, rIdx) => (
                            <Cell
                              key={rIdx}
                              fill={CHART_COLORS[rIdx % CHART_COLORS.length]}
                            />
                          ))}
                      </Bar>
                    ))}
                  </BarChart>
                ) : (
                  <LineChart data={rows}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="#e2e8f0"
                      vertical={false}
                    />
                    <XAxis
                      dataKey={labelCol}
                      tick={{ fontSize: 11, fill: "#64748b" }}
                    />
                    <YAxis
                      width={44}
                      tick={{ fontSize: 11, fill: "#64748b" }}
                    />
                    <Tooltip />
                    {numericCols.length > 1 && <Legend />}
                    {numericCols.map((col, idx) => (
                      <Line
                        key={col}
                        type="monotone"
                        dataKey={col}
                        stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                        strokeWidth={2.5}
                        dot={{
                          r: 4,
                          fill: CHART_COLORS[idx % CHART_COLORS.length],
                        }}
                      />
                    ))}
                  </LineChart>
                )}
              </ResponsiveContainer>
            )}
          </div>
        </div>
      )}
    </div>
  );
}