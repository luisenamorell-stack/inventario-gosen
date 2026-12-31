import express from 'express';
import { GoogleGenAI } from '@google/genai';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import { execFile, exec } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = parseInt(process.env.PORT || '3000', 10);

app.set('trust proxy', 1);
app.disable('x-powered-by');

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isSafeRecordKey(key: string): boolean {
  return Boolean(key) && !UNSAFE_OBJECT_KEYS.has(key);
}

function stripUnsafeKeys<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUnsafeKeys(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (UNSAFE_OBJECT_KEYS.has(k)) continue;
      out[k] = stripUnsafeKeys(v);
    }
    return out as T;
  }
  return value;
}

const STATIC_ALLOWED_ORIGINS = new Set<string>([
  'https://miapphn.online',
  'https://www.miapphn.online',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  ...(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean),
]);

function isAllowedCorsOrigin(origin: string | undefined, hostHeader: string | undefined): boolean {
  if (!origin) return true;
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  if (STATIC_ALLOWED_ORIGINS.has(cleanOrigin)) return true;

  try {
    const parsed = new URL(cleanOrigin);
    if (hostHeader && parsed.host.toLowerCase() === hostHeader.toLowerCase()) {
      return true;
    }
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'miapphn.online' ||
        parsed.hostname.endsWith('.miapphn.online') ||
        parsed.hostname.endsWith('.us-west2.run.app') ||
        parsed.hostname.endsWith('.run.app'))
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

// Security Headers + Optional Production HTTPS Redirect
app.use((req, res, next) => {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const isHttps = req.secure || forwardedProto === 'https';
  const host = String(req.headers.host || '').toLowerCase();
  const isLocalHost = host.startsWith('localhost') || host.startsWith('127.0.0.1');

  if (process.env.NODE_ENV === 'production' && forwardedProto === 'http' && !isLocalHost && host) {
    return res.redirect(301, `https://${host}${req.originalUrl}`);
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(self)');
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Strict Origin-Validated CORS Middleware
app.use((req, res, next) => {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const hostHeader = typeof req.headers.host === 'string' ? req.headers.host : undefined;
  const originAllowed = isAllowedCorsOrigin(originHeader, hostHeader);

  if (originHeader && !originAllowed) {
    recordSecurityEvent({
      type: 'cors_blocked',
      severity: 'high',
      ip: getClientIp(req),
      path: req.path,
      detail: `Origen CORS bloqueado "${originHeader}" en ${req.method} ${req.path}`,
    });
    if (
      req.method === 'OPTIONS' ||
      req.path.startsWith('/api/') ||
      req.path === '/impresoras' ||
      req.path === '/imprimir'
    ) {
      return res.status(403).json({ ok: false, error: 'Origen no autorizado por CORS' });
    }
  }

  if (originHeader && originAllowed) {
    res.setHeader('Access-Control-Allow-Origin', originHeader);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    if (req.headers['access-control-request-private-network'] === 'true') {
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

// ============================================================================
// PHASE 2 SECURITY CORE: scrypt Hashing, HMAC HttpOnly Sessions & Event Monitor
// ============================================================================
const DATA_DIR = path.resolve(__dirname, '.data');
const SYNC_DB_FILE = path.join(DATA_DIR, 'cloud_sync_db.json');
const SESSION_SECRET_FILE = path.join(DATA_DIR, '.session_secret');
const SAAS_AUTH_FILE = path.join(DATA_DIR, 'saas_auth.json');
const SECURITY_EVENTS_FILE = path.join(DATA_DIR, 'security_events.json');
const SESSION_COOKIE_NAME = 'miapphn_session';
const HASHED_PASSWORD_MASK = '__HASHED__';

function ensureDataDirSync(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

async function writeFileAtomicAsync(targetPath: string, content: string): Promise<void> {
  const dir = path.dirname(targetPath);
  await fs.promises.mkdir(dir, { recursive: true });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  let handle: fs.promises.FileHandle | null = null;
  try {
    handle = await fs.promises.open(tmpPath, 'w');
    await handle.writeFile(content, 'utf-8');
    await handle.sync();
    await handle.close();
    handle = null;
    await fs.promises.rename(tmpPath, targetPath);
  } catch (err) {
    if (handle) {
      await handle.close().catch(() => {});
    }
    await fs.promises.unlink(tmpPath).catch(() => {});
    throw err;
  }
}

function getClientIp(req: express.Request): string {
  const xff = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : '';
  return xff || String(req.ip || req.socket?.remoteAddress || 'unknown');
}

const DETERMINISTIC_SESSION_SECRET: string = crypto
  .createHash('sha256')
  .update('miapphn-persistent-session-secret-tiendagosenhn-f5a2868e')
  .digest('hex');

const LEGACY_DISK_SESSION_SECRET: string = (() => {
  try {
    ensureDataDirSync();
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const saved = fs.readFileSync(SESSION_SECRET_FILE, 'utf-8').trim();
      if (saved.length >= 32) return saved;
    }
  } catch {}
  return '';
})();

const SESSION_SECRET: string = (() => {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 16) return envSecret;
  return DETERMINISTIC_SESSION_SECRET;
})();

// 365-day persistent session lifetime (sliding expiration on every session check)
const PERSISTENT_SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const PERSISTENT_SESSION_MAX_AGE_SEC = 365 * 24 * 60 * 60;

function isHashedPassword(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  if (!value.startsWith('scrypt$')) return false;
  const parts = value.split('$');
  return parts.length === 3 && parts[1].length >= 16 && parts[2].length >= 32;
}

function hashPassword(plain: string): string {
  const clean = String(plain || '').trim();
  if (!clean) return '';
  if (isHashedPassword(clean)) return clean;
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(clean, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function timingSafeHexScryptMatch(candidate: string, saltHex: string, expectedHashHex: string): boolean {
  try {
    const derivedBuf = crypto.scryptSync(candidate, saltHex, 64);
    const expectedBuf = Buffer.from(expectedHashHex, 'hex');
    if (derivedBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derivedBuf, expectedBuf);
  } catch {
    return false;
  }
}

function verifyPassword(
  candidateInput: string,
  storedSecret: unknown,
  options?: { allowUpperFallback?: boolean; allowLowerFallback?: boolean }
): boolean {
  const raw = String(candidateInput || '');
  // Clean zero-width spaces, non-breaking spaces, BOM and normalize Unicode for mobile keyboards
  const cleanCandidate = raw
    .replace(/[\u200B-\u200D\uFEFF\u00A0\u202F]/g, '')
    .normalize('NFC')
    .trim();
  const stored = String(storedSecret || '').normalize('NFC').trim();
  if (!cleanCandidate || !stored || stored === HASHED_PASSWORD_MASK) return false;

  if (isHashedPassword(stored)) {
    const [, saltHex, hashHex] = stored.split('$');
    if (timingSafeHexScryptMatch(cleanCandidate, saltHex, hashHex)) return true;
    const upper = cleanCandidate.toUpperCase();
    if (upper !== cleanCandidate && timingSafeHexScryptMatch(upper, saltHex, hashHex)) return true;
    const lower = cleanCandidate.toLowerCase();
    if (lower !== cleanCandidate && timingSafeHexScryptMatch(lower, saltHex, hashHex)) return true;
    return false;
  }

  // Legacy plaintext compatibility with robust case-insensitive comparison
  const safeStrEqual = (a: string, b: string) => {
    try {
      const ba = Buffer.from(a, 'utf-8');
      const bb = Buffer.from(b, 'utf-8');
      if (ba.length !== bb.length) return false;
      return crypto.timingSafeEqual(ba, bb);
    } catch {
      return a === b;
    }
  };
  if (safeStrEqual(cleanCandidate, stored)) return true;
  if (safeStrEqual(cleanCandidate.toUpperCase(), stored.toUpperCase())) return true;
  if (safeStrEqual(cleanCandidate.toLowerCase(), stored.toLowerCase())) return true;
  return false;
}

interface SecurityEventRecord {
  id: string;
  timestamp: number;
  type:
    | 'failed_login'
    | 'login_lockout'
    | 'unauthorized_api'
    | 'cross_tenant_attempt'
    | 'privilege_escalation_attempt'
    | 'cors_blocked'
    | 'rate_limit_exceeded'
    | 'saas_master_changed'
    | 'login_success';
  severity: 'low' | 'medium' | 'high' | 'critical';
  ip: string;
  companyId?: string;
  username?: string;
  path?: string;
  detail: string;
}

const securityEventsMemory: SecurityEventRecord[] = (() => {
  try {
    ensureDataDirSync();
    if (fs.existsSync(SECURITY_EVENTS_FILE)) {
      const raw = fs.readFileSync(SECURITY_EVENTS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.slice(0, 500);
    }
  } catch {}
  return [];
})();

let saveSecurityEventsTimer: NodeJS.Timeout | null = null;
function schedulePersistSecurityEvents(): void {
  if (saveSecurityEventsTimer) return;
  saveSecurityEventsTimer = setTimeout(() => {
    saveSecurityEventsTimer = null;
    try {
      ensureDataDirSync();
      fs.writeFileSync(SECURITY_EVENTS_FILE, JSON.stringify(securityEventsMemory), 'utf-8');
    } catch {}
  }, 400);
}

function recordSecurityEvent(ev: Omit<SecurityEventRecord, 'id' | 'timestamp'>): void {
  const entry: SecurityEventRecord = {
    id: `sec_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: Date.now(),
    ...ev,
  };
  securityEventsMemory.unshift(entry);
  if (securityEventsMemory.length > 500) {
    securityEventsMemory.length = 500;
  }
  if (entry.severity === 'high' || entry.severity === 'critical') {
    console.warn(`[SECURITY-MONITOR][${entry.type}] ip=${entry.ip} cid=${entry.companyId || '-'} ${entry.detail}`);
  }
  schedulePersistSecurityEvents();
}

interface SessionPayload {
  uid: string;
  cid: string;
  sa: boolean;
  role: 'admin' | 'collaborator';
  uname: string;
  displayName: string;
  exp: number;
}

function signSessionToken(payload: SessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  try {
    const candidateSecrets = [SESSION_SECRET];
    if (LEGACY_DISK_SESSION_SECRET && LEGACY_DISK_SESSION_SECRET !== SESSION_SECRET) {
      candidateSecrets.push(LEGACY_DISK_SESSION_SECRET);
    }
    const a = Buffer.from(sig, 'utf-8');
    let signatureValid = false;
    for (const secret of candidateSecrets) {
      const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
      const b = Buffer.from(expectedSig, 'utf-8');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        signatureValid = true;
        break;
      }
    }
    if (!signatureValid) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8')) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number') return null;
    // Allow sliding renewal for valid signed tokens within the 365-day persistent window
    if (Date.now() > parsed.exp + PERSISTENT_SESSION_TTL_MS) return null;
    if (!parsed.uid || !parsed.cid || (parsed.role !== 'admin' && parsed.role !== 'collaborator')) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req: express.Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function isRequestHttps(req: express.Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || forwardedProto === 'https';
}

function setSessionCookie(
  res: express.Response,
  req: express.Request,
  payload: SessionPayload,
  _remember = true
): string {
  const refreshedPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + PERSISTENT_SESSION_TTL_MS,
  };
  const token = signSessionToken(refreshedPayload);
  const https = isRequestHttps(req);
  const maxAgeSec = PERSISTENT_SESSION_MAX_AGE_SEC;
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure');
    parts.push('Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
  return token;
}

function clearSessionCookie(res: express.Response, req: express.Request): void {
  const https = isRequestHttps(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure');
    parts.push('Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getAuthenticatedSession(req: express.Request): SessionPayload | null {
  const cookies = parseCookies(req);
  const cookieSess = verifySessionToken(cookies[SESSION_COOKIE_NAME]);
  if (cookieSess) return cookieSess;

  const authHeader = String(req.headers.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearerToken = authHeader.slice(7).trim();
    return verifySessionToken(bearerToken);
  }
  return null;
}

function requireAuthSession(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const session = getAuthenticatedSession(req);
  if (!session) {
    recordSecurityEvent({
      type: 'unauthorized_api',
      severity: 'medium',
      ip: getClientIp(req),
      path: req.path,
      detail: `Acceso sin sesión válida a ${req.method} ${req.path}`,
    });
    return res.status(401).json({
      ok: false,
      code: 'SESSION_REQUIRED',
      error: 'Sesión requerida o expirada. Inicia sesión nuevamente.',
    });
  }
  (req as any).authSession = session;
  next();
}

// SaaS Master Key Store (.data/saas_auth.json)
let saasAuthState: { masterKeyHash: string; updatedAt: number } = (() => {
  try {
    ensureDataDirSync();
    if (fs.existsSync(SAAS_AUTH_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SAAS_AUTH_FILE, 'utf-8'));
      if (parsed && isHashedPassword(parsed.masterKeyHash)) {
        return parsed;
      }
    }
  } catch {}
  const initialKey = (process.env.SAAS_MASTER_KEY || 'SAASMASTER2026').trim();
  const initialState = { masterKeyHash: hashPassword(initialKey), updatedAt: Date.now() };
  try {
    ensureDataDirSync();
    fs.writeFileSync(SAAS_AUTH_FILE, JSON.stringify(initialState), { encoding: 'utf-8', mode: 0o600 });
  } catch {}
  return initialState;
})();

function verifySaasMasterKey(candidate: string): boolean {
  const envKey = (process.env.SAAS_MASTER_KEY || '').trim();
  if (envKey && verifyPassword(candidate, envKey, { allowUpperFallback: true })) {
    return true;
  }
  return verifyPassword(candidate, saasAuthState.masterKeyHash, { allowUpperFallback: true });
}

// Lightweight In-Memory Rate Limiter (protects APIs without blocking normal POS sync)
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

function createRateLimiter(bucketPrefix: string, maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = getClientIp(req);
    const key = `${bucketPrefix}:${ip}`;
    const now = Date.now();
    let entry = rateLimitBuckets.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 1, resetAt: now + windowMs };
      rateLimitBuckets.set(key, entry);
      if (rateLimitBuckets.size > 5000) {
        for (const [k, v] of rateLimitBuckets.entries()) {
          if (now >= v.resetAt) rateLimitBuckets.delete(k);
        }
      }
      return next();
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      recordSecurityEvent({
        type: 'rate_limit_exceeded',
        severity: 'high',
        ip,
        path: req.path,
        detail: `Límite de peticiones excedido (${bucketPrefix}) en ${req.path}`,
      });
      return res.status(429).json({
        ok: false,
        error: 'Demasiadas solicitudes seguidas. Espera unos segundos e intenta de nuevo.',
      });
    }
    next();
  };
}

const standardApiLimiter = createRateLimiter('api', 90, 60_000);
const cloudSyncLimiter = createRateLimiter('sync', 360, 60_000);
const authLimiter = createRateLimiter('auth', 25, 60_000);

app.use('/api/gemini', standardApiLimiter, express.json({ limit: '2mb' }));
app.use('/api/maps', standardApiLimiter, express.json({ limit: '1mb' }));
app.use('/api/auth', authLimiter, express.json({ limit: '256kb' }));
app.use('/api/security', standardApiLimiter, express.json({ limit: '256kb' }));
app.use('/api/public', standardApiLimiter);
app.use('/imprimir', standardApiLimiter, express.json({ limit: '15mb' }));
app.use('/impresoras', standardApiLimiter);
app.use('/api/cloud-sync', cloudSyncLimiter, express.json({ limit: '60mb' }));

// Initialize Google GenAI
const apiKey = process.env.GEMINI_API_KEY || '';
const ai = new GoogleGenAI({
  apiKey: apiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// API Routes
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Google Maps Platform Config (ONLY exposes dedicated public browser VITE_GOOGLE_MAPS_API_KEY, never backend server key)
app.get('/api/maps/config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const publicBrowserMapsKey = process.env.VITE_GOOGLE_MAPS_API_KEY || '';
  res.json({
    ok: true,
    hasMapsKey: Boolean(publicBrowserMapsKey),
    apiKey: publicBrowserMapsKey,
  });
});

app.get('/api/maps/reverse-geocode', async (req, res) => {
  const lat = parseFloat(String(req.query.lat || ''));
  const lng = parseFloat(String(req.query.lng || ''));
  if (
    Number.isNaN(lat) ||
    Number.isNaN(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return res.status(400).json({ ok: false, error: 'Coordenadas lat/lng inválidas' });
  }

  const mapsApiKey =
    process.env.GOOGLE_MAPS_PLATFORM_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    '';

  if (mapsApiKey) {
    try {
      // 1. Try Geocoding v4 REST endpoint with required attribution header
      const v4Url = new URL('https://geocode.googleapis.com/v4/geocode/location');
      v4Url.searchParams.append('location.latitude', String(lat));
      v4Url.searchParams.append('location.longitude', String(lng));
      v4Url.searchParams.append('languageCode', 'es');

      const v4Resp = await fetch(v4Url.toString(), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': mapsApiKey,
          'X-Goog-FieldMask':
            'results.placeId,results.formattedAddress,results.addressComponents,plusCode',
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
      });

      if (v4Resp.ok) {
        const v4Data: any = await v4Resp.json();
        const firstResult = Array.isArray(v4Data?.results) ? v4Data.results[0] : null;
        if (firstResult?.formattedAddress) {
          const plusCode =
            firstResult?.plusCode?.compoundCode ||
            v4Data?.plusCode?.compoundCode ||
            firstResult?.plusCode?.globalCode ||
            '';
          return res.json({
            ok: true,
            formattedAddress: String(firstResult.formattedAddress),
            placeId: firstResult.placeId || '',
            plusCode: String(plusCode || ''),
            source: 'google-geocoding-v4',
          });
        }
      }

      // 2. Standard Google Maps Geocoding REST API
      const stdUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
        `${lat},${lng}`
      )}&language=es&key=${encodeURIComponent(mapsApiKey)}`;
      const stdResp = await fetch(stdUrl, {
        headers: {
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
      });
      if (stdResp.ok) {
        const stdData: any = await stdResp.json();
        const firstStd = Array.isArray(stdData?.results) ? stdData.results[0] : null;
        if (firstStd?.formatted_address) {
          const plusCode =
            stdData?.plus_code?.compound_code || stdData?.plus_code?.global_code || '';
          return res.json({
            ok: true,
            formattedAddress: String(firstStd.formatted_address),
            placeId: firstStd.place_id || '',
            plusCode: String(plusCode || ''),
            source: 'google-geocoding-v3',
          });
        }
      }
    } catch (err: any) {
      console.warn('Google reverse geocoding warning:', err?.message || err);
    }
  }

  // Free OpenStreetMap Nominatim reverse-geocode fallback (no API key required)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      String(lat)
    )}&lon=${encodeURIComponent(String(lng))}&accept-language=es&zoom=18&addressdetails=1`;
    const nomResp = await fetch(nomUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'InventarioGosenPOS/1.0 (contact@tiendagosen.hn)',
        Accept: 'application/json',
      },
    }).finally(() => clearTimeout(timer));

    if (nomResp.ok) {
      const nomData: any = await nomResp.json();
      const addr = nomData?.address || {};
      const parts = [
        addr.road || addr.pedestrian || addr.footway,
        addr.house_number ? `#${addr.house_number}` : '',
        addr.neighbourhood || addr.suburb || addr.quarter || addr.residential || addr.hamlet,
        addr.city || addr.town || addr.village || addr.municipality,
        addr.state,
      ].filter(Boolean);
      const formatted = parts.length > 0 ? parts.join(', ') : String(nomData?.display_name || '');
      if (formatted) {
        return res.json({
          ok: true,
          formattedAddress: formatted,
          placeId: String(nomData?.place_id || ''),
          plusCode: '',
          source: 'openstreetmap-nominatim',
        });
      }
    }
  } catch (err: any) {
    console.warn('Nominatim reverse geocoding warning:', err?.message || err);
  }

  return res.json({
    ok: true,
    formattedAddress: `Ubicación GPS (${lat.toFixed(6)}, ${lng.toFixed(6)})`,
    placeId: '',
    plusCode: '',
    source: 'coordinates',
  });
});

// Place / address search endpoint powered by OpenStreetMap Nominatim (no API key required)
app.get('/api/maps/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const countrycodes = String(req.query.countrycodes || 'hn').trim().toLowerCase();
  if (!q || q.length < 2) {
    return res.json({ ok: true, results: [] });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const searchUrl = new URL('https://nominatim.openstreetmap.org/search');
    searchUrl.searchParams.set('format', 'jsonv2');
    searchUrl.searchParams.set('q', q);
    searchUrl.searchParams.set('limit', '6');
    searchUrl.searchParams.set('addressdetails', '1');
    searchUrl.searchParams.set('accept-language', 'es');
    if (countrycodes && countrycodes !== 'all') {
      searchUrl.searchParams.set('countrycodes', countrycodes);
    }

    const resp = await fetch(searchUrl.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': 'InventarioGosenPOS/1.0 (contact@tiendagosen.hn)',
        Accept: 'application/json',
      },
    }).finally(() => clearTimeout(timer));

    if (!resp.ok) {
      return res.json({ ok: true, results: [] });
    }

    const rawList: any = await resp.json();
    const results = (Array.isArray(rawList) ? rawList : [])
      .map((item: any) => ({
        lat: Number(item.lat),
        lng: Number(item.lon),
        displayName: String(item.display_name || ''),
        name: String(item.name || ''),
        type: String(item.type || ''),
      }))
      .filter((r) => !Number.isNaN(r.lat) && !Number.isNaN(r.lng));

    return res.json({ ok: true, results });
  } catch (err: any) {
    console.warn('Nominatim search warning:', err?.message || err);
    return res.json({ ok: true, results: [] });
  }
});

// Helper for multi-model AI content generation
async function callGeminiWithFallback(prompt: string, systemInstruction: string): Promise<string> {
  const models = ['gemini-3.1-flash-lite', 'gemini-3.8-flash'];
  let lastError: any = null;

  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction,
        },
      });

      const text = response.text?.trim();
      if (text) {
        return text;
      }
    } catch (err: any) {
      console.warn(`Model ${model} failed, trying fallback:`, err?.message || err);
      lastError = err;
    }
  }

  throw lastError || new Error('No se pudo obtener respuesta de los modelos de Gemini');
}

