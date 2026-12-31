import type { NextFunction, Request, Response } from 'express';
import { ensureUserInDb, verifyUserActiveKey } from '../src/db/auth-repo.ts';
import { isSqlConfigured } from '../src/db/index.ts';
import { adminAuth, BOOTSTRAP_ADMIN_EMAIL } from '../src/lib/firebase-admin.ts';
import type { AuthSessionUser } from '../src/types.ts';

export interface AuthedRequest extends Request {
  authUser?: AuthSessionUser;
  firebaseUid?: string;
  firebaseEmail?: string;
  firebaseEmailVerified?: boolean;
  firebaseName?: string;
  dbUser?: Awaited<ReturnType<typeof ensureUserInDb>>;
  bearerToken?: string;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  if (rateBuckets.size > 2000) {
    for (const [k, v] of rateBuckets) {
      if (now >= v.resetAt) rateBuckets.delete(k);
    }
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (bucket.count >= maxRequests) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  bucket.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export function noStoreMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    if (token) return token;
  }
  return null;
}

type ResolveResult =
  | { ok: true }
  | { ok: false; status: number; code: 'SESSION_INVALID' | 'DB_ERROR'; error: string };

async function resolveIdentity(req: AuthedRequest, token: string): Promise<ResolveResult> {
  let decoded: Awaited<ReturnType<typeof adminAuth.verifyIdToken>>;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (err) {
    const errCode =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error('[auth] verifyIdToken failed:', errCode || errMsg);
    if (errCode === 'auth/id-token-expired') {
      return {
        ok: false,
        status: 401,
        code: 'SESSION_INVALID',
        error: 'Sesi Google sudah kedaluwarsa. Klik Ganti lalu masuk ulang.',
      };
    }
    return {
      ok: false,
      status: 401,
      code: 'SESSION_INVALID',
      error: `Token Google tidak valid${errCode ? ` (${errCode})` : ''}. Klik Ganti lalu masuk ulang.`,
    };
  }

  const uid = decoded.uid;
  const email = String(decoded.email || '').trim().toLowerCase();
  const emailVerified = Boolean(decoded.email_verified);
  const displayName = String(decoded.name || email.split('@')[0] || 'User').trim();
  if (!uid) {
    return {
      ok: false,
      status: 401,
      code: 'SESSION_INVALID',
      error: 'Token autentikasi tidak memiliki UID valid.',
    };
  }

  req.bearerToken = token;
  req.firebaseUid = uid;
  req.firebaseEmail = email;
  req.firebaseEmailVerified = emailVerified;
  req.firebaseName = displayName;

  if (isSqlConfigured()) {
    try {
      const dbUser = await ensureUserInDb({ uid, email, displayName, emailVerified });
      req.dbUser = dbUser;
      const isAdmin =
        dbUser.role === 'admin' ||
        (emailVerified && email === BOOTSTRAP_ADMIN_EMAIL.toLowerCase());
      req.authUser = {
        id: uid,
        role: isAdmin ? 'admin' : 'member',
        name: dbUser.displayName,
        email: dbUser.email,
        plan: isAdmin ? 'Administrator Studio' : dbUser.plan,
        keyMasked: isAdmin ? 'GOOGLE-ADMIN' : '',
        keyFingerprint: dbUser.activeKeyId,
        daysLeft: null,
        expiresAt: null,
      };
    } catch (err) {
      const rawCause =
        err && typeof err === 'object' && 'cause' in err ? (err as { cause?: { code?: string; message?: string } }).cause : undefined;
      const pgCode = rawCause?.code || '';
      console.error('[auth] ensureUserInDb failed:', pgCode, err instanceof Error ? err.message : err);
      return {
        ok: false,
        status: 503,
        code: 'DB_ERROR',
        error: `Login Google berhasil, namun database belum sinkron${pgCode ? ` (kode ${pgCode})` : ''}. Silakan coba lagi atau perbarui Publish aplikasi.`,
      };
    }
  } else {
    const isAdmin = emailVerified && email === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    req.authUser = {
      id: uid,
      role: isAdmin ? 'admin' : 'member',
      name: displayName,
      email,
      plan: isAdmin ? 'Administrator Studio' : 'free',
      keyMasked: isAdmin ? 'GOOGLE-ADMIN' : '',
      keyFingerprint: null,
      daysLeft: null,
      expiresAt: null,
    };
  }
  return { ok: true };
}

