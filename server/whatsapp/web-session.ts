// WhatsApp Web linked-device sessions (Baileys), one per shop.
//
// Karthick connects his OWN business WhatsApp number by scanning a QR code
// in Settings (WhatsApp -> Settings -> Linked devices -> Link a device).
// This is for low-volume transactional messages only (bills, receipts,
// reminders to known customers/suppliers) — no bulk/marketing sending.
//
// Session credentials are Signal-protocol keys: equivalent to full access
// to the linked WhatsApp account. They are stored AES-256-GCM encrypted in
// Postgres (whatsapp_web_sessions), never logged, and never returned by any
// API. The QR image is the only pairing material exposed, and only to the
// shop admin. Requires a single long-lived server instance (not serverless,
// not multi-instance) so exactly one socket owns each shop's session.
import makeWASocket, {
  Browsers,
  BufferJSON,
  DisconnectReason,
  initAuthCreds,
  makeCacheableSignalKeyStore,
  proto,
  type AuthenticationCreds,
  type AuthenticationState,
  type SignalDataSet,
  type SignalDataTypeMap,
  type WASocket,
} from "@whiskeysockets/baileys";
import { Boom } from "@hapi/boom";
import P from "pino";
import QRCode from "qrcode";
import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { whatsappSettings, whatsappWebSessions } from "../../shared/schema";
import { EncryptionService } from "../encryption";
import type { WhatsAppConnectionState } from "../../shared/whatsapp";
import { formatPhoneDisplay } from "./phone";
import type { QueueJob, TransportResult, WhatsAppTransport } from "./queue-logic";

const logger = P({ level: "silent" }); // never log JIDs/message metadata
const encryption = EncryptionService.getInstance();

export interface WebSessionStatus {
  state: WhatsAppConnectionState;
  /** A paired session exists in the DB (reconnect should not need a QR). */
  paired: boolean;
  connectedNumber: string | null; // display form, admin's own number
  connectedName: string | null;
  qrDataUrl: string | null; // only while waiting_for_scan
  qrExpiresAt: string | null;
  lastError: string | null;
  lastConnectedAt: string | null;
}

interface ShopSession {
  sock: WASocket | null;
  state: WhatsAppConnectionState;
  qrDataUrl: string | null;
  qrExpiresAt: number | null;
  connectedNumber: string | null;
  connectedName: string | null;
  lastError: string | null;
  connecting: Promise<void> | null;
  intentionalStop: boolean;
}

// ---------------------------------------------------------------------------
// Encrypted DB-backed Baileys auth state
// ---------------------------------------------------------------------------
async function readAuthRow(shopId: number, keyType: string, keyId: string): Promise<string | null> {
  const [row] = await db
    .select()
    .from(whatsappWebSessions)
    .where(
      and(
        eq(whatsappWebSessions.shopId, shopId),
        eq(whatsappWebSessions.keyType, keyType),
        eq(whatsappWebSessions.keyId, keyId),
      ),
    )
    .limit(1);
  if (!row) return null;
  try {
    return encryption.decrypt(row.valueEncrypted);
  } catch {
    // ENCRYPTION_KEY rotated: session is unreadable; admin must re-pair.
    console.error(`[whatsapp-web] shop ${shopId} session could not be decrypted (ENCRYPTION_KEY rotated?); re-pair required`);
    return null;
  }
}

async function writeAuthRows(
  shopId: number,
  rows: { keyType: string; keyId: string; value: string | null }[],
): Promise<void> {
  if (rows.length === 0) return;
  await db.transaction(async (tx) => {
    for (const row of rows) {
      if (row.value == null) {
        await tx
          .delete(whatsappWebSessions)
          .where(
            and(
              eq(whatsappWebSessions.shopId, shopId),
              eq(whatsappWebSessions.keyType, row.keyType),
              eq(whatsappWebSessions.keyId, row.keyId),
            ),
          );
      } else {
        await tx
          .insert(whatsappWebSessions)
          .values({
            shopId,
            keyType: row.keyType,
            keyId: row.keyId,
            valueEncrypted: encryption.encrypt(row.value),
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [whatsappWebSessions.shopId, whatsappWebSessions.keyType, whatsappWebSessions.keyId],
            set: { valueEncrypted: encryption.encrypt(row.value), updatedAt: new Date() },
          });
      }
    }
  });
}

export async function hasStoredSession(shopId: number): Promise<boolean> {
  const creds = await readAuthRow(shopId, "creds", "creds");
  if (!creds) return false;
  try {
    return Boolean(JSON.parse(creds, BufferJSON.reviver)?.registered);
  } catch {
    return false;
  }
}