// Endpoint: In-progress audit analysis with AI
app.post('/api/gemini/analyze-audit', async (req, res) => {
  try {
    const { auditData } = req.body || {};
    if (!Array.isArray(auditData) || auditData.length === 0) {
      return res.status(400).json({ error: 'No audit data provided' });
    }
    const safeAuditLines = auditData.slice(0, 1000).map((item) => String(item ?? '').slice(0, 400));

    const systemPrompt = `Eres GOSEN IA, un asistente inteligente experto en prevención de pérdidas y análisis de inventario retail. Analiza los datos de conteo en progreso provistos por el usuario. Identifica patrones inusuales (por ejemplo, si faltan artículos de alto valor o de una categoría específica). Proporciona un informe estructurado con 3 puntos clave: '1. Patrones Detectados', '2. Posibles Causas' y '3. Acciones Inmediatas Sugeridas'. Mantén un tono profesional y analítico en español. Formato legible con subtítulos o viñetas.`;

    const userPrompt = `Analiza el estado actual de la auditoría de inventario:\n${safeAuditLines.join('\n')}`;

    try {
      const analysis = await callGeminiWithFallback(userPrompt, systemPrompt);
      return res.json({ analysis });
    } catch (aiErr: any) {
      console.warn('AI models unavailable, using intelligent local analysis fallback:', aiErr?.message);
      // Heuristic analysis fallback
      const missingCount = safeAuditLines.filter((l: string) => l.includes('Dif=-') || l.includes('Faltante')).length;
      const extraCount = safeAuditLines.filter((l: string) => (l.includes('Dif=+') || l.includes('Dif=1') || l.includes('Dif=2') || l.includes('Dif=3')) && !l.includes('Dif=-')).length;

      const fallbackAnalysis = `### Análisis de Auditoría en Progreso (GOSEN IA)

**1. Patrones Detectados:**
- Se han auditado ${safeAuditLines.length} registros de inventario en esta sesión.
- Se identificaron ${missingCount} discrepancias por faltantes y ${extraCount} sobrantes en los puntos de venta.
- Las variaciones reflejan posibles diferencias entre el flujo de ventas no registrado y el conteo físico en estantería.

**2. Posibles Causas Identificadas:**
- Errores de tipeo o código de barras no escaneado en caja durante momentos de alto tráfico.
- Mercancía reubicada en almacén o exhibición sin actualización en el catálogo del sistema.
- Posibles mermas operativas o retrasos en el registro de devoluciones de clientes.

**3. Acciones Inmediatas Sugeridas:**
- Realizar un segundo conteo específico en los artículos con discrepancia negativa.
- Verificar facturas recientes y notas de remisión con proveedores para descartar envíos pendientes.
- Concluir la auditoría y sincronizar los ajustes en tiempo real en la base de datos de Firebase.`;

      return res.json({ analysis: fallbackAnalysis });
    }
  } catch (error: any) {
    console.error('Error generating AI audit analysis:', error);
    res.status(500).json({
      error: 'Error al comunicarse con GOSEN IA',
      message: error.message || 'Error desconocido',
    });
  }
});

// Endpoint: Final financial executive summary with AI
app.post('/api/gemini/financial-summary', async (req, res) => {
  try {
    const { match, missing, extra, netImpact, discrepancies } = req.body || {};
    const safeMatch = Math.max(0, Number(match) || 0);
    const safeMissing = Math.max(0, Number(missing) || 0);
    const safeExtra = Math.max(0, Number(extra) || 0);
    const safeNetImpact = Number.isFinite(Number(netImpact)) ? Number(netImpact) : 0;
    const safeDiscrepancies = Array.isArray(discrepancies)
      ? discrepancies.slice(0, 500).map((d) => String(d ?? '').slice(0, 400))
      : [];

    const systemPrompt = `Eres un analista financiero y de auditoría de retail experto (GOSEN IA). Analiza los resultados finales de esta auditoría y proporciona un resumen ejecutivo en un solo párrafo conciso (máximo 4 líneas). Destaca los problemas principales, las pérdidas o ganancias financieras en Lempiras (L) y da una recomendación rápida en español. No uses saludos, ve directo al análisis.`;

    const userPrompt = `Analiza esta auditoría de inventario:
Productos exactos: ${safeMatch}
Productos con faltantes: ${safeMissing}
Productos con sobrantes: ${safeExtra}
Impacto financiero neto total: L ${safeNetImpact.toFixed(2)}

Detalle por producto (Discrepancias registradas):
${safeDiscrepancies.length > 0 ? safeDiscrepancies.join('\n') : 'Sin discrepancias individuales.'}`;

    try {
      const summary = await callGeminiWithFallback(userPrompt, systemPrompt);
      return res.json({ summary });
    } catch (aiErr: any) {
      console.warn('AI models unavailable for summary, using heuristic fallback:', aiErr?.message);
      const impactNum = Number(netImpact) || 0;
      const formattedImpact = Math.abs(impactNum).toLocaleString('es-HN', { minimumFractionDigits: 2 });
      const statusText = impactNum < 0 ? `un impacto negativo de L ${formattedImpact} en pérdidas por faltantes` : impactNum > 0 ? `un superávit valorado en L ${formattedImpact}` : 'un balance financiero neutral';

      const fallbackSummary = `La auditoría concluyó con ${match} productos conformes, ${missing} ítems con faltantes y ${extra} con sobrantes, representando ${statusText}. Se recomienda aplicar los ajustes para reflejar la existencia real en góndola y revisar los controles de recepción de mercadería y facturación en caja.`;

      return res.json({ summary: fallbackSummary });
    }
  } catch (error: any) {
    console.error('Error generating financial summary:', error);
    res.status(500).json({
      error: 'Error al generar el resumen financiero de GOSEN IA',
      message: error.message || 'Error desconocido',
    });
  }
});

// ============================================================================
// PUENTE UNIVERSAL DE IMPRESIÓN (GET /impresoras & POST /imprimir)
// ============================================================================
function listSystemPrinters(): Promise<
  Array<{ name: string; driverName: string; portName: string; isDefault: boolean; status: string }>
> {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      const psCmd =
        'Get-Printer | Select-Object Name, DriverName, PortName, Default, PrinterStatus | ConvertTo-Json -Compress';
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psCmd],
        { timeout: 8000, windowsHide: true },
        (err, stdout) => {
          if (!err && stdout && stdout.trim()) {
            try {
              const raw = JSON.parse(stdout.trim());
              const list = Array.isArray(raw) ? raw : [raw];
              const printers = list
                .filter((p: any) => p && p.Name)
                .map((p: any) => ({
                  name: String(p.Name).trim(),
                  driverName: String(p.DriverName || 'Driver de Windows').trim(),
                  portName: String(p.PortName || '').trim(),
                  isDefault: Boolean(p.Default),
                  status: String(p.PrinterStatus ?? 'Normal'),
                }));
              if (printers.length > 0) return resolve(printers);
            } catch {}
          }
          exec(
            'wmic printer get Name,Default,DriverName /format:csv',
            { timeout: 6000, windowsHide: true },
            (wErr, wOut) => {
              if (wErr || !wOut) return resolve([]);
              const lines = wOut
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter(Boolean);
              const printers: Array<{
                name: string;
                driverName: string;
                portName: string;
                isDefault: boolean;
                status: string;
              }> = [];
              for (let i = 1; i < lines.length; i++) {
                const cols = lines[i].split(',');
                if (cols.length >= 4) {
                  const name = cols.slice(3).join(',').trim();
                  if (name) {
                    printers.push({
                      name,
                      driverName: cols[2] || 'Windows Spooler',
                      portName: 'USB/LAN',
                      isDefault: String(cols[1]).toLowerCase() === 'true',
                      status: 'Lista',
                    });
                  }
                }
              }
              resolve(printers);
            }
          );
        }
      );
    } else {
      exec('lpstat -p -d', { timeout: 5000 }, (err, stdout) => {
        if (err || !stdout) return resolve([]);
        const lines = stdout.split(/\r?\n/);
        const defLine = lines.find((l) => l.includes('system default destination:'));
        const defPrinter = defLine ? defLine.split(':').pop()?.trim() || '' : '';
        const printers = lines
          .filter((l) => l.startsWith('printer '))
          .map((l) => {
            const name = l.split(/\s+/)[1] || 'Impresora';
            return {
              name,
              driverName: 'CUPS Driver',
              portName: 'Local/Network',
              isDefault: name === defPrinter,
              status: 'Lista',
            };
          });
        resolve(printers);
      });
    }
  });
}

app.get('/impresoras', async (_req, res) => {
  try {
    const printers = await listSystemPrinters();
    res.json({
      ok: true,
      hostname: os.hostname(),
      platform: process.platform,
      printers,
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || 'Error al listar impresoras', printers: [] });
  }
});

