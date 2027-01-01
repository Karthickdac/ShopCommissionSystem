// OCR purchase-bill extraction: normalization + money validation.
//
// Handwritten commission-market bills from any party have
// columns Rate | Particulars | Box | Kg | Amount where Kg is often the
// PER-BOX weight: Amount = Rate x Box x Kg (280 x 6 box x 25 kg = 42,000).
// Other rows have no box and Amount = Rate x Kg. Crossed-out rows must be
// excluded. A bill can span pages (941 + 942) with a page subtotal each,
// a grand total, and a rounded/circled payable total (1,89,110 -> 1,89,000).
//
// Nothing here saves anything: the result is shown for review/edit and the
// user applies it to the form manually. Validation only flags mismatches.

export interface OcrBillItem {
  productName: string;        // as written (Tamil or English)
  productNameEnglish: string; // best-effort English/transliteration
  rate: number;               // ₹ per kg
  box: number | null;         // number of boxes/crates, if written
  kg: number | null;          // Kg column as written (per-box or total)
  totalKg: number;            // resolved total quantity in kg
  amount: number;             // Amount column as written
  confidence: number;         // 0..1
  page: number;               // 1-based page the row came from
  note: string;
  amountMatches: boolean;     // rate x totalKg ~= amount (within ₹1 / 0.5%)
}

export interface OcrBill {
  supplierName: string;
  supplierPlace: string;
  supplierMobile: string;
  buyerName: string;
  billNumbers: string[];
  date: string;               // YYYY-MM-DD or ""
  items: OcrBillItem[];
  pageSubtotals: number[];    // subtotal written on each page (0 = none read)
  grandTotal: number;         // written grand total, 0 if none
  roundedTotal: number;       // circled/rounded payable, 0 if none
  totalBoxes: number;
  itemsTotal: number;         // sum of item amounts
  warnings: string[];
  rawText?: string;           // provider markdown, for review/debug
}

const num = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const n = parseFloat(v.replace(/[,₹\s]/g, ""));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
};
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
const round2 = (n: number) => Math.round(n * 100) / 100;

export function normalizeOcrDate(raw: unknown): string {
  const s = str(raw);
  if (!s) return "";
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return "";
}

/** Resolve total kg for a row: box x kg when that reproduces the amount. */
export function resolveTotalKg(rate: number, box: number | null, kg: number | null, amount: number): number {
  const candidates: number[] = [];
  if (box && kg) candidates.push(box * kg);
  if (kg) candidates.push(kg);
  // amount/rate only as a last resort when no quantity was read at all;
  // otherwise it would reverse-fit and hide a genuine mismatch.
  if (!candidates.length && rate > 0 && amount > 0) candidates.push(amount / rate);
  if (!candidates.length) return 0;
  if (rate > 0 && amount > 0) {
    // Pick the candidate whose rate x qty is closest to the written amount.
    return round2(candidates.reduce((best, c) =>
      Math.abs(rate * c - amount) < Math.abs(rate * best - amount) ? c : best, candidates[0]));
  }
  return round2(candidates[0]);
}

