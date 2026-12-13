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
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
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

export default function ResultCard({ data }) {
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
  } = data;

  const copySql = () => {
    navigator.clipboard.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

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

  // Detect label column and non-ID numeric metric columns for charting
  const labelCol = columns.find((col) => typeof rows[0]?.[col] === "string");
  const numericCols = columns.filter(
    (col) =>
      typeof rows[0]?.[col] === "number" &&
      col.toLowerCase() !== "id" &&
      !col.toLowerCase().endsWith("_id")
  );
  const canChart = rows.length >= 2 && labelCol && numericCols.length > 0;

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-4">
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
        <p className="text-slate-800 text-sm leading-relaxed">{explanation}</p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
          Query Error: {error}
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
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Table2 className="w-4 h-4 text-slate-500" />
              Results ({rows.length} {rows.length === 1 ? "row" : "rows"})
            </div>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 hover:text-indigo-700 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  {columns.map((col) => (
                    <th key={col} className="px-4 py-2.5 font-semibold">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row, i) => (
                  <tr key={i} className="hover:bg-slate-50/70">
                    {columns.map((col) => (
                      <td key={col} className="px-4 py-2.5 text-slate-700">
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

      {/* Auto-Chart with Bar/Line Switcher */}
      {canChart && (
        <div className="pt-2 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <BarChart3 className="w-4 h-4 text-indigo-600" />
              Visual Breakdown ({numericCols.join(" vs. ")} by {labelCol})
            </div>
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5">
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
            </div>
          </div>

          <div className="h-56 w-full bg-slate-50 rounded-xl p-3 border border-slate-200">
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
                    tick={{ fontSize: 12, fill: "#64748b" }}
                  />
                  <YAxis tick={{ fontSize: 12, fill: "#64748b" }} />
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
                    tick={{ fontSize: 12, fill: "#64748b" }}
                  />
                  <YAxis tick={{ fontSize: 12, fill: "#64748b" }} />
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
          </div>
        </div>
      )}
    </div>
  );
}