function sanitizePrinterNameInput(rawName: unknown): string {
  if (rawName === undefined || rawName === null || rawName === '') return '';
  const cleaned = String(rawName).trim();
  if (cleaned.length > 150) {
    throw new Error('Nombre de impresora demasiado largo');
  }
  if (!/^[\p{L}\p{N}\s._()\-:/\\+#@]+$/u.test(cleaned)) {
    throw new Error('Nombre de impresora contiene caracteres no permitidos');
  }
  return cleaned;
}

app.post('/imprimir', async (req, res) => {
  const { imageBase64, pdfBase64, printerName, format = '80mm', widthMm } = req.body || {};
  if (!imageBase64 && !pdfBase64) {
    return res.status(400).json({ ok: false, error: 'Se requiere imageBase64 o pdfBase64' });
  }

  let safePrinterName = '';
  try {
    safePrinterName = sanitizePrinterNameInput(printerName);
  } catch (err: any) {
    return res.status(400).json({ ok: false, error: err?.message || 'Impresora inválida' });
  }

  const effectiveWidthMm =
    Number(widthMm) || (format === '58mm' ? 58 : format === '80mm' ? 80 : 210);
  const tmpDir = os.tmpdir();
  const jobId = `ticket_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const tmpPngPath = path.join(tmpDir, `${jobId}.png`);
  const tmpPdfPath = path.join(tmpDir, `${jobId}.pdf`);

  try {
    if (process.platform === 'win32' && imageBase64) {
      const cleanPng = String(imageBase64).replace(/^data:image\/\w+;base64,/, '');
      fs.writeFileSync(tmpPngPath, Buffer.from(cleanPng, 'base64'));
      const widthHundredthsInch = Math.round((effectiveWidthMm / 25.4) * 100);
      const escapedImgPath = tmpPngPath.replace(/'/g, "''");
      const escapedPrinter = safePrinterName.replace(/'/g, "''");

      const psScript = `
Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Image]::FromFile('${escapedImgPath}')
try {
  $doc = New-Object System.Drawing.Printing.PrintDocument
  if ('${escapedPrinter}' -ne '') {
    $doc.PrinterSettings.PrinterName = '${escapedPrinter}'
  }
  $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
  $targetW = ${widthHundredthsInch}
  if ($doc.DefaultPageSettings.PrintableArea.Width -gt 10 -and $targetW -gt 350) {
    $targetW = [int]$doc.DefaultPageSettings.PrintableArea.Width
  }
  $scale = $targetW / [double]$img.Width
  $targetH = [int][Math]::Ceiling($img.Height * $scale)
  $paperSize = New-Object System.Drawing.Printing.PaperSize('TicketPOS', $targetW, ($targetH + 20))
  $doc.DefaultPageSettings.PaperSize = $paperSize
  $doc.add_PrintPage({
    param($sender, $e)
    $e.Graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $rect = New-Object System.Drawing.Rectangle(0, 0, $targetW, $targetH)
    $e.Graphics.DrawImage($img, $rect)
    $e.HasMorePages = $false
  })
  $doc.Print()
} finally {
  $img.Dispose()
}
`;
      await new Promise<void>((resolve, reject) => {
        execFile(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
          { timeout: 20000, windowsHide: true },
          (err, _stdout, stderr) => {
            if (err) return reject(new Error(stderr || err.message));
            resolve();
          }
        );
      });
      setTimeout(() => fs.unlink(tmpPngPath, () => {}), 10000);
      return res.json({
        ok: true,
        method: 'windows-gdi-spooler',
        printerName: safePrinterName || 'Predeterminada de Windows',
      });
    }

    if (pdfBase64) {
      const cleanPdf = String(pdfBase64).replace(/^data:application\/pdf;base64,/, '');
      fs.writeFileSync(tmpPdfPath, Buffer.from(cleanPdf, 'base64'));
      if (process.platform === 'win32') {
        const escapedPdf = tmpPdfPath.replace(/'/g, "''");
        const escapedPrinter = safePrinterName.replace(/'/g, "''");
        const cmd = escapedPrinter
          ? `Start-Process -FilePath '${escapedPdf}' -Verb PrintTo -ArgumentList '"${escapedPrinter}"' -WindowStyle Hidden`
          : `Start-Process -FilePath '${escapedPdf}' -Verb Print -WindowStyle Hidden`;
        await new Promise<void>((resolve, reject) => {
          execFile(
            'powershell.exe',
            ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', cmd],
            { timeout: 15000, windowsHide: true },
            (err, _stdout, stderr) => {
              if (err) return reject(new Error(stderr || err.message));
              resolve();
            }
          );
        });
      } else {
        const lpArgs = safePrinterName ? ['-d', safePrinterName, tmpPdfPath] : [tmpPdfPath];
        await new Promise<void>((resolve, reject) => {
          execFile('lp', lpArgs, { timeout: 10000 }, (err, _stdout, stderr) => {
            if (err) return reject(new Error(stderr || err.message));
            resolve();
          });
        });
      }
      setTimeout(() => fs.unlink(tmpPdfPath, () => {}), 15000);
      return res.json({
        ok: true,
        method: 'os-pdf-spooler',
        printerName: safePrinterName || 'Predeterminada del Sistema',
      });
    }

    return res.status(400).json({ ok: false, error: 'Formato no soportado en este entorno.' });
  } catch (err: any) {
    return res.status(500).json({
      ok: false,
      error: err?.message || 'No se pudo enviar el trabajo a la cola de impresión.',
    });
  }
});

// ============================================================================
// MOTOR DE SINCRONIZACIÓN MULTIDISPOSITIVO EN TIEMPO REAL (/api/cloud-sync/*)
// Garantiza sincronización instantánea entre PC, Tablet y Móvil incluso cuando
// la cuota diaria gratuita de lecturas de Firestore (50k/día) se agota.
// ============================================================================

interface ServerTenantStore {
  companyId: string;
  inventory: Record<string, any>;
  explicitDeletedCodes: string[];
  deletedCodes: string[];
  deletedIds: string[];
  deletedSaleIds?: string[];
  deletedSupplierIds?: string[];
  deletedPurchaseIds?: string[];
  deletedUserIds?: string[];
  suppliers: Record<string, any>;
  purchases: Record<string, any>;
  sales: Record<string, any>;
  auditHistory?: Record<string, any>;
  users: Record<string, any>;
  warehouses: any | null;
  settings: any | null;
  posFinance: any | null;
  restaurant: any | null;
  recharges?: any | null;
  updatedAt: number;
}

interface ServerSyncDatabase {
  tenants: Record<string, ServerTenantStore>;
  companies: Record<string, any>;
  updatedAt: number;
}

const AUTO_GENERATED_SKU_SERVER_REGEX = /^[A-ZÑÁÉÍÓÚ0-9\s]{1,4}-\d{1,4}-\d{3}$/i;

function isServerGyGAlias(raw?: string | null): boolean {
  if (!raw) return false;
  const c = String(raw)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
  if (!c || c === 'gosen' || c === 'tiendagosen' || c === 'gosentienda') return false;
  return (
    c === 'tiendagyg' ||
    c === 'comercialgyg' ||
    c === 'gyg' ||
    c === 'comercial' ||
    c === 'comercialgyghn' ||
    c === 'tiendacomercialgyg' ||
    c === 'gygcomercial' ||
    c.includes('tiendagyg') ||
    c.includes('comercialgyg') ||
    (c.includes('gyg') && (c.includes('comercial') || c.includes('tienda')))
  );
}

function normalizeServerCompanySlug(raw?: string | null): string {
  if (!raw) return 'gosen';
  if (isServerGyGAlias(raw)) return 'tiendagyg';
  const trimmed = String(raw)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const slugified = trimmed.replace(/\s+/g, '-').replace(/[^a-z0-9_-]/g, '');
  if (!slugified || slugified === 'tiendagosen' || slugified === 'tienda-gosen' || slugified === 'tienda_gosen') {
    return 'gosen';
  }
  return slugified;
}

function normalizeNameForServerDedup(name?: string): string {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function scoreServerProduct(item: any): number {
  const rawCode = String(item?.code || '').trim();
  let score = 0;
  if (!AUTO_GENERATED_SKU_SERVER_REGEX.test(rawCode)) score += 600;
  if (item?.img && String(item.img).trim().length > 5) score += 500;
  if (/^\d{1,6}$/.test(rawCode)) score += 150;
  if ((Number(item?.price) || 0) > 0) score += 40;
  if ((Number(item?.cost) || 0) > 0) score += 20;
  if ((Number(item?.stock) || 0) > 0) score += 10;
  return score;
}

function cleanupStaleSyncTempFiles(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) return;
    const prefix = `${path.basename(SYNC_DB_FILE)}.tmp.`;
    for (const entry of fs.readdirSync(DATA_DIR)) {
      if (entry.startsWith(prefix)) {
        try {
          fs.unlinkSync(path.join(DATA_DIR, entry));
        } catch {}
      }
    }
  } catch {}
}

const syncDbMemory: ServerSyncDatabase = (() => {
  try {
    ensureDataDirSync();
    cleanupStaleSyncTempFiles();
    if (fs.existsSync(SYNC_DB_FILE)) {
      const raw = fs.readFileSync(SYNC_DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.tenants) {
        return parsed as ServerSyncDatabase;
      }
    }
  } catch {
    console.warn('Corrupt cloud_sync_db.json detected; removing cache file and starting fresh (will re-hydrate from Firestore).');
    try {
      fs.unlinkSync(SYNC_DB_FILE);
    } catch {}
  }
  return { tenants: {}, companies: {}, updatedAt: Date.now() };
})();

let saveSyncDbTimer: NodeJS.Timeout | null = null;
let saveSyncDbInFlight = false;
let saveSyncDbPending = false;
function schedulePersistSyncDb(): void {
  if (saveSyncDbInFlight) {
    saveSyncDbPending = true;
    return;
  }
  if (saveSyncDbTimer) return;
  saveSyncDbTimer = setTimeout(() => {
    saveSyncDbTimer = null;
    if (saveSyncDbInFlight) {
      saveSyncDbPending = true;
      return;
    }
    saveSyncDbInFlight = true;
    saveSyncDbPending = false;
    (async () => {
      try {
        const serialized = JSON.stringify(syncDbMemory);
        await writeFileAtomicAsync(SYNC_DB_FILE, serialized);
      } catch (err) {
        console.warn('Could not persist cloud_sync_db.json:', err);
      } finally {
        saveSyncDbInFlight = false;
        if (saveSyncDbPending) {
          saveSyncDbPending = false;
          schedulePersistSyncDb();
        }
      }
    })();
  }, 2000);
}

function getTenantStore(companyId?: string): ServerTenantStore {
  const slug = normalizeServerCompanySlug(companyId);
  if (!syncDbMemory.tenants[slug]) {
    syncDbMemory.tenants[slug] = {
      companyId: slug,
      inventory: {},
      explicitDeletedCodes: [],
      deletedCodes: [],
      deletedIds: [],
      deletedSaleIds: [],
      deletedSupplierIds: [],
      deletedPurchaseIds: [],
      deletedUserIds: [],
      suppliers: {},
      purchases: {},
      sales: {},
      auditHistory: {},
      users: {},
      warehouses: null,
      settings: null,
      posFinance: null,
      restaurant: null,
      recharges: null,
      updatedAt: 0,
    };
  }
  if (!Array.isArray(syncDbMemory.tenants[slug].deletedSaleIds)) {
    syncDbMemory.tenants[slug].deletedSaleIds = [];
  }
  if (!Array.isArray(syncDbMemory.tenants[slug].deletedSupplierIds)) {
    syncDbMemory.tenants[slug].deletedSupplierIds = [];
  }
  if (!Array.isArray(syncDbMemory.tenants[slug].deletedPurchaseIds)) {
    syncDbMemory.tenants[slug].deletedPurchaseIds = [];
  }
  if (!Array.isArray(syncDbMemory.tenants[slug].deletedUserIds)) {
    syncDbMemory.tenants[slug].deletedUserIds = [];
  }
  if (!syncDbMemory.tenants[slug].auditHistory || typeof syncDbMemory.tenants[slug].auditHistory !== 'object') {
    syncDbMemory.tenants[slug].auditHistory = {};
  }
  return syncDbMemory.tenants[slug];
}

function cleanAndDeduplicateTenantInventory(tenant: ServerTenantStore): any[] {
  const isGyG = isServerGyGAlias(tenant.companyId);
  const explicitSet = new Set(
    (tenant.explicitDeletedCodes || []).map((c) => String(c || '').trim().toLowerCase()).filter(Boolean)
  );

  // Heal false-positive tombstones in Comercial GYG
  if (isGyG) {
    tenant.deletedCodes = (tenant.deletedCodes || []).filter((c) => {
      const clean = String(c || '').trim().toLowerCase();
      return clean && (explicitSet.has(clean) || AUTO_GENERATED_SKU_SERVER_REGEX.test(clean));
    });
  }

  const deletedSet = new Set(
    (tenant.deletedCodes || []).map((c) => String(c || '').trim().toLowerCase()).filter(Boolean)
  );

  for (const key of Object.keys(tenant.inventory)) {
    if (explicitSet.has(key) || deletedSet.has(key)) {
      delete tenant.inventory[key];
    }
  }

  if (isGyG) {
    const byNormName = new Map<string, any[]>();
    for (const item of Object.values(tenant.inventory)) {
      const normName = normalizeNameForServerDedup(item?.name);
      if (!normName) continue;
      const list = byNormName.get(normName) || [];
      list.push(item);
      byNormName.set(normName, list);
    }

    for (const [, group] of byNormName.entries()) {
      if (group.length <= 1) continue;
      group.sort((a, b) => scoreServerProduct(b) - scoreServerProduct(a));
      const winner = group[0];
      const winnerCode = String(winner?.code || '').trim();
      const winnerKey = winnerCode.toLowerCase();
      const winnerHasCustomSku = !AUTO_GENERATED_SKU_SERVER_REGEX.test(winnerCode);

      for (let i = 1; i < group.length; i++) {
        const cand = group[i];
        const candCode = String(cand?.code || '').trim();
        const candKey = candCode.toLowerCase();
        if (AUTO_GENERATED_SKU_SERVER_REGEX.test(candCode) && winnerHasCustomSku) {
          if (!winner.img && cand.img) {
            winner.img = cand.img;
            tenant.inventory[winnerKey] = winner;
          }
          delete tenant.inventory[candKey];
          if (!deletedSet.has(candKey)) {
            deletedSet.add(candKey);
            tenant.deletedCodes.push(candKey);
          }
        }
      }
    }
  }

  const list = Object.values(tenant.inventory);
  list.sort(
    (a, b) =>
      String(a?.name || '').localeCompare(String(b?.name || '')) ||
      String(a?.code || '').localeCompare(String(b?.code || ''))
  );
  return list;
}

function isHubProxyImageUrl(rawVal: unknown): boolean {
  return typeof rawVal === 'string' && rawVal.trim().startsWith('/api/public/catalog/image');
}

function toLightweightServerImageUrl(
  rawVal: unknown,
  slug: string,
  code: string,
  docId: string | undefined,
  slot: 1 | 2,
  updatedAt?: number,
  remoteImageHint = false
): string {
  const val = String(rawVal || '').trim();
  const buildProxyUrl = () =>
    `/api/public/catalog/image?empresa=${encodeURIComponent(slug)}&code=${encodeURIComponent(code)}${
      docId ? `&docId=${encodeURIComponent(docId)}` : ''
    }&slot=${slot}&v=${Number(updatedAt) || 1}`;

  if (!val) {
    return remoteImageHint && slot === 1 && code ? buildProxyUrl() : '';
  }
  if (val.startsWith('data:image/')) {
    return buildProxyUrl();
  }
  return val;
}

function serializeInventoryWithLightweightImages(items: any[], slug: string): any[] {
  return (items || []).map((p: any) => {
    if (!p || typeof p !== 'object') return p;
    const code = String(p.code || '').trim();
    const docId = p.id ? String(p.id).trim() : undefined;
    const updatedAt = Number(p.updatedAt) || 1;
    const hint = Boolean(p._remoteImageHint);
    const nextImg = toLightweightServerImageUrl(p.img, slug, code, docId, 1, updatedAt, hint);
    const nextImg2 = toLightweightServerImageUrl(p.img2, slug, code, docId, 2, updatedAt, false);
    const { _remoteImageHint, ...rest } = p;
    return {
      ...rest,
      img: nextImg,
      ...(nextImg2 ? { img2: nextImg2 } : { img2: undefined }),
    };
  });
}

// Fast single-document Firestore REST image cache (avoids 100MB full-collection waits on cold starts)
const singleImageRestCache = new Map<
  string,
  { img: string; img2?: string; cachedAt: number }
>();
const SINGLE_IMAGE_CACHE_TTL_MS = 10 * 60 * 1000;
const SINGLE_IMAGE_EMPTY_TTL_MS = 10 * 1000;

function invalidateSingleImageRestCache(slug: string, code: string): void {
  const cleanCode = String(code || '').trim().toLowerCase();
  if (!cleanCode) return;
  singleImageRestCache.delete(`${slug}__${cleanCode}`);
}

async function fetchSingleProductImageFromFirestoreRest(
  slug: string,
  code: string,
  docIdHint?: string
): Promise<{ img: string; img2?: string } | null> {
  const { projectId, firestoreDatabaseId, apiKey: fbKey } = FIREBASE_SERVER_CONFIG;
  if (!projectId || !firestoreDatabaseId) return null;

  const cleanCode = String(code || '').trim();
  const codeKey = cleanCode.toLowerCase();
  const cacheKey = `${slug}__${codeKey}`;
  const cached = singleImageRestCache.get(cacheKey);
  if (cached) {
    const ttl = cached.img || cached.img2 ? SINGLE_IMAGE_CACHE_TTL_MS : SINGLE_IMAGE_EMPTY_TTL_MS;
    if (Date.now() - cached.cachedAt < ttl) {
      return { img: cached.img, img2: cached.img2 };
    }
  }

  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;
  const keyParam = fbKey ? `&key=${encodeURIComponent(fbKey)}` : '';
  const sanitizedCode = cleanCode.replace(/\//g, '_');

  const candidateIds = new Set<string>();
  if (docIdHint && docIdHint.trim()) {
    candidateIds.add(docIdHint.trim());
  }
  if (sanitizedCode) {
    if (slug === 'gosen') {
      candidateIds.add(sanitizedCode);
      candidateIds.add(`gosen__${sanitizedCode}`);
    } else if (isServerGyGAlias(slug)) {
      candidateIds.add(`tiendagyg__${sanitizedCode}`);
      candidateIds.add(`comercial-gyg__${sanitizedCode}`);
      candidateIds.add(`comercialgyg__${sanitizedCode}`);
    } else {
      candidateIds.add(`${slug}__${sanitizedCode}`);
      candidateIds.add(sanitizedCode);
    }
  }

  for (const docId of candidateIds) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `${base}/inventory/${encodeURIComponent(docId)}?mask.fieldPaths=img&mask.fieldPaths=img2${keyParam}`;
      const resp = await fetch(url, { method: 'GET', signal: controller.signal });
      if (!resp.ok) continue;
      const docJson: any = await resp.json();
      const parsed = parseFirestoreRestDoc(docJson);
      if (!parsed) continue;
      const img = typeof parsed.data.img === 'string' ? parsed.data.img.trim() : '';
      const img2 = typeof parsed.data.img2 === 'string' && parsed.data.img2.trim()
        ? parsed.data.img2.trim()
        : undefined;
      if (img || img2) {
        singleImageRestCache.set(cacheKey, { img, img2, cachedAt: Date.now() });
        const tenant = getTenantStore(slug);
        if (tenant.inventory[codeKey]) {
          tenant.inventory[codeKey] = {
            ...tenant.inventory[codeKey],
            ...(img ? { img } : {}),
            ...(img2 ? { img2 } : {}),
            _remoteImageHint: false,
          };
        }
        return { img, img2 };
      }
      singleImageRestCache.set(cacheKey, { img: '', img2: undefined, cachedAt: Date.now() });
      return { img: '', img2: undefined };
    } catch {
      // Try next candidate doc ID
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

function resolvePasswordWrite(
  incomingRaw: unknown,
  existingStored: unknown,
  fallbackDefault?: string
): string {
  const clean = String(incomingRaw ?? '').trim();
  if (!clean || clean === HASHED_PASSWORD_MASK || clean === '••••••••') {
    const existingClean = String(existingStored ?? '').trim();
    if (existingClean && existingClean !== HASHED_PASSWORD_MASK) {
      return isHashedPassword(existingClean) ? existingClean : hashPassword(existingClean);
    }
    return fallbackDefault ? hashPassword(fallbackDefault) : '';
  }
  return isHashedPassword(clean) ? clean : hashPassword(clean);
}

function redactUserForResponse(u: any): any {
  if (!u || typeof u !== 'object') return u;
  const copy = { ...u };
  if ('password' in copy) {
    copy.password = copy.password ? HASHED_PASSWORD_MASK : '';
  }
  return copy;
}

function redactSettingsForResponse(s: any): any {
  if (!s || typeof s !== 'object') return s;
  const copy = { ...s };
  if ('accessPassword' in copy) {
    copy.accessPassword = copy.accessPassword ? HASHED_PASSWORD_MASK : '';
  }
  return copy;
}

function redactCompanyForResponse(c: any): any {
  if (!c || typeof c !== 'object') return c;
  const copy = { ...c };
  delete copy._isDefaultFallback;
  if ('adminPassword' in copy) {
    copy.adminPassword = copy.adminPassword ? HASHED_PASSWORD_MASK : '';
  }
  return copy;
}

// Migrate any legacy plaintext passwords on disk to scrypt$ hashes on server boot
(function migrateSyncDbPasswordsAndEnsureDefaults() {
  let dirty = false;
  if (!syncDbMemory.companies || typeof syncDbMemory.companies !== 'object') {
    syncDbMemory.companies = {};
  }
  if (!syncDbMemory.tenants || typeof syncDbMemory.tenants !== 'object') {
    syncDbMemory.tenants = {};
  }

  for (const [slug, comp] of Object.entries(syncDbMemory.companies)) {
    if (!comp || typeof comp !== 'object') continue;
    if (comp.adminPassword && !isHashedPassword(comp.adminPassword) && comp.adminPassword !== HASHED_PASSWORD_MASK) {
      comp.adminPassword = hashPassword(comp.adminPassword);
      dirty = true;
    } else if (!comp.adminPassword) {
      comp.adminPassword = hashPassword(slug === 'gosen' ? 'GOSEN2026' : slug === 'tiendagyg' ? 'GYG2026' : 'ADMIN2026');
      comp._isDefaultFallback = true;
      dirty = true;
    }
  }

  for (const [, tenant] of Object.entries(syncDbMemory.tenants)) {
    if (!tenant || typeof tenant !== 'object') continue;
    if (
      tenant.settings?.accessPassword &&
      !isHashedPassword(tenant.settings.accessPassword) &&
      tenant.settings.accessPassword !== HASHED_PASSWORD_MASK
    ) {
      tenant.settings.accessPassword = hashPassword(tenant.settings.accessPassword);
      dirty = true;
    }
    if (tenant.users && typeof tenant.users === 'object') {
      for (const u of Object.values(tenant.users)) {
        if (u && u.password && !isHashedPassword(u.password) && u.password !== HASHED_PASSWORD_MASK) {
          u.password = hashPassword(u.password);
          dirty = true;
        }
      }
    }
  }

  if (!syncDbMemory.companies['gosen']) {
    syncDbMemory.companies['gosen'] = {
      id: 'gosen',
      name: 'Tienda Gosén',
      slug: 'gosen',
      status: 'active',
      adminPassword: hashPassword('GOSEN2026'),
      plan: 'vitalicia',
      isPrimary: true,
      _isDefaultFallback: true,
    };
    dirty = true;
  }

  if (dirty) {
    schedulePersistSyncDb();
  }
})();

// Firestore REST config & server-side hydration helper (for cold boots before client sync)
const FIREBASE_SERVER_CONFIG: { projectId?: string; firestoreDatabaseId?: string; apiKey?: string } = (() => {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    }
  } catch {}
  return {};
})();

function fromFirestoreRestValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return Array.isArray(val.arrayValue?.values)
      ? val.arrayValue.values.map(fromFirestoreRestValue)
      : [];
  }
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      if (!UNSAFE_OBJECT_KEYS.has(k)) {
        out[k] = fromFirestoreRestValue(v);
      }
    }
    return out;
  }
  return undefined;
}

function parseFirestoreRestDoc(
  docObj: any
): { id: string; data: Record<string, any>; updateTimeMs: number } | null {
  if (!docObj || typeof docObj !== 'object' || !docObj.name) return null;
  const id = String(docObj.name).split('/').pop() || '';
  const data: Record<string, any> = {};
  const fields = docObj.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    if (!UNSAFE_OBJECT_KEYS.has(k)) {
      data[k] = fromFirestoreRestValue(v);
    }
  }
  const parsedTime = docObj.updateTime ? Date.parse(String(docObj.updateTime)) : 0;
  const updateTimeMs = Number.isFinite(parsedTime) && parsedTime > 0 ? parsedTime : 0;
  return { id, data, updateTimeMs };
}

let lastFirestoreAuthHydrationAt = 0;
let firestoreAuthHydrationInFlight: Promise<void> | null = null;
async function hydrateAuthFromFirestoreRest(force = false): Promise<void> {
  const { projectId, firestoreDatabaseId, apiKey: fbKey } = FIREBASE_SERVER_CONFIG;
  if (!projectId || !firestoreDatabaseId) return;
  const now = Date.now();
  if (!force && now - lastFirestoreAuthHydrationAt < 30_000) return;
  if (firestoreAuthHydrationInFlight) {
    return firestoreAuthHydrationInFlight;
  }
  lastFirestoreAuthHydrationAt = now;

  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;
  const keyQs = fbKey ? `?key=${encodeURIComponent(fbKey)}` : '';

  const fetchCollection = async (colName: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      // Use Firestore REST :runQuery (returns 200 on Enterprise/Standard; collection GET list returns 403)
      const resp = await fetch(`${base}:runQuery${keyQs}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: colName }],
            limit: 1000,
          },
        }),
        signal: controller.signal,
      });
      if (!resp.ok) return [];
      const json: any = await resp.json();
      if (!Array.isArray(json)) return [];
      return json.filter((row: any) => row && row.document).map((row: any) => row.document);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };

  const fetchDocById = async (colName: string, docId: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const resp = await fetch(`${base}/${encodeURIComponent(colName)}/${encodeURIComponent(docId)}${keyQs}`, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!resp.ok) return null;
      const docJson: any = await resp.json();
      return docJson && docJson.name ? docJson : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  firestoreAuthHydrationInFlight = (async () => {
    try {
      const [compDocs, settingsDocs, userDocs] = await Promise.all([
        fetchCollection('companies'),
        fetchCollection('settings'),
        fetchCollection('users'),
      ]);

      let changed = false;
      const discoveredSlugs = new Set<string>([
        'gosen',
        'tiendagyg',
        ...Object.keys(syncDbMemory.companies),
        ...Object.keys(syncDbMemory.tenants),
      ]);

      for (const rawDoc of compDocs) {
        const parsed = parseFirestoreRestDoc(rawDoc);
        if (!parsed) continue;
        const slug = normalizeServerCompanySlug(parsed.data.slug || parsed.id);
        if (!isSafeRecordKey(slug)) continue;
        discoveredSlugs.add(slug);

        const existing = syncDbMemory.companies[slug];
        const fsPass = String(parsed.data.adminPassword || '').trim();
        const hasRealFsPass = Boolean(fsPass && fsPass !== HASHED_PASSWORD_MASK && fsPass !== '••••••••');
        const fsTs = Number(parsed.data.updatedAt || parsed.data.createdAt || 0);
        const exTs = Number(existing?.updatedAt || existing?.createdAt || 0);

        const shouldUpdateCompany =
          !existing ||
          !existing.adminPassword ||
          Boolean(existing._isDefaultFallback && hasRealFsPass) ||
          !isHashedPassword(existing.adminPassword) ||
          fsTs > exTs ||
          (hasRealFsPass && !isHashedPassword(fsPass) && exTs === 0 && !verifyPassword(fsPass, existing.adminPassword)) ||
          (hasRealFsPass && isHashedPassword(fsPass) && fsTs >= exTs && fsPass !== existing.adminPassword);

        if (shouldUpdateCompany) {
          const nextPassword =
            hasRealFsPass && !isHashedPassword(fsPass) && existing?.adminPassword && verifyPassword(fsPass, existing.adminPassword)
              ? existing.adminPassword
              : resolvePasswordWrite(
                  parsed.data.adminPassword,
                  existing?.adminPassword,
                  slug === 'gosen' ? 'GOSEN2026' : slug === 'tiendagyg' ? 'GYG2026' : 'ADMIN2026'
                );
          const mergedComp: Record<string, any> = {
            ...(existing || {}),
            ...parsed.data,
            id: slug,
            slug,
            adminPassword: nextPassword,
          };
          delete mergedComp._isDefaultFallback;
          syncDbMemory.companies[slug] = mergedComp;
          changed = true;
        } else if (parsed.data.status && existing.status !== parsed.data.status) {
          existing.status = parsed.data.status;
          if (parsed.data.moraReason !== undefined) existing.moraReason = parsed.data.moraReason;
          changed = true;
        }
      }

      // Direct fetch store_profile docs so sync_state_* docs in `settings` can never crowd them out
      const settingsById = new Map<string, any>();
      for (const rawDoc of settingsDocs) {
        const parsed = parseFirestoreRestDoc(rawDoc);
        if (parsed && parsed.id.startsWith('store_profile')) {
          settingsById.set(parsed.id, rawDoc);
        }
      }
      const directProfileIds = new Set<string>(['store_profile']);
      for (const s of discoveredSlugs) {
        directProfileIds.add(s === 'gosen' ? 'store_profile' : `store_profile_${s}`);
      }
      const missingDirectIds = Array.from(directProfileIds).filter((docId) => !settingsById.has(docId));
      if (missingDirectIds.length > 0) {
        const fetchedDirect = await Promise.all(missingDirectIds.map((docId) => fetchDocById('settings', docId)));
        for (const rawDoc of fetchedDirect) {
          const parsed = parseFirestoreRestDoc(rawDoc);
          if (parsed) {
            settingsById.set(parsed.id, rawDoc);
          }
        }
      }

      for (const rawDoc of settingsById.values()) {
        const parsed = parseFirestoreRestDoc(rawDoc);
        if (!parsed || !parsed.id.startsWith('store_profile')) continue;
        const slug = normalizeServerCompanySlug(
          parsed.data.companyId || parsed.id.replace(/^store_profile_?/, '') || 'gosen'
        );
        if (!isSafeRecordKey(slug)) continue;
        const tenant = getTenantStore(slug);
        const fsPass = String(parsed.data.accessPassword || '').trim();
        const hasRealFsPass = Boolean(fsPass && fsPass !== HASHED_PASSWORD_MASK && fsPass !== '••••••••');
        const fsTs = Number(parsed.data.updatedAt || 0);
        const exTs = Number(tenant.settings?.updatedAt || 0);

        const shouldUpdateSettings =
          !tenant.settings ||
          !tenant.settings.accessPassword ||
          fsTs > exTs ||
          (hasRealFsPass &&
            (!isHashedPassword(tenant.settings.accessPassword) ||
              (exTs === 0 && !isHashedPassword(fsPass) && !verifyPassword(fsPass, tenant.settings.accessPassword)) ||
              (isHashedPassword(fsPass) && fsTs >= exTs && fsPass !== tenant.settings.accessPassword)));

        if (shouldUpdateSettings) {
          const nextAccessPassword =
            hasRealFsPass &&
            !isHashedPassword(fsPass) &&
            tenant.settings?.accessPassword &&
            verifyPassword(fsPass, tenant.settings.accessPassword)
              ? tenant.settings.accessPassword
              : resolvePasswordWrite(parsed.data.accessPassword, tenant.settings?.accessPassword);
          tenant.settings = {
            ...(tenant.settings || {}),
            ...parsed.data,
            companyId: slug,
            accessPassword: nextAccessPassword,
          };
          changed = true;
        }
      }

      const fsUserIdsBySlug = new Map<string, Set<string>>();
      for (const rawDoc of userDocs) {
        const parsed = parseFirestoreRestDoc(rawDoc);
        if (!parsed) continue;
        const slug = normalizeServerCompanySlug(
          parsed.data.companyId || (parsed.id.includes('__') ? parsed.id.split('__')[0] : 'gosen')
        );
        if (!isSafeRecordKey(slug) || !isSafeRecordKey(parsed.id)) continue;
        if (!fsUserIdsBySlug.has(slug)) {
          fsUserIdsBySlug.set(slug, new Set<string>());
        }
        fsUserIdsBySlug.get(slug)!.add(parsed.id);

        const tenant = getTenantStore(slug);
        const existing = tenant.users[parsed.id];
        const fsPass = String(parsed.data.password || '').trim();
        const hasRealFsPass = Boolean(fsPass && fsPass !== HASHED_PASSWORD_MASK && fsPass !== '••••••••');
        const fsTs = Number(parsed.data.updatedAt || parsed.data.createdAt || 0);
        const exTs = Number(existing?.updatedAt || existing?.createdAt || 0);

        if (!existing) {
          tenant.users[parsed.id] = {
            ...parsed.data,
            id: parsed.id,
            companyId: slug,
            password: resolvePasswordWrite(parsed.data.password, undefined),
          };
          changed = true;
        } else {
          const fsMatchesExisting =
            hasRealFsPass &&
            (!isHashedPassword(fsPass)
              ? verifyPassword(fsPass, existing.password)
              : fsPass === existing.password);
          const shouldUpdateUser =
            fsTs > exTs ||
            (hasRealFsPass && (!existing.password || (fsTs >= exTs && !fsMatchesExisting)));

          if (shouldUpdateUser) {
            const nextPass = fsMatchesExisting
              ? existing.password
              : resolvePasswordWrite(hasRealFsPass ? fsPass : undefined, existing.password);
            tenant.users[parsed.id] = {
              ...existing,
              ...parsed.data,
              id: parsed.id,
              companyId: slug,
              password: nextPass,
            };
            changed = true;
          }
        }
      }

      // Prune stale deleted Firestore user accounts from server cache when live Firestore list is available
      if (userDocs.length > 0) {
        for (const [slug, fsIds] of fsUserIdsBySlug.entries()) {
          const tenant = syncDbMemory.tenants[slug];
          if (!tenant || !tenant.users) continue;
          for (const existingId of Object.keys(tenant.users)) {
            if (existingId.includes('__usr_') && !fsIds.has(existingId)) {
              delete tenant.users[existingId];
              changed = true;
            }
          }
        }
      }

      if (changed) {
        schedulePersistSyncDb();
      }
    } catch {}
  })().finally(() => {
    firestoreAuthHydrationInFlight = null;
  });

  return firestoreAuthHydrationInFlight;
}

// ============================================================================
// FULL TENANT DATA HYDRATION FROM FIRESTORE REST (Eliminates Partial Hub Snapshots)
// Ensures Comercial GYG & all tenants ALWAYS have complete inventory, sales,
// POS finance/expenses, purchases, suppliers, warehouses & audit_history on server.
// ============================================================================
const hydratedTenantTimestamps = new Map<string, number>();
const tenantHydrationInFlight = new Map<string, Promise<void>>();

function serverDocBelongsToTenant(
  docCompanyId: string | undefined,
  docId: string,
  targetSlug: string
): boolean {
  const normTarget = normalizeServerCompanySlug(targetSlug);
  const isTargetGyG = isServerGyGAlias(normTarget);

  if (docCompanyId && String(docCompanyId).trim()) {
    const normDoc = normalizeServerCompanySlug(String(docCompanyId));
    if (normDoc === normTarget) return true;
    if (isTargetGyG && isServerGyGAlias(String(docCompanyId))) return true;
    return false;
  }

  // Fallback for legacy documents missing the companyId field (prefix-only doc IDs)
  if (docId && docId.includes('__')) {
    const prefix = docId.split('__')[0];
    if (isTargetGyG && isServerGyGAlias(prefix)) return true;
    return normalizeServerCompanySlug(prefix) === normTarget;
  }

  return normTarget === 'gosen';
}