export function normalizeOcrBill(raw: any): OcrBill {
  const warnings: string[] = [];
  let rawItems: any[] = Array.isArray(raw?.items) ? raw.items : [];
  // Notebook-format fallback: model returned raw text lines, no structured rows.
  if (!rawItems.length && typeof raw?.rawText === "string") {
    rawItems = parseNotebookText(raw.rawText);
  }
  const items: OcrBillItem[] = [];
  for (const r of rawItems) {
    if (r?.crossedOut === true || r?.crossed_out === true) continue; // struck rows never count
    const productName = str(r?.productName ?? r?.product_name ?? r?.name);
    const rate = num(r?.rate);
    const amount = num(r?.amount);
    if (!productName && !amount) continue;
    const boxRaw = num(r?.box ?? r?.boxes);
    const kgRaw = num(r?.kg ?? r?.quantity ?? r?.weight);
    const box = boxRaw > 0 ? boxRaw : null;
    const kg = kgRaw > 0 ? kgRaw : null;
    const totalKg = resolveTotalKg(rate, box, kg, amount);
    const expected = rate * totalKg;
    const amountMatches = amount > 0 && Math.abs(expected - amount) <= Math.max(1, amount * 0.005);
    const confidence = Math.min(1, Math.max(0, num(r?.confidence) || 0.5));
    if (!amountMatches && amount > 0 && rate > 0) {
      warnings.push(`"${productName}": rate ₹${rate} x ${totalKg} kg = ₹${round2(expected)}, but bill amount is ₹${amount} — please check.`);
    }
    if (confidence < 0.7) warnings.push(`"${productName}" was hard to read (confidence ${Math.round(confidence * 100)}%) — please verify.`);
    items.push({
      productName,
      productNameEnglish: str(r?.productNameEnglish ?? r?.englishName ?? r?.product_name_english),
      rate, box, kg, totalKg, amount: round2(amount), confidence,
      page: Math.max(1, Math.round(num(r?.page)) || 1),
      note: str(r?.note),
      amountMatches,
    });
  }

  const pageSubtotals: number[] = (Array.isArray(raw?.pageSubtotals) ? raw.pageSubtotals : [])
    .map((v: unknown) => round2(num(v)));
  const grandTotal = round2(num(raw?.grandTotal ?? raw?.totalAmount ?? raw?.total));
  const roundedTotal = round2(num(raw?.roundedTotal ?? raw?.payableTotal));
  const itemsTotal = round2(items.reduce((s, i) => s + i.amount, 0));
  const totalBoxes = round2(items.reduce((s, i) => s + (i.box ?? 0), 0));

  // Reconcile: items vs page subtotals vs grand total.
  pageSubtotals.forEach((sub, idx) => {
    if (sub <= 0) return;
    const pageSum = round2(items.filter((i) => i.page === idx + 1).reduce((s, i) => s + i.amount, 0));
    if (pageSum > 0 && Math.abs(pageSum - sub) > 1) {
      warnings.push(`Page ${idx + 1}: items add to ₹${pageSum.toLocaleString("en-IN")} but the page subtotal reads ₹${sub.toLocaleString("en-IN")} — a row may be missed or misread.`);
    }
  });
  const subtotalSum = round2(pageSubtotals.reduce((s, v) => s + v, 0));
  if (grandTotal > 0 && subtotalSum > 0 && Math.abs(subtotalSum - grandTotal) > 1) {
    warnings.push(`Page subtotals add to ₹${subtotalSum.toLocaleString("en-IN")} but grand total reads ₹${grandTotal.toLocaleString("en-IN")}.`);
  }
  if (grandTotal > 0 && itemsTotal > 0 && Math.abs(itemsTotal - grandTotal) > 1) {
    warnings.push(`Items add to ₹${itemsTotal.toLocaleString("en-IN")} but the bill grand total is ₹${grandTotal.toLocaleString("en-IN")} (difference ₹${round2(Math.abs(itemsTotal - grandTotal)).toLocaleString("en-IN")}).`);
  }
  if (!items.length) warnings.push("No item rows could be read from the photo. Try a clearer, straight photo of the full bill.");

  const billNumbers: string[] = (Array.isArray(raw?.billNumbers) ? raw.billNumbers : [raw?.billNumber])
    .map(str).filter(Boolean);

  return {
    supplierName: str(raw?.supplierName ?? raw?.supplierInfo ?? raw?.supplier),
    supplierPlace: str(raw?.supplierPlace ?? raw?.place),
    supplierMobile: str(raw?.supplierMobile ?? raw?.mobile).replace(/[^\d+]/g, ""),
    buyerName: str(raw?.buyerName ?? raw?.customerName ?? raw?.name),
    billNumbers,
    date: normalizeOcrDate(raw?.date),
    items, pageSubtotals, grandTotal, roundedTotal, totalBoxes, itemsTotal, warnings,
    rawText: typeof raw?.rawText === "string" ? raw.rawText.slice(0, 8000) : undefined,
  };
}

