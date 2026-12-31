import { webcrypto } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { isAllowedMarketplaceUrl } from '../src/lib/media-parsers.ts';
import { assertSafeHost } from './live-fetch.ts';

/**
 * SSRF-safe Tokopedia / TikTok Shop SSR Proof-of-Work challenge solver (no browser needed).
 * Runs the marketplace's official unisec PoW script inside a minimal node:vm sandbox
 * using Node's WebCrypto API to obtain `__lucifer_ssr` and follow semantic 301 redirects.
 */

const SOLVER_SCRIPT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const SOLVER_WAIT_TIMEOUT_MS = 10_000;
const MAX_SOLVER_BYTES = 2 * 1024 * 1024;
const DOMAIN_COOKIE_TTL_MS = 30 * 60 * 1000;
const MAX_REDIRECT_HOPS = 6;

const DEFAULT_POW_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const BROWSER_NAV_HEADERS: Record<string, string> = {
  'sec-ch-ua': '"Chromium";v="131", "Not_A Brand";v="24"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
  'Upgrade-Insecure-Requests': '1',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
};

const ALLOWED_SOLVER_HOST_SUFFIXES = ['.ttwstatic.com', '.tiktokcdn.com', '.tiktokcdn-us.com'];

interface StoredDomainCookie {
  name: string;
  value: string;
  expiresMs: number;
}

const domainCookies = new Map<string, StoredDomainCookie[]>();
let persistedLoaded = false;

function cookieCachePath(): string {
  const custom = (process.env.LARISDATA_COOKIE_CACHE_PATH || process.env.KATALIS_COOKIE_CACHE_PATH || '').trim();
  if (custom) return path.resolve(custom);
  return path.resolve(process.cwd(), '.data', 'ssr-cookies.json');
}

function loadPersistedCookies(): void {
  if (persistedLoaded) return;
  persistedLoaded = true;
  const file = cookieCachePath();
  try {
    if (!existsSync(file)) return;
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Record<string, StoredDomainCookie[]>;
    const now = Date.now();
    for (const [bucket, list] of Object.entries(parsed ?? {})) {
      if (!Array.isArray(list)) continue;
      const valid = list.filter(
        (c) => c && typeof c.name === 'string' && typeof c.value === 'string' && typeof c.expiresMs === 'number' && c.expiresMs > now
      );
      if (valid.length > 0) domainCookies.set(bucket, valid);
    }
  } catch {
    // ignore corrupt cache
  }
}

let persistScheduled = false;
function schedulePersistCookies(): void {
  if (persistScheduled) return;
  persistScheduled = true;
  const t = setTimeout(() => {
    persistScheduled = false;
    try {
      const file = cookieCachePath();
      const now = Date.now();
      const out: Record<string, StoredDomainCookie[]> = {};
      for (const [bucket, list] of domainCookies) {
        const valid = list.filter((c) => c.expiresMs > now);
        if (valid.length > 0) out[bucket] = valid;
      }
      mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      writeFileSync(file, JSON.stringify(out), { encoding: 'utf8', mode: 0o600 });
    } catch {
      // best effort
    }
  }, 500);
  t.unref?.();
}

function registrableDomain(url: string): string | null {
  try {
    const host = new URL(url).hostname.toLowerCase();
    const parts = host.split('.').filter(Boolean);
    if (parts.length < 2) return null;
    if (parts.every((p) => /^\d+$/.test(p))) return null;
    return parts.slice(-2).join('.');
  } catch {
    return null;
  }
}

export function rememberSsrCookies(url: string, setCookies: string[]): void {
  const bucket = registrableDomain(url);
  if (!bucket || setCookies.length === 0) return;
  const now = Date.now();
  const stored: StoredDomainCookie[] = [];
  for (const raw of setCookies) {
    const first = raw.split(';')[0];
    const eq = first.indexOf('=');
    if (eq <= 0) continue;
    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    if (!name || !value) continue;
    const maxAge = Number((raw.match(/;\s*Max-Age=(\d+)/i) || [])[1] ?? 0);
    const expiresMs =
      Number.isFinite(maxAge) && maxAge > 0 ? now + maxAge * 1000 : now + DOMAIN_COOKIE_TTL_MS;
    stored.push({ name, value, expiresMs: Math.min(expiresMs, now + DOMAIN_COOKIE_TTL_MS) });
  }
  if (stored.length > 0) {
    domainCookies.set(bucket, stored);
    schedulePersistCookies();
  }
}

