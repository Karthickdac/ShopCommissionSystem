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
  reconnectAttempts: number;
  leaseTimer: NodeJS.Timeout | null;
  credsChain: Promise<void>;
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
// Persisted status + single-owner lease (serverless-safe)
// QR/status live in whatsapp_web_sessions as encrypted 'meta' rows so any
// instance can answer status polls; a lease stops two instances opening
// conflicting sockets for the same shop.
// ---------------------------------------------------------------------------
const INSTANCE_ID = Math.random().toString(36).slice(2) + Date.now().toString(36);
const LEASE_MS = 70_000;

interface PersistedStatus {
  state: WhatsAppConnectionState;
  qrDataUrl: string | null;
  qrExpiresAt: number | null;
  connectedNumber: string | null;
  connectedName: string | null;
  lastError: string | null;
  updatedAt: number;
  owner: string;
}

async function readMeta(shopId: number, keyId: string): Promise<any | null> {
  const raw = await readAuthRow(shopId, "meta", keyId).catch(() => null);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function writeMeta(shopId: number, keyId: string, value: unknown): Promise<void> {
  await writeAuthRows(shopId, [{ keyType: "meta", keyId, value: JSON.stringify(value) }]).catch(() => undefined);
}

/** True if this instance owns (or just acquired) the shop's socket lease. */
async function acquireLease(shopId: number): Promise<boolean> {
  const lease = await readMeta(shopId, "lease");
  const now = Date.now();
  if (lease && lease.owner !== INSTANCE_ID && lease.expiresAt > now) return false;
  await writeMeta(shopId, "lease", { owner: INSTANCE_ID, expiresAt: now + LEASE_MS });
  // Re-read to resolve a race between two instances acquiring together.
  const after = await readMeta(shopId, "lease");
  return !after || after.owner === INSTANCE_ID;
}

async function releaseLease(shopId: number): Promise<void> {
  const lease = await readMeta(shopId, "lease");
  if (lease?.owner === INSTANCE_ID) {
    await writeAuthRows(shopId, [{ keyType: "meta", keyId: "lease", value: null }]).catch(() => undefined);
  }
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
      reconnectAttempts: 0,
      leaseTimer: null,
      credsChain: Promise.resolve(),
    };
  }

  private async persistStatus(shopId: number, session: ShopSession): Promise<void> {
    const status: PersistedStatus = {
      state: session.state,
      qrDataUrl: session.qrDataUrl,
      qrExpiresAt: session.qrExpiresAt,
      connectedNumber: session.connectedNumber,
      connectedName: session.connectedName,
      lastError: session.lastError,
      updatedAt: Date.now(),
      owner: INSTANCE_ID,
    };
    await writeMeta(shopId, "status", status);
  }

  async getStatus(shopId: number): Promise<WebSessionStatus> {
    const session = this.sessions.get(shopId);
    const [settings] = await db
      .select()
      .from(whatsappSettings)
      .where(eq(whatsappSettings.shopId, shopId))
      .limit(1);
    const paired = session?.state === "connected" ? true : await hasStoredSession(shopId);
    // No live socket in this instance: answer from persisted status while
    // the owning instance's lease is fresh, so polls are consistent
    // across serverless instances.
    if (!session || session.state === "disconnected") {
      const persisted = (await readMeta(shopId, "status")) as PersistedStatus | null;
      if (persisted && Date.now() - persisted.updatedAt < LEASE_MS && persisted.state !== "disconnected") {
        const qrValid = persisted.qrDataUrl && persisted.qrExpiresAt && persisted.qrExpiresAt > Date.now();
        return {
          state: persisted.state,
          paired,
          connectedNumber: persisted.connectedNumber ??
            (settings?.webConnectedNumber ? formatPhoneDisplay(settings.webConnectedNumber) : null),
          connectedName: persisted.connectedName ?? settings?.webConnectedName ?? null,
          qrDataUrl: qrValid ? persisted.qrDataUrl : null,
          qrExpiresAt: qrValid ? new Date(persisted.qrExpiresAt!).toISOString() : null,
          lastError: persisted.lastError,
          lastConnectedAt: settings?.webLastConnectedAt?.toISOString() ?? null,
        };
      }
      // Paired but no live socket anywhere: resume in background so the
      // next poll / queued send can proceed (serverless cold instance).
      if (paired && session?.state !== "error") {
        this.connect(shopId).catch(() => undefined);
      }
    }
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

  /** Wait until connected (or timeout). Used by connect-on-demand sends. */
  async waitConnected(shopId: number, timeoutMs = 25_000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (this.isConnected(shopId)) return true;
      const session = this.sessions.get(shopId);
      if (session?.state === "error" || session?.state === "waiting_for_scan") return false;
      await new Promise((r) => setTimeout(r, 500));
    }
    return this.isConnected(shopId);
  }

  /**
   * Start (or reuse) the shop's socket. Holds the invocation briefly so a
   * QR / open state surfaces in this response (serverless-friendly); the
   * UI then polls status, answered from persisted state by any instance.
   */
  async connect(shopId: number): Promise<WebSessionStatus> {
    let session = this.sessions.get(shopId);
    if (session && (session.state === "connected" || session.state === "connecting" || session.state === "waiting_for_scan")) {
      return this.getStatus(shopId);
    }
    if (!(await acquireLease(shopId))) {
      // Another instance owns the socket; report its persisted status.
      return this.getStatus(shopId);
    }
    if (!session) {
      session = this.blank();
      this.sessions.set(shopId, session);
    }
    session.intentionalStop = false;
    session.state = "connecting";
    session.lastError = null;
    session.reconnectAttempts = 0;
    if (session.leaseTimer) clearInterval(session.leaseTimer);
    session.leaseTimer = setInterval(() => {
      writeMeta(shopId, "lease", { owner: INSTANCE_ID, expiresAt: Date.now() + LEASE_MS });
      void this.persistStatus(shopId, session!);
    }, 20_000);
    session.leaseTimer.unref?.();
    await this.persistStatus(shopId, session);
    session.connecting = this.openSocket(shopId, session).catch((e) => {
      session!.state = "error";
      session!.lastError = e instanceof Error ? e.message : "WhatsApp Web connection failed";
      void this.persistStatus(shopId, session!);
    });
    // Wait up to 8s for QR/open so the connect response is useful.
    const deadline = Date.now() + 8_000;
    while (Date.now() < deadline) {
      const state = session.state as WhatsAppConnectionState;
      if (state === "waiting_for_scan" || state === "connected" || state === "error") break;
      await new Promise((r) => setTimeout(r, 250));
    }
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
      // Serialized: pairing creds must reach Postgres before the
      // serverless instance can freeze; never drop an update.
      session.credsChain = session.credsChain
        .then(() => saveCreds())
        .catch(() => console.error(`[whatsapp-web] shop ${shopId} failed to persist session`));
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
        await this.persistStatus(shopId, session);
      }
      if ((update as any).passkeyRequired) {
        session.state = "error";
        session.lastError =
          "WhatsApp is asking for a passkey on this number, which linked-device pairing cannot complete. Use a number without passkey lock, or the official WhatsApp Business Platform.";
      }
      if (connection === "open") {
        session.reconnectAttempts = 0;
        await session.credsChain.catch(() => undefined);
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
        await this.persistStatus(shopId, session);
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
          if (session.leaseTimer) clearInterval(session.leaseTimer);
          await clearStoredSession(shopId).catch(() => undefined);
          await releaseLease(shopId);
        } else if (code === DisconnectReason.connectionReplaced) {
          session.state = "error";
          session.lastError =
            "Another server instance took over this WhatsApp session. Run only one instance of the app.";
        } else if (session.intentionalStop) {
          session.state = "disconnected";
        } else if (session.state !== "error") {
          // Manual reconnect: Baileys does NOT auto-reconnect with
          // autoConnect:false. 515 restartRequired right after QR pairing
          // is the normal path — reopen with the just-saved creds.
          session.state = "connecting";
          session.reconnectAttempts += 1;
          if (session.reconnectAttempts > 12) {
            session.state = "error";
            session.lastError = "WhatsApp connection keeps dropping. Tap Connect to retry.";
            if (session.leaseTimer) clearInterval(session.leaseTimer);
            await releaseLease(shopId);
          } else {
            const delay = code === DisconnectReason.restartRequired
              ? 800
              : Math.min(2_000 * session.reconnectAttempts, 15_000);
            await session.credsChain.catch(() => undefined);
            setTimeout(() => {
              if (session.intentionalStop || session.state === "connected") return;
              session.connecting = this.openSocket(shopId, session).catch((e) => {
                session.state = "error";
                session.lastError = e instanceof Error ? e.message : "WhatsApp Web reconnect failed";
                void this.persistStatus(shopId, session);
              });
            }, delay).unref?.();
          }
        }
        await this.persistStatus(shopId, session);
      }
    });

    await sock.connect();
  }

  /** Disconnect + unlink the device and wipe the stored session (admin action). */
  async disconnect(shopId: number): Promise<WebSessionStatus> {
    const session = this.sessions.get(shopId);
    if (session) {
      session.intentionalStop = true;
      if (session.leaseTimer) clearInterval(session.leaseTimer);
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
    await releaseLease(shopId);
    return this.getStatus(shopId);
  }

  /** Transport used by the sending queue. */
  transport(shopId: number): WhatsAppTransport {
    return {
      name: "whatsapp_web",
      // Ready when paired: send() reconnects on demand (serverless).
      isReady: async () => this.isConnected(shopId) || (await hasStoredSession(shopId)),
      send: async (job: QueueJob): Promise<TransportResult> => {
        if (!this.isConnected(shopId)) {
          await this.connect(shopId).catch(() => undefined);
          const open = await this.waitConnected(shopId, 25_000);
          if (!open) {
            return { ok: false, error: "WhatsApp Web not connected (reconnect timed out)", retryable: true };
          }
        }
        const session = this.sessions.get(shopId);
        if (!session?.sock) {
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
