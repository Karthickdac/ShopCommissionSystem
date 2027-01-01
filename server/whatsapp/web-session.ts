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
  downloadMediaMessage,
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
import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "../db";
import { whatsappSettings, whatsappSocketLeases, whatsappWebSessions } from "../../shared/schema";
import { EncryptionService } from "../encryption";
import type { WhatsAppConnectionState } from "../../shared/whatsapp";
import { formatPhoneDisplay } from "./phone";
import type { QueueJob, TransportResult, WhatsAppTransport } from "./queue-logic";
import { isPdfMedia, pdfBufferFromDataUrl } from "./media";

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
  /** Lease generation this session owns; 0 = owns nothing. Fences writes. */
  generation: number;
  leaseLost: boolean;
  reconnectTimer: NodeJS.Timeout | null;
  socketSeq: number;
  /** 440s absorbed by reconnecting as lease owner (thawed frozen
   *  instances briefly replacing us). Reset on open; capped. */
  conflictRetries: number;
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
    const parsed = JSON.parse(creds, BufferJSON.reviver);
    // QR pairing sets creds.me.id; creds.registered is only set by the
    // pairing-code flow. Checking `registered` alone made every QR-paired
    // shop look unpaired to the send gate while status showed Connected.
    return Boolean(parsed?.me?.id || parsed?.registered);
  } catch {
    return false;
  }
}

async function useDbAuthState(
  shopId: number,
  mayWrite: () => Promise<boolean> = async () => true,
): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void> }> {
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
        // Fenced: a socket that lost the lease must not overwrite the
        // new owner's Signal keys (that corrupts the session).
        if (!(await mayWrite())) return;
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
  const saveCreds = async () => {
    if (!(await mayWrite())) return;
    await writeAuthRows(shopId, [
      { keyType: "creds", keyId: "creds", value: JSON.stringify(creds, BufferJSON.replacer) },
    ]);
  };
  return { state, saveCreds };
}

async function clearStoredSession(shopId: number): Promise<void> {
  // Creds + Signal keys only; legacy meta rows are harmless and the lease
  // table (separate) carries current status.
  await db
    .delete(whatsappWebSessions)
    .where(and(eq(whatsappWebSessions.shopId, shopId), ne(whatsappWebSessions.keyType, "meta")));
  await db
    .update(whatsappSettings)
    .set({ webConnectedNumber: null, webConnectedName: null, connectionStatus: "untested", updatedAt: new Date() })
    .where(eq(whatsappSettings.shopId, shopId));
}

// ---------------------------------------------------------------------------
// Persisted status + atomic single-owner lease (serverless-safe)
//
// "Stream Errored (conflict)" (Baileys 440 connectionReplaced) happens
// when two sockets use the same session creds. On Vercel that was us:
// connect() created the in-memory session only AFTER an awaited,
// non-atomic lease check, so the connect route + save-settings trigger
// (and status-poll resume, queue wake, send transport) could each open
// a socket; the heartbeat then overwrote the lease unconditionally, so
// instances stole it back and forth and fought forever.
//
// Fix: one whatsapp_socket_leases row per shop. Acquire/heartbeat/
// release/status-write are single atomic UPDATEs fenced by
// (owner, generation). Only the lease owner may open a socket, persist
// status, or save creds/keys. Everyone else returns persisted status.
// A 440 sets a conflict cooldown during which no instance may reconnect.
// ---------------------------------------------------------------------------
const INSTANCE_ID = Math.random().toString(36).slice(2) + Date.now().toString(36);
// Lease must outlive the QR scan window (55s): on serverless the owner
// instance can freeze after responding, heartbeat stops, and a 20s lease
// let another instance steal + open a second socket with the same creds
// while the QR was still on screen -> "Stream Errored (conflict)".
const LEASE_MS = 70_000;
const HEARTBEAT_MS = 5_000;
const CONFLICT_COOLDOWN_MS = 60_000;
export const CONFLICT_MESSAGE =
  "WhatsApp session conflict (another WhatsApp Web session took over). " +
  "Close web.whatsapp.com tabs / other linked sessions for this number, wait 1 minute, " +
  "then tap Connect once and scan the QR, keeping this page open. Do not tap Connect again while the QR is showing.";
export const isConflictError = (e: unknown) =>
  /conflict|connectionReplaced/i.test(e instanceof Error ? e.message : String(e ?? ""));
const friendlyError = (e: unknown, fallback: string) =>
  isConflictError(e) ? CONFLICT_MESSAGE : e instanceof Error ? e.message : fallback;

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

interface LeaseRow {
  owner: string | null;
  generation: number;
  expiresAt: Date | null;
  state: string;
  status: PersistedStatus | null;
  conflictUntil: Date | null;
  updatedAt: Date | null;
}