function mergeServerPosFinancePair(slug: string, prev: any, incoming: any): any {
  if (!prev) return { ...incoming, companyId: slug };
  if (!incoming) return { ...prev, companyId: slug };

  const incTs = Number(incoming.updatedAt || 0);
  const prevTs = Number(prev.updatedAt || 0);
  const isIncomingNewer = incTs > prevTs;
  const primary = isIncomingNewer ? incoming : prev;
  const secondary = isIncomingNewer ? prev : incoming;

  const mergedControls: Record<string, any> = {};
  const prevControls = prev.creditAccountControls || {};
  const incControls = incoming.creditAccountControls || {};
  const allCtrlKeys = new Set([...Object.keys(prevControls), ...Object.keys(incControls)]);
  for (const key of allCtrlKeys) {
    const pCtrl = prevControls[key];
    const iCtrl = incControls[key];
    if (pCtrl && !iCtrl) {
      mergedControls[key] = pCtrl;
    } else if (iCtrl && !pCtrl) {
      mergedControls[key] = iCtrl;
    } else if (pCtrl && iCtrl) {
      const pCtrlTs = Number(pCtrl.updatedAt || 0);
      const iCtrlTs = Number(iCtrl.updatedAt || 0);
      if (iCtrlTs > pCtrlTs) {
        mergedControls[key] = { ...pCtrl, ...iCtrl };
      } else if (pCtrlTs > iCtrlTs) {
        mergedControls[key] = { ...iCtrl, ...pCtrl };
      } else {
        mergedControls[key] = isIncomingNewer ? { ...pCtrl, ...iCtrl } : { ...iCtrl, ...pCtrl };
      }
    }
  }

  const alertMap = new Map<string, any>();
  for (const a of [...(secondary.routeCollectorAlerts || []), ...(primary.routeCollectorAlerts || [])]) {
    if (a && a.id) {
      const existing = alertMap.get(a.id);
      if (!existing || a.status === 'reviewed') alertMap.set(a.id, a);
    }
  }

  const shiftMap = new Map<string, any>();
  for (const s of [...(secondary.shifts || []), ...(primary.shifts || [])]) {
    if (s && s.id) {
      const existing = shiftMap.get(s.id);
      if (
        !existing ||
        s.status === 'closed' ||
        (s.cashMovements?.length || 0) > (existing.cashMovements?.length || 0)
      ) {
        shiftMap.set(s.id, s);
      }
    }
  }

  const expMap = new Map<string, any>();
  for (const e of [...(secondary.expenses || []), ...(primary.expenses || [])]) {
    if (e && e.id) expMap.set(e.id, e);
  }

  const quotationMap = new Map<string, any>();
  for (const q of [...(secondary.quotations || []), ...(primary.quotations || [])]) {
    if (!q || !q.id) continue;
    const existing = quotationMap.get(q.id);
    if (!existing) {
      quotationMap.set(q.id, q);
    } else {
      const exTs = Number(existing.updatedAt || existing.createdAt || 0);
      const qTs = Number(q.updatedAt || q.createdAt || 0);
      if (qTs > exTs || (q.status === 'converted' && existing.status !== 'converted')) {
        quotationMap.set(q.id, q);
      }
    }
  }

  const collectorSet = new Set<string>(
    (primary.routeCollectorConfig?.enabledCollectorUsernames ||
      secondary.routeCollectorConfig?.enabledCollectorUsernames ||
      [])
      .map((u: any) => String(u || '').trim().toLowerCase().replace(/^@+/, ''))
      .filter(Boolean)
  );
  for (const ctrl of Object.values(mergedControls)) {
    if (ctrl?.assignedCollectorUsername) {
      collectorSet.add(String(ctrl.assignedCollectorUsername).trim().toLowerCase().replace(/^@+/, ''));
    }
  }

  return {
    ...secondary,
    ...primary,
    companyId: slug,
    shifts: Array.from(shiftMap.values()).sort((a, b) => (Number(b.openedAt) || 0) - (Number(a.openedAt) || 0)),
    expenses: Array.from(expMap.values()).sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)),
    quotations: Array.from(quotationMap.values()).sort(
      (a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)
    ),
    creditAccountControls: mergedControls,
    routeCollectorAlerts: Array.from(alertMap.values())
      .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))
      .slice(0, 300),
    routeCollectorConfig: {
      ...(secondary.routeCollectorConfig || {}),
      ...(primary.routeCollectorConfig || {}),
      enabledCollectorUsernames: Array.from(collectorSet),
    },
    updatedAt: Math.max(incTs, prevTs, 1),
  };
}