/**
 * Verifies Firebase ID token only (allows users who have signed in with Google
 * but have NOT redeemed a Member Secret Key yet, e.g. /api/auth/session & /api/auth/redeem-key).
 */
export async function requireFirebaseUser(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, code: 'SESSION_INVALID', error: 'Autentikasi diperlukan. Silakan masuk dengan Google.' });
    return;
  }
  const result = await resolveIdentity(req, token);
  if (!result.ok) {
    res.status(result.status).json({ ok: false, code: result.code, error: result.error });
    return;
  }
  next();
}

/**
 * Requires a valid Firebase ID token AND either Admin role OR an active,
 * non-expired, non-revoked Member Secret Key bound to this Google UID.
 */
export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, code: 'SESSION_INVALID', error: 'Autentikasi diperlukan. Silakan masuk.' });
    return;
  }
  const result = await resolveIdentity(req, token);
  if (!result.ok || !req.authUser) {
    res.status(result.ok ? 401 : result.status).json({
      ok: false,
      code: result.ok ? 'SESSION_INVALID' : result.code,
      error: result.ok ? 'Token autentikasi tidak valid.' : result.error,
    });
    return;
  }
  if (req.authUser.role === 'admin') {
    next();
    return;
  }
  if (!req.dbUser) {
    res.status(503).json({ ok: false, code: 'DB_ERROR', error: 'Database belum siap.' });
    return;
  }
  try {
    const keyCheck = await verifyUserActiveKey(req.dbUser);
    if (!keyCheck.ok) {
      res.status(403).json({ ok: false, code: 'SESSION_INVALID', error: keyCheck.reason });
      return;
    }
    req.authUser.keyMasked = keyCheck.key.keyMasked || keyCheck.key.key;
    req.authUser.keyFingerprint = keyCheck.key.keyFingerprint;
    req.authUser.plan = keyCheck.key.plan;
    req.authUser.daysLeft = keyCheck.key.daysLeft;
    req.authUser.expiresAt = keyCheck.key.expiresAt || null;
    next();
  } catch (err) {
    console.error('[auth] verifyUserActiveKey failed:', err instanceof Error ? err.message : err);
    res.status(503).json({ ok: false, code: 'DB_ERROR', error: 'Gagal memeriksa Secret Key di database.' });
  }
}

/**
 * Strictly enforces Administrator role verified server-side.
 */
export async function requireAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, code: 'SESSION_INVALID', error: 'Autentikasi admin diperlukan.' });
    return;
  }
  const result = await resolveIdentity(req, token);
  if (!result.ok || !req.authUser) {
    res.status(result.ok ? 401 : result.status).json({
      ok: false,
      code: result.ok ? 'SESSION_INVALID' : result.code,
      error: result.ok ? 'Token admin tidak valid.' : result.error,
    });
    return;
  }
  if (req.authUser.role !== 'admin') {
    res.status(403).json({ ok: false, code: 'ACCESS_RESTRICTED', error: 'Akses khusus Administrator.' });
    return;
  }
  next();
}

/**
 * Media proxy & EventSource helper: accepts Authorization Bearer header OR ?token=
 * (required because <img>, <video>, and EventSource cannot attach custom headers).
 */
export async function requireMediaAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const headerToken = extractBearerToken(req);
  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const token = headerToken || queryToken;
  if (!token) {
    res.status(401).json({ ok: false, code: 'SESSION_INVALID', error: 'Token akses media diperlukan.' });
    return;
  }
  const result = await resolveIdentity(req, token);
  if (!result.ok || !req.authUser) {
    res.status(result.ok ? 401 : result.status).json({
      ok: false,
      code: result.ok ? 'SESSION_INVALID' : result.code,
      error: result.ok ? 'Token media tidak valid.' : result.error,
    });
    return;
  }
  if (req.authUser.role !== 'admin' && req.dbUser) {
    try {
      const keyCheck = await verifyUserActiveKey(req.dbUser);
      if (!keyCheck.ok) {
        res.status(403).json({ ok: false, code: 'SESSION_INVALID', error: keyCheck.reason });
        return;
      }
    } catch (err) {
      console.error('[auth] requireMediaAuth key check failed:', err instanceof Error ? err.message : err);
      res.status(503).json({ ok: false, code: 'DB_ERROR', error: 'Gagal memverifikasi akses media di database.' });
      return;
    }
  }
  next();
}
