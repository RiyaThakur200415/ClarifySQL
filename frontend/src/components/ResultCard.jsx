import { useState } from "react";
import { Code2, Copy, Check, ChevronDown, ChevronRight, BarChart3, Table2 } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

export default function ResultCard({ data }) {
  const [showSql, setShowSql] = useState(false);
  const [copied, setCopied] = useState(false);

  const { matched_tables = [], sql, explanation, columns = [], rows = [], error } = data;

  const copySql = () => {
    navigator.clipboard.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  // Detect if data can be auto-charted (at least 2 rows, 1 label col, 1 numeric col)
  const labelCol = columns.find((col) => typeof rows[0]?.[col] === "string");
  const numericCol = columns.find((col) => typeof rows[0]?.[col] === "number");
  const canChart = rows.length >= 2 && labelCol && numericCol;

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
      {/* RAG Matched Tables + Summary */}
      <div className="space-y-2">
        {matched_tables.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500">FAISS RAG Tables:</span>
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
        <div className="overflow-hidden rounded-xl border border-slate-200/90">
          <div className="flex items-center justify-between px-3 py-2 bg-slate-50">
            <button
              onClick={() => setShowSql(!showSql)}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              {showSql ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              <Code2 className="w-4 h-4 text-indigo-600" />
              Generated SQL
            </button>
            <button
              onClick={copySql}
              className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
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
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <Table2 className="w-4 h-4 text-slate-500" />
            Results ({rows.length} {rows.length === 1 ? "row" : "rows"})
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200/90">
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
        !error && <p className="text-xs text-slate-500">Query ran successfully and returned 0 rows.</p>
      )}

      {/* Auto-Chart */}
      {canChart && (
        <div className="pt-2 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <BarChart3 className="w-4 h-4 text-indigo-600" />
            Visual Breakdown ({numericCol} by {labelCol})
          </div>
          <div className="h-56 w-full rounded-xl border border-slate-200/90 bg-slate-50 p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey={labelCol} tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey={numericCol} fill="#4f46e5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}