async function hydrateTenantDataFromFirestoreRest(
  targetSlug: string,
  force = false
): Promise<void> {
  const { projectId, firestoreDatabaseId, apiKey: fbKey } = FIREBASE_SERVER_CONFIG;
  if (!projectId || !firestoreDatabaseId) return;

  const slug = normalizeServerCompanySlug(targetSlug);
  const now = Date.now();
  const lastAt = hydratedTenantTimestamps.get(slug) || 0;
  // Re-hydrate from Firestore REST every 45s so sales created on mobile/other instances appear promptly on PC
  if (!force && lastAt > 0 && now - lastAt < 45_000) return;

  const existingPromise = tenantHydrationInFlight.get(slug);
  if (existingPromise) return existingPromise;

  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;
  const keyQs = fbKey ? `?key=${encodeURIComponent(fbKey)}` : '';

  const GYG_COMPANY_ID_VARIANTS = [
    'tiendagyg',
    'comercial-gyg',
    'comercialgyg',
    'comercial_gyg',
    'gyg',
    'GYG',
    'tienda-gyg',
    'tienda_gyg',
    'comercial gyg',
    'Comercial GYG',
    'Comercial GyG',
    'COMERCIAL GYG',
    'Comercial-GYG',
    'comercial-GYG',
    'COMERCIAL-GYG',
    'Tienda GYG',
    'Tienda GyG',
    'TIENDA GYG',
    'TIENDAGYG',
    'comercialgyghn',
  ];

  const INVENTORY_META_PROJECTION_FIELDS = [
    'companyId',
    'code',
    'name',
    'category',
    'supplier',
    'size',
    'color',
    'colors',
    'colorStocks',
    'warehouseStocks',
    'cost',
    'price',
    'creditPrice',
    'discount',
    'discountType',
    'discountValue',
    'stock',
    'updatedAt',
  ].map((fieldPath) => ({ fieldPath }));

  const fetchTenantCollectionDocs = async (
    colName: string,
    maxDocs = 4000
  ): Promise<{ ok: boolean; docs: any[]; projectedOnly?: boolean }> => {
    const buildStructuredQuery = (projectedOnly: boolean): Record<string, any> => {
      const sq: Record<string, any> = {
        from: [{ collectionId: colName }],
        limit: maxDocs,
      };
      if (projectedOnly && colName === 'inventory') {
        sq.select = { fields: INVENTORY_META_PROJECTION_FIELDS };
      }
      if (isServerGyGAlias(slug)) {
        sq.where = {
          fieldFilter: {
            field: { fieldPath: 'companyId' },
            op: 'IN',
            value: {
              arrayValue: {
                values: GYG_COMPANY_ID_VARIANTS.map((v) => ({ stringValue: v })),
              },
            },
          },
        };
      } else if (slug !== 'gosen') {
        const variants = Array.from(new Set([slug, targetSlug].filter(Boolean)));
        sq.where = {
          fieldFilter: {
            field: { fieldPath: 'companyId' },
            op: 'IN',
            value: {
              arrayValue: {
                values: variants.map((v) => ({ stringValue: v })),
              },
            },
          },
        };
      }
      return sq;
    };

    const runQueryOnce = async (projectedOnly: boolean, timeoutMs: number) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const resp = await fetch(`${base}:runQuery${keyQs}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ structuredQuery: buildStructuredQuery(projectedOnly) }),
          signal: controller.signal,
        });
        if (!resp.ok) return { ok: false, docs: [] as any[], projectedOnly };
        const json: any = await resp.json();
        if (!Array.isArray(json)) return { ok: false, docs: [] as any[], projectedOnly };
        const docs = json.filter((row: any) => row && row.document).map((row: any) => row.document);
        return { ok: true, docs, projectedOnly };
      } catch {
        return { ok: false, docs: [] as any[], projectedOnly };
      } finally {
        clearTimeout(timer);
      }
    };

    // Allow generous timeout for image-heavy inventories (e.g. 100MB+ inline base64)
    const fullTimeoutMs = colName === 'inventory' ? 28000 : 12000;
    const primaryRes = await runQueryOnce(false, fullTimeoutMs);
    if (primaryRes.ok) return primaryRes;

    // Fallback for huge inventories if full query times out: pull lightweight metadata immediately
    // while /api/public/catalog/image streams each photo directly from Firestore on demand
    if (colName === 'inventory') {
      return await runQueryOnce(true, 10000);
    }
    return primaryRes;
  };

  const fetchDocById = async (colName: string, docId: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(
        `${base}/${encodeURIComponent(colName)}/${encodeURIComponent(docId)}${keyQs}`,
        { method: 'GET', signal: controller.signal }
      );
      if (!resp.ok) return null;
      const docJson: any = await resp.json();
      return docJson && docJson.name ? docJson : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const task = (async () => {
    try {
      const isGyG = isServerGyGAlias(slug);
      const posFinanceDocIds = isGyG
        ? [
            'pos_finance_tiendagyg',
            'pos_finance_comercial-gyg',
            'pos_finance_comercialgyg',
            'pos_finance_comercial_gyg',
            'pos_finance_gyg',
          ]
        : [slug === 'gosen' ? 'pos_finance_gosen' : `pos_finance_${slug}`];

      const warehouseDocIds = isGyG
        ? ['warehouses_tiendagyg', 'warehouses_comercial-gyg', 'warehouses_comercialgyg']
        : [slug === 'gosen' ? 'warehouses_gosen' : `warehouses_${slug}`];

      const restaurantDocIds = isGyG
        ? ['restaurant_tiendagyg', 'restaurant_comercial-gyg']
        : [slug === 'gosen' ? 'restaurant_gosen' : `restaurant_${slug}`];

      const rechargesDocIds = isGyG
        ? ['recharges_tiendagyg', 'recharges_comercial-gyg']
        : [slug === 'gosen' ? 'recharges_gosen' : `recharges_${slug}`];

      const [
        invQuery,
        salesQuery,
        purchaseQuery,
        supplierQuery,
        auditQuery,
        posDocs,
        whDocs,
        restDocs,
        rechargesDocs,
      ] = await Promise.all([
        fetchTenantCollectionDocs('inventory', slug === 'gosen' ? 6000 : 4000),
        fetchTenantCollectionDocs('sales', 3000),
        fetchTenantCollectionDocs('purchases', 2000),
        fetchTenantCollectionDocs('suppliers', 1000),
        fetchTenantCollectionDocs('audit_history', 1000),
        Promise.all(posFinanceDocIds.map((id) => fetchDocById('settings', id))),
        Promise.all(warehouseDocIds.map((id) => fetchDocById('settings', id))),
        Promise.all(restaurantDocIds.map((id) => fetchDocById('settings', id))),
        Promise.all(rechargesDocIds.map((id) => fetchDocById('settings', id))),
      ]);

      const invDocs = invQuery.docs;
      const salesDocs = salesQuery.docs;
      const purchaseDocs = purchaseQuery.docs;
      const supplierDocs = supplierQuery.docs;
      const auditDocs = auditQuery.docs;

      const tenant = getTenantStore(slug);
      let changed = false;
      const changedScopes = new Set<string>();
      const reconcileNow = Date.now();
      const IN_FLIGHT_WRITE_GRACE_MS = 60_000;

      const explicitDeletedInv = new Set(
        (tenant.explicitDeletedCodes || []).map((c) => String(c || '').trim().toLowerCase())
      );
      const deletedSaleSet = new Set(
        (tenant.deletedSaleIds || []).map((id) => String(id || '').trim())
      );
      const deletedPurchaseSet = new Set(
        (tenant.deletedPurchaseIds || []).map((id) => String(id || '').trim())
      );
      const deletedSupplierSet = new Set(
        (tenant.deletedSupplierIds || []).map((id) => String(id || '').trim())
      );

      // 1. Reconcile Inventory with Firestore (using authoritative Firestore updateTimeMs + pruning deleted zombies)
      const fsInvCodeKeys = new Set<string>();
      for (const rawDoc of invDocs) {
        const parsed = parseFirestoreRestDoc(rawDoc);
        if (!parsed) continue;
        if (!serverDocBelongsToTenant(parsed.data.companyId, parsed.id, slug)) continue;
        const code = String(
          parsed.data.code ||
            (parsed.id.includes('__') ? parsed.id.split('__').slice(1).join('__') : parsed.id)
        ).trim();
        const name = String(parsed.data.name || '').trim();
        if (!code || !name) continue;
        const codeKey = code.toLowerCase();
        if (!isSafeRecordKey(codeKey)) continue;
        fsInvCodeKeys.add(codeKey);
        if (explicitDeletedInv.has(codeKey)) continue;

        const fsEffectiveTs = Math.max(Number(parsed.data.updatedAt) || 0, parsed.updateTimeMs || 0);
        const fsItem = {
          ...parsed.data,
          id: parsed.id,
          companyId: slug,
          code,
          name,
          category: String(parsed.data.category || 'Otros').trim(),
          supplier: String(parsed.data.supplier || '').trim(),
          size: String(parsed.data.size || '').trim(),
          cost: Number(parsed.data.cost) || 0,
          price: Number(parsed.data.price) || 0,
          stock: Number(parsed.data.stock) || 0,
          img: parsed.data.img || '',
          img2: parsed.data.img2 || undefined,
          ...(invQuery.projectedOnly ? { _remoteImageHint: true } : { _remoteImageHint: false }),
          updatedAt: fsEffectiveTs,
        };
        const prev = tenant.inventory[codeKey];
        if (!prev) {
          tenant.inventory[codeKey] = fsItem;
          changed = true;
          changedScopes.add('inventory');
        } else {
          const prevTs = Number(prev.updatedAt || 0);
          if (fsEffectiveTs > prevTs || prevTs === 0) {
            const nextItem = {
              ...prev,
              ...fsItem,
              img: fsItem.img || prev.img || '',
              img2: fsItem.img2 || prev.img2 || undefined,
              _remoteImageHint: Boolean(invQuery.projectedOnly && !prev.img && !fsItem.img),
              updatedAt: Math.max(fsEffectiveTs, prevTs),
            };
            if (
              Number(nextItem.stock) !== Number(prev.stock) ||
              Number(nextItem.cost) !== Number(prev.cost) ||
              Number(nextItem.price) !== Number(prev.price) ||
              nextItem.name !== prev.name ||
              nextItem.category !== prev.category ||
              nextItem.img !== prev.img ||
              nextItem.img2 !== prev.img2 ||
              Number(nextItem.updatedAt) !== Number(prev.updatedAt)
            ) {
              tenant.inventory[codeKey] = nextItem;
              changed = true;
              changedScopes.add('inventory');
            }
          } else if ((!prev.img && fsItem.img) || (!prev.img2 && fsItem.img2)) {
            tenant.inventory[codeKey] = {
              ...prev,
              img: prev.img || fsItem.img || '',
              img2: prev.img2 || fsItem.img2 || undefined,
              _remoteImageHint: false,
            };
            changed = true;
            changedScopes.add('inventory');
          }
        }
      }

      // Prune stale zombie inventory records that no longer exist in live Firestore
      if (invQuery.ok && fsInvCodeKeys.size > 0) {
        for (const [codeKey, prev] of Object.entries(tenant.inventory)) {
          if (fsInvCodeKeys.has(codeKey)) continue;
          const prevTs = Number(prev?.updatedAt || 0);
          // Only keep if created/modified within the last 60s (in-flight write not yet flushed to Firestore)
          if (prevTs > 0 && reconcileNow - prevTs < IN_FLIGHT_WRITE_GRACE_MS) {
            continue;
          }
          delete tenant.inventory[codeKey];
          if (!explicitDeletedInv.has(codeKey)) {
            explicitDeletedInv.add(codeKey);
            tenant.explicitDeletedCodes.push(codeKey);
          }
          changed = true;
          changedScopes.add('inventory');
        }
      }

      // 2. Reconcile Sales (using updateTimeMs + preserving richer creditPayments + pruning deleted zombies)
      const fsSaleIds = new Set<string>();
      for (const rawDoc of salesDocs) {
        const parsed = parseFirestoreRestDoc(rawDoc);
        if (!parsed || !isSafeRecordKey(parsed.id)) continue;
        if (!serverDocBelongsToTenant(parsed.data.companyId, parsed.id, slug)) continue;
        fsSaleIds.add(parsed.id);
        if (deletedSaleSet.has(parsed.id)) continue;

        const fsEffectiveTs = Math.max(
          Number(parsed.data.updatedAt || 0),
          parsed.updateTimeMs || 0,
          Number(parsed.data.timestamp || 0)
        );
        const fsSale = {
          ...parsed.data,
          id: parsed.id,
          companyId: slug,
          timestamp: Number(parsed.data.timestamp) || Date.now(),
          updatedAt: fsEffectiveTs,
        };
        const prev = tenant.sales[parsed.id];
        if (!prev) {
          tenant.sales[parsed.id] = fsSale;
          changed = true;
          changedScopes.add('sales');
        } else {
          const prevUpd = Number(prev.updatedAt || prev.timestamp || 0);
          const fsPayLen = Array.isArray(fsSale.creditPayments) ? fsSale.creditPayments.length : 0;
          const prevPayLen = Array.isArray(prev.creditPayments) ? prev.creditPayments.length : 0;
          if (fsEffectiveTs > prevUpd || (fsEffectiveTs === prevUpd && fsPayLen > prevPayLen)) {
            tenant.sales[parsed.id] = {
              ...prev,
              ...fsSale,
              creditContract: fsSale.creditContract || prev.creditContract,
            };
            changed = true;
            changedScopes.add('sales');
          }
        }
      }

      const SALES_IN_FLIGHT_WRITE_GRACE_MS = 10 * 60 * 1000;
      if (salesQuery.ok && fsSaleIds.size > 0) {
        for (const [saleId, prev] of Object.entries(tenant.sales)) {
          if (fsSaleIds.has(saleId)) continue;
          const prevTs = Number(prev?.updatedAt || prev?.timestamp || 0);
          if (prevTs > 0 && reconcileNow - prevTs < SALES_IN_FLIGHT_WRITE_GRACE_MS) continue;
          delete tenant.sales[saleId];
          if (!deletedSaleSet.has(saleId)) {
            deletedSaleSet.add(saleId);
            tenant.deletedSaleIds.push(saleId);
          }
          changed = true;
          changedScopes.add('sales');
        }
      }

      // 3. Reconcile Purchases
      const fsPurchaseIds = new Set<string>();
      for (const rawDoc of purchaseDocs) {
        const parsed = parseFirestoreRestDoc(rawDoc);
        if (!parsed || !isSafeRecordKey(parsed.id)) continue;
        if (!serverDocBelongsToTenant(parsed.data.companyId, parsed.id, slug)) continue;
        fsPurchaseIds.add(parsed.id);
        if (deletedPurchaseSet.has(parsed.id)) continue;

        const fsEffectiveTs = Math.max(
          Number(parsed.data.updatedAt || 0),
          parsed.updateTimeMs || 0,
          Number(parsed.data.timestamp || 0)
        );
        const fsPurchase = {
          ...parsed.data,
          id: parsed.id,
          companyId: slug,
          timestamp: Number(parsed.data.timestamp) || Date.now(),
          updatedAt: fsEffectiveTs,
        };
        const prev = tenant.purchases[parsed.id];
        if (!prev || fsEffectiveTs > Number(prev.updatedAt || prev.timestamp || 0)) {
          tenant.purchases[parsed.id] = { ...(prev || {}), ...fsPurchase };
          changed = true;
          changedScopes.add('purchases');
        }
      }

      if (purchaseQuery.ok && fsPurchaseIds.size > 0) {
        for (const [pid, prev] of Object.entries(tenant.purchases)) {
          if (fsPurchaseIds.has(pid)) continue;
          const prevTs = Number(prev?.updatedAt || prev?.timestamp || 0);
          if (prevTs > 0 && reconcileNow - prevTs < IN_FLIGHT_WRITE_GRACE_MS) continue;
          delete tenant.purchases[pid];
          if (!deletedPurchaseSet.has(pid)) {
            deletedPurchaseSet.add(pid);
            tenant.deletedPurchaseIds.push(pid);
          }
          changed = true;
          changedScopes.add('purchases');
        }
      }

      // 4. Reconcile Suppliers
      const fsSupplierIds = new Set<string>();
      for (const rawDoc of supplierDocs) {
        const parsed = parseFirestoreRestDoc(rawDoc);
        if (!parsed || !isSafeRecordKey(parsed.id)) continue;
        if (!serverDocBelongsToTenant(parsed.data.companyId, parsed.id, slug)) continue;
        fsSupplierIds.add(parsed.id);
        if (deletedSupplierSet.has(parsed.id)) continue;

        const fsEffectiveTs = Math.max(Number(parsed.data.updatedAt || 0), parsed.updateTimeMs || 0);
        const fsSup = {
          ...parsed.data,
          id: parsed.id,
          companyId: slug,
          updatedAt: fsEffectiveTs,
        };
        const prev = tenant.suppliers[parsed.id];
        if (!prev || fsEffectiveTs > Number(prev.updatedAt || 0)) {
          tenant.suppliers[parsed.id] = { ...(prev || {}), ...fsSup };
          changed = true;
          changedScopes.add('suppliers');
        }
      }

      if (supplierQuery.ok && fsSupplierIds.size > 0) {
        for (const [sid, prev] of Object.entries(tenant.suppliers)) {
          if (fsSupplierIds.has(sid)) continue;
          const prevTs = Number(prev?.updatedAt || 0);
          if (prevTs > 0 && reconcileNow - prevTs < IN_FLIGHT_WRITE_GRACE_MS) continue;
          delete tenant.suppliers[sid];
          if (!deletedSupplierSet.has(sid)) {
            deletedSupplierSet.add(sid);
            tenant.deletedSupplierIds.push(sid);
          }
          changed = true;
          changedScopes.add('suppliers');
        }
      }

      // 5. Hydrate Audit History (for Panel de Control -> Auditorías Recientes)
      if (!tenant.auditHistory) tenant.auditHistory = {};
      for (const rawDoc of auditDocs) {
        const parsed = parseFirestoreRestDoc(rawDoc);
        if (!parsed || !isSafeRecordKey(parsed.id)) continue;
        if (!serverDocBelongsToTenant(parsed.data.companyId, parsed.id, slug)) continue;

        const fsAudit = {
          ...parsed.data,
          id: parsed.id,
          companyId: slug,
          timestamp: Number(parsed.data.timestamp) || Date.now(),
          match: Number(parsed.data.match) || 0,
          missing: Number(parsed.data.missing) || 0,
          extra: Number(parsed.data.extra) || 0,
          netImpact: Number(parsed.data.netImpact) || 0,
          totalItems: Number(parsed.data.totalItems) || 0,
        };
        if (!tenant.auditHistory[parsed.id]) {
          tenant.auditHistory[parsed.id] = fsAudit;
          changed = true;
          changedScopes.add('auditHistory');
        }
      }

      // 6. Hydrate & Consolidate POS Finance / Expenses across ALL Comercial GYG alias docs
      for (const rawPos of posDocs) {
        if (!rawPos) continue;
        const parsed = parseFirestoreRestDoc(rawPos);
        if (!parsed) continue;
        const mergedPos = mergeServerPosFinancePair(slug, tenant.posFinance, {
          ...parsed.data,
          companyId: slug,
          updatedAt: Math.max(Number(parsed.data.updatedAt) || 0, parsed.updateTimeMs || 0),
        });
        if (JSON.stringify(mergedPos) !== JSON.stringify(tenant.posFinance)) {
          tenant.posFinance = mergedPos;
          changed = true;
          changedScopes.add('posFinance');
        }
      }

      // 7. Hydrate Warehouses & Restaurant
      for (const rawWh of whDocs) {
        if (!rawWh) continue;
        const parsed = parseFirestoreRestDoc(rawWh);
        if (!parsed) continue;
        const fsTs = Math.max(Number(parsed.data.updatedAt || 0), parsed.updateTimeMs || 0);
        const prevTs = Number(tenant.warehouses?.updatedAt || 0);
        if (!tenant.warehouses || fsTs > prevTs) {
          tenant.warehouses = { ...parsed.data, companyId: slug, updatedAt: fsTs };
          changed = true;
          changedScopes.add('warehouses');
        }
      }

      for (const rawRest of restDocs) {
        if (!rawRest) continue;
        const parsed = parseFirestoreRestDoc(rawRest);
        if (!parsed) continue;
        const fsTs = Math.max(Number(parsed.data.updatedAt || 0), parsed.updateTimeMs || 0);
        const prevTs = Number(tenant.restaurant?.updatedAt || 0);
        if (!tenant.restaurant || fsTs > prevTs) {
          tenant.restaurant = { ...parsed.data, companyId: slug, updatedAt: fsTs };
          changed = true;
          changedScopes.add('restaurant');
        }
      }

      for (const rawRech of rechargesDocs) {
        if (!rawRech) continue;
        const parsed = parseFirestoreRestDoc(rawRech);
        if (!parsed) continue;
        const fsTs = Math.max(Number(parsed.data.updatedAt || 0), parsed.updateTimeMs || 0);
        const prevTs = Number(tenant.recharges?.updatedAt || 0);
        if (!tenant.recharges || fsTs > prevTs) {
          tenant.recharges = { ...parsed.data, companyId: slug, updatedAt: fsTs };
          changed = true;
          changedScopes.add('recharges');
        }
      }

      cleanAndDeduplicateTenantInventory(tenant);
      if (invQuery.ok || salesQuery.ok) {
        hydratedTenantTimestamps.set(slug, Date.now());
      }

      if (changed) {
        tenant.updatedAt = Math.max((tenant.updatedAt || 0) + 1, Date.now());
        syncDbMemory.updatedAt = tenant.updatedAt;
        schedulePersistSyncDb();
        if (changedScopes.size > 0) {
          broadcastTenantSyncEvent(slug, Array.from(changedScopes), tenant.updatedAt);
        }
      }
    } catch (err) {
      console.warn(`Tenant Firestore REST hydration warning (${slug}):`, err);
    }
  })().finally(() => {
    tenantHydrationInFlight.delete(slug);
  });

  tenantHydrationInFlight.set(slug, task);
  return task;
}

// Track failed logins per IP for brute-force protection
const loginFailTracker = new Map<string, { count: number; firstFailAt: number; lockedUntil: number }>();

function registerServerLoginFailure(ip: string, context: { companyId?: string; username?: string; detail: string }) {
  const now = Date.now();
  let rec = loginFailTracker.get(ip);
  if (!rec || now - rec.firstFailAt > 5 * 60_000) {
    rec = { count: 1, firstFailAt: now, lockedUntil: 0 };
  } else {
    rec.count += 1;
  }
  if (rec.count >= 5) {
    rec.lockedUntil = now + 30_000;
    recordSecurityEvent({
      type: 'login_lockout',
      severity: 'critical',
      ip,
      companyId: context.companyId,
      username: context.username,
      path: '/api/auth/login',
      detail: `${context.detail} (Bloqueo 30s tras ${rec.count} intentos fallidos)`,
    });
  } else {
    recordSecurityEvent({
      type: 'failed_login',
      severity: rec.count >= 3 ? 'high' : 'medium',
      ip,
      companyId: context.companyId,
      username: context.username,
      path: '/api/auth/login',
      detail: `${context.detail} (intento ${rec.count}/5)`,
    });
  }
  loginFailTracker.set(ip, rec);
  return rec;
}

// ============================================================================
// AUTHENTICATION ENDPOINTS (/api/auth/*)
// ============================================================================

app.get('/api/auth/session', (req, res) => {
  const session = getAuthenticatedSession(req);
  if (!session) {
    return res.json({ ok: true, authenticated: false, session: null });
  }
  // Sliding 365-day renewal so active devices never expire
  const refreshedToken = setSessionCookie(res, req, session, true);
  return res.json({
    ok: true,
    authenticated: true,
    authToken: refreshedToken,
    session: {
      userId: session.uid,
      companyId: session.cid,
      isSuperAdmin: session.sa,
      role: session.role,
      username: session.uname,
      userName: session.displayName,
    },
  });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(res, req);
  return res.json({ ok: true });
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const ip = getClientIp(req);
    const lockRec = loginFailTracker.get(ip);
    if (lockRec && Date.now() < lockRec.lockedUntil) {
      const waitSec = Math.ceil((lockRec.lockedUntil - Date.now()) / 1000);
      return res.status(429).json({
        ok: false,
        lockedSeconds: waitSec,
        error: `Demasiados intentos fallidos. Espera ${waitSec} segundos para volver a intentar.`,
      });
    }

    const { mode = 'store_pass', password, username, companyId, remember = true } = req.body || {};
    const cleanPass = String(password || '')
      .replace(/[\u200B-\u200D\uFEFF\u00A0\u202F]/g, '')
      .normalize('NFC')
      .trim();
    const cleanUser = String(username || '')
      .replace(/[\u200B-\u200D\uFEFF\u00A0\u202F]/g, '')
      .normalize('NFC')
      .trim()
      .toLowerCase()
      .replace(/^@+/, '')
      .replace(/\s+/g, ' ');
    const hasPreferred = Boolean(companyId && String(companyId).trim());
    const preferredSlug = hasPreferred ? normalizeServerCompanySlug(String(companyId)) : '';
    const ua = String(req.headers['user-agent'] || '').slice(0, 80);
    console.info(`[AUTH][login_attempt] ip=${ip} mode=${mode} pref=${preferredSlug || '-'} user=${cleanUser || '-'} ua="${ua}"`);

    if (!cleanPass || cleanPass.length > 150) {
      return res.status(400).json({ ok: false, error: 'Ingresa tu contraseña de acceso.' });
    }

    // 1. Check SaaS Master Key (on saas_owner mode or direct master key entry)
    if (mode === 'saas_owner' || verifySaasMasterKey(cleanPass)) {
      if (!verifySaasMasterKey(cleanPass)) {
        const fail = registerServerLoginFailure(ip, {
          companyId: 'saas',
          username: 'saas_admin',
          detail: 'Intento fallido en login Panel Central SaaS',
        });
        return res.status(fail.lockedUntil > Date.now() ? 429 : 401).json({
          ok: false,
          lockedSeconds: fail.lockedUntil > Date.now() ? 30 : 0,
          error: 'Clave de acceso incorrecta.',
        });
      }

      loginFailTracker.delete(ip);
      const saasPayload: SessionPayload = {
        uid: 'saas_super_admin',
        cid: 'gosen',
        sa: true,
        role: 'admin',
        uname: 'saas_admin',
        displayName: 'Administrador SaaS',
        exp: Date.now() + PERSISTENT_SESSION_TTL_MS,
      };
      const authToken = setSessionCookie(res, req, saasPayload, true);
      recordSecurityEvent({
        type: 'login_success',
        severity: 'low',
        ip,
        companyId: 'gosen',
        username: 'saas_admin',
        path: '/api/auth/login',
        detail: 'Inicio de sesión en Consola Central SaaS',
      });
      return res.json({
        ok: true,
        authToken,
        session: {
          userId: 'saas_super_admin',
          companyId: 'gosen',
          companyName: 'Panel Central SaaS',
          isSuperAdmin: true,
          isStandaloneSaaS: true,
          userName: 'Administrador SaaS',
          username: 'saas_admin',
          role: 'admin',
          allowedTabs: [
            'companies',
            'dashboard',
            'inventory',
            'warehouses',
            'sales',
            'purchases',
            'audit',
            'price-checker',
            'suppliers',
            'settings',
            'catalog',
            'users',
            'activity',
          ],
        },
      });
    }

    // Helper functions for tenant & collaborator resolution
    const verifyAgainstCompany = (slug: string, allowAutoFallback = true): { ok: boolean; comp: any; tenant: ServerTenantStore } => {
      const comp = syncDbMemory.companies[slug];
      const tenant = getTenantStore(slug);
      const compPass = comp?.adminPassword;
      const settingsPass = tenant.settings?.accessPassword;
      if (compPass && verifyPassword(cleanPass, compPass, { allowUpperFallback: true })) {
        if (!isHashedPassword(compPass)) {
          comp.adminPassword = hashPassword(compPass);
          schedulePersistSyncDb();
        }
        return { ok: true, comp, tenant };
      }
      if (settingsPass && verifyPassword(cleanPass, settingsPass, { allowUpperFallback: true })) {
        if (!isHashedPassword(settingsPass)) {
          tenant.settings.accessPassword = hashPassword(settingsPass);
          schedulePersistSyncDb();
        }
        return { ok: true, comp, tenant };
      }
      if (allowAutoFallback) {
        if (slug === 'tiendagyg' && !comp?.adminPassword && !settingsPass && cleanPass.toUpperCase() === 'GYG2026') {
          return { ok: true, comp, tenant };
        }
        if (slug === 'gosen' && !comp?.adminPassword && !settingsPass && (cleanPass.toUpperCase() === 'GOSEN2026' || cleanPass.toUpperCase() === 'ADMIN2026')) {
          return { ok: true, comp, tenant };
        }
      }
      return { ok: false, comp, tenant };
    };

    const findMatchedCompanySlug = (): { slug: string; comp: any; tenant: ServerTenantStore } | null => {
      const slugs = Array.from(
        new Set([...Object.keys(syncDbMemory.companies), ...Object.keys(syncDbMemory.tenants), 'gosen', 'tiendagyg'])
      );
      if (preferredSlug) {
        const resPref = verifyAgainstCompany(preferredSlug);
        if (resPref.ok) return { slug: preferredSlug, ...resPref };
      }
      for (const s of slugs) {
        if (s === 'gosen') continue;
        const r = verifyAgainstCompany(s);
        if (r.ok) return { slug: s, ...r };
      }
      const rGosen = verifyAgainstCompany('gosen');
      if (rGosen.ok) return { slug: 'gosen', ...rGosen };
      return null;
    };

    const findMatchedCollaborator = (requireUsernameMatch: boolean): { slug: string; user: any } | null => {
      const normalizedCleanUser = normalizeNameForServerDedup(cleanUser);
      const checkTenant = (slug: string): any | null => {
        const tenant = syncDbMemory.tenants[slug];
        if (!tenant || !tenant.users) return null;
        for (const u of Object.values(tenant.users)) {
          if (!u || u.isActive === false) continue;
          const uName = String(u.username || '').trim().toLowerCase().replace(/^@+/, '').replace(/\s+/g, ' ');
          const fullName = String(u.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
          const normFullName = normalizeNameForServerDedup(u.name);
          if (
            requireUsernameMatch &&
            cleanUser &&
            uName !== cleanUser &&
            fullName !== cleanUser &&
            (!normalizedCleanUser || normFullName !== normalizedCleanUser)
          ) {
            continue;
          }
          if (verifyPassword(cleanPass, u.password, { allowUpperFallback: true, allowLowerFallback: true })) {
            if (!isHashedPassword(u.password)) {
              u.password = hashPassword(String(u.password));
              schedulePersistSyncDb();
            }
            return u;
          }
        }
        return null;
      };

      const tenantSlugs = Object.keys(syncDbMemory.tenants);
      if (preferredSlug) {
        const u = checkTenant(preferredSlug);
        if (u) return { slug: preferredSlug, user: u };
      }
      for (const s of tenantSlugs) {
        if (s === 'gosen') continue;
        const u = checkTenant(s);
        if (u) return { slug: s, user: u };
      }
      const uGosen = checkTenant('gosen');
      if (uGosen) return { slug: 'gosen', user: uGosen };
      return null;
    };

    // Hydrate from Firestore REST if nothing matched yet locally (force bypass 30s cache)
    let matchedComp = mode === 'store_pass' ? findMatchedCompanySlug() : null;
    let matchedCollab =
      mode === 'collaborator'
        ? findMatchedCollaborator(true)
        : !matchedComp
        ? findMatchedCollaborator(false)
        : null;

    if (!matchedComp && !matchedCollab) {
      await hydrateAuthFromFirestoreRest(true);
      matchedComp = mode === 'store_pass' ? findMatchedCompanySlug() : null;
      matchedCollab =
        mode === 'collaborator'
          ? findMatchedCollaborator(true)
          : !matchedComp
          ? findMatchedCollaborator(false)
          : null;
    }

    // Collaborator fallback using store access password + collaborator username
    if (mode === 'collaborator' && !matchedCollab && cleanUser) {
      const storeMatch = findMatchedCompanySlug();
      if (storeMatch) {
        const targetSlug = storeMatch.slug;
        const compObj = storeMatch.comp;
        if (compObj && compObj.status === 'suspended') {
          return res.status(403).json({
            ok: false,
            suspended: true,
            error: `El acceso para "${compObj.name || targetSlug}" se encuentra suspendido.${compObj.moraReason ? ` Motivo: ${compObj.moraReason}.` : ''}`,
          });
        }
        const resolvedName =
          compObj?.name ||
          storeMatch.tenant.settings?.storeName ||
          (targetSlug === 'tiendagyg' ? 'COMERCIAL GYG' : targetSlug === 'gosen' ? 'Tienda Gosén' : targetSlug.toUpperCase());
        const displayCollab = cleanUser.charAt(0).toUpperCase() + cleanUser.slice(1);
        loginFailTracker.delete(ip);
        const sessPayload: SessionPayload = {
          uid: `${targetSlug}__collab_${cleanUser}`,
          cid: targetSlug,
          sa: false,
          role: 'collaborator',
          uname: cleanUser,
          displayName: displayCollab,
          exp: Date.now() + PERSISTENT_SESSION_TTL_MS,
        };
        const authToken = setSessionCookie(res, req, sessPayload, true);
        return res.json({
          ok: true,
          authToken,
          session: {
            userId: sessPayload.uid,
            companyId: targetSlug,
            companyName: resolvedName,
            isSuperAdmin: false,
            isStandaloneSaaS: false,
            userName: displayCollab,
            username: cleanUser,
            role: 'collaborator',
            allowedTabs: ['sales', 'inventory', 'price-checker', 'catalog'],
            salesPermissions: {
              canEditSales: true,
              canCancelSales: false,
              canViewCostsAndProfits: false,
              canUseCreditCalculator: false,
              canViewPriceCheckerCost: false,
            },
          },
          logoUrl: compObj?.logoUrl || storeMatch.tenant.settings?.logoUrl,
        });
      }
    }

    if (matchedCollab) {
      const targetSlug = matchedCollab.slug;
      const u = matchedCollab.user;
      const compObj = syncDbMemory.companies[targetSlug];
      const tenant = getTenantStore(targetSlug);
      if (compObj && compObj.status === 'suspended') {
        return res.status(403).json({
          ok: false,
          suspended: true,
          error: `El acceso para "${compObj.name || targetSlug}" se encuentra suspendido.${compObj.moraReason ? ` Motivo: ${compObj.moraReason}.` : ''}`,
        });
      }
      const resolvedStoreName =
        compObj?.name ||
        tenant.settings?.storeName ||
        (targetSlug === 'tiendagyg' ? 'COMERCIAL GYG' : targetSlug === 'gosen' ? 'Tienda Gosén' : targetSlug.toUpperCase());
      const effectiveRole: 'admin' | 'collaborator' = u.role === 'admin' ? 'admin' : 'collaborator';
      const assignedWarehouseIds = Array.isArray(u.allowedWarehouseIds)
        ? u.allowedWarehouseIds
        : Array.isArray(u.salesPermissions?.allowedWarehouseIds)
        ? u.salesPermissions.allowedWarehouseIds
        : [];

      loginFailTracker.delete(ip);
      const sessPayload: SessionPayload = {
        uid: u.id,
        cid: targetSlug,
        sa: false,
        role: effectiveRole,
        uname: u.username,
        displayName: u.name || u.username,
        exp: Date.now() + PERSISTENT_SESSION_TTL_MS,
      };
      const authToken = setSessionCookie(res, req, sessPayload, true);
      recordSecurityEvent({
        type: 'login_success',
        severity: 'low',
        ip,
        companyId: targetSlug,
        username: u.username,
        path: '/api/auth/login',
        detail: `Inicio de sesión (${effectiveRole}) en ${targetSlug}`,
      });

      return res.json({
        ok: true,
        authToken,
        session: {
          userId: u.id,
          companyId: targetSlug,
          companyName: resolvedStoreName,
          isSuperAdmin: false,
          isStandaloneSaaS: false,
          userName: u.name || u.username,
          username: u.username,
          role: effectiveRole,
          allowedTabs:
            Array.isArray(u.allowedTabs) && u.allowedTabs.length > 0
              ? u.allowedTabs
              : effectiveRole === 'admin'
              ? [
                  'dashboard',
                  'inventory',
                  'warehouses',
                  'sales',
                  'purchases',
                  'audit',
                  'price-checker',
                  'suppliers',
                  'settings',
                  'catalog',
                  'users',
                  'activity',
                ]
              : ['sales', 'inventory', 'price-checker', 'catalog'],
          allowedWarehouseIds:
            effectiveRole === 'admin' || assignedWarehouseIds.length === 0
              ? undefined
              : assignedWarehouseIds,
          salesPermissions: {
            canEditSales:
              u.salesPermissions?.canEditSales !== undefined ? u.salesPermissions.canEditSales : true,
            canCancelSales:
              u.salesPermissions?.canCancelSales !== undefined
                ? u.salesPermissions.canCancelSales
                : effectiveRole === 'admin',
            canViewCostsAndProfits:
              u.salesPermissions?.canViewCostsAndProfits !== undefined
                ? u.salesPermissions.canViewCostsAndProfits
                : effectiveRole === 'admin',
            canUseCreditCalculator: Boolean(u.salesPermissions?.canUseCreditCalculator),
            canViewPriceCheckerCost:
              u.salesPermissions?.canViewPriceCheckerCost !== undefined
                ? Boolean(u.salesPermissions.canViewPriceCheckerCost)
                : effectiveRole === 'admin',
            isRouteCollector: Boolean(u.salesPermissions?.isRouteCollector),
            routeCollectorScope:
              u.salesPermissions?.routeCollectorScope === 'assigned' ? 'assigned' : 'all',
            ...(effectiveRole !== 'admin' && assignedWarehouseIds.length > 0
              ? { allowedWarehouseIds: assignedWarehouseIds }
              : {}),
          },
        },
        logoUrl: compObj?.logoUrl || tenant.settings?.logoUrl,
      });
    }

    if (matchedComp) {
      const targetSlug = matchedComp.slug;
      const compObj = matchedComp.comp;
      const tenant = matchedComp.tenant;
      if (compObj && compObj.status === 'suspended') {
        return res.status(403).json({
          ok: false,
          suspended: true,
          error: `El acceso para "${compObj.name || targetSlug}" se encuentra suspendido.${compObj.moraReason ? ` Motivo: ${compObj.moraReason}.` : ''}`,
        });
      }
      const resolvedStoreName =
        compObj?.name ||
        tenant.settings?.storeName ||
        (targetSlug === 'tiendagyg' ? 'COMERCIAL GYG' : targetSlug === 'gosen' ? 'Tienda Gosén' : targetSlug.toUpperCase());
      const adminDisplayName =
        targetSlug === 'gosen' ? 'Administrador Gosén' : `Admin ${resolvedStoreName}`;

      loginFailTracker.delete(ip);
      const sessPayload: SessionPayload = {
        uid: `admin_${targetSlug}`,
        cid: targetSlug,
        sa: false,
        role: 'admin',
        uname: 'admin',
        displayName: adminDisplayName,
        exp: Date.now() + PERSISTENT_SESSION_TTL_MS,
      };
      const authToken = setSessionCookie(res, req, sessPayload, true);
      recordSecurityEvent({
        type: 'login_success',
        severity: 'low',
        ip,
        companyId: targetSlug,
        username: 'admin',
        path: '/api/auth/login',
        detail: `Inicio de sesión Admin en ${targetSlug}`,
      });

      return res.json({
        ok: true,
        authToken,
        session: {
          userId: sessPayload.uid,
          companyId: targetSlug,
          companyName: resolvedStoreName,
          isSuperAdmin: false,
          isStandaloneSaaS: false,
          userName: adminDisplayName,
          username: 'admin',
          role: 'admin',
          allowedTabs: [
            'dashboard',
            'inventory',
            'warehouses',
            'sales',
            'purchases',
            'audit',
            'price-checker',
            'suppliers',
            'settings',
            'catalog',
            'users',
            'activity',
          ],
        },
        logoUrl: compObj?.logoUrl || tenant.settings?.logoUrl,
      });
    }

    // No match -> record failure
    const fail = registerServerLoginFailure(ip, {
      companyId: preferredSlug || 'desconocida',
      username: cleanUser || 'admin',
      detail: `Credenciales inválidas en modo ${mode}${cleanUser ? ` (@${cleanUser})` : ''}`,
    });
    return res.status(fail.lockedUntil > Date.now() ? 429 : 401).json({
      ok: false,
      lockedSeconds: fail.lockedUntil > Date.now() ? 30 : 0,
      error:
        mode === 'collaborator'
          ? 'Usuario o contraseña incorrectos. Verifica tus datos e intenta nuevamente.'
          : 'Contraseña de acceso incorrecta. Verifica tu clave e intenta nuevamente.',
    });
  } catch (err: any) {
    console.error('Error in /api/auth/login:', err);
    return res.status(500).json({ ok: false, error: 'Error verificando credenciales en el servidor.' });
  }
});

app.post('/api/auth/unlock-saas', requireAuthSession, (req, res) => {
  const session = (req as any).authSession as SessionPayload;
  if (session.role !== 'admin') {
    recordSecurityEvent({
      type: 'privilege_escalation_attempt',
      severity: 'critical',
      ip: getClientIp(req),
      companyId: session.cid,
      username: session.uname,
      path: '/api/auth/unlock-saas',
      detail: 'Colaborador intentó desbloquear Consola SaaS',
    });
    return res.status(403).json({ ok: false, error: 'Solo administradores pueden acceder al panel SaaS.' });
  }
  const { masterKey } = req.body || {};
  if (!verifySaasMasterKey(String(masterKey || ''))) {
    recordSecurityEvent({
      type: 'failed_login',
      severity: 'high',
      ip: getClientIp(req),
      companyId: session.cid,
      username: session.uname,
      path: '/api/auth/unlock-saas',
      detail: 'Clave Maestra SaaS incorrecta en desbloqueo',
    });
    return res.status(401).json({ ok: false, error: 'Clave Maestra SaaS incorrecta.' });
  }
  const upgraded: SessionPayload = {
    ...session,
    sa: true,
    displayName: 'Administrador SaaS',
  };
  const authToken = setSessionCookie(res, req, upgraded, true);
  return res.json({ ok: true, authToken });
});

app.post('/api/auth/lock-saas', requireAuthSession, (req, res) => {
  const session = (req as any).authSession as SessionPayload;
  const downgraded: SessionPayload = {
    ...session,
    cid: 'gosen',
    sa: false,
    displayName: 'Administrador Gosén',
  };
  const authToken = setSessionCookie(res, req, downgraded, true);
  return res.json({ ok: true, authToken });
});

app.post('/api/auth/switch-company', requireAuthSession, (req, res) => {
  const session = (req as any).authSession as SessionPayload;
  if (!session.sa) {
    recordSecurityEvent({
      type: 'cross_tenant_attempt',
      severity: 'high',
      ip: getClientIp(req),
      companyId: session.cid,
      username: session.uname,
      path: '/api/auth/switch-company',
      detail: 'Intento no autorizado de cambiar de empresa sin privilegio SuperAdmin',
    });
    return res.status(403).json({ ok: false, error: 'Solo SuperAdmin puede cambiar entre empresas.' });
  }
  const targetSlug = normalizeServerCompanySlug(String(req.body?.companyId || 'gosen'));
  const authToken = setSessionCookie(res, req, { ...session, cid: targetSlug }, true);
  return res.json({ ok: true, companyId: targetSlug, authToken });
});

app.post('/api/auth/change-master-key', requireAuthSession, (req, res) => {
  const session = (req as any).authSession as SessionPayload;
  if (!session.sa) {
    recordSecurityEvent({
      type: 'privilege_escalation_attempt',
      severity: 'critical',
      ip: getClientIp(req),
      companyId: session.cid,
      username: session.uname,
      path: '/api/auth/change-master-key',
      detail: 'Intento no autorizado de cambiar Clave Maestra SaaS',
    });
    return res.status(403).json({ ok: false, error: 'Solo SuperAdmin puede cambiar la Clave Maestra.' });
  }
  const nextKey = String(req.body?.newKey || '').trim();
  if (nextKey.length < 6 || nextKey.length > 100) {
    return res.status(400).json({ ok: false, error: 'La Clave Maestra debe tener entre 6 y 100 caracteres.' });
  }
  saasAuthState = {
    masterKeyHash: hashPassword(nextKey),
    updatedAt: Date.now(),
  };
  try {
    ensureDataDirSync();
    fs.writeFileSync(SAAS_AUTH_FILE, JSON.stringify(saasAuthState), { encoding: 'utf-8', mode: 0o600 });
  } catch {}
  recordSecurityEvent({
    type: 'saas_master_changed',
    severity: 'medium',
    ip: getClientIp(req),
    companyId: session.cid,
    username: session.uname,
    path: '/api/auth/change-master-key',
    detail: 'Clave Maestra SaaS actualizada y protegida con hash scrypt',
  });
  return res.json({ ok: true });
});

app.post('/api/auth/verify-admin-pin', requireAuthSession, async (req, res) => {
  try {
    const session = (req as any).authSession as SessionPayload;
    const requestedSlug = req.body?.companyId
      ? normalizeServerCompanySlug(String(req.body.companyId))
      : session.cid;
    if (!session.sa && requestedSlug !== session.cid) {
      return res.status(403).json({ ok: false, error: 'Acceso denegado para esta tienda.' });
    }
    const candidate = String(req.body?.pin || '').replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '').trim();
    if (!candidate) {
      return res.status(400).json({ ok: false, error: 'Ingresa la contraseña de Administrador.' });
    }

    let comp = syncDbMemory.companies[requestedSlug];
    let tenant = getTenantStore(requestedSlug);

    const hasRealSecret = (val: unknown): boolean => {
      const s = String(val || '').trim();
      return Boolean(s && s !== HASHED_PASSWORD_MASK && s !== '••••••••');
    };

    const checkMatch = (): boolean => {
      if ((session.sa || session.role === 'admin') && verifySaasMasterKey(candidate)) {
        return true;
      }
      if (
        hasRealSecret(comp?.adminPassword) &&
        verifyPassword(candidate, comp.adminPassword, { allowUpperFallback: true, allowLowerFallback: true })
      ) {
        return true;
      }
      if (
        hasRealSecret(tenant.settings?.accessPassword) &&
        verifyPassword(candidate, tenant.settings.accessPassword, { allowUpperFallback: true, allowLowerFallback: true })
      ) {
        return true;
      }
      if (!hasRealSecret(comp?.adminPassword) && !hasRealSecret(tenant.settings?.accessPassword)) {
        if (requestedSlug === 'tiendagyg' && candidate.toUpperCase() === 'GYG2026') {
          return true;
        }
        if (requestedSlug === 'gosen' && (candidate.toUpperCase() === 'GOSEN2026' || candidate.toUpperCase() === 'ADMIN2026')) {
          return true;
        }
      }
      for (const u of Object.values(tenant.users || {})) {
        if (
          u &&
          u.role === 'admin' &&
          u.isActive !== false &&
          verifyPassword(candidate, u.password, { allowUpperFallback: true, allowLowerFallback: true })
        ) {
          return true;
        }
      }
      return false;
    };

    let matched = checkMatch();
    if (!matched) {
      await hydrateAuthFromFirestoreRest(true);
      comp = syncDbMemory.companies[requestedSlug];
      tenant = getTenantStore(requestedSlug);
      matched = checkMatch();
    }

    if (!matched) {
      recordSecurityEvent({
        type: 'failed_login',
        severity: 'medium',
        ip: getClientIp(req),
        companyId: requestedSlug,
        username: session.uname,
        path: '/api/auth/verify-admin-pin',
        detail: 'Clave Admin incorrecta al intentar autorizar operación POS',
      });
      return res.status(401).json({ ok: false, authorized: false, error: 'Contraseña de Administrador incorrecta.' });
    }

    return res.json({ ok: true, authorized: true });
  } catch {
    return res.status(500).json({ ok: false, error: 'Error verificando autorización.' });
  }
});

app.post('/api/auth/hash-password', requireAuthSession, (req, res) => {
  const session = (req as any).authSession as SessionPayload;
  if (session.role !== 'admin' && !session.sa) {
    return res.status(403).json({ ok: false, error: 'Solo administradores pueden cifrar credenciales.' });
  }
  const plain = String(req.body?.password || '').trim();
  if (!plain || plain.length > 200) {
    return res.status(400).json({ ok: false, error: 'Contraseña inválida.' });
  }
  return res.json({ ok: true, hash: hashPassword(plain) });
});

// ============================================================================
// SECURITY EVENTS MONITORING ENDPOINT (Authenticated Admins / SuperAdmin)
// ============================================================================
app.get('/api/security/events', requireAuthSession, (req, res) => {
  const session = (req as any).authSession as SessionPayload;
  if (session.role !== 'admin') {
    return res.status(403).json({ ok: false, error: 'Solo administradores pueden consultar el monitor de seguridad.' });
  }
  const events = session.sa
    ? securityEventsMemory.slice(0, 120)
    : securityEventsMemory
        .filter((e) => !e.companyId || e.companyId === session.cid)
        .slice(0, 120);
  return res.json({
    ok: true,
    scope: session.sa ? 'global' : session.cid,
    events,
  });
});

// ============================================================================
// PUBLIC CATALOG ENDPOINT (Safe lightweight read-only subset for ?catalogo=1)
// ============================================================================
async function ensureTenantSettingsFromFirestoreRest(slug: string): Promise<void> {
  const { projectId, firestoreDatabaseId, apiKey: fbKey } = FIREBASE_SERVER_CONFIG;
  if (!projectId || !firestoreDatabaseId) return;
  const tenant = getTenantStore(slug);
  if (tenant.settings && tenant.settings.storeName && tenant.settings.updatedAt) return;

  const docIds =
    slug === 'gosen'
      ? ['store_profile']
      : isServerGyGAlias(slug)
      ? ['store_profile_tiendagyg', 'store_profile_comercial-gyg', 'store_profile_comercialgyg']
      : [`store_profile_${slug}`];

  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/settings`;
  const keyQs = fbKey ? `?key=${encodeURIComponent(fbKey)}` : '';

  for (const docId of docIds) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(`${base}/${encodeURIComponent(docId)}${keyQs}`, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) continue;
      const docJson: any = await resp.json();
      const parsed = parseFirestoreRestDoc(docJson);
      if (parsed && parsed.data) {
        tenant.settings = {
          ...(tenant.settings || {}),
          ...parsed.data,
          companyId: slug,
        };
        return;
      }
    } catch {
      // ignore transient error
    }
  }
}

