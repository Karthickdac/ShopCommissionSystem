import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/language-context";
import type { Place, Party, Product } from "@shared/schema";
import type { CustomerWithBalance } from "@/types/api";
import { balanceOf, formatINR } from "@/types/api";

export { balanceOf, formatINR };

export function useSaleMasters() {
  const { data: customers = [] } = useQuery<CustomerWithBalance[]>({ queryKey: ["/api/customers"] });
  const { data: products = [] } = useQuery<Product[]>({ queryKey: ["/api/products"] });
  const { data: parties = [] } = useQuery<Party[]>({ queryKey: ["/api/parties"] });
  const { data: places = [] } = useQuery<Place[]>({ queryKey: ["/api/places"] });
  return { customers, products, parties, places };
}

export const customerLabel = (c: CustomerWithBalance, lang: string) =>
  lang === "ta" ? (c.name || c.englishName || "") : (c.englishName || c.name || "");
export const productLabel = (p: Product, lang: string) =>
  lang === "ta" ? (p.tamilName || p.englishName) : (p.englishName || p.tamilName);
export const placeLabel = (p: Place, lang: string) =>
  lang === "ta" ? (p.tamilName || p.englishName) : (p.englishName || p.tamilName);

const norm = (s: string) => s.trim().toLowerCase();

/** Keyboard-friendly search select: type Tamil/English, pick from list. */
export function SearchSelect(props: {
  id: string;
  value: number | null;
  options: { id: number; label: string; hint?: string }[];
  placeholder: string;
  invalid?: boolean;
  onChange: (id: number | null) => void;
}) {
  const selected = props.options.find((o) => o.id === props.value);
  const listId = `${props.id}-list`;
  const labelToId = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of props.options) {
      m.set(norm(o.label), o.id);
      m.set(norm(`${o.label} — ${o.hint ?? ""}`), o.id);
    }
    return m;
  }, [props.options]);
  return (
    <>
      <input
        id={props.id}
        list={listId}
        autoComplete="off"
        className={`h-11 w-full min-w-0 rounded-md border bg-background px-3 text-base outline-none focus:ring-2 focus:ring-teal-600 ${props.invalid ? "border-red-500 bg-red-50" : "border-input"}`}
        placeholder={props.placeholder}
        defaultValue={selected ? selected.label : ""}
        key={props.value ?? "none"}
        onChange={(e) => {
          const id = labelToId.get(norm(e.target.value));
          if (id) props.onChange(id);
          else if (!e.target.value.trim()) props.onChange(null);
        }}
        onBlur={(e) => {
          const id = labelToId.get(norm(e.target.value));
          if (!id && e.target.value.trim()) {
            // Unmatched text: clear so an invalid selection is never saved.
            e.target.value = selected ? selected.label : "";
            if (!selected) props.onChange(null);
          }
        }}
      />
      <datalist id={listId}>
        {props.options.map((o) => (
          <option key={o.id} value={o.label}>{o.hint}</option>
        ))}
      </datalist>
    </>
  );
}

export function PartyDateBar(props: {
  date: string; setDate: (v: string) => void;
  partyId: number | null; setPartyId: (v: number | null) => void;
  parties: Party[];
  placeId?: number | null; setPlaceId?: (v: number | null) => void;
  places?: Place[];
}) {
  const { t } = useLanguage();
  const selectCls = "h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base outline-none focus:ring-2 focus:ring-teal-600";
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <label className="block">
        <span className="mb-1 block text-sm font-medium">{t("Date", "தேதி")}</span>
        <input type="date" className={selectCls} value={props.date} onChange={(e) => props.setDate(e.target.value)} />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">{t("Supplier (Party)", "சப்ளையர்")}</span>
        <select className={selectCls} value={props.partyId ?? ""} onChange={(e) => props.setPartyId(e.target.value ? Number(e.target.value) : null)}>
          <option value="">{t("Select supplier", "சப்ளையரைத் தேர்ந்தெடுக்கவும்")}</option>
          {props.parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      {props.places && props.setPlaceId && (
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t("Place filter", "இடம்")}</span>
          <select className={selectCls} value={props.placeId ?? ""} onChange={(e) => props.setPlaceId!(e.target.value ? Number(e.target.value) : null)}>
            <option value="">{t("All places", "அனைத்து இடங்களும்")}</option>
            {props.places.map((p) => <option key={p.id} value={p.id}>{placeLabel(p, "en")}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

export const todayIST = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