async function useDbAuthState(shopId: number): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void> }> {
  const saved = await readAuthRow(shopId, "creds", "creds");
  const creds: AuthenticationCreds = saved ? JSON.parse(saved, BufferJSON.reviver) : initAuthCreds();
  const state: AuthenticationState = {
    creds,
    keys: {
      async get<T extends keyof SignalDataTypeMap>(type: T, ids: string[]) {
        const found: { [id: string]: SignalDataTypeMap[T] } = {};
        await Promise.all(
          ids.map(async (id) => {
            const raw = await readAuthRow(shopId, type, id);
            if (!raw) return;
            let value = JSON.parse(raw, BufferJSON.reviver);
            if (type === "app-state-sync-key") {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            found[id] = value;
          }),
        );
        return found;
      },
      async set(data: SignalDataSet) {
        const rows: { keyType: string; keyId: string; value: string | null }[] = [];
        for (const [type, entries] of Object.entries(data)) {
          for (const [id, value] of Object.entries(entries ?? {})) {
            rows.push({
              keyType: type,
              keyId: id,
              value: value ? JSON.stringify(value, BufferJSON.replacer) : null,
            });
          }
        }
        await writeAuthRows(shopId, rows);
      },
      async clear() {
        await db.delete(whatsappWebSessions).where(eq(whatsappWebSessions.shopId, shopId));
      },
      async *listIds<T extends keyof SignalDataTypeMap>(type: T) {
        const rows = await db
          .select({ keyId: whatsappWebSessions.keyId })
          .from(whatsappWebSessions)
          .where(and(eq(whatsappWebSessions.shopId, shopId), eq(whatsappWebSessions.keyType, type)));
        for (const row of rows) yield row.keyId;
      },
    },
  };
  const saveCreds = () =>
    writeAuthRows(shopId, [
      { keyType: "creds", keyId: "creds", value: JSON.stringify(creds, BufferJSON.replacer) },
    ]);
  return { state, saveCreds };
}

async function clearStoredSession(shopId: number): Promise<void> {
  await db.delete(whatsappWebSessions).where(eq(whatsappWebSessions.shopId, shopId));
  await db
    .update(whatsappSettings)
    .set({ webConnectedNumber: null, webConnectedName: null, connectionStatus: "untested", updatedAt: new Date() })
    .where(eq(whatsappSettings.shopId, shopId));
}

// ---------------------------------------------------------------------------
// Session manager (one socket per shop, lazy connect)
// ---------------------------------------------------------------------------
class WhatsAppWebManager {
  private sessions = new Map<number, ShopSession>();
  /** Called when a shop connects, so queued messages start flowing. */
  onConnected: ((shopId: number) => void) | null = null;

  private blank(): ShopSession {
    return {
      sock: null,
      state: "disconnected",
      qrDataUrl: null,
      qrExpiresAt: null,
      connectedNumber: null,
      connectedName: null,
      lastError: null,
      connecting: null,
      intentionalStop: false,
    };
  }

  async getStatus(shopId: number): Promise<WebSessionStatus> {
    const session = this.sessions.get(shopId);
    const [settings] = await db
      .select()
      .from(whatsappSettings)
      .where(eq(whatsappSettings.shopId, shopId))
      .limit(1);
    const paired = session?.state === "connected" ? true : await hasStoredSession(shopId);
    const qrValid = session?.qrDataUrl && session.qrExpiresAt && session.qrExpiresAt > Date.now();
    return {
      state: session?.state ?? "disconnected",
      paired,
      connectedNumber:
        session?.connectedNumber ??
        (settings?.webConnectedNumber ? formatPhoneDisplay(settings.webConnectedNumber) : null),
      connectedName: session?.connectedName ?? settings?.webConnectedName ?? null,
      qrDataUrl: qrValid ? session!.qrDataUrl : null,
      qrExpiresAt: qrValid ? new Date(session!.qrExpiresAt!).toISOString() : null,
      lastError: session?.lastError ?? null,
      lastConnectedAt: settings?.webLastConnectedAt?.toISOString() ?? null,
    };
  }

  isConnected(shopId: number): boolean {
    const session = this.sessions.get(shopId);
    return session?.state === "connected" && session.sock?.getStatus() === "open";
  }

  /** Start (or reuse) the shop's socket. Returns immediately; UI polls status for QR/connected. */
  async connect(shopId: number): Promise<WebSessionStatus> {
    let session = this.sessions.get(shopId);
    if (session && (session.state === "connected" || session.state === "connecting" || session.state === "waiting_for_scan")) {
      return this.getStatus(shopId);
    }
    if (!session) {
      session = this.blank();
      this.sessions.set(shopId, session);
    }
    session.intentionalStop = false;
    session.state = "connecting";
    session.lastError = null;
    session.connecting = this.openSocket(shopId, session).catch((e) => {
      session!.state = "error";
      session!.lastError = e instanceof Error ? e.message : "WhatsApp Web connection failed";
    });
    // Give the socket a brief moment to surface a QR / open state.
    await Promise.race([session.connecting, new Promise((r) => setTimeout(r, 1500))]);
    return this.getStatus(shopId);
  }

  private async openSocket(shopId: number, session: ShopSession): Promise<void> {
    const { state, saveCreds } = await useDbAuthState(shopId);
    const sock = makeWASocket({
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
      autoConnect: false,
      logger,
      browser: Browsers.ubuntu("ShopCommissionSystem"),
      markOnlineOnConnect: false, // phone keeps receiving notifications
      syncFullHistory: false, // transactional sender; no chat history needed
    });
    session.sock = sock;

    sock.ev.on("creds.update", () => {
      saveCreds().catch(() => console.error(`[whatsapp-web] shop ${shopId} failed to persist session`));
    });

    sock.ev.on("connection.update", async (update) => {
      const { connection, qr, lastDisconnect } = update;
      if (qr) {
        session.state = "waiting_for_scan";
        session.qrExpiresAt = Date.now() + 55_000;
        try {
          session.qrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
        } catch {
          session.qrDataUrl = null;
        }
      }
      if ((update as any).passkeyRequired) {
        session.state = "error";
        session.lastError =
          "WhatsApp is asking for a passkey on this number, which linked-device pairing cannot complete. Use a number without passkey lock, or the official WhatsApp Business Platform.";
      }
      if (connection === "open") {
        session.state = "connected";
        session.qrDataUrl = null;
        session.qrExpiresAt = null;
        session.lastError = null;
        const jid = sock.user?.id ?? "";
        const digits = jid.split("@")[0].split(":")[0].replace(/\D/g, "");
        session.connectedNumber = digits ? formatPhoneDisplay(digits) : null;
        session.connectedName = sock.user?.name ?? sock.user?.verifiedName ?? null;
        await db
          .update(whatsappSettings)
          .set({
            webConnectedNumber: digits || null,
            webConnectedName: session.connectedName,
            webLastConnectedAt: new Date(),
            connectionStatus: "connected",
            lastConnectionTest: new Date(),
            lastError: null,
            updatedAt: new Date(),
          })
          .where(eq(whatsappSettings.shopId, shopId))
          .catch(() => undefined);
        this.onConnected?.(shopId);
      }
      if (connection === "close") {
        const code = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;
        session.qrDataUrl = null;
        session.qrExpiresAt = null;
        if (code === DisconnectReason.loggedOut) {
          // Unlinked from the phone (or logout): session is dead, wipe it.
          session.state = "disconnected";
          session.connectedNumber = null;
          session.connectedName = null;
          session.lastError = "WhatsApp was unlinked. Scan the QR code to connect again.";
          await clearStoredSession(shopId).catch(() => undefined);
        } else if (code === DisconnectReason.connectionReplaced) {
          session.state = "error";
          session.lastError =
            "Another server instance took over this WhatsApp session. Run only one instance of the app.";
        } else if (session.intentionalStop) {
          session.state = "disconnected";
        } else if (session.state !== "error") {
          // Baileys auto-reconnects (515 restart, network drops) with backoff.
          session.state = "connecting";
        }
      }
    });

    await sock.connect();
  }

  /** Disconnect + unlink the device and wipe the stored session (admin action). */
  async disconnect(shopId: number): Promise<WebSessionStatus> {
    const session = this.sessions.get(shopId);
    if (session) {
      session.intentionalStop = true;
      try {
        await session.sock?.logout();
      } catch {
        try {
          await session.sock?.disconnect();
        } catch {
          /* already closed */
        }
      }
      try {
        await session.sock?.destroy();
      } catch {
        /* already destroyed */
      }
      this.sessions.delete(shopId);
    }
    await clearStoredSession(shopId);
    return this.getStatus(shopId);
  }

  /** Transport used by the sending queue. */
  transport(shopId: number): WhatsAppTransport {
    return {
      name: "whatsapp_web",
      isReady: () => this.isConnected(shopId),
      send: async (job: QueueJob): Promise<TransportResult> => {
        const session = this.sessions.get(shopId);
        if (!session?.sock || !this.isConnected(shopId)) {
          return { ok: false, error: "WhatsApp Web not connected", retryable: true };
        }
        const sock = session.sock;
        const jid = `${job.recipientDigits}@s.whatsapp.net`;
        try {
          // Confirm the number is on WhatsApp and use the canonical JID.
          const [check] = (await sock.onWhatsApp(jid)) ?? [];
          if (check && !check.exists) {
            return { ok: false, error: "Number is not on WhatsApp", retryable: false };
          }
          const target = check?.jid || jid;
          let sent;
          if (job.mediaUrl) {
            const isPdf = /\.pdf($|\?)/i.test(job.mediaUrl) || /\.pdf$/i.test(job.mediaFilename || "");
            sent = isPdf
              ? await sock.sendMessage(target, {
                  document: { url: job.mediaUrl },
                  mimetype: "application/pdf",
                  fileName: job.mediaFilename || "bill.pdf",
                  caption: job.message,
                })
              : await sock.sendMessage(target, {
                  image: { url: job.mediaUrl },
                  caption: job.message,
                });
          } else {
            sent = await sock.sendMessage(target, { text: job.message });
          }
          return { ok: true, providerMessageId: sent?.key?.id ?? undefined };
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          // Restriction signals: stop hammering, let backoff + admin decide.
          const retryable = !/not.*whatsapp|invalid.*jid|banned|forbidden/i.test(message);
          return { ok: false, error: message.slice(0, 300), retryable };
        }
      },
    };
  }
}

export const whatsAppWebManager = new WhatsAppWebManager();