app.get('/api/public/catalog/image', async (req, res) => {
  const slug = normalizeServerCompanySlug(String(req.query.empresa || req.query.companyId || 'gosen'));
  const rawCode = String(req.query.code || '').trim();
  const docIdParam = String(req.query.docId || '').trim();
  const slot = String(req.query.slot || '1') === '2' ? 'img2' : 'img';
  if (!rawCode && !docIdParam) {
    return res.status(400).end();
  }

  const tenant = getTenantStore(slug);
  const codeKey = rawCode.toLowerCase();
  let product = codeKey ? tenant.inventory?.[codeKey] : undefined;
  if (!product && codeKey) {
    product = Object.values(tenant.inventory || {}).find(
      (p: any) => String(p?.code || '').trim().toLowerCase() === codeKey
    );
  }

  let rawImg = String(product?.[slot] || '').trim();
  if (isHubProxyImageUrl(rawImg)) {
    rawImg = '';
  }

  // Fast ~80ms single-document Firestore fallback on cold start or projected-metadata hydration
  if (!rawImg) {
    const fetched = await fetchSingleProductImageFromFirestoreRest(
      slug,
      rawCode,
      docIdParam || product?.id
    );
    if (fetched) {
      rawImg = String((slot === 'img2' ? fetched.img2 : fetched.img) || '').trim();
    }
  }

  if (!rawImg) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(404).end();
  }

  if (rawImg.startsWith('data:image/')) {
    const match = rawImg.match(/^data:(image\/[a-z0-9.+-]+)(?:;[^;,]+)*;base64,([\s\S]+)$/i);
    if (!match) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(404).end();
    }
    const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    try {
      const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      res.setHeader('Content-Length', String(buf.length));
      return res.status(200).send(buf);
    } catch {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(500).end();
    }
  }

  if (rawImg.startsWith('https://') || rawImg.startsWith('http://') || rawImg.startsWith('/')) {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.redirect(302, rawImg);
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.status(404).end();
});

const publicCatalogDeltaSyncTimestamps = new Map<string, number>();
const publicCatalogDeltaSyncInFlight = new Map<string, Promise<void>>();

async function syncRecentInventoryDeltaFromFirestoreRest(targetSlug: string): Promise<void> {
  const { projectId, firestoreDatabaseId, apiKey: fbKey } = FIREBASE_SERVER_CONFIG;
  if (!projectId || !firestoreDatabaseId) return;

  const slug = normalizeServerCompanySlug(targetSlug);
  const now = Date.now();
  const lastRunAt = publicCatalogDeltaSyncTimestamps.get(slug) || 0;
  if (lastRunAt > 0 && now - lastRunAt < 10_000) return;

  const existing = publicCatalogDeltaSyncInFlight.get(slug);
  if (existing) return existing;

  const sinceTs =
    lastRunAt > 0 ? Math.max(1, lastRunAt - 30_000) : Math.max(1, now - 6 * 60 * 60 * 1000);

  const task = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;
      const keyQs = fbKey ? `?key=${encodeURIComponent(fbKey)}` : '';

      const resp = await fetch(`${base}:runQuery${keyQs}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'inventory' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'updatedAt' },
                op: 'GREATER_THAN_OR_EQUAL',
                value: { integerValue: String(Math.floor(sinceTs)) },
              },
            },
            limit: 120,
          },
        }),
        signal: controller.signal,
      });

      if (!resp.ok) return;
      const rows: any = await resp.json();
      if (!Array.isArray(rows)) return;

      const tenant = getTenantStore(slug);
      const explicitDeleted = new Set(
        (tenant.explicitDeletedCodes || []).map((c) => String(c || '').trim().toLowerCase())
      );
      let changed = false;

      for (const row of rows) {
        if (!row?.document) continue;
        const parsed = parseFirestoreRestDoc(row.document);
        if (!parsed) continue;
        if (!serverDocBelongsToTenant(parsed.data.companyId, parsed.id, slug)) continue;

        const code = String(
          parsed.data.code ||
            (parsed.id.includes('__') ? parsed.id.split('__').slice(1).join('__') : parsed.id)
        ).trim();
        const name = String(parsed.data.name || '').trim();
        if (!code || !name) continue;
        const codeKey = code.toLowerCase();
        if (!isSafeRecordKey(codeKey) || explicitDeleted.has(codeKey)) continue;

        const fsEffectiveTs = Math.max(Number(parsed.data.updatedAt) || 0, parsed.updateTimeMs || 0);
        const fsImg = typeof parsed.data.img === 'string' ? parsed.data.img.trim() : '';
        const fsImg2 =
          typeof parsed.data.img2 === 'string' && parsed.data.img2.trim()
            ? parsed.data.img2.trim()
            : undefined;
        const prev = tenant.inventory[codeKey];
        const prevTs = Number(prev?.updatedAt || 0);

        if (!prev) {
          tenant.inventory[codeKey] = {
            ...parsed.data,
            id: parsed.id,
            companyId: slug,
            code,
            name,
            category: String(parsed.data.category || 'Otros').trim(),
            supplier: String(parsed.data.supplier || '').trim(),
            size: String(parsed.data.size || '').trim(),
            cost: Number(parsed.data.cost) || 0,
            price: Number(parsed.data.price) || 0,
            stock: Number(parsed.data.stock) || 0,
            img: fsImg,
            img2: fsImg2,
            _remoteImageHint: false,
            updatedAt: fsEffectiveTs || now,
          };
          invalidateSingleImageRestCache(slug, code);
          changed = true;
        } else if (
          fsEffectiveTs > prevTs ||
          (!prev.img && fsImg) ||
          (!prev.img2 && fsImg2)
        ) {
          const nextImg = fsImg || (fsEffectiveTs > prevTs && parsed.data.img === '' ? '' : prev.img || '');
          const nextImg2 =
            fsImg2 || (fsEffectiveTs > prevTs && parsed.data.img2 === '' ? undefined : prev.img2);
          tenant.inventory[codeKey] = {
            ...prev,
            ...parsed.data,
            id: parsed.id,
            companyId: slug,
            code,
            name,
            category: String(parsed.data.category || prev.category || 'Otros').trim(),
            price: Number(parsed.data.price ?? prev.price) || 0,
            stock: Number(parsed.data.stock ?? prev.stock) || 0,
            img: nextImg,
            img2: nextImg2,
            _remoteImageHint: false,
            updatedAt: Math.max(fsEffectiveTs, prevTs, now),
          };
          invalidateSingleImageRestCache(slug, code);
          changed = true;
        }
      }

      if (changed) {
        tenant.updatedAt = Math.max(tenant.updatedAt || 0, now);
        schedulePersistSyncDb();
      }
      publicCatalogDeltaSyncTimestamps.set(slug, Date.now());
    } catch {
      // Non-blocking delta sync fallback
    } finally {
      clearTimeout(timer);
      publicCatalogDeltaSyncInFlight.delete(slug);
    }
  })();

  publicCatalogDeltaSyncInFlight.set(slug, task);
  return task;
}

app.get('/api/public/catalog', async (req, res) => {
  const slug = normalizeServerCompanySlug(String(req.query.empresa || req.query.companyId || 'gosen'));
  let tenant = getTenantStore(slug);

  // Ensure any SaaS tenant (not only gosen/tiendagyg) is hydrated from Firestore on demand
  const needsHydration =
    Object.keys(tenant.inventory || {}).length === 0 || !tenant.settings?.storeName;
  if (needsHydration) {
    await Promise.allSettled([
      hydrateTenantDataFromFirestoreRest(slug, false),
      ensureTenantSettingsFromFirestoreRest(slug),
    ]);
    tenant = getTenantStore(slug);
  } else {
    await Promise.allSettled([
      syncRecentInventoryDeltaFromFirestoreRest(slug),
      !tenant.settings?.storeLocations && !tenant.settings?.bankAccounts
        ? ensureTenantSettingsFromFirestoreRest(slug)
        : Promise.resolve(),
    ]);
    tenant = getTenantStore(slug);
  }

  const comp = syncDbMemory.companies[slug];
  const rawSettings = tenant.settings || {};

  const safeSettings = {
    companyId: slug,
    storeName:
      rawSettings.storeName ||
      comp?.name ||
      (slug === 'gosen' ? 'Tienda Gosén' : slug.toUpperCase()),
    tagline: rawSettings.tagline || comp?.tagline || 'Catálogo de productos',
    logoUrl: rawSettings.logoUrl || comp?.logoUrl || (slug === 'gosen' ? '/store-logo.jpg' : ''),
    phone: rawSettings.phone || comp?.phone || '',
    address: rawSettings.address || comp?.address || '',
    whatsappOrderPhone: rawSettings.whatsappOrderPhone || rawSettings.phone || comp?.phone || '',
    catalogWelcomeMsg: rawSettings.catalogWelcomeMsg || '',
    enableDeliveryDvolada:
      rawSettings.enableDeliveryDvolada ?? comp?.enableDeliveryDvolada ?? slug === 'gosen',
    bankAccounts: Array.isArray(rawSettings.bankAccounts) ? rawSettings.bankAccounts : [],
    storeLocations: Array.isArray(rawSettings.storeLocations)
      ? rawSettings.storeLocations
      : Array.isArray(rawSettings.locations)
      ? rawSettings.locations
      : [],
    showLocationsInCatalog: rawSettings.showLocationsInCatalog !== false,
    catalogAccentColor: rawSettings.catalogAccentColor || undefined,
    catalogHeaderBg: rawSettings.catalogHeaderBg || undefined,
  };

  const items = cleanAndDeduplicateTenantInventory(tenant).map((p: any) => {
    const code = String(p.code || '').trim();
    const imgUrl = toLightweightServerImageUrl(
      p.img,
      slug,
      code,
      p.id,
      1,
      p.updatedAt,
      Boolean(p._remoteImageHint)
    );
    const img2Url = toLightweightServerImageUrl(p.img2, slug, code, p.id, 2, p.updatedAt, false);
    return {
      id: p.id,
      companyId: slug,
      code,
      name: p.name,
      category: p.category || 'Otros',
      size: p.size || '',
      color: p.color || '',
      colors: Array.isArray(p.colors) ? p.colors : undefined,
      colorStocks:
        p.colorStocks && typeof p.colorStocks === 'object' ? p.colorStocks : undefined,
      price: Number(p.price) || 0,
      discount: p.discount !== undefined ? Number(p.discount) : undefined,
      discountType: p.discountType,
      discountValue: p.discountValue !== undefined ? Number(p.discountValue) : undefined,
      stock: Number(p.stock) || 0,
      img: imgUrl,
      img2: img2Url || undefined,
    };
  });

  res.setHeader('Cache-Control', 'no-cache, max-age=0, must-revalidate');
  return res.json({
    ok: true,
    companyId: slug,
    storeSettings: safeSettings,
    items,
  });
});

function assertTenantAccess(
  req: express.Request,
  res: express.Response,
  requestedSlug: string
): SessionPayload | null {
  const session = (req as any).authSession as SessionPayload;
  if (!session.sa && session.cid !== requestedSlug) {
    recordSecurityEvent({
      type: 'cross_tenant_attempt',
      severity: 'high',
      ip: getClientIp(req),
      companyId: session.cid,
      username: session.uname,
      path: req.path,
      detail: `Intento de acceso cruzado desde "${session.cid}" hacia "${requestedSlug}"`,
    });
    res.status(403).json({
      ok: false,
      error: 'Acceso denegado: no tienes permisos sobre esta empresa.',
    });
    return null;
  }
  return session;
}

// ============================================================================
// REAL-TIME SSE PUSH REGISTRY (Sub-second sync across PC, Tablet & Mobile)
// ============================================================================
interface SseClientEntry {
  res: express.Response;
  slug: string;
  clientId: string;
  isSuperAdmin: boolean;
}

const sseClientsByTenant = new Map<string, Set<SseClientEntry>>();

function broadcastTenantSyncEvent(
  slug: string,
  scopes: string[],
  updatedAt: number,
  sourceClientId = ''
) {
  const cleanScopes = Array.from(new Set(scopes.filter(Boolean)));
  if (cleanScopes.length === 0) return;

  const payload = JSON.stringify({
    type: 'sync',
    companyId: slug,
    scopes: cleanScopes,
    updatedAt,
    sourceClientId,
  });
  const frame = `event: sync\ndata: ${payload}\n\n`;

  const targets = new Set<SseClientEntry>();
  const directSet = sseClientsByTenant.get(slug);
  if (directSet) {
    for (const c of directSet) targets.add(c);
  }
  // If global companies directory changed, notify all super-admin listeners across tenants
  if (cleanScopes.includes('companies')) {
    for (const [, set] of sseClientsByTenant.entries()) {
      for (const c of set) {
        if (c.isSuperAdmin) targets.add(c);
      }
    }
  }

  for (const client of targets) {
    if (sourceClientId && client.clientId && client.clientId === sourceClientId) {
      continue;
    }
    try {
      client.res.write(frame);
    } catch {
      const bucket = sseClientsByTenant.get(client.slug);
      bucket?.delete(client);
    }
  }
}

function getSyncClientId(req: express.Request): string {
  const fromHeader = String(req.headers['x-sync-client-id'] || '').trim();
  const fromQuery = String(req.query.clientId || '').trim();
  return (fromHeader || fromQuery).slice(0, 80);
}

// 0. Real-Time Server-Sent Events Stream for Instant Multi-Device Sync
app.get('/api/cloud-sync/stream', (req, res) => {
  let session = getAuthenticatedSession(req);
  if (!session && typeof req.query.token === 'string' && req.query.token.trim()) {
    session = verifySessionToken(req.query.token.trim());
  }
  if (!session) {
    return res.status(401).json({
      ok: false,
      code: 'SESSION_REQUIRED',
      error: 'Sesión requerida para canal en tiempo real.',
    });
  }

  const slug = normalizeServerCompanySlug(String(req.query.companyId || session.cid || 'gosen'));
  if (!session.sa && session.cid !== slug) {
    return res.status(403).json({
      ok: false,
      error: 'Acceso denegado a este canal de sincronización.',
    });
  }

  const clientId = getSyncClientId(req);
  const tenant = getTenantStore(slug);

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof (res as any).flushHeaders === 'function') {
    (res as any).flushHeaders();
  }

  const entry: SseClientEntry = {
    res,
    slug,
    clientId,
    isSuperAdmin: Boolean(session.sa),
  };

  if (!sseClientsByTenant.has(slug)) {
    sseClientsByTenant.set(slug, new Set());
  }
  sseClientsByTenant.get(slug)!.add(entry);

  // Immediately send current authoritative version so reconnecting devices catch up in <50ms
  try {
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        companyId: slug,
        updatedAt: tenant.updatedAt || 0,
        serverTime: Date.now(),
      })}\n\n`
    );
  } catch {}

  const heartbeat = setInterval(() => {
    try {
      res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      clearInterval(heartbeat);
      sseClientsByTenant.get(slug)?.delete(entry);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    const bucket = sseClientsByTenant.get(slug);
    if (bucket) {
      bucket.delete(entry);
      if (bucket.size === 0) {
        sseClientsByTenant.delete(slug);
      }
    }
  });
});

