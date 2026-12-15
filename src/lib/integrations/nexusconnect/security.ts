import crypto from 'crypto';
import { maskSecret } from '@/lib/security/crypto';
import { safeFetch, validateSafePublicUrl } from '@/lib/security/ssrf';
import { OAuthStatePayload } from '@/lib/types/nexusconnect';

function getOAuthStateSigningKey(): Buffer {
  const secret =
    process.env.OAUTH_STATE_SECRET ||
    process.env.ENCRYPTION_SECRET ||
    process.env.ENCRYPTION_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    (process.env.NODE_ENV === 'production'
      ? ''
      : 'nexusconnect-dev-only-oauth-state-key-do-not-use-in-prod');

  if (!secret || secret.trim().length < 16) {
    throw new Error(
      'CRITICAL SECURITY ERROR: Missing OAUTH_STATE_SECRET / ENCRYPTION_SECRET for OAuth state signing.'
    );
  }
  return crypto.createHash('sha256').update(secret).digest();
}

/**
 * Generates a cryptographically signed, time-bounded, nonce-protected OAuth state token
 * bound to workspaceId + userId + provider. Foundation for Phase 2 Meta & OAuth providers.
 */
export function createSignedOAuthState(params: {
  workspaceId: string;
  userId: string;
  provider: string;
  redirectAfter?: string;
  ttlSeconds?: number;
}): { state: string; nonce: string; expiresAt: number } {
  const now = Date.now();
  const ttlMs = (params.ttlSeconds ?? 600) * 1000;
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload: OAuthStatePayload = {
    workspaceId: params.workspaceId,
    userId: params.userId,
    provider: params.provider,
    nonce,
    redirectAfter: params.redirectAfter,
    issuedAt: now,
    expiresAt: now + ttlMs,
  };

  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getOAuthStateSigningKey())
    .update(encoded)
    .digest('base64url');

  return {
    state: `${encoded}.${sig}`,
    nonce,
    expiresAt: payload.expiresAt,
  };
}

/**
 * Verifies HMAC signature, expiration, optional nonce match, and optional workspace/provider binding.
 */
export function verifySignedOAuthState(
  stateToken: string,
  expected?: {
    nonce?: string;
    provider?: string;
    workspaceId?: string;
    userId?: string;
  }
): { valid: true; payload: OAuthStatePayload } | { valid: false; error: string } {
  if (!stateToken || !stateToken.includes('.')) {
    return { valid: false, error: 'Malformed OAuth state token.' };
  }

  const parts = stateToken.split('.');
  if (parts.length !== 2) {
    return { valid: false, error: 'Invalid OAuth state format.' };
  }

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) {
    return { valid: false, error: 'Missing OAuth state signature.' };
  }

  const expectedSig = crypto
    .createHmac('sha256', getOAuthStateSigningKey())
    .update(encoded)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { valid: false, error: 'OAuth state signature verification failed.' };
  }

  let payload: OAuthStatePayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, error: 'Corrupted OAuth state payload.' };
  }

  if (!payload.workspaceId || !payload.userId || !payload.provider || !payload.nonce) {
    return { valid: false, error: 'Incomplete OAuth state claims.' };
  }

  if (Date.now() > Number(payload.expiresAt || 0)) {
    return { valid: false, error: 'OAuth state token has expired.' };
  }

  if (expected?.nonce && payload.nonce !== expected.nonce) {
    return { valid: false, error: 'OAuth state nonce mismatch.' };
  }
  if (expected?.provider && payload.provider !== expected.provider) {
    return { valid: false, error: 'OAuth provider mismatch.' };
  }
  if (expected?.workspaceId && payload.workspaceId !== expected.workspaceId) {
    return { valid: false, error: 'OAuth workspace mismatch.' };
  }
  if (expected?.userId && payload.userId !== expected.userId) {
    return { valid: false, error: 'OAuth user mismatch.' };
  }

  return { valid: true, payload };
}

/**
 * Generates a high-entropy workspace API key (for Phase 1 Website SDK & external API auth).
 */
export function generateWorkspaceApiKey(prefix = 'nc_live'): {
  plaintextKey: string;
  keyHash: string;
  keyHint: string;
} {
  const randomPart = crypto.randomBytes(24).toString('base64url');
  const plaintextKey = `${prefix}_${randomPart}`;
  return {
    plaintextKey,
    keyHash: hashApiKey(plaintextKey),
    keyHint: maskSecret(plaintextKey),
  };
}