/**
 * Notebook format: no printed columns, one handwritten line per item, e.g.
 *   கோழி 6 x 25 = 150kg @ 280 = 42000
 *   VJ 1 box 26 kg rate 880 amount 22880
 *   நண்டு 20kg x 750 = 15000
 *   மத்தி 22.5 220 4950
 * Conservative: a line is accepted only when its arithmetic checks out
 * (rate x totalKg ~= amount), so totals/dates/notes are not misread as items.
 */
export function parseNotebookText(text: string): Array<Record<string, unknown>> {
  const items: Array<Record<string, unknown>> = [];
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /total|மொத்தம்|subtotal/i.test(line)) continue;
    const nums = (line.match(/\d+(?:\.\d+)?/g) || []).map(Number);
    if (nums.length < 3) continue;
    const name = line.replace(/^[\d\s.)\-–—]+/, "").split(/\d/)[0].replace(/[-–—:=@x×*]+$/i, "").trim();
    if (!name) continue;
    const amount = nums[nums.length - 1];
    let box: number | null = null, kg: number | null = null, rate = 0, totalKg = 0;

    const boxKg = line.match(/(\d+(?:\.\d+)?)\s*(?:box|boxes|பெட்டி|crate)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(?:kg|கிலோ)?/i);
    if (boxKg && nums.length >= 4) {
      box = Number(boxKg[1]); kg = Number(boxKg[2]); totalKg = box * kg;
      // rate = the number that makes rate x totalKg = amount (not box/kg/total)
      rate = nums.find((n) => n !== box && n !== kg && n !== totalKg && n !== amount
        && Math.abs(n * totalKg - amount) <= Math.max(1, amount * 0.005)) ?? 0;
    }
    if (!rate) {
      // name qty rate amount  (qty may be total kg)
      const [, q, r] = nums.length >= 3 ? [0, nums[nums.length - 3], nums[nums.length - 2]] : [0, 0, 0];
      if (q > 0 && r > 0 && Math.abs(q * r - amount) <= Math.max(1, amount * 0.005)) {
        kg = q; totalKg = q; rate = r; box = null;
      }
    }
    if (!rate || totalKg <= 0) continue;
    items.push({
      productName: name, productNameEnglish: "", rate, box, kg,
      amount, page: 1, confidence: 0.75, note: "notebook line",
    });
  }
  return items;
}

