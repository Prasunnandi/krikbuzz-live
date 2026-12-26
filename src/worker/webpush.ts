import type { BallEvent } from "../shared/types.ts";
import { deletePushSubscription, listPushSubscriptionsForMatch } from "./db.ts";
import type { Env } from "./env.ts";

export interface VapidKeys {
  publicKey: string;
  privateJwk: JsonWebKey;
  subject: string;
}

export interface PushDispatchResult {
  attempted: number;
  sent: number;
  cleaned: number;
}

let cachedVapidKeys: VapidKeys | null = null;

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlDecode(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function uint32Be(value: number): Uint8Array {
  const buf = new Uint8Array(4);
  new DataView(buf.buffer).setUint32(0, value, false);
  return buf;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return buf;
}

/**
 * Generates an uncompressed P-256 ECDSA VAPID keypair via Web Crypto API.
 */
export async function generateVapidKeyPair(subject = "mailto:alerts@krikbuzz.live"): Promise<VapidKeys> {
  const keyPair = (await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  )) as CryptoKeyPair;

  const [rawPublic, privateJwk] = await Promise.all([
    crypto.subtle.exportKey("raw", keyPair.publicKey) as Promise<ArrayBuffer>,
    crypto.subtle.exportKey("jwk", keyPair.privateKey),
  ]);

  return {
    publicKey: base64UrlEncode(new Uint8Array(rawPublic)),
    privateJwk,
    subject,
  };
}

/**
 * Resolves persistent VAPID keypair from Worker secrets or D1 `app_config`
 * without storing pending Promises across requests.
 */
export async function getOrCreateVapidKeys(env: Env): Promise<VapidKeys> {
  const subject = env.VAPID_SUBJECT?.trim() || "mailto:alerts@krikbuzz.live";
  if (env.VAPID_PUBLIC_KEY?.trim() && env.VAPID_PRIVATE_JWK?.trim()) {
    const parsed = JSON.parse(env.VAPID_PRIVATE_JWK.trim()) as JsonWebKey;
    return {
      publicKey: env.VAPID_PUBLIC_KEY.trim(),
      privateJwk: parsed,
      subject,
    };
  }

  if (cachedVapidKeys) {
    return cachedVapidKeys;
  }

  const row = await env.DB.prepare("SELECT value FROM app_config WHERE key = 'vapid_keys'")
    .first<{ value: string }>();
  if (row?.value) {
    const parsed = JSON.parse(row.value) as { publicKey: string; privateJwk: JsonWebKey };
    if (parsed.publicKey && parsed.privateJwk) {
      cachedVapidKeys = { publicKey: parsed.publicKey, privateJwk: parsed.privateJwk, subject };
      return cachedVapidKeys;
    }
  }

  const fresh = await generateVapidKeyPair(subject);
  await env.DB.prepare("INSERT OR IGNORE INTO app_config (key, value) VALUES ('vapid_keys', ?)")
    .bind(JSON.stringify({ publicKey: fresh.publicKey, privateJwk: fresh.privateJwk }))
    .run();

  const confirmed = await env.DB.prepare("SELECT value FROM app_config WHERE key = 'vapid_keys'")
    .first<{ value: string }>();
  if (confirmed?.value) {
    const parsed = JSON.parse(confirmed.value) as { publicKey: string; privateJwk: JsonWebKey };
    cachedVapidKeys = { publicKey: parsed.publicKey, privateJwk: parsed.privateJwk, subject };
    return cachedVapidKeys;
  }

  cachedVapidKeys = fresh;
  return fresh;
}

/**
 * Signs an RFC 8292 VAPID JWT (`ES256`) using Web Crypto ECDSA P-256.
 * Web Crypto produces IEEE P1363 raw 64-byte `(r || s)` directly, which JWT ES256 requires.
 */