async function readLease(shopId: number): Promise<LeaseRow | null> {
  const [row] = await db
    .select()
    .from(whatsappSocketLeases)
    .where(eq(whatsappSocketLeases.shopId, shopId))
    .limit(1)
    .catch(() => []);
  if (!row) return null;
  let status: PersistedStatus | null = null;
  if (row.statusEncrypted) {
    try { status = JSON.parse(encryption.decrypt(row.statusEncrypted)); } catch { status = null; }
  }
  return {
    owner: row.owner,
    generation: row.generation,
    expiresAt: row.expiresAt,
    state: row.state,
    status,
    conflictUntil: row.conflictUntil,
    updatedAt: row.updatedAt,
  };
}

type AcquireResult =
  | { ok: true; generation: number }
  | { ok: false; reason: "held" | "conflict_cooldown"; retryAfterSec: number };

/** Atomically take the socket lease. Exactly one instance can win. */
async function acquireLease(shopId: number): Promise<AcquireResult> {
  const rows: any = await db.execute(sql`
    INSERT INTO whatsapp_socket_leases (shop_id, owner, generation, expires_at, state, updated_at)
    VALUES (${shopId}, ${INSTANCE_ID}, 1, now() + (${LEASE_MS} * interval '1 millisecond'), 'connecting', now())
    ON CONFLICT (shop_id) DO UPDATE
      SET owner = EXCLUDED.owner,
          generation = whatsapp_socket_leases.generation + 1,
          expires_at = EXCLUDED.expires_at,
          state = 'connecting',
          updated_at = now()
      WHERE (whatsapp_socket_leases.owner IS NULL
             OR whatsapp_socket_leases.owner = EXCLUDED.owner
             OR whatsapp_socket_leases.expires_at IS NULL
             OR whatsapp_socket_leases.expires_at <= now())
        AND (whatsapp_socket_leases.conflict_until IS NULL
             OR whatsapp_socket_leases.conflict_until <= now())
    RETURNING generation
  `).catch(() => []);
  const generation = rows?.[0]?.generation;
  if (typeof generation === "number") return { ok: true, generation };
  const lease = await readLease(shopId);
  const now = Date.now();
  if (lease?.conflictUntil && lease.conflictUntil.getTime() > now) {
    return { ok: false, reason: "conflict_cooldown", retryAfterSec: Math.ceil((lease.conflictUntil.getTime() - now) / 1000) };
  }
  const retryAfterSec = lease?.expiresAt
    ? Math.max(1, Math.ceil((lease.expiresAt.getTime() - now) / 1000))
    : 5;
  return { ok: false, reason: "held", retryAfterSec };
}

/** Renew only if we still own this generation. False = lease lost. */
async function heartbeatLease(shopId: number, generation: number): Promise<boolean> {
  const rows: any = await db.execute(sql`
    UPDATE whatsapp_socket_leases
       SET expires_at = now() + (${LEASE_MS} * interval '1 millisecond'), updated_at = now()
     WHERE shop_id = ${shopId} AND owner = ${INSTANCE_ID} AND generation = ${generation}
    RETURNING generation
  `).catch(() => []);
  return rows?.length > 0;
}

async function ownsLease(shopId: number, generation: number): Promise<boolean> {
  if (!generation) return false;
  const lease = await readLease(shopId);
  return lease?.owner === INSTANCE_ID && lease.generation === generation;
}

