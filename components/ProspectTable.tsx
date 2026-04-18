import type { ScoredProspect } from "@/lib/types";

export function ProspectTable({ rows }: { rows: ScoredProspect[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
        <h3 className="text-sm font-semibold text-zinc-900">Qualified prospects</h3>
        <span className="text-xs text-zinc-500">
          {rows.length} scored · threshold 75
        </span>
      </div>
      <div className="max-h-[420px] overflow-y-auto">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-zinc-50 text-[11px] uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="w-14 px-5 py-2">Score</th>
              <th className="px-5 py-2">Name</th>
              <th className="px-5 py-2">Company</th>
              <th className="px-5 py-2">Reasoning</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="px-5 py-3">
                  <span
                    className={`inline-flex w-11 justify-center rounded-md px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${
                      r.score >= 85
                        ? "bg-green-50 text-green-700"
                        : r.score >= 75
                          ? "bg-indigo-50 text-indigo-700"
                          : "bg-zinc-100 text-zinc-600"
                    }`}
                  >
                    {r.score}
                  </span>
                </td>
                <td className="px-5 py-3">
                  <p className="font-medium text-zinc-900">{r.name}</p>
                  <p className="text-xs text-zinc-500">{r.title}</p>
                </td>
                <td className="px-5 py-3">
                  <p className="font-medium text-zinc-900">{r.company}</p>
                  <p className="text-xs text-zinc-500">{r.companyDomain}</p>
                </td>
                <td className="px-5 py-3 text-zinc-700">{r.reasoning}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