export async function buildVapidAuthorizationHeader(
  endpoint: string,
  vapid: VapidKeys
): Promise<string> {
  const origin = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const te = new TextEncoder();

  const headerPart = base64UrlEncode(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payloadPart = base64UrlEncode(
    te.encode(JSON.stringify({ aud: origin, exp, sub: vapid.subject }))
  );
  const signingInput = `${headerPart}.${payloadPart}`;

  const privateKey = await crypto.subtle.importKey(
    "jwk",
    vapid.privateJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    toArrayBuffer(te.encode(signingInput))
  );

  const jwt = `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;
  return `vapid t=${jwt}, k=${vapid.publicKey}`;
}

/**
 * Encrypts a UTF-8 Web Push payload per RFC 8291 + RFC 8188 (`aes128gcm`).
 */
export async function encryptWebPushPayload(
  plaintext: string,
  p256dhBase64Url: string,
  authBase64Url: string
): Promise<Uint8Array> {
  const uaPublicBytes = base64UrlDecode(p256dhBase64Url);
  const authSecret = base64UrlDecode(authBase64Url);
  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error("Invalid subscriber p256dh public key");
  }
  if (authSecret.length !== 16) {
    throw new Error("Invalid subscriber auth secret");
  }

  const uaPublicKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(uaPublicBytes),
    { name: "ECDH", namedCurve: "P-256" },
    true,
    []
  );

  const asKeyPair = (await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  )) as CryptoKeyPair;

  const [asPublicRaw, ecdhSecretRaw] = await Promise.all([
    crypto.subtle.exportKey("raw", asKeyPair.publicKey) as Promise<ArrayBuffer>,
    crypto.subtle.deriveBits({ name: "ECDH", public: uaPublicKey }, asKeyPair.privateKey, 256),
  ]);

  const asPublicBytes = new Uint8Array(asPublicRaw);
  const te = new TextEncoder();

  // RFC 8291 key schedule:
  // ikm = HKDF(salt=auth_secret, ikm=ecdh_secret, info="WebPush: info\0" || ua_public || as_public, len=32)
  const ecdhHkdfKey = await crypto.subtle.importKey(
    "raw",
    ecdhSecretRaw,
    "HKDF",
    false,
    ["deriveBits"]
  );
  const keyInfo = concatBytes(te.encode("WebPush: info\0"), uaPublicBytes, asPublicBytes);
  const ikmBits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: toArrayBuffer(authSecret), info: toArrayBuffer(keyInfo) },
    ecdhHkdfKey,
    256
  );

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const ikmHkdfKey = await crypto.subtle.importKey("raw", ikmBits, "HKDF", false, ["deriveBits"]);

  const [cekBits, nonceBits] = await Promise.all([
    crypto.subtle.deriveBits(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: toArrayBuffer(salt),
        info: toArrayBuffer(te.encode("Content-Encoding: aes128gcm\0")),
      },
      ikmHkdfKey,
      128
    ),
    crypto.subtle.deriveBits(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: toArrayBuffer(salt),
        info: toArrayBuffer(te.encode("Content-Encoding: nonce\0")),
      },
      ikmHkdfKey,
      96
    ),
  ]);

  const aesKey = await crypto.subtle.importKey("raw", cekBits, { name: "AES-GCM" }, false, [
    "encrypt",
  ]);
  const paddedPlaintext = concatBytes(te.encode(plaintext), new Uint8Array([0x02]));
  const ciphertextRaw = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonceBits },
    aesKey,
    toArrayBuffer(paddedPlaintext)
  );

  // RFC 8188 aes128gcm content-coding header: salt(16) || rs(4, BE) || idlen(1=65) || keyid(65)
  const recordHeader = concatBytes(
    salt,
    uint32Be(4096),
    new Uint8Array([asPublicBytes.length]),
    asPublicBytes
  );
  return concatBytes(recordHeader, new Uint8Array(ciphertextRaw));
}

export async function sendWebPushNotification(
  subscription: { endpoint: string; p256dh: string; auth: string },
  payload: Record<string, unknown>,
  vapid: VapidKeys
): Promise<{ ok: boolean; status: number; expired: boolean }> {
  const [authorization, body] = await Promise.all([
    buildVapidAuthorizationHeader(subscription.endpoint, vapid),
    encryptWebPushPayload(JSON.stringify(payload), subscription.p256dh, subscription.auth),
  ]);

  const res = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      TTL: "60",
      Urgency: "high",
      Authorization: authorization,
    },
    body: toArrayBuffer(body),
    signal: AbortSignal.timeout(5000),
  });

  return {
    ok: res.ok,
    status: res.status,
    expired: res.status === 404 || res.status === 410,
  };
}

export async function sendWicketPushNotifications(
  env: Env,
  matchId: string,
  ball: BallEvent
): Promise<PushDispatchResult> {
  if (!ball.isWicket) return { attempted: 0, sent: 0, cleaned: 0 };
  const subs = await listPushSubscriptionsForMatch(env.DB, matchId);
  if (subs.length === 0) return { attempted: 0, sent: 0, cleaned: 0 };

  const vapid = await getOrCreateVapidKeys(env);
  const payload = {
    type: "WICKET_ALERT",
    matchId,
    seq: ball.seq,
    tag: `wicket-${ball.seq}`,
    title: `WICKET! ${ball.battingTeam} ${ball.teamScore}/${ball.teamWickets}`,
    body: `${ball.dismissedBatter ?? ball.striker} (${ball.wicketType ?? "out"}) by ${ball.bowler} · ${ball.overDisplay} ov`,
    url: `/?view=live&match=${encodeURIComponent(matchId)}`,
  };

  let sent = 0;
  let cleaned = 0;

  await Promise.allSettled(
    subs.map(async (sub) => {
      if (!sub.p256dh || !sub.auth) return;
      try {
        const res = await sendWebPushNotification(
          { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
          payload,
          vapid
        );
        if (res.ok) {
          sent += 1;
        } else if (res.expired) {
          await deletePushSubscription(env.DB, sub.endpoint);
          cleaned += 1;
        }
      } catch {
        // Never block match loop on remote push service timeouts
      }
    })
  );

  return { attempted: subs.length, sent, cleaned };
}
