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
    <Card className="mb-6">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
          <span>{title} ({rows.length})</span>
          {totalLabel && <span className="tabular-nums text-teal-700">{totalLabel}: {totalValue}</span>}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            {t("No data for the selected period. Change the dates above.", "தேர்ந்த காலத்திற்கு தரவு இல்லை. மேலே தேதியை மாற்றவும்.")}
          </p>
        ) : (
          <div className="max-h-[480px] overflow-auto rounded-lg border">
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
                      <td key={c.key} className={`px-3 py-2 ${c.numeric ? "text-right tabular-nums" : ""}`}>{r[c.key] ?? "-"}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > 500 && <p className="mt-2 text-xs text-slate-500">{t("Showing first 500 rows — download PDF/Excel for full report.", "முதல் 500 வரிசைகள் — முழு அறிக்கைக்கு PDF/Excel பதிவிறக்கவும்.")}</p>}
      </CardContent>
    </Card>
  );
}