/** Release + optionally persist final status / conflict cooldown, fenced. */
async function releaseLease(
  shopId: number,
  generation: number,
  opts: { status?: PersistedStatus; conflictCooldown?: boolean } = {},
): Promise<void> {
  if (!generation) return;
  const statusEncrypted = opts.status ? encryption.encrypt(JSON.stringify(opts.status)) : null;
  await db.execute(sql`
    UPDATE whatsapp_socket_leases
       SET owner = NULL,
           expires_at = now(),
           state = ${opts.status?.state ?? "disconnected"},
           status_encrypted = COALESCE(${statusEncrypted}, status_encrypted),
           conflict_until = ${opts.conflictCooldown ? sql`now() + (${CONFLICT_COOLDOWN_MS} * interval '1 millisecond')` : sql`conflict_until`},
           updated_at = now()
     WHERE shop_id = ${shopId} AND owner = ${INSTANCE_ID} AND generation = ${generation}
  `).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Session manager (one socket per shop, lazy connect)
// ---------------------------------------------------------------------------
class WhatsAppWebManager {
  private sessions = new Map<number, ShopSession>();
  /** Live pairing-stream holds per shop in this instance. Teardown of
   *  an unscanned pairing socket happens only when the LAST hold ends,
   *  so a second tab / overlapping client round aborting cannot kill
   *  the pairing another stream is still showing. */
  private pairingHolds = new Map<number, number>();
  /** In-flight customer-bot handlers, so a hold round can drain replies
   *  before releasing the socket. */
  private botHandlers = new Set<Promise<void>>();
  /** Called when a shop connects, so queued messages start flowing. */
  onConnected: ((shopId: number) => void) | null = null;
  /** Called on each successful lease heartbeat (owner instance only),
   * so the owner drains queue rows enqueued by other instances. */
  onLeaseHeartbeat: ((shopId: number) => void) | null = null;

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
      generation: 0,
      leaseLost: false,
      reconnectTimer: null,
      socketSeq: 0,
      conflictRetries: 0,
    };
  }

  private snapshot(session: ShopSession): PersistedStatus {
    return {
      state: session.state,
      qrDataUrl: session.qrDataUrl,
      qrExpiresAt: session.qrExpiresAt,
      connectedNumber: session.connectedNumber,
      connectedName: session.connectedName,
      lastError: session.lastError,
      updatedAt: Date.now(),
      owner: INSTANCE_ID,
    };
  }

  /** Persist status ONLY if this session still owns the lease generation. */
  private async persistStatus(shopId: number, session: ShopSession): Promise<void> {
    if (!session.generation || session.leaseLost) return;
    const status = this.snapshot(session);
    await db.execute(sql`
      UPDATE whatsapp_socket_leases
         SET state = ${status.state},
             status_encrypted = ${encryption.encrypt(JSON.stringify(status))},
             updated_at = now()
       WHERE shop_id = ${shopId} AND owner = ${INSTANCE_ID} AND generation = ${session.generation}
    `).catch(() => undefined);
  }

  /** Tear down the local socket without touching stored creds. */
  private stopLocal(session: ShopSession): void {
    session.intentionalStop = true;
    if (session.leaseTimer) clearInterval(session.leaseTimer);
    session.leaseTimer = null;
    if (session.reconnectTimer) clearTimeout(session.reconnectTimer);
    session.reconnectTimer = null;
    const sock = session.sock;
    session.sock = null;
    session.socketSeq += 1; // invalidate pending event handlers
    try { sock?.destroy(); } catch { /* already destroyed */ }
  }

  /**
   * Status NEVER opens a socket. Polling spawning sockets was a direct
   * cause of 440 conflicts. Only connect() (admin action, send transport,
   * worker boot) may acquire the lease and open the one socket.
   */
  async getStatus(shopId: number): Promise<WebSessionStatus> {
    const session = this.sessions.get(shopId);
    const [settings] = await db
      .select()
      .from(whatsappSettings)
      .where(eq(whatsappSettings.shopId, shopId))
      .limit(1);
    const paired = session?.state === "connected" ? true : await hasStoredSession(shopId);
    const base = {
      paired,
      connectedNumber: settings?.webConnectedNumber
        ? formatPhoneDisplay(settings.webConnectedNumber)
        : null,
      connectedName: settings?.webConnectedName ?? null,
      lastConnectedAt: settings?.webLastConnectedAt?.toISOString() ?? null,
    };
    // Live socket in THIS instance and we still own the lease: authoritative.
    if (session && session.generation && !session.leaseLost &&
        (session.state === "connected" || session.state === "connecting" || session.state === "waiting_for_scan")) {
      const qrValid = session.qrDataUrl && session.qrExpiresAt && session.qrExpiresAt > Date.now();
      return {
        ...base,
        state: session.state,
        connectedNumber: session.connectedNumber ?? base.connectedNumber,
        connectedName: session.connectedName ?? base.connectedName,
        qrDataUrl: qrValid ? session.qrDataUrl : null,
        qrExpiresAt: qrValid ? new Date(session.qrExpiresAt!).toISOString() : null,
        lastError: session.lastError,
      };
    }
    const lease = await readLease(shopId);
    const now = Date.now();
    const leaseAlive = Boolean(lease?.owner && lease.expiresAt && lease.expiresAt.getTime() > now);
    const persisted = lease?.status ?? null;
    const conflictActive = Boolean(lease?.conflictUntil && lease.conflictUntil.getTime() > now);
    if (persisted && (leaseAlive || (persisted.state === "error" && conflictActive))) {
      const qrValid = leaseAlive && persisted.qrDataUrl && persisted.qrExpiresAt && persisted.qrExpiresAt > now;
      return {
        ...base,
        state: persisted.state,
        connectedNumber: persisted.connectedNumber ?? base.connectedNumber,
        connectedName: persisted.connectedName ?? base.connectedName,
        qrDataUrl: qrValid ? persisted.qrDataUrl : null,
        qrExpiresAt: qrValid ? new Date(persisted.qrExpiresAt!).toISOString() : null,
        lastError: persisted.lastError && isConflictError(persisted.lastError) ? CONFLICT_MESSAGE : persisted.lastError,
      };
    }
    if (lease?.conflictUntil && lease.conflictUntil.getTime() > now) {
      return { ...base, state: "error", qrDataUrl: null, qrExpiresAt: null, lastError: CONFLICT_MESSAGE };
    }
    // No live owner. Paired creds may exist (reconnect needs no QR);
    // an expired QR/connecting state is honestly disconnected.
    return {
      ...base,
      state: "disconnected",
      qrDataUrl: null,
      qrExpiresAt: null,
      lastError: (() => { const e = session?.lastError ?? persisted?.lastError ?? null; return e && isConflictError(e) ? CONFLICT_MESSAGE : e; })(),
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
   * Connect-on-demand with stored creds. A destroyed/closed socket or a
   * stale "error" state (e.g. "Socket destroyed" after a serverless
   * freeze / lease takeover) is NOT logged-out: creds usually remain
   * valid, so clear the stale local state and reconnect WITHOUT a QR.
   * Only waiting_for_scan (no valid creds) or conflict cooldown stops us.
   * Returns true only when THIS instance holds the live socket — the
   * queue must not claim rows otherwise (non-owners burning attempts
   * while fighting for the lease caused Connection Closed failures).
   */
  async ensureConnected(shopId: number, timeoutMs = 40_000): Promise<boolean> {
    if (this.isConnected(shopId)) return true;
    if (!(await hasStoredSession(shopId))) return false;
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const session = this.sessions.get(shopId);
      if (session && session.state === "error" && !session.connecting) {
        // Stale terminal error in this instance; creds are paired, retry.
        if (/conflict|passkey/i.test(session.lastError || "")) return false;
        session.state = "disconnected";
        session.lastError = null;
        session.generation = 0;
        session.leaseLost = false;
        session.intentionalStop = false;
        session.reconnectAttempts = 0;
      }
      const status = await this.connect(shopId).catch(() => null);
      if (this.isConnected(shopId)) return true;
      if (status?.state === "waiting_for_scan") return false;
      if (status?.state === "error" && /conflict|passkey/i.test(status.lastError || "")) return false;
      if (await this.waitConnected(shopId, 4_000)) return true;
      await new Promise((r) => setTimeout(r, 1_500));
    }
    return this.isConnected(shopId);
  }

  /**
   * Start (or reuse) the shop's ONE socket. Idempotent:
   * - The in-memory session + connecting promise are created
   *   SYNCHRONOUSLY, before any await, so concurrent calls in this
   *   instance (connect route + save-settings trigger + queue wake +
   *   send transport) share one attempt instead of racing.
   * - Across instances, only the atomic lease winner opens a socket;
   *   losers return the owner's persisted status/QR.
   * - During conflict cooldown nobody reconnects (no fighting).
   */
  async connect(shopId: number): Promise<WebSessionStatus> {
    let session = this.sessions.get(shopId);
    if (!session) {
      session = this.blank();
      this.sessions.set(shopId, session);
    }
    if (session.state === "connected" && session.sock?.getStatus() === "open") {
      return this.getStatus(shopId);
    }
    if (session.connecting) {
      await Promise.race([
        session.connecting.catch(() => undefined),
        new Promise((r) => setTimeout(r, 8_000)),
      ]);
      return this.getStatus(shopId);
    }
    if (session.state === "waiting_for_scan" && session.qrExpiresAt && session.qrExpiresAt > Date.now()) {
      return this.getStatus(shopId);
    }
    const attempt = (async () => {
      // Another instance already put a QR on screen: never open a second
      // socket with the same creds (that is the conflict). Return its QR.
      const existing = await readLease(shopId).catch(() => null);
      const persisted = existing?.status;
      if (persisted && existing?.owner && existing.owner !== INSTANCE_ID &&
          persisted.state === "waiting_for_scan" && persisted.qrDataUrl &&
          persisted.qrExpiresAt && persisted.qrExpiresAt > Date.now()) {
        session!.state = "disconnected";
        session!.generation = 0;
        return;
      }
      const acquired = await acquireLease(shopId);
      if (!acquired.ok) {
        // Another instance owns the socket, or conflict cooldown.
        // Do NOT create a socket; persisted status is the answer.
        session!.state = acquired.reason === "conflict_cooldown" ? "error" : "disconnected";
        session!.lastError = acquired.reason === "conflict_cooldown" ? CONFLICT_MESSAGE : null;
        session!.generation = 0;
        return;
      }
      session!.generation = acquired.generation;
      session!.leaseLost = false;
      session!.intentionalStop = false;
      session!.state = "connecting";
      session!.lastError = null;
      session!.reconnectAttempts = 0;
      if (session!.leaseTimer) clearInterval(session!.leaseTimer);
      session!.leaseTimer = setInterval(() => {
        void (async () => {
          const ok = await heartbeatLease(shopId, session!.generation);
          if (!ok) {
            // Lease taken over / disconnect requested: kill our socket
            // immediately instead of fighting the new owner (440).
            session!.leaseLost = true;
            session!.state = "disconnected";
            session!.lastError = "WhatsApp session was taken over by another server instance.";
            this.stopLocal(session!);
            return;
          }
          await this.persistStatus(shopId, session!);
          this.onLeaseHeartbeat?.(shopId);
        })();
      }, HEARTBEAT_MS);
      session!.leaseTimer.unref?.();
      await this.persistStatus(shopId, session!);
      await this.openSocket(shopId, session!);
    })();
    const chained: Promise<void> = attempt
      .catch(async (e) => {
        session!.state = "error";
        session!.lastError = friendlyError(e, "WhatsApp Web connection failed");
        await this.persistStatus(shopId, session!);
        if (session!.leaseTimer) clearInterval(session!.leaseTimer);
        await releaseLease(shopId, session!.generation, {
          status: this.snapshot(session!),
          conflictCooldown: isConflictError(e),
        });
        session!.generation = 0;
      })
      .finally(() => {
        // Only clear if nobody replaced the attempt meanwhile.
        if (session!.connecting === chained) session!.connecting = null;
      });
    session.connecting = chained;
    // Wait up to 8s for QR/open so the connect response is useful.
    const deadline = Date.now() + 8_000;
    while (Date.now() < deadline) {
      const state = session.state as WhatsAppConnectionState;
      if (state === "waiting_for_scan" || state === "connected" || state === "error") break;
      if (!session.connecting) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    return this.getStatus(shopId);
  }

  /**
   * Pairing hold (serverless-critical): the plain connect() request
   * returns as soon as the QR exists (~1s), then Vercel freezes that
   * instance — the socket is dead while the owner scans, so pairing
   * NEVER completes (KMM, 28 Dec: QR shown, scan does nothing, lease
   * then blocks takeover for 70s). This hold keeps ONE request open
   * for the whole scan window, streaming status/QR-refresh events, so
   * the socket-owning instance stays alive through scan -> 515 restart
   * -> connected, with creds persisted on every creds.update.
   * Emits (status, "status"|"timeout"); client auto-starts a fresh
   * round on timeout (fresh QR) up to a few rounds.
   */
  async connectAndHold(
    shopId: number,
    emit: (status: WebSessionStatus, event: "status" | "timeout") => void,
    opts: { timeoutMs?: number; signal?: AbortSignal } = {},
  ): Promise<WebSessionStatus> {
    this.pairingHolds.set(shopId, (this.pairingHolds.get(shopId) ?? 0) + 1);
    try {
      return await this.connectAndHoldInner(shopId, emit, opts);
    } finally {
      const left = (this.pairingHolds.get(shopId) ?? 1) - 1;
      if (left <= 0) {
        this.pairingHolds.delete(shopId);
        // Last hold in this instance ended (abort/timeout/error):
        // tear down an unscanned pairing socket we own. Doing it here,
        // after decrement, avoids the both-streams-skip race where each
        // abort saw holds>1 and neither cleaned up, leaving a zombie
        // QR/lease. Connected sessions are never torn down.
        const session = this.sessions.get(shopId);
        if (session && session.state !== "connected" && session.generation) {
          await this.teardownPairing(shopId).catch(() => undefined);
        }
      } else {
        this.pairingHolds.set(shopId, left);
      }
    }
  }

  private async connectAndHoldInner(
    shopId: number,
    emit: (status: WebSessionStatus, event: "status" | "timeout") => void,
    opts: { timeoutMs?: number; signal?: AbortSignal } = {},
  ): Promise<WebSessionStatus> {
    const timeoutMs = opts.timeoutMs ?? 52_000;
    const hardDeadline = Date.now() + Math.max(timeoutMs, 56_000);
    let deadline = Date.now() + timeoutMs;
    let lastKey = "";
    let lastConnectAttempt = 0;
    const push = async (force = false) => {
      const status = await this.getStatus(shopId);
      const key = [status.state, status.qrExpiresAt, status.connectedNumber, status.lastError].join("|");
      if (force || key !== lastKey) { lastKey = key; emit(status, "status"); }
      return status;
    };
    await push(true).catch(() => undefined);
    lastConnectAttempt = Date.now();
    await this.connect(shopId).catch(() => undefined);
    let status = await push(true);
    while (Date.now() < deadline) {
      if (status.state === "connected" || status.state === "error") return status;
      if (opts.signal?.aborted) {
        await this.teardownPairing(shopId);
        return this.getStatus(shopId);
      }
      // A frozen previous owner's lease eventually expires and status
      // falls back to disconnected: take over with a fresh socket/QR
      // inside this same held request instead of making the owner retry.
      if (status.state === "disconnected" && Date.now() - lastConnectAttempt > 4_000) {
        lastConnectAttempt = Date.now();
        await this.connect(shopId).catch(() => undefined);
      }
      await new Promise((r) => setTimeout(r, 700));
      status = await push();
      // Scan landed and the 515-restart/reconnect is in flight: give it
      // the remaining hard window rather than cutting pairing off.
      if (status.state === "connecting" && status.paired) deadline = hardDeadline;
    }
    if (status.state === "connected" || status.state === "error") return status;
    // Window over, still unscanned: tear the socket down cleanly so the
    // client's next round gets a fresh QR immediately (no stale lease).
    await this.teardownPairing(shopId);
    const final = await this.getStatus(shopId);
    emit(final, "timeout");
    return final;
  }

  /** Stop an unscanned pairing socket + release its lease (creds kept).
   *  No-op while another pairing stream in this instance still holds
   *  the shop (second tab / overlapping round must not kill pairing),
   *  and no-op for a non-owner session (generation 0: another instance
   *  owns the socket; its lease/status must not be touched). */
  private async teardownPairing(shopId: number): Promise<void> {
    if ((this.pairingHolds.get(shopId) ?? 0) > 1) return;
    const session = this.sessions.get(shopId);
    if (!session || session.state === "connected" || !session.generation) return;
    const generation = session.generation;
    this.stopLocal(session);
    session.state = "disconnected";
    session.qrDataUrl = null;
    session.qrExpiresAt = null;
    session.lastError = null;
    session.leaseLost = false;
    session.intentionalStop = false;
    await releaseLease(shopId, generation, { status: this.snapshot(session) });
    session.generation = 0;
  }

  private async openSocket(shopId: number, session: ShopSession): Promise<void> {
    // Never two sockets in this instance either: kill any previous one
    // and invalidate its event handlers before opening a new socket.
    if (session.sock) {
      const old = session.sock;
      session.sock = null;
      try { old.destroy(); } catch { /* already destroyed */ }
    }
    const seq = ++session.socketSeq;
    const generation = session.generation;
    const isCurrent = () => session.socketSeq === seq && !session.leaseLost && !session.intentionalStop;
    const { state, saveCreds } = await useDbAuthState(
      shopId,
      async () => isCurrent() && (await ownsLease(shopId, generation)),
    );
    if (!isCurrent()) return;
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


    // Customer bot: incoming direct messages only (no groups/status/
    // broadcast, never our own). Handler checks the per-shop opt-in and
    // identifies the customer by mobile before revealing anything.
    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      // "notify" = live; "append" = delivered while the serverless
      // socket was asleep/frozen. Accept append only for recent
      // messages so old history never replays into the bot.
      if ((type !== "notify" && type !== "append") || !isCurrent()) return;
      for (const m of messages) {
        try {
          const jid = m.key?.remoteJid ?? "";
          // WhatsApp may address chats by LID (@lid) with the real
          // number in remoteJidAlt; accept both, never groups/status.
          const altJid = (m.key as any)?.remoteJidAlt ?? "";
          const phoneJid = jid.endsWith("@s.whatsapp.net") ? jid
            : altJid.endsWith("@s.whatsapp.net") ? altJid : "";
          if (m.key?.fromMe || !phoneJid) continue;
          const ts = Number((m as any).messageTimestamp ?? 0) * 1000;
          if (type === "append" && (!ts || Date.now() - ts > 15 * 60_000)) continue;
          // Dedupe live + append delivery of the same message.
          const seenKey = `${shopId}:${m.key?.id ?? ""}`;
          if ((globalThis as any).__botSeen?.has(seenKey)) continue;
          ((globalThis as any).__botSeen ??= new Set()).add(seenKey);
          const senderDigits = phoneJid.split("@")[0].split(":")[0].replace(/\D/g, "");
          // Unwrap ephemeral / view-once containers around the message.
          let content: any = m.message ?? {};
          content = content.ephemeralMessage?.message
            ?? content.viewOnceMessage?.message
            ?? content.viewOnceMessageV2?.message
            ?? content;
          const text = content.conversation
            || content.extendedTextMessage?.text
            || content.imageMessage?.caption
            || null;
          let audio: Buffer | null = null;
          let audioMimetype: string | null = null;
          if (!text && content.audioMessage) {
            audioMimetype = content.audioMessage.mimetype ?? "audio/ogg";
            audio = (await downloadMediaMessage(m as any, "buffer", {}, {
              logger, reuploadRequest: sock.updateMediaMessage,
            })) as Buffer;
            if (audio && audio.length > 8 * 1024 * 1024) continue;
          }
          if (!text && !audio) continue;
          console.log(`[whatsapp-bot] shop ${shopId} incoming ${audio ? "voice" : "text"} from …${senderDigits.slice(-4)}`);
          const { handleBotMessage } = await import("../whatsapp-bot");
          const run = handleBotMessage({
            shopId, senderDigits, text, audio, audioMimetype,
            messageId: m.key?.id ?? null,
          });
          this.botHandlers.add(run);
          try { await run; } finally { this.botHandlers.delete(run); }
        } catch (e: any) {
          console.error(`[whatsapp-bot] shop ${shopId} incoming message handling failed: ${e?.message ?? e}`);
        }
      }
    });

    sock.ev.on("connection.update", async (update) => {
      if (session.socketSeq !== seq) return; // stale socket, ignore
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
        session.conflictRetries = 0;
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
        if (session.sock === sock) session.sock = null;
        if (code === DisconnectReason.loggedOut) {
          // Unlinked from the phone: session is dead, wipe creds.
          session.state = "disconnected";
          session.connectedNumber = null;
          session.connectedName = null;
          session.lastError = "WhatsApp was unlinked. Scan the QR code to connect again.";
          if (session.leaseTimer) clearInterval(session.leaseTimer);
          session.leaseTimer = null;
          await clearStoredSession(shopId).catch(() => undefined);
          await releaseLease(shopId, generation, { status: this.snapshot(session) });
          session.generation = 0;
          return;
        }
        if (code === DisconnectReason.connectionReplaced) {
          // 440 conflict. On serverless this is usually OUR OWN thawed
          // frozen instance briefly resuming its old socket and
          // replacing the current lease owner (KMM 28 Dec: paired and
          // connected 22:07 IST, then conflict error although no
          // WhatsApp Web session was active). The thawed instance
          // fails its next lease heartbeat and destroys its socket, so
          // the lease OWNER must reconnect (newest socket wins) rather
          // than poisoning status with a terminal error + cooldown.
          // A stale instance (lease lost / intentional stop) just dies
          // quietly. Only repeated 440s (a real external session, e.g.
          // web.whatsapp.com left open) become the terminal error.
          if (session.intentionalStop || session.leaseLost) {
            session.state = "disconnected";
            session.lastError = null;
            return;
          }
          session.conflictRetries += 1;
          if (session.conflictRetries > 3) {
            session.state = "error";
            session.lastError = CONFLICT_MESSAGE;
            const status = this.snapshot(session);
            this.stopLocal(session);
            session.state = "error";
            session.lastError = CONFLICT_MESSAGE;
            await releaseLease(shopId, generation, { status, conflictCooldown: true });
            session.generation = 0;
            return;
          }
          session.state = "connecting";
          session.lastError = null;
          await session.credsChain.catch(() => undefined);
          await this.persistStatus(shopId, session);
          if (session.reconnectTimer) clearTimeout(session.reconnectTimer);
          session.reconnectTimer = setTimeout(() => {
            void (async () => {
              if (session.intentionalStop || session.leaseLost || session.state === "connected") return;
              if (!(await heartbeatLease(shopId, generation))) {
                session.leaseLost = true;
                session.state = "disconnected";
                this.stopLocal(session);
                return;
              }
              session.connecting = this.openSocket(shopId, session)
                .catch((e) => {
                  session.state = "error";
                  session.lastError = friendlyError(e, "WhatsApp Web reconnect failed");
                  void this.persistStatus(shopId, session);
                })
                .finally(() => { session.connecting = null; });
            })();
          }, 3_000 * session.conflictRetries);
          session.reconnectTimer.unref?.();
          return;
        }
        if (session.intentionalStop || session.leaseLost) {
          session.state = "disconnected";
          await this.persistStatus(shopId, session);
          return;
        }
        if (session.state !== "error") {
          // Manual reconnect: Baileys does NOT auto-reconnect with
          // autoConnect:false. 515 restartRequired right after QR pairing
          // is the normal path — reopen with the just-saved creds, but
          // only while we still own the lease.
          session.state = "connecting";
          session.reconnectAttempts += 1;
          if (session.reconnectAttempts > 12) {
            session.state = "error";
            session.lastError = "WhatsApp connection keeps dropping. Tap Connect to retry.";
            if (session.leaseTimer) clearInterval(session.leaseTimer);
            session.leaseTimer = null;
            await releaseLease(shopId, generation, { status: this.snapshot(session) });
            session.generation = 0;
            return;
          }
          const delay = code === DisconnectReason.restartRequired
            ? 800
            : Math.min(2_000 * session.reconnectAttempts, 15_000);
          await session.credsChain.catch(() => undefined);
          await this.persistStatus(shopId, session);
          if (session.reconnectTimer) clearTimeout(session.reconnectTimer);
          session.reconnectTimer = setTimeout(() => {
            void (async () => {
              if (session.intentionalStop || session.leaseLost || session.state === "connected") return;
              if (!(await heartbeatLease(shopId, generation))) {
                session.leaseLost = true;
                session.state = "disconnected";
                this.stopLocal(session);
                return;
              }
              session.connecting = this.openSocket(shopId, session)
                .catch((e) => {
                  session.state = "error";
                  session.lastError = friendlyError(e, "WhatsApp Web reconnect failed");
                  void this.persistStatus(shopId, session);
                })
                .finally(() => { session.connecting = null; });
            })();
          }, delay);
          session.reconnectTimer.unref?.();
          return;
        }
        await this.persistStatus(shopId, session);
      }
    });

    await sock.connect();
  }

  /** Wait (bounded) for in-flight bot replies to finish sending. */
  async drainBotHandlers(timeoutMs = 10_000): Promise<void> {
    if (!this.botHandlers.size) return;
    await Promise.race([
      Promise.allSettled(Array.from(this.botHandlers)),
      new Promise((r) => setTimeout(r, timeoutMs)),
    ]);
  }

  /**
   * End of an always-on hold round: destroy our socket and release the
   * lease (creds kept, still paired) so the next round / a bill send
   * reconnects immediately instead of waiting out the 70s lease.
   * No-op if we do not own the socket.
   */
  async releaseForHold(shopId: number): Promise<void> {
    const session = this.sessions.get(shopId);
    if (!session || !session.generation || session.leaseLost) return;
    const generation = session.generation;
    const wasConnected = session.state === "connected";
    this.stopLocal(session);
    session.state = "disconnected";
    session.qrDataUrl = null;
    session.qrExpiresAt = null;
    session.lastError = null;
    session.leaseLost = false;
    session.intentionalStop = false;
    session.conflictRetries = 0;
    await releaseLease(shopId, generation, { status: this.snapshot(session) });
    session.generation = 0;
    if (wasConnected) console.log(`[whatsapp-bot] shop ${shopId} hold socket released for next round`);
  }

  /**
   * Disconnect + unlink + wipe session (admin action). Works even when
   * the socket lives in another instance: bumping the lease generation
   * fences that owner out — its next heartbeat fails and it destroys
   * its socket without re-saving creds. Safe fresh-QR reset path.
   */
  async disconnect(shopId: number): Promise<WebSessionStatus> {
    const session = this.sessions.get(shopId);
    if (session?.sock) {
      session.intentionalStop = true;
      if (session.leaseTimer) clearInterval(session.leaseTimer);
      if (session.reconnectTimer) clearTimeout(session.reconnectTimer);
      try {
        await session.sock.logout();
      } catch {
        try { await session.sock.disconnect(); } catch { /* already closed */ }
      }
      try { session.sock.destroy(); } catch { /* already destroyed */ }
    }
    if (session) this.sessions.delete(shopId);
    await clearStoredSession(shopId);
    const status: PersistedStatus = {
      state: "disconnected",
      qrDataUrl: null,
      qrExpiresAt: null,
      connectedNumber: null,
      connectedName: null,
      lastError: null,
      updatedAt: Date.now(),
      owner: INSTANCE_ID,
    };
    await db.execute(sql`
      INSERT INTO whatsapp_socket_leases (shop_id, owner, generation, expires_at, state, status_encrypted, conflict_until, updated_at)
      VALUES (${shopId}, NULL, 1, now(), 'disconnected', ${encryption.encrypt(JSON.stringify(status))}, NULL, now())
      ON CONFLICT (shop_id) DO UPDATE
        SET owner = NULL,
            generation = whatsapp_socket_leases.generation + 1,
            expires_at = now(),
            state = 'disconnected',
            status_encrypted = EXCLUDED.status_encrypted,
            conflict_until = NULL,
            updated_at = now()
    `).catch(() => undefined);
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
          const paired = await hasStoredSession(shopId);
          if (!paired) {
            return { ok: false, error: "WhatsApp Web is not connected yet — scan the QR code in WhatsApp settings", retryable: true };
          }
          const ok = await this.ensureConnected(shopId, 40_000);
          if (!ok) {
            const status = await this.getStatus(shopId).catch(() => null);
            return {
              ok: false,
              error: status?.lastError || "WhatsApp Web could not reconnect in time; message stays queued and will retry automatically",
              retryable: true,
            };
          }
        }
        const session = this.sessions.get(shopId);
        if (!session?.sock) {
          return { ok: false, error: "WhatsApp Web not connected", retryable: true };
        }
        const sock = session.sock;
        const jid = `${job.recipientDigits}@s.whatsapp.net`;
        try {
          const [check] = (await sock.onWhatsApp(jid)) ?? [];
          if (check && !check.exists) {
            return { ok: false, error: "Number is not on WhatsApp", retryable: false };
          }
          const target = check?.jid || jid;
          let sent;
          // Bills are PDF-document-only (sale, consolidated, supplier):
          // a missing/failed PDF attachment must fail honestly (queue
          // retry / message log), never downgrade to a text-only bill
          // with item details in the message.
          const pdfOnlyBill = ["sale_bill", "consolidated_bill", "supplier_bill"]
            .includes(job.activity);
          if (pdfOnlyBill && !isPdfMedia(job.mediaUrl, job.mediaFilename)) {
            return {
              ok: false,
              error: "Bill PDF attachment is missing; the bill was not sent as text",
              retryable: false,
            };
          }
          if (job.mediaUrl) {
            try {
              const pdfBuffer = pdfBufferFromDataUrl(job.mediaUrl);
              const isPdf = isPdfMedia(job.mediaUrl, job.mediaFilename);
              sent = isPdf
                ? await sock.sendMessage(target, {
                    document: pdfBuffer ?? { url: job.mediaUrl },
                    mimetype: "application/pdf",
                    fileName: job.mediaFilename || "bill.pdf",
                    caption: job.message,
                  })
                : await sock.sendMessage(target, {
                    image: { url: job.mediaUrl },
                    caption: job.message,
                  });
            } catch (mediaError) {
              if (pdfOnlyBill) {
                const detail = mediaError instanceof Error ? mediaError.message : String(mediaError);
                return {
                  ok: false,
                  error: `Bill PDF could not be sent (${detail.slice(0, 200)}); it was not sent as text`,
                  retryable: true,
                };
              }
              // Other bill images: generation/fetch must never block the
              // bill itself, so fall back to the full text bill.
              sent = await sock.sendMessage(target, { text: job.message });
            }
          } else {
            sent = await sock.sendMessage(target, { text: job.message });
          }
          return { ok: true, providerMessageId: sent?.key?.id ?? undefined };
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          const retryable = !/not.*whatsapp|invalid.*jid|banned|forbidden/i.test(message);
          return { ok: false, error: message.slice(0, 300), retryable };
        }
      },
    };
  }
}

export const whatsAppWebManager = new WhatsAppWebManager();