export function getSsrCookieHeader(url: string): string | null {
  loadPersistedCookies();
  const bucket = registrableDomain(url);
  if (!bucket) return null;
  const list = domainCookies.get(bucket);
  if (!list) return null;
  const now = Date.now();
  const active = list.filter((c) => c.expiresMs > now).map((c) => `${c.name}=${c.value}`);
  return active.length > 0 ? active.join('; ') : null;
}

export function invalidateSsrCookies(url: string): void {
  loadPersistedCookies();
  const bucket = registrableDomain(url);
  if (bucket && domainCookies.delete(bucket)) {
    schedulePersistCookies();
  }
}

export function isSsrPowStubHtml(html: string): boolean {
  return (
    html.includes('ssr-challenge-config') ||
    html.includes('unisec/ssr') ||
    html.includes('__PROMISE_LUCIFER') ||
    (html.length < 2500 && html.includes('ssr_challenge'))
  );
}

export function isSecurityCheckHtml(html: string): boolean {
  if (!html) return false;
  const head = html.slice(0, 4500).toLowerCase();
  return (
    head.includes('<title>security check</title>') ||
    head.includes('oec-ttweb-captcha') ||
    head.includes('verify to continue') ||
    head.includes('access denied')
  );
}

function isAllowedSolverScriptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    const hostOk = ALLOWED_SOLVER_HOST_SUFFIXES.some((s) => host.endsWith(s));
    return hostOk && /\/unisec\/ssr\/[^/]+\/[^/]+\/index\.js$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function extractSsrStubInfo(html: string): { metaConfig: string; solverScriptUrl: string } | null {
  const meta = html.match(/name=["']ssr-challenge-config["'][^>]*content=["']([^"']+)["']/i);
  if (!meta?.[1]) return null;
  const script = html.match(/<script[^>]+src=["'](https:\/\/[^"']+\/unisec\/ssr\/[^"']+\/index\.js)["']/i);
  if (!script?.[1] || !isAllowedSolverScriptUrl(script[1])) return null;
  return { metaConfig: meta[1], solverScriptUrl: script[1] };
}

const solverScriptCache = new Map<string, { code: string; fetchedAt: number }>();

async function fetchSolverScript(url: string): Promise<string | null> {
  if (!isAllowedSolverScriptUrl(url)) return null;
  const cached = solverScriptCache.get(url);
  if (cached && Date.now() - cached.fetchedAt < SOLVER_SCRIPT_CACHE_TTL_MS) {
    return cached.code;
  }
  try {
    await assertSafeHost(url);
    const res = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: { 'User-Agent': DEFAULT_POW_USER_AGENT },
    });
    if (!res.ok) return null;
    const len = Number(res.headers.get('content-length') || 0);
    if (len > MAX_SOLVER_BYTES) return null;
    const code = await res.text();
    if (code.length > MAX_SOLVER_BYTES || !code.includes('__lucifer_ssr')) return null;
    solverScriptCache.set(url, { code, fetchedAt: Date.now() });
    return code;
  } catch {
    return null;
  }
}

async function runSolverInVm(
  code: string,
  opts: { ssrChallengeValue: string; metaConfig: string; url: string }
): Promise<{ lucifer: string; luciferRetry: string | null } | null> {
  const captured: string[] = [];
  const metaEl = {
    name: 'ssr-challenge-config',
    content: opts.metaConfig,
    getAttribute: (n: string) => (n === 'content' ? opts.metaConfig : null),
  };

  const documentShim: Record<string, unknown> = {
    _cookieStr: `ssr_challenge=${opts.ssrChallengeValue}`,
    querySelector(sel: string) {
      return typeof sel === 'string' && sel.includes('ssr-challenge-config') ? metaEl : null;
    },
    querySelectorAll: () => [],
    getElementsByTagName: (t: string) => (t === 'meta' ? [metaEl] : []),
    getElementsByName: (n: string) => (n === 'ssr-challenge-config' ? [metaEl] : []),
    createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, append() {}, addEventListener() {} }),
    createTextNode: () => ({}),
    documentElement: { getAttribute: () => null, style: {} },
    head: { appendChild() {}, append() {} },
    body: { appendChild() {}, append() {} },
    addEventListener(type: string, cb: () => void) {
      if (type === 'DOMContentLoaded' || type === 'load') setTimeout(() => cb(), 0);
    },
    removeEventListener() {},
    currentScript: null,
    readyState: 'complete',
    visibilityState: 'visible',
    hidden: false,
  };

  Object.defineProperty(documentShim, 'cookie', {
    get(this: Record<string, unknown>) {
      return this._cookieStr;
    },
    set(this: Record<string, unknown>, v: string) {
      this._cookieStr = `${this._cookieStr as string}; ${v}`;
      captured.push(v);
    },
    configurable: true,
  });

  let pageUrl: URL;
  try {
    pageUrl = new URL(opts.url);
  } catch {
    return null;
  }

  const context: Record<string, unknown> = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    Date,
    Math,
    crypto: webcrypto,
    JSON,
    Promise,
    Uint8Array,
    Uint16Array,
    Uint32Array,
    Int8Array,
    Int16Array,
    Int32Array,
    Float32Array,
    Float64Array,
    ArrayBuffer,
    DataView,
    TextEncoder,
    TextDecoder,
    Map,
    Set,
    WeakMap,
    WeakSet,
    Symbol,
    Proxy,
    Reflect,
    RegExp,
    Error,
    TypeError,
    RangeError,
    Object,
    Array,
    Number,
    String,
    Boolean,
    Function,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    encodeURI,
    decodeURI,
    btoa: (s: string) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s: string) => Buffer.from(s, 'base64').toString('binary'),
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    structuredClone,
    performance: { now: () => Date.now(), timing: {}, getEntriesByType: () => [] },
    requestAnimationFrame: (cb: () => void) => setTimeout(cb, 16),
    cancelAnimationFrame: (id: unknown) => clearTimeout(id as number),
    navigator: {
      userAgent: DEFAULT_POW_USER_AGENT,
      language: 'id-ID',
      languages: ['id-ID', 'id', 'en-US', 'en'],
      platform: 'Win32',
      hardwareConcurrency: 8,
      cookieEnabled: true,
      product: 'Gecko',
      vendor: 'Google Inc.',
      maxTouchPoints: 0,
      plugins: [],
      mimeTypes: [],
    },
    screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelDepth: 24 },
    history: { length: 1, pushState() {}, replaceState() {} },
    addEventListener(type: string, cb: () => void) {
      if (type === 'load' || type === 'DOMContentLoaded') setTimeout(() => cb(), 0);
    },
    removeEventListener() {},
    dispatchEvent: () => true,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    localStorage: (() => {
      const m = new Map<string, string>();
      return {
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => m.set(k, String(v)),
        removeItem: (k: string) => m.delete(k),
        clear: () => m.clear(),
        key: (i: number) => Array.from(m.keys())[i] ?? null,
      };
    })(),
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: {
      protocol: 'https:',
      host: pageUrl.host,
      hostname: pageUrl.hostname,
      href: opts.url,
      origin: pageUrl.origin,
      pathname: pageUrl.pathname,
      search: pageUrl.search,
      hash: '',
      reload() {},
      replace() {},
      assign() {},
      toString: () => opts.url,
    },
    document: documentShim,
  };
  context.window = context;
  context.self = context;
  context.globalThis = context;
  context.top = context;
  context.parent = context;
  context.frames = context;

  const sandbox = vm.createContext(context as vm.Context);
  try {
    vm.runInContext(code, sandbox, { filename: 'unisec-ssr-solver.js', timeout: 15_000 });
  } catch {
    return null;
  }

  const parseCaptured = (): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const c of captured) {
      const m = c.match(/^([^=;\s]+)=([^;]*)/);
      if (m) out[m[1]] = m[2];
    }
    return out;
  };

  const waitStart = Date.now();
  while (Date.now() - waitStart < SOLVER_WAIT_TIMEOUT_MS) {
    const parsed = parseCaptured();
    if (parsed.__lucifer_ssr) {
      return { lucifer: parsed.__lucifer_ssr, luciferRetry: parsed.__lucifer_ssr_retry ?? null };
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  return null;
}

export interface PowFetchResult {
  ok: boolean;
  status: number;
  body: string;
  finalUrl: string;
  solvedRounds: number;
}

function mergeCookieHeaders(parts: Array<string | null | undefined>): string {
  const map = new Map<string, string>();
  for (const part of parts) {
    if (!part) continue;
    for (const token of part.split(';')) {
      const eq = token.indexOf('=');
      if (eq <= 0) continue;
      const k = token.slice(0, eq).trim();
      const v = token.slice(eq + 1).trim();
      if (k && v) map.set(k, v);
    }
  }
  return Array.from(map.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
}

/**
 * Fetches an allowlisted marketplace URL, solves ByteDance's SSR PoW stub when present,
 * preserves `ssr_pass` / `__lucifer_ssr` cookies, and follows semantic 301 redirects.
 */
export async function fetchHtmlWithSsrPow(
  startUrl: string,
  options: { budgetMs?: number } = {}
): Promise<PowFetchResult> {
  const deadline = Date.now() + Math.min(options.budgetMs ?? 20_000, 30_000);
  let currentUrl = startUrl;
  let sessionCookies = getSsrCookieHeader(startUrl) ?? '';
  let solvedRounds = 0;

  const fetchOne = async (targetUrl: string, cookieStr: string) => {
    if (!isAllowedMarketplaceUrl(targetUrl)) throw new Error('DISALLOWED_DOMAIN');
    await assertSafeHost(targetUrl);
    const res = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(Math.max(2_500, deadline - Date.now())),
      headers: {
        'User-Agent': DEFAULT_POW_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8',
        ...BROWSER_NAV_HEADERS,
        ...(cookieStr ? { Cookie: cookieStr } : {}),
      },
    });
    const setCookies = res.headers.getSetCookie?.() ?? [];
    const location = res.headers.get('location');
    const body = await res.text();
    const blocked = res.status === 403 || res.status === 429 || isSecurityCheckHtml(body);
    if (!blocked && !isSsrPowStubHtml(body)) {
      const passCookies = setCookies.filter((c) => c.startsWith('ssr_pass='));
      if (passCookies.length > 0) {
        rememberSsrCookies(targetUrl, passCookies);
      }
    }
    return { res, setCookies, location, body };
  };

  for (let hop = 0; hop < MAX_REDIRECT_HOPS && Date.now() < deadline; hop++) {
    let step = await fetchOne(currentUrl, sessionCookies);

    // Solve SSR PoW stub if returned
    if (isSsrPowStubHtml(step.body) && solvedRounds < 2 && Date.now() < deadline) {
      const stub = extractSsrStubInfo(step.body);
      const ssrCookieRaw = step.setCookies.find((c) => c.startsWith('ssr_challenge='));
      if (!stub || !ssrCookieRaw) {
        return { ok: false, status: step.res.status, body: step.body, finalUrl: currentUrl, solvedRounds };
      }
      const solverCode = await fetchSolverScript(stub.solverScriptUrl);
      if (!solverCode) {
        return { ok: false, status: step.res.status, body: step.body, finalUrl: currentUrl, solvedRounds };
      }
      const ssrValue = ssrCookieRaw.split(';')[0].replace('ssr_challenge=', '');
      const solved = await runSolverInVm(solverCode, {
        ssrChallengeValue: ssrValue,
        metaConfig: stub.metaConfig,
        url: currentUrl,
      });
      if (!solved) {
        return { ok: false, status: step.res.status, body: step.body, finalUrl: currentUrl, solvedRounds };
      }
      solvedRounds++;
      const extraParts = [`ssr_challenge=${ssrValue}`, `__lucifer_ssr=${solved.lucifer}`];
      if (solved.luciferRetry) extraParts.push(`__lucifer_ssr_retry=${solved.luciferRetry}`);
      sessionCookies = mergeCookieHeaders([sessionCookies, extraParts.join('; ')]);
      step = await fetchOne(currentUrl, sessionCookies);
    }

    // Merge newly issued ssr_pass cookie into session cookies for redirect hops
    const passHeader = step.setCookies
      .filter((c) => c.startsWith('ssr_pass='))
      .map((c) => c.split(';')[0])
      .join('; ');
    if (passHeader) sessionCookies = mergeCookieHeaders([sessionCookies, passHeader]);

    // Follow redirect (e.g., Tokopedia semantic 301 /pdp/{id} -> /pdp/{slug}/{id})
    if (step.res.status >= 300 && step.res.status < 400 && step.location) {
      const nextUrl = new URL(step.location, currentUrl).toString();
      if (!isAllowedMarketplaceUrl(nextUrl)) {
        return { ok: false, status: 400, body: '', finalUrl: currentUrl, solvedRounds };
      }
      currentUrl = nextUrl;
      continue;
    }

    // Also follow inline body redirect text if status is 301 without Location
    if (step.res.status >= 300 && step.res.status < 400) {
      const m = step.body.match(/https?:\/\/[^\s"'<>]+/);
      if (m) {
        const nextUrl = m[0].replace(/&amp;/g, '&').replace(/\.$/, '');
        if (isAllowedMarketplaceUrl(nextUrl)) {
          currentUrl = nextUrl;
          continue;
        }
      }
    }

    const ok =
      step.res.ok &&
      !isSsrPowStubHtml(step.body) &&
      !isSecurityCheckHtml(step.body);
    return {
      ok,
      status: step.res.status,
      body: step.body,
      finalUrl: currentUrl,
      solvedRounds,
    };
  }

  return { ok: false, status: 502, body: '', finalUrl: currentUrl, solvedRounds };
}