/** Prompt shared by server OCR; kept here so tests pin the bill semantics. */
export const OCR_PURCHASE_PROMPT = `You are reading handwritten commission-market purchase bills (fish/fruit/vegetable trade, Tamil Nadu). The photos may be multiple pages of ONE bill (same supplier, same date, buyer name written on each page).

Two formats must both be supported:
A) Printed bill: header with supplier name, place, mobile; handwritten bill number, date, buyer name. Columns: Rate | Particulars (item name, Tamil handwriting or English) | Box | Kg | Amount.
B) Notebook page: no printed columns, one handwritten line per item, e.g. "கோழி 6 x 25 = 150kg @ 280 = 42000", "VJ 1 box 26kg 880 22880", "நண்டு 20kg x 750 = 15000", "மத்தி 22.5 220 4950". Supplier/date may be written at the top of the page. In box x kg lines the first number is boxes, second is kg per box.

CRITICAL arithmetic rules:
- Kg is often the PER-BOX weight: Amount = Rate x Box x Kg. Example: Rate 280, Box 6, Kg 25, Amount 42000.
- Rows without a Box value: Amount = Rate x Kg. Example: Rate 880, Kg 26, Amount 22880.
- Some rows note pack sizes like "(2.5kg x 3)" or "(6kg)" next to the name; the Kg column still holds the total kg for the row.
- Crossed-out / struck-through rows or values are CANCELLED: mark crossedOut true (they are often re-written on the next page).
- Each page may end with a page subtotal; the last page may show a grand total and a circled rounded payable total (e.g. grand 189110, circled 189000) and total boxes (e.g. "26 BOT").
- Tamil item names: transcribe exactly as written in productName, and give a transliteration/English in productNameEnglish (e.g. கணவா = Kanava / squid, நெத்திலி = Nethili / anchovy, கண்ணி = Kanni, கிளிச்ச = Kilicha, இறால் = Prawn, நண்டு = Crab, மத்தி = Mathi / sardine, சங்கரா = Sankara, கோழி = Kozhi). IMPORTANT: Koli (கோலி, a fish — P.Koli, R.Koli, Kilaathi Koli) and Kozhi (கோழி) are DIFFERENT items — never convert one to the other; transcribe the Tamil exactly as written and keep Koli/Kozhi distinct in productNameEnglish. Samba is also called Kizhisa (கிழிசா) — same item. Keep grade marks like "I இறால்", "II இறால்", "VJ" as part of the name.
- Read every row; do not merge rows with the same item on different pages.
- confidence 0..1 per row: lower it when handwriting is unclear. Never invent a row you cannot see.

Return ONLY a JSON object, no markdown fences:
{
  "supplierName": "Supplier name as written",
  "supplierPlace": "Place as written",
  "supplierMobile": "Mobile as written",
  "buyerName": "Buyer/shop name as written",
  "billNumbers": ["941"],
  "date": "2027-01-01",
  "items": [
    {"productName": "கோழி", "productNameEnglish": "Kozhi", "rate": 280, "box": 6, "kg": 25, "amount": 42000, "page": 1, "confidence": 0.95, "crossedOut": false, "note": ""}
  ],
  "pageSubtotals": [175675, 13435],
  "grandTotal": 189110,
  "roundedTotal": 189000
}`;

/**
 * Parse Sarvam Parse markdown (table preserved) into the raw bill shape
 * normalizeOcrBill expects. Columns may be Rate|Particulars|Box|Kg|Amount
 * in any order, English or Tamil headers; notebook lines fall back to
 * parseNotebookText. Crossed-out rows (~~...~~) are marked, never counted.
 */
