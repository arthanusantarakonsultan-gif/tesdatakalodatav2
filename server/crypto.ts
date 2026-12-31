import crypto from 'node:crypto';

const EPHEMERAL_SECRET = crypto.randomBytes(32);

function getVaultKey(): Buffer {
  const configured = process.env.SESSION_SIGNING_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  return EPHEMERAL_SECRET;
}

export function hasPersistentVaultSecret(): boolean {
  const configured = process.env.SESSION_SIGNING_SECRET?.trim();
  return Boolean(configured && configured.length >= 16);
}

export function normalizeSecretKey(raw: string): string {
  return String(raw || '').trim();
}

export function fingerprintSecretKey(rawKey: string): string {
  return crypto.createHash('sha256').update(normalizeSecretKey(rawKey)).digest('hex');
}

export function maskSecretKey(rawKey: string): string {
  const clean = normalizeSecretKey(rawKey);
  if (clean.length <= 6) return `${clean.slice(0, 2)}****`;
  return `${clean.slice(0, 5)}****${clean.slice(-4)}`;
}

export function generateSecretKey(prefix = 'LD-PRO'): string {
  const part = () => crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${part()}-${part()}`;
}

export function hashSecretKey(rawKey: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(normalizeSecretKey(rawKey), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecretKeyHash(rawKey: string, storedHash: string): boolean {
  const [salt, expectedHex] = String(storedHash || '').split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(normalizeSecretKey(rawKey), salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function sealSecretKey(rawKey: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getVaultKey(), iv);
  const enc = Buffer.concat([cipher.update(normalizeSecretKey(rawKey), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export function unsealSecretKey(sealed: string | null | undefined): string | null {
  if (!sealed || !sealed.startsWith('v1:')) return null;
  const [, ivHex, tagHex, dataHex] = sealed.split(':');
  if (!ivHex || !tagHex || !dataHex) return null;
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getVaultKey(),
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return dec.toString('utf8');
  } catch {
    return null;
  }
}
