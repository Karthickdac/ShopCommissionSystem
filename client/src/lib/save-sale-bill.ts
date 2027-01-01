import { newIdempotencyKey } from "@/lib/queryClient";

/**
 * Save ONE sale bill with ALL items under a single bill number.
 * Same fixed flow as POS: bill number generated once per attempt and reused
 * on retry, per-line idempotency keys, per-line WhatsApp deferred, then one
 * WhatsApp confirmation for the complete bill. Double-tap / retry with the
 * same attempt never duplicates lines or bills.
 */
export interface SaveBillAttempt {
  key: string;
  billNo: string | null;
}
export const newSaveBillAttempt = (): SaveBillAttempt => ({ key: newIdempotencyKey(), billNo: null });

export interface SaveBillInput {
  customerId: number;
  customerMobile?: string | null;
  partyId: number;
  date: string; // yyyy-mm-dd
  items: { productId: number; quantity: number; price: number; unit?: string; wastageQuantity?: number; partyId?: number }[];
  collectionAmount?: number;
  collectionType?: string;
  sendWhatsApp?: boolean;
  attempt: SaveBillAttempt;
}

export interface SaveBillResult {
  billNo: string;
  total: number;
  whatsAppError: string | null;
}

async function postJson(url: string, body: unknown, idempotencyKey?: string) {
  const res = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.message || data?.error || `Request failed (${res.status})`);
  }
  return res.json().catch(() => ({}));
}

export async function saveSaleBill(input: SaveBillInput): Promise<SaveBillResult> {
  const { attempt } = input;
  if (!attempt.billNo) {
    const data = await postJson("/api/sales/generate-bill-no", {});
    attempt.billNo = data.billNo as string;
  }
  const billNo = attempt.billNo;
  const saleDate = new Date(`${input.date}T${new Date().toTimeString().slice(0, 8)}`);

  for (let i = 0; i < input.items.length; i++) {
    const item = input.items[i];
    await postJson("/api/sales", {
      billNo,
      deferWhatsApp: true,
      customerId: input.customerId,
      partyId: item.partyId ?? input.partyId,
      productId: item.productId,
      quantity: String(item.quantity),
      unit: item.unit,
      wastageQuantity: String(item.wastageQuantity ?? 0),
      price: String(item.price),
      total: String(item.quantity * item.price),
      saleDate,
    }, `${attempt.key}-${i}`);
  }

  if ((input.collectionAmount ?? 0) > 0) {
    await postJson("/api/collections", {
      customerId: input.customerId,
      amount: String(input.collectionAmount),
      paymentType: input.collectionType || "cash",
      collectionDate: saleDate,
      notes: `Against bill ${billNo}`,
    }, `${attempt.key}-collection`);
  }

  let whatsAppError: string | null = null;
  if (input.sendWhatsApp && input.customerMobile) {
    try {
      const res = await fetch("/api/sales/whatsapp-confirmation", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ billNo }),
      });
      if (!res.ok && res.status !== 501 && res.status !== 409) {
        const body = await res.json().catch(() => null);
        whatsAppError = body?.error || `WhatsApp failed (${res.status})`;
      }
    } catch (e) {
      whatsAppError = e instanceof Error ? e.message : "WhatsApp failed";
    }
  }

  return {
    billNo,
    total: input.items.reduce((s, i) => s + i.quantity * i.price, 0),
    whatsAppError,
  };
}