export function parseBillMarkdown(pages: string[]): Record<string, unknown> {
  const items: Array<Record<string, unknown>> = [];
  const pageSubtotals: number[] = [];
  let supplierName = "", supplierPlace = "", supplierMobile = "", buyerName = "", date = "";
  const billNumbers: string[] = [];
  let grandTotal = 0, roundedTotal = 0;

  const cellNum = (s: string) => {
    const m = String(s).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : 0;
  };
  const headerKind = (s: string): string | null => {
    const h = s.toLowerCase().trim();
    if (/rate|விலை|விகிதம்/.test(h)) return "rate";
    if (/particular|item|product|விபரம்|விவரம்|பொருள்/.test(h)) return "name";
    if (/box|crate|பெட்டி/.test(h)) return "box";
    if (/^kg|kilo|weight|கிலோ|எடை/.test(h)) return "kg";
    if (/amount|total|தொகை/.test(h)) return "amount";
    return null;
  };

  pages.forEach((md, pageIdx) => {
    const page = pageIdx + 1;
    const lines = String(md || "").split(/\r?\n/);
    const text = lines.join("\n");
    if (!supplierMobile) {
      const m = text.match(/(?:mobile|phone|cell|தொலைபேசி)?[^\d]{0,12}([6-9]\d{4}[\s-]?\d{5})/i);
      if (m) supplierMobile = m[1].replace(/\D/g, "");
    }
    {
      const m = text.match(/(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})/);
      if (m) {
        const d = normalizeOcrDate(`${m[1]}/${m[2]}/${m[3]}`);
        // A misread extra digit (11/1 for 1/1) on one page should not win:
        // keep the later page's date when pages disagree.
        if (d) date = d;
      }
    }
    for (const billNo of Array.from(text.matchAll(/(?:^|\b)no\.?\s*[:#]?\s*(\d{2,})/gim))) {
      if (!billNumbers.includes(billNo[1])) billNumbers.push(billNo[1]);
    }
    const nameMatch = text.match(/name\s*[:\-]\s*([A-Za-z][A-Za-z .]{1,30})/i);
    if (!buyerName && nameMatch) buyerName = nameMatch[1].trim();
    if (!supplierName) {
      const cand = lines.map((l) => l.replace(/[#*|]/g, "").trim())
        .find((l) => /(sea foods?|traders?|fisheries|enterprises?|company|stores?|agency)/i.test(l) && l.length < 60);
      if (cand) supplierName = cand.replace(/\s+/g, " ");
    }
    if (!supplierPlace) {
      const cand = lines.map((l) => l.replace(/[#*|]/g, "").trim())
        .find((l) => /^[A-Za-z][A-Za-z .]+,\s*[A-Za-z][A-Za-z .]+$/.test(l) && l.length < 50);
      if (cand) supplierPlace = cand;
    }

    let cols: Record<string, number> | null = null;
    let pageItems = 0;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("|")) continue;
      const cells = trimmed.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      if (cells.every((c) => /^[-: ]*$/.test(c))) continue;
      const kinds = cells.map(headerKind);
      if (kinds.filter(Boolean).length >= 3) {
        cols = {};
        kinds.forEach((k, i) => { if (k) cols![k] = i; });
        continue;
      }
      const joined = cells.join(" ");
      const nums = cells.map(cellNum);
      const isTotal = /grand total|மொத்தம்|total/i.test(joined) && !/[அ-ஹ]/.test(cells[cols?.name ?? 1] || "");
      if (isTotal || (cols && cells[cols.name ?? 1] === "" && nums.some((n) => n > 0))) {
        const total = Math.max(...nums, 0);
        if (total > 0) {
          if (/grand/i.test(joined)) grandTotal = total;
          else if (!pageSubtotals[pageIdx]) pageSubtotals[pageIdx] = total;
        }
        continue;
      }
      if (!cols) continue;
      const name = (cells[cols.name ?? 1] || "").replace(/~~/g, "").trim();
      const rate = cols.rate != null ? cellNum(cells[cols.rate]) : 0;
      const amount = cols.amount != null ? cellNum(cells[cols.amount]) : 0;
      if (!name || (!rate && !amount)) continue;
      if (/^(total|subtotal|மொத்தம்)$/i.test(name)) continue;
      items.push({
        productName: name,
        productNameEnglish: /^[A-Za-z0-9 .()\-]+$/.test(name) ? name : "",
        rate,
        box: cols.box != null ? cellNum(cells[cols.box]) || null : null,
        kg: cols.kg != null ? cellNum(cells[cols.kg]) || null : null,
        amount,
        page,
        confidence: 0.85,
        crossedOut: /~~/.test(line),
        note: "",
      });
      pageItems++;
    }
    if (!pageItems) {
      // Plain-text rows (Sarvam Parse): "280 கோழி 6 25 42000"
      // = rate, name, box, kg, amount. Box may be missing/+/# (crossed).
      for (const rawLine of lines) {
        const line = rawLine.trim();
        const m = line.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
        if (!m) continue;
        const rate = parseFloat(m[1]);
        const tokens = m[2].split(/\s+/);
        const numericTail: string[] = [];
        while (tokens.length > 1 && /^[+#\-]?\d*(?:\.\d+)?$/.test(tokens[tokens.length - 1])
               && /\d|[+#]/.test(tokens[tokens.length - 1])) {
          numericTail.unshift(tokens.pop()!);
        }
        const name = tokens.join(" ").replace(/[-–—}]+$/, "").trim();
        if (!name || /particulars/i.test(name)) continue;
        const nums = numericTail.map((t) => cellNum(t));
        const crossed = numericTail.some((t) => t.includes("#"));
        let box: number | null = null, kg: number | null = null, amount = 0;
        if (nums.length >= 3) {
          [box, kg, amount] = [nums[nums.length - 3] || null, nums[nums.length - 2] || null, nums[nums.length - 1]];
          // If box x kg does not reproduce amount but kg alone does, box was a note.
          if (box && kg && Math.abs(rate * box * kg - amount) > Math.max(1, amount * 0.005)
              && Math.abs(rate * kg - amount) <= Math.max(1, amount * 0.005)) box = null;
        } else if (nums.length === 2) {
          [kg, amount] = [nums[0] || null, nums[1]];
          if (kg && Math.abs(rate * kg - amount) > Math.max(1, amount * 0.005)) {
            // amount may be missing (crossed row): last number is kg
            kg = nums[1] || null; amount = 0;
          }
        } else if (nums.length === 1) {
          kg = nums[0] || null;
        }
        if (!amount && !crossed) continue;
        items.push({
          productName: name,
          productNameEnglish: /^[A-Za-z0-9 .()\-]+$/.test(name) ? name : "",
          rate, box, kg, amount, page, confidence: 0.85,
          crossedOut: crossed || !amount, note: "",
        });
        pageItems++;
      }
    }
    if (!pageItems) {
      // Notebook page: no table, one handwritten line per item.
      for (const it of parseNotebookText(text)) items.push({ ...it, page });
    }
    // Totals: lone numbers / trailing vehicle-line total on the page.
    {
      const pageSum = items.filter((i: any) => i.page === page && !i.crossedOut)
        .reduce((sum: number, i: any) => sum + (i.amount || 0), 0);
      const candidates: number[] = [];
      for (const rawLine of lines) {
        const line = rawLine.trim().replace(/,/g, "");
        if (/^\d{4,}$/.test(line)) candidates.push(parseFloat(line));
        const spaced = line.match(/^(\d)\s(\d{5})$/);
        if (spaced) candidates.push(parseFloat(spaced[1] + spaced[2]));
        const vehicle = line.match(/vehicle.*?(\d+)\s+(\d{4,})$/i);
        if (vehicle) candidates.push(parseFloat(vehicle[2]));
      }
      for (const c of candidates) {
        if (pageSum > 0 && Math.abs(c - pageSum) <= 1) pageSubtotals[pageIdx] = c;
        else if (c > pageSum && c > grandTotal) {
          if (grandTotal && grandTotal < c && c - grandTotal <= 1000) roundedTotal = grandTotal;
          grandTotal = c;
        } else if (c > pageSum && grandTotal && c < grandTotal && grandTotal - c <= 1000) {
          roundedTotal = c;
        }
      }
      if (!pageSubtotals[pageIdx] && pageSum > 0 && candidates.length) {
        // subtotal written but items misread: keep the closest candidate
        const closest = candidates.reduce((best, c) =>
          Math.abs(c - pageSum) < Math.abs(best - pageSum) ? c : best, candidates[0]);
        if (Math.abs(closest - pageSum) <= Math.max(100, pageSum * 0.02)) {
          pageSubtotals[pageIdx] = closest;
        }
      }
    }
  });

  // Fill a missing page subtotal from its items when the grand total
  // already reconciles, so review does not warn about a phantom mismatch.
  {
    const itemsSum = items.filter((i: any) => !i.crossedOut)
      .reduce((sum: number, i: any) => sum + (i.amount || 0), 0);
    if (grandTotal > 0 && Math.abs(itemsSum - grandTotal) <= 1) {
      pages.forEach((_, idx) => {
        if (!pageSubtotals[idx]) {
          pageSubtotals[idx] = items
            .filter((i: any) => i.page === idx + 1 && !i.crossedOut)
            .reduce((sum: number, i: any) => sum + (i.amount || 0), 0);
        }
      });
    }
  }
  if (!grandTotal && pageSubtotals.length) {
    grandTotal = pageSubtotals.reduce((s, v) => s + (v || 0), 0);
  }
  return {
    supplierName, supplierPlace, supplierMobile, buyerName, billNumbers, date,
    items, pageSubtotals, grandTotal, roundedTotal,
    rawText: pages.join("\n--- page ---\n").slice(0, 6000),
  };
}