export function hashApiKey(plaintextKey: string): string {
  return crypto.createHash('sha256').update(plaintextKey.trim()).digest('hex');
}

export function verifyApiKey(plaintextKey: string, storedHashHex: string): boolean {
  if (!plaintextKey || !storedHashHex) return false;
  const computed = Buffer.from(hashApiKey(plaintextKey), 'hex');
  const expected = Buffer.from(storedHashHex.trim(), 'hex');
  if (computed.length !== expected.length || computed.length === 0) return false;
  return crypto.timingSafeEqual(computed, expected);
}

/**
 * Computes an HMAC-SHA256 signature for inbound/outbound webhook payloads.
 */
export function computeHmacSignature(rawBody: string, secret: string): string {
  const digest = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  return `sha256=${digest}`;
}

/**
 * Timing-safe HMAC-SHA256 verification supporting `sha256=<hex>` or raw `<hex>`.
 */
export function verifyHmacSignature(
  rawBody: string,
  providedSignatureHeader: string | null | undefined,
  secret: string | null | undefined
): boolean {
  if (!providedSignatureHeader || !secret) return false;
  const normalizedProvided = providedSignatureHeader.trim().replace(/^sha256=/i, '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalizedProvided)) return false;

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawBody, 'utf8')
    .digest('hex')
    .toLowerCase();

  const providedBuf = Buffer.from(normalizedProvided, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'x-api-key',
  'cookie',
  'set-cookie',
  'x-nexusconnect-signature',
  'x-hub-signature-256',
  'x-webhook-secret',
]);

export function sanitizeHeadersForLog(
  headers: Record<string, string | undefined>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (v === undefined) continue;
    const lower = k.toLowerCase();
    out[k] = SENSITIVE_HEADER_KEYS.has(lower) ? maskSecret(v) : v;
  }
  return out;
}

/**
 * Validates an outbound URL against SSRF rules and optionally dispatches an HMAC-signed POST.
 */
export async function dispatchSafeWebhook(params: {
  targetUrl: string;
  payload: Record<string, any>;
  signingSecret?: string | null;
  headers?: Record<string, string>;
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  status: 'success' | 'failed' | 'blocked_ssrf';
  httpStatus: number | null;
  responseExcerpt: string | null;
  latencyMs: number;
  error?: string;
  sanitizedHeaders: Record<string, string>;
}> {
  const startedAt = Date.now();
  const bodyStr = JSON.stringify(params.payload);

  const outboundHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': 'NexusConnect-Engine/1.0',
    ...(params.headers || {}),
  };

  if (params.signingSecret) {
    outboundHeaders['x-nexusconnect-signature'] = computeHmacSignature(
      bodyStr,
      params.signingSecret
    );
  }

  const sanitizedHeaders = sanitizeHeadersForLog(outboundHeaders);

  try {
    await validateSafePublicUrl(params.targetUrl);
  } catch (err: any) {
    return {
      ok: false,
      status: 'blocked_ssrf',
      httpStatus: null,
      responseExcerpt: null,
      latencyMs: Date.now() - startedAt,
      error: err?.message || 'Blocked by SSRF protection',
      sanitizedHeaders,
    };
  }

  try {
    const res = await safeFetch(params.targetUrl, {
      method: 'POST',
      headers: outboundHeaders,
      body: bodyStr,
      timeoutMs: params.timeoutMs ?? 8000,
    });
    const text = await res.text().catch(() => '');
    const excerpt = text.slice(0, 500);
    return {
      ok: res.ok,
      status: res.ok ? 'success' : 'failed',
      httpStatus: res.status,
      responseExcerpt: excerpt,
      latencyMs: Date.now() - startedAt,
      error: res.ok ? undefined : `Destination responded with HTTP ${res.status}`,
      sanitizedHeaders,
    };
  } catch (err: any) {
    const msg = err?.message || 'Outbound delivery failed';
    const isSsrf = msg.toLowerCase().includes('ssrf');
    return {
      ok: false,
      status: isSsrf ? 'blocked_ssrf' : 'failed',
      httpStatus: null,
      responseExcerpt: null,
      latencyMs: Date.now() - startedAt,
      error: msg,
      sanitizedHeaders,
    };
  }
}