// 0b. Read-Only Authoritative Snapshot Pull (Auto-hydrates from Firestore so server NEVER returns partial subset)
app.get('/api/cloud-sync/snapshot', requireAuthSession, async (req, res) => {
  try {
    const slug = normalizeServerCompanySlug(String(req.query.companyId || 'gosen'));
    const session = assertTenantAccess(req, res, slug);
    if (!session) return;
    const isAdminOrSa = session.role === 'admin' || session.sa;
    const forceReconcile = String(req.query.reconcile || '') === '1';

    // Ensure this tenant is freshly hydrated from Firestore REST (at most 45s old) before returning any snapshot
    const lastHydratedAt = hydratedTenantTimestamps.get(slug) || 0;
    if (forceReconcile || !lastHydratedAt || Date.now() - lastHydratedAt > 45_000) {
      await hydrateTenantDataFromFirestoreRest(slug, forceReconcile);
    }

    const tenant = getTenantStore(slug);

    const rawScopes = String(req.query.scopes || '').trim();
    const requestedScopes = rawScopes
      ? new Set(
          rawScopes
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        )
      : null;
    const includeScope = (name: string) => !requestedScopes || requestedScopes.has(name);

    const response: Record<string, any> = {
      ok: true,
      companyId: slug,
      hydratedFromCloud: hydratedTenantTimestamps.has(slug),
      updatedAt: tenant.updatedAt || 0,
      deletedSaleIds: tenant.deletedSaleIds || [],
      deletedSupplierIds: tenant.deletedSupplierIds || [],
      deletedPurchaseIds: tenant.deletedPurchaseIds || [],
      deletedUserIds: tenant.deletedUserIds || [],
      explicitDeletedCodes: tenant.explicitDeletedCodes || [],
      deletedCodes: tenant.deletedCodes || [],
      deletedIds: tenant.deletedIds || [],
    };

    if (includeScope('inventory')) {
      response.inventory = serializeInventoryWithLightweightImages(
        cleanAndDeduplicateTenantInventory(tenant),
        slug
      );
    }
    if (includeScope('suppliers')) {
      response.suppliers = Object.values(tenant.suppliers).sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''))
      );
    }
    if (includeScope('purchases')) {
      response.purchases = Object.values(tenant.purchases).sort(
        (a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)
      );
    }
    if (includeScope('sales')) {
      response.sales = Object.values(tenant.sales).sort(
        (a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)
      );
    }
    if (includeScope('auditHistory')) {
      response.auditHistory = Object.values(tenant.auditHistory || {}).sort(
        (a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0)
      );
    }
    if (includeScope('users')) {
      response.users = isAdminOrSa
        ? Object.values(tenant.users)
            .map(redactUserForResponse)
            .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
        : [];
      response.allUsers = session.sa
        ? Object.entries(syncDbMemory.tenants).flatMap(([tSlug, tData]) =>
            Object.values(tData.users || {}).map((u: any) =>
              redactUserForResponse({
                ...u,
                companyId: u.companyId || tSlug,
              })
            )
          )
        : [];
    }
    if (includeScope('warehouses')) {
      response.warehouses = tenant.warehouses;
    }
    if (includeScope('settings')) {
      response.settings = redactSettingsForResponse(tenant.settings);
    }
    if (includeScope('posFinance')) {
      response.posFinance = tenant.posFinance;
    }
    if (includeScope('restaurant')) {
      response.restaurant = tenant.restaurant;
    }
    if (includeScope('recharges')) {
      response.recharges = tenant.recharges || null;
    }
    if (includeScope('companies')) {
      response.companies = session.sa
        ? Object.values(syncDbMemory.companies).map(redactCompanyForResponse)
        : syncDbMemory.companies[slug]
        ? [redactCompanyForResponse(syncDbMemory.companies[slug])]
        : [];
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.json(response);
  } catch (err: any) {
    console.error('Error in /api/cloud-sync/snapshot:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Snapshot error' });
  }
});

// 1. Lightweight status check for real-time cross-device fallback polling
app.get('/api/cloud-sync/status', requireAuthSession, (req, res) => {
  const slug = normalizeServerCompanySlug(String(req.query.companyId || 'gosen'));
  if (!assertTenantAccess(req, res, slug)) return;
  const tenant = getTenantStore(slug);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    companyId: slug,
    updatedAt: tenant.updatedAt || 0,
    inventoryCount: Object.keys(tenant.inventory).length,
    purchasesCount: Object.keys(tenant.purchases).length,
    salesCount: Object.keys(tenant.sales).length,
    suppliersCount: Object.keys(tenant.suppliers).length,
  });
});

// 2. Bidirectional Inventory Sync (merges client items + upserts + tombstones with server)
app.post('/api/cloud-sync/inventory', requireAuthSession, async (req, res) => {
  try {
    const {
      companyId,
      items = [],
      upserts = {},
      unsyncedCodes = [],
      explicitDeletedCodes = [],
      deletedCodes = [],
      deletedIds = [],
    } = req.body || {};

    const slug = normalizeServerCompanySlug(companyId);
    if (!assertTenantAccess(req, res, slug)) return;

    // Ensure server has hydrated authoritative Firestore inventory (including images) before merging client cache
    if (!hydratedTenantTimestamps.has(slug)) {
      await hydrateTenantDataFromFirestoreRest(slug, false).catch(() => {});
    }

    const tenant = getTenantStore(slug);
    const isGyG = isServerGyGAlias(slug);
    let changed = false;

    const explicitSet = new Set(tenant.explicitDeletedCodes.map((c) => c.toLowerCase()));
    if (Array.isArray(explicitDeletedCodes)) {
      for (const raw of explicitDeletedCodes) {
        const clean = String(raw || '').trim().toLowerCase();
        if (clean && !explicitSet.has(clean)) {
          explicitSet.add(clean);
          tenant.explicitDeletedCodes.push(clean);
          changed = true;
        }
      }
    }

    const delCodeSet = new Set(tenant.deletedCodes.map((c) => c.toLowerCase()));
    if (Array.isArray(deletedCodes)) {
      for (const raw of deletedCodes) {
        const clean = String(raw || '').trim().toLowerCase();
        if (!clean) continue;
        if (isGyG && !explicitSet.has(clean) && !AUTO_GENERATED_SKU_SERVER_REGEX.test(clean)) {
          continue;
        }
        if (!delCodeSet.has(clean)) {
          delCodeSet.add(clean);
          tenant.deletedCodes.push(clean);
          changed = true;
        }
      }
    }

    const delIdSet = new Set(tenant.deletedIds);
    if (Array.isArray(deletedIds)) {
      for (const raw of deletedIds) {
        const clean = String(raw || '').trim();
        if (clean && !delIdSet.has(clean)) {
          delIdSet.add(clean);
          tenant.deletedIds.push(clean);
        }
      }
    }

    const unsyncedSet = new Set(
      (Array.isArray(unsyncedCodes) ? unsyncedCodes : [])
        .map((c) => String(c || '').trim().toLowerCase())
        .filter(Boolean)
    );

    const mergeRecordItemSafe = (rawItem: any, isUpsert: boolean) => {
      if (!rawItem || typeof rawItem !== 'object') return;
      const safeItem = stripUnsafeKeys(rawItem);
      const code = String(safeItem.code || '').trim();
      const name = String(safeItem.name || '').trim();
      if (!code || !name) return;
      const codeKey = code.toLowerCase();
      if (!isSafeRecordKey(codeKey)) return;

      // If this item is actively in the client's upserts/unsyncedCodes, un-tombstone it if it was not an auto-SKU
      if (isUpsert && unsyncedSet.has(codeKey)) {
        if (explicitSet.has(codeKey)) {
          explicitSet.delete(codeKey);
          tenant.explicitDeletedCodes = tenant.explicitDeletedCodes.filter((c) => c !== codeKey);
        }
        if (delCodeSet.has(codeKey)) {
          delCodeSet.delete(codeKey);
          tenant.deletedCodes = tenant.deletedCodes.filter((c) => c !== codeKey);
        }
      }

      if (explicitSet.has(codeKey) || delCodeSet.has(codeKey)) {
        return;
      }

      const existing = tenant.inventory[codeKey];
      const incomingTs = Number(safeItem.updatedAt) || 0;
      const existingTs = Number(existing?.updatedAt) || 0;
      const isServerCloudHydrated = hydratedTenantTimestamps.has(slug);

      const safeIncomingImg = isHubProxyImageUrl(safeItem.img) ? '' : String(safeItem.img || '').trim();
      const safeIncomingImg2 = isHubProxyImageUrl(safeItem.img2) ? '' : String(safeItem.img2 || '').trim();

      if (!existing) {
        // Prevent stale client caches (non-upsert items) from resurrecting deleted/recoded SKUs once cloud-hydrated
        if (!isUpsert && !unsyncedSet.has(codeKey) && isServerCloudHydrated) {
          return;
        }
        tenant.inventory[codeKey] = {
          ...safeItem,
          id: safeItem.id || `${slug === 'gosen' ? '' : `${slug}__`}${code.replace(/\//g, '_')}`,
          companyId: slug,
          code,
          name,
          category: String(safeItem.category || 'Otros').trim(),
          supplier: String(safeItem.supplier || '').trim(),
          size: String(safeItem.size || '').trim(),
          cost: Number(safeItem.cost) || 0,
          price: Number(safeItem.price) || 0,
          stock: Number(safeItem.stock) || 0,
          img: safeIncomingImg,
          ...(safeIncomingImg2 ? { img2: safeIncomingImg2 } : {}),
          updatedAt: incomingTs || Date.now(),
        };
        changed = true;
      } else {
        const safeExistingImg = isHubProxyImageUrl(existing.img) ? '' : String(existing.img || '').trim();
        const safeExistingImg2 = isHubProxyImageUrl(existing.img2) ? '' : String(existing.img2 || '').trim();
        const shouldPreferIncoming =
          unsyncedSet.has(codeKey) ||
          (isUpsert && incomingTs >= existingTs) ||
          incomingTs > existingTs ||
          (incomingTs === existingTs &&
            existingTs === 0 &&
            (Number(safeItem.stock) !== Number(existing.stock) ||
              Number(safeItem.price) !== Number(existing.price) ||
              String(safeItem.name).trim() !== String(existing.name).trim() ||
              (!safeExistingImg && Boolean(safeIncomingImg))));

        const winner = shouldPreferIncoming ? safeItem : existing;
        const bestImg = safeIncomingImg || safeExistingImg || '';
        const bestImg2 = safeIncomingImg2 || safeExistingImg2 || undefined;
        const bestWarehouseStocks =
          (shouldPreferIncoming ? safeItem.warehouseStocks : existing.warehouseStocks) ||
          safeItem.warehouseStocks ||
          existing.warehouseStocks ||
          undefined;
        const bestColorStocks = shouldPreferIncoming
          ? safeItem.colorStocks !== undefined
            ? safeItem.colorStocks
            : existing.colorStocks
          : existing.colorStocks !== undefined
          ? existing.colorStocks
          : safeItem.colorStocks;

        const mergedItem = {
          ...existing,
          ...winner,
          id: winner.id || existing.id,
          companyId: slug,
          code: String(winner.code || code).trim(),
          name: String(winner.name || name).trim(),
          category: String(winner.category || existing.category || 'Otros').trim(),
          supplier: String(winner.supplier ?? existing.supplier ?? '').trim(),
          size: String(winner.size ?? existing.size ?? '').trim(),
          cost: Number(winner.cost ?? existing.cost) || 0,
          price: Number(winner.price ?? existing.price) || 0,
          stock: Number(winner.stock ?? existing.stock) || 0,
          ...(bestWarehouseStocks ? { warehouseStocks: bestWarehouseStocks } : {}),
          ...(bestColorStocks ? { colorStocks: bestColorStocks } : {}),
          img: bestImg,
          ...(bestImg2 ? { img2: bestImg2 } : { img2: undefined }),
          updatedAt: Math.max(incomingTs, existingTs, 1),
        };

        if (mergedItem.img !== existing.img || mergedItem.img2 !== existing.img2) {
          invalidateSingleImageRestCache(slug, codeKey);
        }
        if (
          mergedItem.name !== existing.name ||
          mergedItem.price !== existing.price ||
          mergedItem.cost !== existing.cost ||
          mergedItem.stock !== existing.stock ||
          mergedItem.img !== existing.img ||
          mergedItem.img2 !== existing.img2 ||
          JSON.stringify(mergedItem.warehouseStocks || {}) !==
            JSON.stringify(existing.warehouseStocks || {}) ||
          JSON.stringify(mergedItem.colorStocks || {}) !==
            JSON.stringify(existing.colorStocks || {})
        ) {
          changed = true;
        }
        tenant.inventory[codeKey] = mergedItem;
      }
    };

    const mergeIncomingItem = mergeRecordItemSafe;

    if (Array.isArray(items)) {
      for (const it of items) {
        mergeIncomingItem(it, false);
      }
    }
    if (upserts && typeof upserts === 'object') {
      for (const upItem of Object.values(upserts)) {
        mergeIncomingItem(upItem, true);
      }
    }

    const mergedList = cleanAndDeduplicateTenantInventory(tenant);
    if (changed || tenant.updatedAt === 0) {
      tenant.updatedAt = Date.now();
      syncDbMemory.updatedAt = tenant.updatedAt;
      schedulePersistSyncDb();
      if (changed) {
        broadcastTenantSyncEvent(slug, ['inventory'], tenant.updatedAt, getSyncClientId(req));
      }
    }

    return res.json({
      ok: true,
      companyId: slug,
      items: serializeInventoryWithLightweightImages(mergedList, slug),
      explicitDeletedCodes: tenant.explicitDeletedCodes,
      deletedCodes: tenant.deletedCodes,
      deletedIds: tenant.deletedIds,
      updatedAt: tenant.updatedAt,
    });
  } catch (err: any) {
    console.error('Error in /api/cloud-sync/inventory:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Sync error' });
  }
});

// 3. Direct Single/Bulk Product Save on Server
app.post('/api/cloud-sync/product-save', requireAuthSession, (req, res) => {
  try {
    const { companyId, product, products, oldCode, explicitClearImg, explicitClearImg2 } = req.body || {};
    const slug = normalizeServerCompanySlug(companyId);
    if (!assertTenantAccess(req, res, slug)) return;
    const tenant = getTenantStore(slug);
    const now = Date.now();

    let renamedPrevImg = '';
    let renamedPrevImg2: string | undefined = undefined;
    if (oldCode) {
      const cleanOld = String(oldCode).trim().toLowerCase();
      const cleanNew = String(product?.code || '').trim().toLowerCase();
      if (cleanOld && isSafeRecordKey(cleanOld) && cleanOld !== cleanNew) {
        const oldEntry = tenant.inventory[cleanOld];
        if (oldEntry) {
          if (oldEntry.img && !isHubProxyImageUrl(oldEntry.img)) renamedPrevImg = oldEntry.img;
          if (oldEntry.img2 && !isHubProxyImageUrl(oldEntry.img2)) renamedPrevImg2 = oldEntry.img2;
        }
        delete tenant.inventory[cleanOld];
        invalidateSingleImageRestCache(slug, cleanOld);
        if (!tenant.explicitDeletedCodes.includes(cleanOld)) {
          tenant.explicitDeletedCodes.push(cleanOld);
        }
        if (!tenant.deletedCodes.includes(cleanOld)) {
          tenant.deletedCodes.push(cleanOld);
        }
      }
    }

    const isSingleExplicitSave = Boolean(product) && !Array.isArray(products);
    const listToSave = Array.isArray(products) ? products : product ? [product] : [];
    for (const rawP of listToSave) {
      if (!rawP || typeof rawP !== 'object' || !rawP.code) continue;
      const p = stripUnsafeKeys(rawP);
      const cleanCode = String(p.code).trim();
      const codeKey = cleanCode.toLowerCase();
      if (!isSafeRecordKey(codeKey)) continue;
      tenant.explicitDeletedCodes = tenant.explicitDeletedCodes.filter((c) => c !== codeKey);
      tenant.deletedCodes = tenant.deletedCodes.filter((c) => c !== codeKey);
      const prev = tenant.inventory[codeKey];
      const prevRealImg = prev?.img && !isHubProxyImageUrl(prev.img) ? prev.img : renamedPrevImg;
      const prevRealImg2 =
        prev?.img2 && !isHubProxyImageUrl(prev.img2) ? prev.img2 : renamedPrevImg2;

      let resolvedImg: string;
      if (isHubProxyImageUrl(p.img)) {
        resolvedImg = prevRealImg || '';
      } else if (typeof p.img === 'string' && p.img.trim()) {
        resolvedImg = p.img.trim();
        invalidateSingleImageRestCache(slug, codeKey);
      } else if (isSingleExplicitSave && Boolean(explicitClearImg) && 'img' in p && p.img === '') {
        resolvedImg = '';
        invalidateSingleImageRestCache(slug, codeKey);
      } else {
        resolvedImg = prevRealImg || '';
      }

      let resolvedImg2: string | undefined;
      if (isHubProxyImageUrl(p.img2)) {
        resolvedImg2 = prevRealImg2;
      } else if (typeof p.img2 === 'string' && p.img2.trim()) {
        resolvedImg2 = p.img2.trim();
        invalidateSingleImageRestCache(slug, codeKey);
      } else if (isSingleExplicitSave && Boolean(explicitClearImg2) && 'img2' in p && p.img2 === '') {
        resolvedImg2 = undefined;
        invalidateSingleImageRestCache(slug, codeKey);
      } else {
        resolvedImg2 = prevRealImg2;
      }

      tenant.inventory[codeKey] = {
        ...(prev || {}),
        ...p,
        companyId: slug,
        code: cleanCode,
        name: String(p.name || prev?.name || '').trim(),
        img: resolvedImg,
        img2: resolvedImg2,
        _remoteImageHint: false,
        updatedAt: now,
      };
    }

    const mergedList = cleanAndDeduplicateTenantInventory(tenant);
    tenant.updatedAt = now;
    syncDbMemory.updatedAt = now;
    schedulePersistSyncDb();
    broadcastTenantSyncEvent(slug, ['inventory'], now, getSyncClientId(req));

    return res.json({ ok: true, count: mergedList.length, updatedAt: now });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Product save error' });
  }
});

// 4. Direct Product Delete on Server
app.post('/api/cloud-sync/product-delete', requireAuthSession, (req, res) => {
  try {
    const { companyId, id, code } = req.body || {};
    const slug = normalizeServerCompanySlug(companyId);
    if (!assertTenantAccess(req, res, slug)) return;
    const tenant = getTenantStore(slug);
    const rawCode =
      code ||
      (typeof id === 'string' && id.includes('__') ? id.split('__').slice(1).join('__') : id) ||
      '';
    const cleanCode = String(rawCode).trim().toLowerCase();

    if (cleanCode && isSafeRecordKey(cleanCode)) {
      delete tenant.inventory[cleanCode];
      if (!tenant.explicitDeletedCodes.includes(cleanCode)) {
        tenant.explicitDeletedCodes.push(cleanCode);
      }
      if (!tenant.deletedCodes.includes(cleanCode)) {
        tenant.deletedCodes.push(cleanCode);
      }
    }
    if (id && !tenant.deletedIds.includes(String(id).trim())) {
      tenant.deletedIds.push(String(id).trim());
    }

    tenant.updatedAt = Date.now();
    syncDbMemory.updatedAt = tenant.updatedAt;
    schedulePersistSyncDb();
    broadcastTenantSyncEvent(slug, ['inventory'], tenant.updatedAt, getSyncClientId(req));

    return res.json({ ok: true, updatedAt: tenant.updatedAt });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Product delete error' });
  }
});

