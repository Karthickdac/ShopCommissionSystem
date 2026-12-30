import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/lib/language-context";

/** Inline report rows — data visible immediately, no Preview click needed. */
export function InlineReportTable({ title, columns, rows, totalLabel, totalValue }: {
  title: string;
  columns: { key: string; label: string; labelTamil?: string; numeric?: boolean }[];
  rows: Record<string, any>[];
  totalLabel?: string;
  totalValue?: string;
}) {
  const { t, language } = useLanguage();
  return (
    <Card className="mb-6 min-w-0 max-w-full overflow-hidden">
      <CardHeader className="px-3 pb-2 sm:px-6">
        <CardTitle className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-base">
          <span className="min-w-0 break-words">{title} ({rows.length})</span>
          {totalLabel && <span className="min-w-0 tabular-nums text-teal-700 [overflow-wrap:anywhere]">{totalLabel}: {totalValue}</span>}
        </CardTitle>
      </CardHeader>
      <CardContent className="min-w-0 px-3 sm:px-6">
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            {t("No data for the selected period. Change the dates above.", "தேர்ந்த காலத்திற்கு தரவு இல்லை. மேலே தேதியை மாற்றவும்.")}
          </p>
        ) : (
          <>
          {/* Mobile: stacked cards, no side-scroll */}
          <div className="max-h-[70dvh] space-y-2 overflow-y-auto overscroll-contain md:hidden">
            {rows.slice(0, 500).map((r, i) => (
              <div key={i} className="min-w-0 rounded-lg border bg-white p-3">
                {columns.map((c) => (
                  <div key={c.key} className="flex min-w-0 items-start justify-between gap-3 py-1 text-sm">
                    <span className="shrink-0 font-medium text-slate-500">{language === "ta" && c.labelTamil ? c.labelTamil : c.label}</span>
                    <span className={`min-w-0 text-right [overflow-wrap:anywhere] ${c.numeric ? "tabular-nums font-semibold" : ""}`}>{r[c.key] ?? "-"}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="hidden max-h-[480px] overflow-auto overscroll-contain rounded-lg border md:block">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="sticky top-0 bg-slate-50">
                <tr>{columns.map((c) => (
                  <th key={c.key} className={`px-3 py-2 font-semibold text-slate-600 ${c.numeric ? "text-right" : "text-left"}`}>
                    {language === "ta" && c.labelTamil ? c.labelTamil : c.label}
                  </th>))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 500).map((r, i) => (
                  <tr key={i} className="border-t odd:bg-white even:bg-slate-50/60">
                    {columns.map((c) => (
                      <td key={c.key} className={`px-3 py-2 ${c.numeric ? "whitespace-nowrap text-right tabular-nums" : "break-words [overflow-wrap:anywhere]"}`}>{r[c.key] ?? "-"}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
        {rows.length > 500 && <p className="mt-2 text-xs text-slate-500">{t("Showing first 500 rows — download PDF/Excel for full report.", "முதல் 500 வரிசைகள் — முழு அறிக்கைக்கு PDF/Excel பதிவிறக்கவும்.")}</p>}
      </CardContent>
    </Card>
  );
}