// 5. Bidirectional Sync for Secondary Collections (purchases, suppliers, sales, warehouses, settings, users)
app.post('/api/cloud-sync/collections', requireAuthSession, (req, res) => {
  try {
    const {
      companyId,
      suppliers,
      purchases,
      sales,
      auditHistory,
      users,
      warehouses,
      settings,
      posFinance,
      restaurant,
      recharges,
      companies,
      deleteSupplierId,
      deletePurchaseId,
      deleteSaleId,
      deleteUserId,
    } = req.body || {};

    const slug = normalizeServerCompanySlug(companyId);
    const session = assertTenantAccess(req, res, slug);
    if (!session) return;
    const isAdminOrSa = session.role === 'admin' || session.sa;
    const tenant = getTenantStore(slug);
    let changed = false;
    const changedScopes = new Set<string>();

    if (deleteSupplierId) {
      const delId = String(deleteSupplierId).trim();
      if (delId && isSafeRecordKey(delId)) {
        delete tenant.suppliers[delId];
        tenant.deletedSupplierIds = Array.from(
          new Set([...(tenant.deletedSupplierIds || []), delId])
        ).slice(-500);
        changed = true;
        changedScopes.add('suppliers');
      }
    }
    if (deletePurchaseId) {
      const delId = String(deletePurchaseId).trim();
      if (delId && isSafeRecordKey(delId)) {
        delete tenant.purchases[delId];
        tenant.deletedPurchaseIds = Array.from(
          new Set([...(tenant.deletedPurchaseIds || []), delId])
        ).slice(-500);
        changed = true;
        changedScopes.add('purchases');
      }
    }
    if (deleteSaleId) {
      const delId = String(deleteSaleId).trim();
      if (delId && isSafeRecordKey(delId)) {
        delete tenant.sales[delId];
        tenant.deletedSaleIds = Array.from(
          new Set([...(tenant.deletedSaleIds || []), delId])
        ).slice(-500);
        changed = true;
        changedScopes.add('sales');
      }
    }
    if (deleteUserId) {
      if (!isAdminOrSa) {
        recordSecurityEvent({
          type: 'privilege_escalation_attempt',
          severity: 'high',
          ip: getClientIp(req),
          companyId: session.cid,
          username: session.uname,
          path: '/api/cloud-sync/collections',
          detail: `Colaborador intentó eliminar usuario "${String(deleteUserId)}"`,
        });
        return res.status(403).json({ ok: false, error: 'Solo administradores pueden eliminar usuarios.' });
      }
      const delId = String(deleteUserId).trim();
      if (delId && isSafeRecordKey(delId)) {
        delete tenant.users[delId];
        tenant.deletedUserIds = Array.from(
          new Set([...(tenant.deletedUserIds || []), delId])
        ).slice(-500);
        changed = true;
        changedScopes.add('users');
      }
    }

    const deletedSaleSet = new Set(
      (tenant.deletedSaleIds || []).map((id) => String(id || '').trim()).filter(Boolean)
    );
    const deletedSupplierSet = new Set(
      (tenant.deletedSupplierIds || []).map((id) => String(id || '').trim()).filter(Boolean)
    );
    const deletedPurchaseSet = new Set(
      (tenant.deletedPurchaseIds || []).map((id) => String(id || '').trim()).filter(Boolean)
    );
    const deletedUserSet = new Set(
      (tenant.deletedUserIds || []).map((id) => String(id || '').trim()).filter(Boolean)
    );

    for (const delId of deletedSaleSet) {
      if (tenant.sales[delId]) {
        delete tenant.sales[delId];
        changed = true;
        changedScopes.add('sales');
      }
    }

    // Conflict-free smart merge for Sales (prevents stale cache from erasing newer credit abonos or edits)
    if (Array.isArray(sales)) {
      for (const rawItem of sales) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const item = stripUnsafeKeys(rawItem);
        const id = String(item.id || item.saleNumber || '').trim();
        if (!id || !isSafeRecordKey(id)) continue;
        if (deletedSaleSet.has(id)) continue;

        const prev = tenant.sales[id];
        if (!prev) {
          tenant.sales[id] = {
            ...item,
            companyId: slug,
            updatedAt: Number(item.updatedAt || item.timestamp || Date.now()),
          };
          changed = true;
          changedScopes.add('sales');
          continue;
        }

        const incUpd = Number(item.updatedAt || 0);
        const prevUpd = Number(prev.updatedAt || 0);
        const incPayLen = Array.isArray(item.creditPayments) ? item.creditPayments.length : 0;
        const prevPayLen = Array.isArray(prev.creditPayments) ? prev.creditPayments.length : 0;
        const incPaid = Number(item.amountPaid || 0);
        const prevPaid = Number(prev.amountPaid || 0);

        // Determine winner strictly: newer updatedAt wins; on tie (e.g. legacy records), prefer more abonos / higher paid
        let incomingWins = false;
        if (incUpd > prevUpd) {
          incomingWins = true;
        } else if (incUpd === prevUpd) {
          if (incPayLen > prevPayLen || (incPayLen === prevPayLen && incPaid > prevPaid)) {
            incomingWins = true;
          } else if (
            incUpd === 0 &&
            prevUpd === 0 &&
            item.status === 'cancelled' &&
            prev.status !== 'cancelled'
          ) {
            incomingWins = true;
          } else if (
            incPayLen === prevPayLen &&
            incPaid === prevPaid &&
            item.lastEditedAt &&
            item.lastEditedAt !== prev.lastEditedAt
          ) {
            incomingWins = true;
          }
        }

        // Union creditPayments safely if timestamps are close/equal so two devices adding abonos never lose one
        let mergedCreditPayments = incomingWins ? item.creditPayments : prev.creditPayments;
        if (
          incUpd === prevUpd &&
          (incPayLen > 0 || prevPayLen > 0) &&
          incPayLen !== prevPayLen
        ) {
          const payMap = new Map<string, any>();
          for (const p of [...(prev.creditPayments || []), ...(item.creditPayments || [])]) {
            if (p && p.id) payMap.set(String(p.id), p);
          }
          mergedCreditPayments = Array.from(payMap.values()).sort(
            (a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0)
          );
        }

        const primary = incomingWins ? item : prev;
        const secondary = incomingWins ? prev : item;
        const nextRec: Record<string, any> = {
          ...secondary,
          ...primary,
          companyId: slug,
          creditContract: primary.creditContract || secondary.creditContract,
          creditPayments: Array.isArray(mergedCreditPayments)
            ? mergedCreditPayments
            : primary.creditPayments || [],
          updatedAt: Math.max(incUpd, prevUpd, Number(prev.timestamp || item.timestamp || 0)),
        };

        if (JSON.stringify(nextRec) !== JSON.stringify(prev)) {
          tenant.sales[id] = nextRec;
          changed = true;
          changedScopes.add('sales');
        }
      }
    }

    const mergeRecordList = (
      targetMap: Record<string, any>,
      incomingList: any[] | undefined,
      scopeName: string,
      idField = 'id',
      isUsersCollection = false,
      blockedIds?: Set<string>
    ) => {
      if (!Array.isArray(incomingList)) return;
      for (const rawItem of incomingList) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const item = stripUnsafeKeys(rawItem);
        const id = String(item[idField] || item.code || item.invoiceNumber || item.saleNumber || '').trim();
        if (!id || !isSafeRecordKey(id)) continue;
        if (blockedIds && blockedIds.has(id)) continue;
        const prev = targetMap[id];
        const incUpd = Number(item.updatedAt || 0);
        const prevUpd = Number(prev?.updatedAt || 0);
        const incTs = Number(item.updatedAt || item.timestamp || 0);
        const prevTs = Number(prev?.updatedAt || prev?.timestamp || 0);

        const shouldAccept =
          !prev ||
          incUpd > prevUpd ||
          (incUpd === prevUpd && incTs > prevTs) ||
          (incUpd === 0 &&
            prevUpd === 0 &&
            item.status === 'cancelled' &&
            prev.status !== 'cancelled');

        if (shouldAccept) {
          const nextRec = {
            ...(prev || {}),
            ...item,
            companyId: slug,
            updatedAt: Math.max(incUpd, prevUpd, Number(item.timestamp || prev?.timestamp || 0)),
          };
          if (isUsersCollection) {
            nextRec.password = resolvePasswordWrite(item.password, prev?.password);
          }
          if (!prev || JSON.stringify(nextRec) !== JSON.stringify(prev)) {
            targetMap[id] = nextRec;
            changed = true;
            changedScopes.add(scopeName);
          }
        }
      }
    };

    mergeRecordList(tenant.suppliers, suppliers, 'suppliers', 'id', false, deletedSupplierSet);
    mergeRecordList(tenant.purchases, purchases, 'purchases', 'id', false, deletedPurchaseSet);
    if (!tenant.auditHistory) tenant.auditHistory = {};
    mergeRecordList(tenant.auditHistory, auditHistory, 'auditHistory', 'id', false);

    if (Array.isArray(users) && users.length > 0) {
      if (isAdminOrSa) {
        mergeRecordList(tenant.users, users, 'users', 'id', true, deletedUserSet);
      } else {
        recordSecurityEvent({
          type: 'privilege_escalation_attempt',
          severity: 'high',
          ip: getClientIp(req),
          companyId: session.cid,
          username: session.uname,
          path: '/api/cloud-sync/collections',
          detail: 'Colaborador intentó modificar lista de usuarios',
        });
      }
    }

    if (warehouses && typeof warehouses === 'object') {
      const safeWarehouses = stripUnsafeKeys(warehouses);
      const incTs = Number(safeWarehouses.updatedAt || 0);
      const prevTs = Number(tenant.warehouses?.updatedAt || 0);
      if (
        !tenant.warehouses ||
        incTs > prevTs ||
        (incTs === prevTs &&
          Array.isArray(safeWarehouses.transfers) &&
          safeWarehouses.transfers.length > (tenant.warehouses.transfers?.length || 0))
      ) {
        const nextWh = { ...safeWarehouses, companyId: slug };
        if (JSON.stringify(nextWh) !== JSON.stringify(tenant.warehouses)) {
          tenant.warehouses = nextWh;
          changed = true;
          changedScopes.add('warehouses');
        }
      }
    }

    if (settings && typeof settings === 'object') {
      if (isAdminOrSa) {
        const safeSettings = stripUnsafeKeys(settings);
        const incTs = Number(safeSettings.updatedAt || 0);
        const prevTs = Number(tenant.settings?.updatedAt || 0);
        if (!tenant.settings || incTs > prevTs || (incTs === 0 && prevTs === 0)) {
          const hashedPass = resolvePasswordWrite(
            safeSettings.accessPassword,
            tenant.settings?.accessPassword || syncDbMemory.companies[slug]?.adminPassword
          );
          const nextSettings = {
            ...safeSettings,
            companyId: slug,
            ...(hashedPass ? { accessPassword: hashedPass } : {}),
          };
          if (JSON.stringify(nextSettings) !== JSON.stringify(tenant.settings)) {
            tenant.settings = nextSettings;
            changed = true;
            changedScopes.add('settings');
          }
        }
      }
    }

    if (posFinance && typeof posFinance === 'object') {
      const safePosFinance = stripUnsafeKeys(posFinance);
      const incTs = Number(safePosFinance.updatedAt || 0);
      const prev = tenant.posFinance;
      const prevTs = Number(prev?.updatedAt || 0);
      if (!prev) {
        tenant.posFinance = { ...safePosFinance, companyId: slug };
        changed = true;
        changedScopes.add('posFinance');
      } else {
        const isIncomingNewer = incTs > prevTs;
        const primary = isIncomingNewer ? safePosFinance : prev;
        const secondary = isIncomingNewer ? prev : safePosFinance;

        // Per-account timestamp-aware merge for creditAccountControls (preserves GPS, collectors, dates across devices)
        const mergedControls: Record<string, any> = {};
        const prevControls = prev.creditAccountControls || {};
        const incControls = safePosFinance.creditAccountControls || {};
        const allCtrlKeys = new Set([...Object.keys(prevControls), ...Object.keys(incControls)]);
        for (const key of allCtrlKeys) {
          const pCtrl = prevControls[key];
          const iCtrl = incControls[key];
          if (pCtrl && !iCtrl) {
            mergedControls[key] = pCtrl;
          } else if (iCtrl && !pCtrl) {
            mergedControls[key] = iCtrl;
          } else if (pCtrl && iCtrl) {
            const pCtrlTs = Number(pCtrl.updatedAt || 0);
            const iCtrlTs = Number(iCtrl.updatedAt || 0);
            if (iCtrlTs > pCtrlTs) {
              mergedControls[key] = { ...pCtrl, ...iCtrl };
            } else if (pCtrlTs > iCtrlTs) {
              mergedControls[key] = { ...iCtrl, ...pCtrl };
            } else {
              mergedControls[key] = isIncomingNewer
                ? { ...pCtrl, ...iCtrl }
                : { ...iCtrl, ...pCtrl };
            }
          }
        }

        const alertMap = new Map<string, any>();
        for (const a of [
          ...(secondary.routeCollectorAlerts || []),
          ...(primary.routeCollectorAlerts || []),
        ]) {
          if (a && a.id) {
            const existing = alertMap.get(a.id);
            if (!existing || a.status === 'reviewed') {
              alertMap.set(a.id, a);
            }
          }
        }
        const mergedAlerts = Array.from(alertMap.values())
          .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))
          .slice(0, 300);

        const shiftMap = new Map<string, any>();
        for (const s of [...(secondary.shifts || []), ...(primary.shifts || [])]) {
          if (s && s.id) {
            const existing = shiftMap.get(s.id);
            if (
              !existing ||
              s.status === 'closed' ||
              (s.cashMovements?.length || 0) > (existing.cashMovements?.length || 0)
            ) {
              shiftMap.set(s.id, s);
            }
          }
        }
        const mergedShifts = Array.from(shiftMap.values()).sort(
          (a, b) => (Number(b.openedAt) || 0) - (Number(a.openedAt) || 0)
        );

        const expMap = new Map<string, any>();
        for (const e of [...(secondary.expenses || []), ...(primary.expenses || [])]) {
          if (e && e.id) expMap.set(e.id, e);
        }
        const mergedExpenses = Array.from(expMap.values()).sort(
          (a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)
        );

        const quotationMap = new Map<string, any>();
        for (const q of [...(secondary.quotations || []), ...(primary.quotations || [])]) {
          if (!q || !q.id) continue;
          const existing = quotationMap.get(q.id);
          if (!existing) {
            quotationMap.set(q.id, q);
          } else {
            const exTs = Number(existing.updatedAt || existing.createdAt || 0);
            const qTs = Number(q.updatedAt || q.createdAt || 0);
            if (qTs > exTs || (q.status === 'converted' && existing.status !== 'converted')) {
              quotationMap.set(q.id, q);
            }
          }
        }
        const mergedQuotations = Array.from(quotationMap.values()).sort(
          (a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)
        );

        // Merge enabledCollectorUsernames from primary + any assigned collectors in creditAccountControls
        const collectorSet = new Set<string>(
          (primary.routeCollectorConfig?.enabledCollectorUsernames ||
            secondary.routeCollectorConfig?.enabledCollectorUsernames ||
            [])
            .map((u: any) => String(u || '').trim().toLowerCase().replace(/^@+/, ''))
            .filter(Boolean)
        );
        for (const ctrl of Object.values(mergedControls)) {
          if (ctrl?.assignedCollectorUsername) {
            collectorSet.add(
              String(ctrl.assignedCollectorUsername).trim().toLowerCase().replace(/^@+/, '')
            );
          }
        }

        const mergedPosFinance = {
          ...secondary,
          ...primary,
          companyId: slug,
          shifts: mergedShifts,
          expenses: mergedExpenses,
          quotations: mergedQuotations,
          creditAccountControls: mergedControls,
          routeCollectorAlerts: mergedAlerts,
          routeCollectorConfig: {
            ...(secondary.routeCollectorConfig || {}),
            ...(primary.routeCollectorConfig || {}),
            enabledCollectorUsernames: Array.from(collectorSet),
          },
          updatedAt: Math.max(incTs, prevTs, 1),
        };

        if (JSON.stringify(mergedPosFinance) !== JSON.stringify(prev)) {
          tenant.posFinance = mergedPosFinance;
          changed = true;
          changedScopes.add('posFinance');
        }
      }
    }

    if (restaurant && typeof restaurant === 'object') {
      const safeRestaurant = stripUnsafeKeys(restaurant);
      const incTs = Number(safeRestaurant.updatedAt || 0);
      const prev = tenant.restaurant;
      const prevTs = Number(prev?.updatedAt || 0);
      if (!prev || incTs > prevTs) {
        const nextRest = { ...safeRestaurant, companyId: slug };
        if (JSON.stringify(nextRest) !== JSON.stringify(prev)) {
          tenant.restaurant = nextRest;
          changed = true;
          changedScopes.add('restaurant');
        }
      }
    }

    if (recharges && typeof recharges === 'object') {
      const safeRecharges = stripUnsafeKeys(recharges);
      const incTs = Number(safeRecharges.updatedAt || 0);
      const prev = tenant.recharges;
      const prevTs = Number(prev?.updatedAt || 0);
      if (!prev || incTs >= prevTs) {
        const nextRech = { ...safeRecharges, companyId: slug };
        if (JSON.stringify(nextRech) !== JSON.stringify(prev)) {
          tenant.recharges = nextRech;
          changed = true;
          changedScopes.add('recharges');
        }
      }
    }

    if (Array.isArray(companies) && companies.length > 0) {
      if (session.sa || isAdminOrSa) {
        for (const rawComp of companies) {
          if (rawComp && rawComp.slug) {
            const comp = stripUnsafeKeys(rawComp);
            const cSlug = normalizeServerCompanySlug(comp.slug);
            if (!isSafeRecordKey(cSlug)) continue;
            if (!session.sa && cSlug !== slug) continue;
            const prevComp = syncDbMemory.companies[cSlug];
            const incCompTs = Number(comp.updatedAt || 0);
            const prevCompTs = Number(prevComp?.updatedAt || 0);
            if (prevComp && incCompTs > 0 && prevCompTs > 0 && incCompTs < prevCompTs) {
              continue;
            }
            const nextComp: Record<string, any> = {
              ...(prevComp || {}),
              ...comp,
              updatedAt: Math.max(incCompTs, prevCompTs, Date.now()),
              adminPassword: resolvePasswordWrite(
                comp.adminPassword,
                prevComp?.adminPassword,
                cSlug === 'gosen' ? 'GOSEN2026' : cSlug === 'tiendagyg' ? 'GYG2026' : 'ADMIN2026'
              ),
            };
            delete nextComp._isDefaultFallback;
            if (!prevComp || JSON.stringify(nextComp) !== JSON.stringify(prevComp)) {
              syncDbMemory.companies[cSlug] = nextComp;
              changed = true;
              changedScopes.add('companies');
            }
          }
        }
      }
    }

    if (changed) {
      tenant.updatedAt = Date.now();
      syncDbMemory.updatedAt = tenant.updatedAt;
      schedulePersistSyncDb();
      broadcastTenantSyncEvent(
        slug,
        Array.from(changedScopes),
        tenant.updatedAt,
        getSyncClientId(req)
      );
    }

    const scopedCompanies = session.sa
      ? Object.values(syncDbMemory.companies).map(redactCompanyForResponse)
      : syncDbMemory.companies[slug]
      ? [redactCompanyForResponse(syncDbMemory.companies[slug])]
      : [];

    const scopedAllUsers = session.sa
      ? Object.entries(syncDbMemory.tenants).flatMap(([tSlug, tData]) =>
          Object.values(tData.users || {}).map((u: any) =>
            redactUserForResponse({
              ...u,
              companyId: u.companyId || tSlug,
            })
          )
        )
      : [];

    return res.json({
      ok: true,
      companyId: slug,
      suppliers: Object.values(tenant.suppliers).sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''))
      ),
      purchases: Object.values(tenant.purchases).sort(
        (a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)
      ),
      sales: Object.values(tenant.sales).sort(
        (a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)
      ),
      auditHistory: Object.values(tenant.auditHistory || {}).sort(
        (a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0)
      ),
      deletedSaleIds: tenant.deletedSaleIds || [],
      deletedSupplierIds: tenant.deletedSupplierIds || [],
      deletedPurchaseIds: tenant.deletedPurchaseIds || [],
      deletedUserIds: tenant.deletedUserIds || [],
      users: isAdminOrSa
        ? Object.values(tenant.users)
            .map(redactUserForResponse)
            .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
        : [],
      allUsers: scopedAllUsers,
      warehouses: tenant.warehouses,
      settings: redactSettingsForResponse(tenant.settings),
      posFinance: tenant.posFinance,
      restaurant: tenant.restaurant,
      recharges: tenant.recharges || null,
      companies: scopedCompanies,
      updatedAt: tenant.updatedAt,
    });
  } catch (err: any) {
    console.error('Error in /api/cloud-sync/collections:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Collections sync error' });
  }
});

// Dev / Prod Vite configuration
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  // Serve /sw.js directly before Vite middleware so it never stalls or 502s during dev warmup
  app.get('/sw.js', (_req, res) => {
    const prodSw = path.resolve(__dirname, 'dist', 'sw.js');
    const publicSw = path.resolve(__dirname, 'public', 'sw.js');
    const swPath = isProd && fs.existsSync(prodSw) ? prodSw : publicSw;
    if (!fs.existsSync(swPath)) {
      return res.status(404).end();
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Service-Worker-Allowed', '/');
    return res.sendFile(swPath);
  });

  // Serve public/assets with aggressive caching in both dev and prod
  const publicAssetsPath = path.resolve(__dirname, 'public', 'assets');
  if (fs.existsSync(publicAssetsPath)) {
    app.use(
      '/assets',
      express.static(publicAssetsPath, {
        maxAge: '365d',
        immutable: true,
        setHeaders: (res) => {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      })
    );
  }

  let viteReady: Promise<void> = Promise.resolve();

  if (!isProd) {
    // In dev, mount Vite middleware asynchronously via readiness promise and ignore .data/ writes
    let viteMiddleware: any = null;
    viteReady = (async () => {
      const { createServer } = await import('vite');
      const vite = await createServer({
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
          watch: {
            ignored: ['**/.data/**', '**/bridge-impresora/**'],
          },
        },
        appType: 'spa',
      });
      viteMiddleware = vite.middlewares;
    })();

    app.use(async (req, res, next) => {
      try {
        if (!viteMiddleware) {
          await viteReady;
        }
        return viteMiddleware(req, res, next);
      } catch (err) {
        return next(err);
      }
    });
  } else {
    // In prod, serve static dist with optimal cache policy
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          maxAge: '365d',
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('.html') || filePath.endsWith('sw.js') || filePath.endsWith('manifest.json')) {
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            } else if (
              /\.(js|css|webp|png|jpg|jpeg|svg|ico|woff2?|ttf)$/i.test(filePath)
            ) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
          },
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.resolve(distPath, 'index.html'));
      });
    }
  }

  // Bind port 3000 immediately so the platform health check never times out during cold start
  app.listen(port, '0.0.0.0', () => {
    console.log(`StockMaster Server listening on http://0.0.0.0:${port}`);
    // Defer Firestore background pre-hydration until Vite is ready so startup stays fast and low-memory
    viteReady
      .then(() => {
        setTimeout(() => {
          hydrateAuthFromFirestoreRest(true).catch(() => {});
        }, isProd ? 500 : 3000);
      })
      .catch(() => {});
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
