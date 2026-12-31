import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Cryptographic signing keys: strictly from server env or ephemeral in-memory CSPRNG fallback.
const NFC_SECRET = process.env.MKK_NFC_SECRET || crypto.randomBytes(32).toString('hex');
const BRIDGE_SECRET = process.env.MKK_BRIDGE_SECRET || crypto.randomBytes(32).toString('hex');
const RECEIPT_SECRET = process.env.MKK_RECEIPT_SECRET || NFC_SECRET;
const SESSION_SECRET = process.env.MKK_SESSION_SECRET || NFC_SECRET;

// Replay-protection store for consumed NFC nonces (TTL: 15 minutes).
const consumedNonces = new Map<string, number>();
const NONCE_TTL_MS = 15 * 60 * 1000;

// In-memory rate limiter for PIN / MKK-kod verification endpoints.
const attemptLimits = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX = 10;

// In-memory registry mirroring parent-created child accounts (hashed secrets only).
type ServerLicenseType = 'none' | 'a_traktor' | 'moped_klass_2' | 'b_kort' | 'am';

interface ChildRegistryEntry {
  childId: string;
  ownerId: string;
  childCode: string;
  displayName: string;
  parentName: string;
  guardian1Name: string;
  guardian1Phone: string;
  guardian2Name: string;
  guardian2Phone: string;
  birthYear: number;
  idCardNumber: string;
  idCardActive: boolean;
  licenseType: ServerLicenseType;
  licenseNumber: string;
  cardLast4: string;
  cardMaskedNumber: string;
  cardStatus: 'active' | 'frozen';
  ageGroup: 'child' | 'youth';
  pinHash: string;
  pinSalt: string;
  mkkCodeHash: string;
  mkkCodeSalt: string;
  balance: number;
  weeklyAllowance: number;
  spendingLimit: number;
  status: 'active' | 'paused';
  updatedAt: number;
}

interface ChildFeedNewsItem {
  id: string;
  title: string;
  summary: string;
  category: string;
  authorName: string;
  imageUrl?: string;
}

interface ChildFeedBusinessItem {
  id: string;
  name: string;
  category: string;
  description: string;
  status: string;
}

interface ChildPoliceNote {
  id: string;
  childId: string;
  childName: string;
  title: string;
  description: string;
  createdAt: string;
}

interface MkkCodeSnapshot {
  phone: string;
  membershipTier: string;
  memberNumber: string;
  totalBalance: number;
  accounts: { name: string; accountNumber: string; accountType: string; balance: number; status: string }[];
  cards: { cardLabel: string; maskedNumber: string; last4: string; status: string }[];
  children: { displayName: string; childCode: string; balance: number; idCardActive: boolean; licenseType: string }[];
  policeReports?: { id: string; title: string; description: string; category: string; status: string; createdAt: string }[];
  insuranceCases?: { id: string; title: string; caseType: string; description: string; status: string; createdAt: string }[];
  events?: { id: string; title: string; eventDate: string; eventTime: string; location: string }[];
  transactions?: {
    id: string;
    fromLabel: string;
    toLabel: string;
    amount: number;
    channel: string;
    note: string;
    receiptHash: string;
    createdAt: string;
  }[];
}

interface MkkCodeRegistryEntry {
  uid: string;
  email: string;
  displayName: string;
  mkkNumber: string;
  codeHash: string;
  codeSalt: string;
  snapshot?: MkkCodeSnapshot;
  updatedAt: number;
}

interface JobApplicationRecord {
  id: string;
  caseNumber: string;
  ownerId: string;
  applicantName: string;
  email: string;
  phone: string;
  department: string;
  position: string;
  experience: string;
  motivation: string;
  status: 'submitted' | 'reviewing' | 'approved' | 'rejected';
  reviewerNote: string;
  createdAt: string;
}

let cachedFeedNews: ChildFeedNewsItem[] = [];
let cachedFeedBusinesses: ChildFeedBusinessItem[] = [];
let childPoliceNotes: ChildPoliceNote[] = [];
let jobApplications: JobApplicationRecord[] = [];

const VALID_LICENSE_TYPES: ReadonlySet<string> = new Set(['none', 'a_traktor', 'moped_klass_2', 'b_kort', 'am']);

const childRegistry = new Map<string, ChildRegistryEntry>();
const childIdToCode = new Map<string, string>();
const mkkCodeRegistry = new Map<string, MkkCodeRegistryEntry>();
const CHILD_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const DATA_DIR = path.resolve(__dirname, '.mkk-data');
const REGISTRY_FILE = path.join(DATA_DIR, 'registry.json');

function loadRegistryFromDisk() {
  try {
    if (!fs.existsSync(REGISTRY_FILE)) return;
    const raw = fs.readFileSync(REGISTRY_FILE, 'utf8');
    const parsed = JSON.parse(raw) as {
      children?: ChildRegistryEntry[];
      mkkCodes?: MkkCodeRegistryEntry[];
      news?: ChildFeedNewsItem[];
      businesses?: ChildFeedBusinessItem[];
      policeNotes?: ChildPoliceNote[];
      jobApplications?: JobApplicationRecord[];
    };
    if (Array.isArray(parsed.children)) {
      for (const entry of parsed.children) {
        if (entry?.childCode && entry?.childId && entry?.ownerId && entry?.pinHash && entry?.pinSalt) {
          childRegistry.set(entry.childCode, entry);
          childIdToCode.set(entry.childId, entry.childCode);
        }
      }
    }
    if (Array.isArray(parsed.mkkCodes)) {
      for (const entry of parsed.mkkCodes) {
        if (entry?.uid && entry?.codeHash && entry?.codeSalt) {
          mkkCodeRegistry.set(entry.uid, entry);
        }
      }
    }
    if (Array.isArray(parsed.news)) cachedFeedNews = parsed.news.slice(0, 20);
    if (Array.isArray(parsed.businesses)) cachedFeedBusinesses = parsed.businesses.slice(0, 25);
    if (Array.isArray(parsed.policeNotes)) childPoliceNotes = parsed.policeNotes.slice(0, 200);
    if (Array.isArray(parsed.jobApplications)) jobApplications = parsed.jobApplications.slice(0, 300);
  } catch (err) {
    console.error('Could not load registry from disk:', err);
  }
}

function saveRegistryToDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const payload = JSON.stringify({
      children: Array.from(childRegistry.values()),
      mkkCodes: Array.from(mkkCodeRegistry.values()),
      news: cachedFeedNews.slice(0, 20),
      businesses: cachedFeedBusinesses.slice(0, 25),
      policeNotes: childPoliceNotes.slice(0, 200),
      jobApplications: jobApplications.slice(0, 300),
    });
    const tmpFile = `${REGISTRY_FILE}.tmp`;
    fs.writeFileSync(tmpFile, payload, 'utf8');
    fs.renameSync(tmpFile, REGISTRY_FILE);
  } catch (err) {
    console.error('Could not persist registry to disk:', err);
  }
}

loadRegistryFromDisk();

function cleanupNonces() {
  const now = Date.now();
  for (const [nonce, expiresAt] of consumedNonces.entries()) {
    if (expiresAt <= now) consumedNonces.delete(nonce);
  }
  for (const [key, entry] of attemptLimits.entries()) {
    if (entry.resetAt <= now) attemptLimits.delete(key);
  }
}

function checkRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  cleanupNonces();
  const now = Date.now();
  const current = attemptLimits.get(key);
  if (!current || current.resetAt <= now) {
    attemptLimits.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (current.count >= RATE_LIMIT_MAX) {
    return { allowed: false, retryAfterSec: Math.ceil((current.resetAt - now) / 1000) };
  }
  current.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function clearRateLimit(key: string) {
  attemptLimits.delete(key);
}

function hashSecret(code: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(code, salt, 64).toString('hex');
  return { salt, hash };
}

function verifySecret(code: string, salt: string, expectedHash: string): boolean {
  if (!salt || !expectedHash) return false;
  try {
    const derived = crypto.scryptSync(code, salt, 64).toString('hex');
    return timingSafeHexEqual(derived, expectedHash);
  } catch {
    return false;
  }
}

function isValidNumericCode(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4,8}$/.test(value.trim());
}

function normalizeChildCode(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
}

function signChildToken(childId: string, childCode: string, ownerId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ childId, childCode, ownerId, exp: Date.now() + CHILD_SESSION_TTL_MS }),
    'utf8',
  ).toString('base64url');
  const sig = hmacSign(SESSION_SECRET, payload);
  return `${payload}.${sig}`;
}

function verifyChildToken(authHeader: string | undefined): { childId: string; childCode: string; ownerId: string } | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expected = hmacSign(SESSION_SECRET, payloadB64);
  if (!timingSafeHexEqual(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      childId?: string;
      childCode?: string;
      ownerId?: string;
      exp?: number;
    };
    if (!parsed.childId || !parsed.childCode || !parsed.ownerId || typeof parsed.exp !== 'number') return null;
    if (parsed.exp <= Date.now()) return null;
    return { childId: parsed.childId, childCode: parsed.childCode, ownerId: parsed.ownerId };
  } catch {
    return null;
  }
}

function signCodeSessionToken(uid: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ kind: 'mkk_code', uid, email, exp: Date.now() + CHILD_SESSION_TTL_MS }),
    'utf8',
  ).toString('base64url');
  const sig = hmacSign(SESSION_SECRET, payload);
  return `${payload}.${sig}`;
}

function verifyCodeSessionToken(authHeader: string | undefined): { uid: string; email: string } | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expected = hmacSign(SESSION_SECRET, payloadB64);
  if (!timingSafeHexEqual(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      kind?: string;
      uid?: string;
      email?: string;
      exp?: number;
    };
    if (parsed.kind !== 'mkk_code' || !parsed.uid || typeof parsed.exp !== 'number') return null;
    if (parsed.exp <= Date.now()) return null;
    return { uid: parsed.uid, email: parsed.email || '' };
  } catch {
    return null;
  }
}

function sanitizeCodeSnapshot(raw: unknown): MkkCodeSnapshot | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const s = raw as Record<string, unknown>;
  const safeNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(v, 1_000_000_000)) : 0);
  const accounts = Array.isArray(s.accounts)
    ? s.accounts.slice(0, 20).map((item) => {
        const a = (item || {}) as Record<string, unknown>;
        return {
          name: typeof a.name === 'string' ? a.name.slice(0, 64) : 'MKP-konto',
          accountNumber: typeof a.accountNumber === 'string' ? a.accountNumber.slice(0, 32) : '',
          accountType: typeof a.accountType === 'string' ? a.accountType.slice(0, 24) : 'personal',
          balance: safeNum(a.balance),
          status: typeof a.status === 'string' ? a.status.slice(0, 24) : 'active',
        };
      })
    : [];
  const cards = Array.isArray(s.cards)
    ? s.cards.slice(0, 20).map((item) => {
        const c = (item || {}) as Record<string, unknown>;
        const last4 = typeof c.last4 === 'string' ? c.last4.slice(0, 4) : '0000';
        return {
          cardLabel: typeof c.cardLabel === 'string' ? c.cardLabel.slice(0, 64) : 'Marsvinspay',
          maskedNumber: typeof c.maskedNumber === 'string' ? c.maskedNumber.slice(0, 24) : `5390 •••• •••• ${last4}`,
          last4,
          status: typeof c.status === 'string' ? c.status.slice(0, 24) : 'active',
        };
      })
    : [];
  const children = Array.isArray(s.children)
    ? s.children.slice(0, 20).map((item) => {
        const ch = (item || {}) as Record<string, unknown>;
        return {
          displayName: typeof ch.displayName === 'string' ? ch.displayName.slice(0, 80) : 'Barn',
          childCode: typeof ch.childCode === 'string' ? ch.childCode.slice(0, 24) : '',
          balance: safeNum(ch.balance),
          idCardActive: ch.idCardActive !== false,
          licenseType: typeof ch.licenseType === 'string' && VALID_LICENSE_TYPES.has(ch.licenseType) ? ch.licenseType : 'none',
        };
      })
    : [];
  const policeReports = Array.isArray(s.policeReports)
    ? s.policeReports.slice(0, 40).map((item) => {
        const r = (item || {}) as Record<string, unknown>;
        return {
          id: typeof r.id === 'string' ? r.id.slice(0, 64) : `pol_${Date.now()}`,
          title: typeof r.title === 'string' ? r.title.slice(0, 100) : '',
          description: typeof r.description === 'string' ? r.description.slice(0, 1000) : '',
          category: typeof r.category === 'string' ? r.category.slice(0, 48) : 'Anmälan',
          status: typeof r.status === 'string' ? r.status.slice(0, 24) : 'received',
          createdAt: typeof r.createdAt === 'string' ? r.createdAt.slice(0, 40) : new Date().toISOString(),
        };
      })
    : undefined;
  const insuranceCases = Array.isArray(s.insuranceCases)
    ? s.insuranceCases.slice(0, 40).map((item) => {
        const r = (item || {}) as Record<string, unknown>;
        return {
          id: typeof r.id === 'string' ? r.id.slice(0, 64) : `ins_${Date.now()}`,
          title: typeof r.title === 'string' ? r.title.slice(0, 100) : '',
          caseType: typeof r.caseType === 'string' ? r.caseType.slice(0, 32) : 'application',
          description: typeof r.description === 'string' ? r.description.slice(0, 1000) : '',
          status: typeof r.status === 'string' ? r.status.slice(0, 24) : 'submitted',
          createdAt: typeof r.createdAt === 'string' ? r.createdAt.slice(0, 40) : new Date().toISOString(),
        };
      })
    : undefined;
  const events = Array.isArray(s.events)
    ? s.events.slice(0, 40).map((item) => {
        const r = (item || {}) as Record<string, unknown>;
        return {
          id: typeof r.id === 'string' ? r.id.slice(0, 64) : `evt_${Date.now()}`,
          title: typeof r.title === 'string' ? r.title.slice(0, 100) : '',
          eventDate: typeof r.eventDate === 'string' ? r.eventDate.slice(0, 16) : '',
          eventTime: typeof r.eventTime === 'string' ? r.eventTime.slice(0, 8) : '12:00',
          location: typeof r.location === 'string' ? r.location.slice(0, 120) : '',
        };
      })
    : undefined;
  const transactions = Array.isArray(s.transactions)
    ? s.transactions.slice(0, 60).map((item) => {
        const r = (item || {}) as Record<string, unknown>;
        return {
          id: typeof r.id === 'string' ? r.id.slice(0, 64) : `tx_${Date.now()}`,
          fromLabel: typeof r.fromLabel === 'string' ? r.fromLabel.slice(0, 80) : '',
          toLabel: typeof r.toLabel === 'string' ? r.toLabel.slice(0, 80) : '',
          amount: safeNum(r.amount),
          channel: typeof r.channel === 'string' ? r.channel.slice(0, 24) : 'swish',
          note: typeof r.note === 'string' ? r.note.slice(0, 200) : '',
          receiptHash: typeof r.receiptHash === 'string' ? r.receiptHash.slice(0, 64) : '',
          createdAt: typeof r.createdAt === 'string' ? r.createdAt.slice(0, 40) : new Date().toISOString(),
        };
      })
    : undefined;
  return {
    phone: typeof s.phone === 'string' ? s.phone.trim().slice(0, 32) : '',
    membershipTier: typeof s.membershipTier === 'string' ? s.membershipTier.slice(0, 24) : 'standard',
    memberNumber: typeof s.memberNumber === 'string' ? s.memberNumber.slice(0, 32) : '',
    totalBalance: safeNum(s.totalBalance),
    accounts,
    cards,
    children,
    ...(policeReports ? { policeReports } : {}),
    ...(insuranceCases ? { insuranceCases } : {}),
    ...(events ? { events } : {}),
    ...(transactions ? { transactions } : {}),
  };
}

function toPublicChildSession(entry: ChildRegistryEntry, token: string) {
  return {
    token,
    childId: entry.childId,
    childCode: entry.childCode,
    displayName: entry.displayName,
    parentName: entry.parentName,
    guardian1Name: entry.guardian1Name,
    guardian1Phone: entry.guardian1Phone,
    guardian2Name: entry.guardian2Name,
    guardian2Phone: entry.guardian2Phone,
    birthYear: entry.birthYear,
    idCardNumber: entry.idCardNumber,
    idCardActive: entry.idCardActive,
    licenseType: entry.licenseType,
    licenseNumber: entry.licenseNumber,
    cardLast4: entry.cardLast4,
    cardMaskedNumber: entry.cardMaskedNumber,
    cardStatus: entry.cardStatus,
    ageGroup: entry.ageGroup,
    balance: entry.balance,
    weeklyAllowance: entry.weeklyAllowance,
    spendingLimit: entry.spendingLimit,
    hasMkkCode: Boolean(entry.mkkCodeHash && entry.mkkCodeSalt),
  };
}

function hmacSign(secret: string, payload: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function isNonEmptyString(value: unknown, maxLen = 160): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLen;
}

function isFinitePositive(value: unknown, max = 1_000_000_000): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= max;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '128kb' }));

  // Basic security headers compatible with iframe preview.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health & system metadata endpoint.
  app.get('/api/health', (_req: Request, res: Response) => {
    cleanupNonces();
    res.json({
      ok: true,
      service: 'mitt-mkk-backend',
      currency: 'MKP',
      nfcSigningConfigured: true,
      bridgeSecretFromEnv: Boolean(process.env.MKK_BRIDGE_SECRET),
      activeReplayGuardCount: consumedNonces.size,
      timestamp: new Date().toISOString(),
    });
  });

  // Downloadable TWA manifest for generating a real signed Android .apk with Bubblewrap / PWABuilder.
  app.get('/api/mkk/android/twa-manifest.json', (req: Request, res: Response) => {
    const forwardedProto = req.header('x-forwarded-proto');
    const proto = forwardedProto ? forwardedProto.split(',')[0].trim() : req.protocol || 'https';
    const host = (req.header('x-forwarded-host') || req.get('host') || 'localhost:3000').split(',')[0].trim();
    const origin = `${proto}://${host}`;
    res.setHeader('Content-Disposition', 'attachment; filename="twa-manifest.json"');
    res.json({
      packageId: 'se.mittmkk.app',
      host,
      name: 'Mitt MKK',
      launcherName: 'Mitt MKK',
      display: 'standalone',
      themeColor: '#050914',
      navigationColor: '#050914',
      navigationColorDark: '#050914',
      backgroundColor: '#050914',
      enableNotifications: true,
      startUrl: '/',
      iconUrl: `${origin}/pwa-512x512.png`,
      maskableIconUrl: `${origin}/pwa-maskable-512x512.png`,
      splashScreenFadeOutDuration: 300,
      signingKey: { path: './android.keystore', alias: 'mitt-mkk' },
      appVersionName: '1.0.0',
      appVersionCode: 1,
      shortcuts: [],
      generatorApp: 'bubblewrap-cli',
      webManifestUrl: `${origin}/manifest.webmanifest`,
      fallbackType: 'customtabs',
      orientation: 'portrait',
    });
  });

  // Issue a short-lived signed NFC payment challenge token (prevents raw PAN/card trust).
  app.post('/api/mkk/nfc/challenge', (req: Request, res: Response) => {
    const { cardTokenId, amount, terminalCode } = req.body ?? {};
    if (!isNonEmptyString(cardTokenId, 80) || !isFinitePositive(amount, 500_000) || !isNonEmptyString(terminalCode, 32)) {
      res.status(400).json({ error: 'Ogiltig NFC-förfrågan. Kontrollera korttoken, belopp och terminal.' });
      return;
    }

    const nonce = crypto.randomBytes(16).toString('hex');
    const expiresAt = Date.now() + 5 * 60 * 1000;
    const roundedAmount = Math.round(amount * 100) / 100;
    const canonical = `${cardTokenId}|${roundedAmount}|${terminalCode.trim()}|${nonce}|${expiresAt}`;
    const signature = hmacSign(NFC_SECRET, canonical);

    res.json({
      cardTokenId,
      amount: roundedAmount,
      terminalCode: terminalCode.trim(),
      nonce,
      expiresAt,
      signature,
      idempotencyKey: `nfc_${nonce}`,
    });
  });

  // Verify and consume an NFC payment token atomically (double-payment protection).
  app.post('/api/mkk/nfc/verify', (req: Request, res: Response) => {
    cleanupNonces();
    const { cardTokenId, amount, terminalCode, nonce, expiresAt, signature } = req.body ?? {};

    if (
      !isNonEmptyString(cardTokenId, 80) ||
      !isFinitePositive(amount, 500_000) ||
      !isNonEmptyString(terminalCode, 32) ||
      !isNonEmptyString(nonce, 64) ||
      typeof expiresAt !== 'number' ||
      !isNonEmptyString(signature, 128)
    ) {
      res.status(400).json({ verified: false, error: 'Saknade NFC-verifieringsfält.' });
      return;
    }

    if (Date.now() > expiresAt) {
      res.status(409).json({ verified: false, error: 'NFC-sessionen har löpt ut. Försök igen.' });
      return;
    }

    if (consumedNonces.has(nonce)) {
      res.status(409).json({ verified: false, error: 'Betalningen har redan behandlats (skydd mot dubbelbetalning).' });
      return;
    }

    const roundedAmount = Math.round(amount * 100) / 100;
    const canonical = `${cardTokenId}|${roundedAmount}|${terminalCode.trim()}|${nonce}|${expiresAt}`;
    const expectedSig = hmacSign(NFC_SECRET, canonical);

    if (!timingSafeHexEqual(signature, expectedSig)) {
      res.status(401).json({ verified: false, error: 'Ogiltig NFC-signatur.' });
      return;
    }

    consumedNonces.set(nonce, Date.now() + NONCE_TTL_MS);
    const receiptHash = hmacSign(RECEIPT_SECRET, `receipt|nfc|${nonce}|${roundedAmount}|${Date.now()}`).slice(0, 32);

    res.json({
      verified: true,
      idempotencyKey: `nfc_${nonce}`,
      receiptHash,
      verifiedAt: new Date().toISOString(),
    });
  });

  // Server-side scrypt hashing for personal MKK-kod and parent-created child PINs.
  app.post('/api/mkk/auth/hash-code', (req: Request, res: Response) => {
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!isValidNumericCode(rawCode)) {
      res.status(400).json({ error: 'Koden måste bestå av 4–8 siffror.' });
      return;
    }
    const { salt, hash } = hashSecret(rawCode);
    res.json({ salt, hash });
  });

  // Rate-limited scrypt verification for MKK-kod unlock.
  app.post('/api/mkk/auth/verify-code', (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rateKey = `verify:${clientIp}`;
    const limit = checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        verified: false,
        error: `För många försök. Vänta ${limit.retryAfterSec} sekunder och försök igen.`,
      });
      return;
    }

    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const salt = typeof req.body?.salt === 'string' ? req.body.salt.trim() : '';
    const hash = typeof req.body?.hash === 'string' ? req.body.hash.trim() : '';
    if (!isValidNumericCode(rawCode) || !isNonEmptyString(salt, 128) || !isNonEmptyString(hash, 256)) {
      res.status(400).json({ verified: false, error: 'Ange en giltig 4–8-siffrig kod.' });
      return;
    }

    const verified = verifySecret(rawCode, salt, hash);
    if (!verified) {
      res.status(401).json({ verified: false, error: 'Felaktig MKK-kod.' });
      return;
    }

    clearRateLimit(rateKey);
    res.json({ verified: true });
  });

  // Persist a user's hashed MKK-kod (never plaintext) so it survives reloads/restarts.
  app.post('/api/mkk/auth/register-code', (req: Request, res: Response) => {
    const b = req.body ?? {};
    const uid = isNonEmptyString(b.uid, 128) ? b.uid.trim() : '';
    const codeHash = isNonEmptyString(b.codeHash, 256) ? b.codeHash.trim() : '';
    const codeSalt = isNonEmptyString(b.codeSalt, 128) ? b.codeSalt.trim() : '';
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase().slice(0, 160) : '';
    const displayName = typeof b.displayName === 'string' && b.displayName.trim() ? b.displayName.trim().slice(0, 80) : 'Medborgare';
    const mkkNumber = typeof b.mkkNumber === 'string' ? b.mkkNumber.trim().toUpperCase().slice(0, 32) : '';

    if (!uid || !codeHash || !codeSalt) {
      res.status(400).json({ error: 'Ofullständiga uppgifter för att spara MKK-kod.' });
      return;
    }

    const existing = mkkCodeRegistry.get(uid);
    const incomingSnap = sanitizeCodeSnapshot(b.snapshot);
    const snapshot: MkkCodeSnapshot | undefined = incomingSnap
      ? {
          ...incomingSnap,
          policeReports: incomingSnap.policeReports ?? existing?.snapshot?.policeReports ?? [],
          insuranceCases: incomingSnap.insuranceCases ?? existing?.snapshot?.insuranceCases ?? [],
          events: incomingSnap.events ?? existing?.snapshot?.events ?? [],
          transactions: incomingSnap.transactions ?? existing?.snapshot?.transactions ?? [],
        }
      : existing?.snapshot;

    mkkCodeRegistry.set(uid, {
      uid,
      email: email || existing?.email || '',
      displayName: displayName || existing?.displayName || 'Medborgare',
      mkkNumber: mkkNumber || existing?.mkkNumber || '',
      codeHash,
      codeSalt,
      snapshot,
      updatedAt: Date.now(),
    });
    saveRegistryToDisk();
    res.json({ ok: true, uid });
  });

  // Verify a saved MKK-kod by uid, email, or MKK-nummer when signed out (rate-limited scrypt check).
  // Issues a signed, short-lived Bearer token so the user enters Mitt MKK immediately without Google login.
  app.post('/api/mkk/auth/login-with-code', (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rawIdentifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
    const rawUid = typeof req.body?.uid === 'string' ? req.body.uid.trim() : '';
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const rateKey = `login-code:${clientIp}:${rawUid || rawIdentifier || 'empty'}`;
    const limit = checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        verified: false,
        error: `För många försök. Vänta ${limit.retryAfterSec} sekunder och försök igen.`,
      });
      return;
    }

    if (!isValidNumericCode(rawCode)) {
      res.status(400).json({ verified: false, error: 'Ange en giltig 4–8-siffrig MKK-kod.' });
      return;
    }

    let entry: MkkCodeRegistryEntry | undefined;
    if (rawUid) {
      entry = mkkCodeRegistry.get(rawUid);
    }
    if (!entry && rawIdentifier) {
      for (const candidate of mkkCodeRegistry.values()) {
        if (
          (candidate.email && candidate.email.toLowerCase() === rawIdentifier) ||
          (candidate.mkkNumber && candidate.mkkNumber.toLowerCase() === rawIdentifier) ||
          candidate.uid.toLowerCase() === rawIdentifier
        ) {
          entry = candidate;
          break;
        }
      }
    }

    if (!entry) {
      res.status(404).json({
        verified: false,
        error: 'Hittade ingen sparad MKK-kod för den e-postadressen eller MKK-numret. Kontrollera stavningen eller skapa konto först.',
      });
      return;
    }

    if (!verifySecret(rawCode, entry.codeSalt, entry.codeHash)) {
      res.status(401).json({ verified: false, error: 'Felaktig MKK-kod.' });
      return;
    }

    clearRateLimit(rateKey);
    const token = signCodeSessionToken(entry.uid, entry.email);
    const account = {
      uid: entry.uid,
      displayName: entry.displayName,
      email: entry.email,
      mkkNumber: entry.mkkNumber,
    };
    res.json({
      verified: true,
      account,
      session: {
        token,
        ...account,
        snapshot: entry.snapshot ?? {
          phone: '',
          membershipTier: 'standard',
          memberNumber: '',
          totalBalance: 0,
          accounts: [],
          cards: [],
          children: [],
        },
      },
    });
  });

  // Protected feed endpoint for MKK-kod sessions (never requires Google login).
  app.get('/api/mkk/auth/code-feed', (req: Request, res: Response) => {
    const authCtx = verifyCodeSessionToken(req.header('Authorization'));
    if (!authCtx) {
      res.status(401).json({ error: 'Sessionen har gått ut. Logga in med din MKK-kod igen.' });
      return;
    }
    const entry = mkkCodeRegistry.get(authCtx.uid);
    if (!entry) {
      res.status(404).json({ error: 'Kontot hittades inte.' });
      return;
    }
    res.json({
      account: {
        uid: entry.uid,
        displayName: entry.displayName,
        email: entry.email,
        mkkNumber: entry.mkkNumber,
      },
      snapshot: entry.snapshot ?? {
        phone: '',
        membershipTier: 'standard',
        memberNumber: '',
        totalBalance: 0,
        accounts: [],
        cards: [],
        children: [],
        policeReports: [],
        insuranceCases: [],
        events: [],
        transactions: [],
      },
      news: cachedFeedNews,
      businesses: cachedFeedBusinesses,
    });
  });

  // Helper to get an authenticated MKK-kod registry entry or respond 401/404.
  const requireCodeEntry = (req: Request, res: Response): MkkCodeRegistryEntry | null => {
    const authCtx = verifyCodeSessionToken(req.header('Authorization'));
    if (!authCtx) {
      res.status(401).json({ error: 'Sessionen har gått ut. Logga in med din MKK-kod igen.' });
      return null;
    }
    const entry = mkkCodeRegistry.get(authCtx.uid);
    if (!entry) {
      res.status(404).json({ error: 'Kontot hittades inte.' });
      return null;
    }
    if (!entry.snapshot) {
      entry.snapshot = {
        phone: '',
        membershipTier: 'standard',
        memberNumber: '',
        totalBalance: 0,
        accounts: [],
        cards: [],
        children: [],
        policeReports: [],
        insuranceCases: [],
        events: [],
        transactions: [],
      };
    }
    entry.snapshot.policeReports = entry.snapshot.policeReports ?? [];
    entry.snapshot.insuranceCases = entry.snapshot.insuranceCases ?? [];
    entry.snapshot.events = entry.snapshot.events ?? [];
    entry.snapshot.transactions = entry.snapshot.transactions ?? [];
    return entry;
  };

  // Update profile (displayName, phone/Swish) and optionally change MKK-kod without Google login.
  app.post('/api/mkk/auth/code-profile', (req: Request, res: Response) => {
    const entry = requireCodeEntry(req, res);
    if (!entry) return;
    const { displayName, phone, newCode } = req.body ?? {};
    if (typeof displayName === 'string' && displayName.trim().length >= 2) {
      entry.displayName = displayName.trim().slice(0, 80);
    }
    if (typeof phone === 'string') {
      entry.snapshot!.phone = phone.trim().slice(0, 32);
    }
    if (typeof newCode === 'string' && newCode.trim().length > 0) {
      const clean = newCode.replace(/\D/g, '');
      if (!isValidNumericCode(clean)) {
        res.status(400).json({ error: 'Den nya MKK-koden måste bestå av 4–8 siffror.' });
        return;
      }
      const hashed = hashSecret(clean);
      entry.codeHash = hashed.hash;
      entry.codeSalt = hashed.salt;
    }
    entry.updatedAt = Date.now();
    saveRegistryToDisk();
    res.json({
      ok: true,
      account: { uid: entry.uid, displayName: entry.displayName, email: entry.email, mkkNumber: entry.mkkNumber },
      snapshot: entry.snapshot,
    });
  });

  // Create a new MKP account directly in the synced MKK-kod registry.
  app.post('/api/mkk/auth/code-account', (req: Request, res: Response) => {
    const entry = requireCodeEntry(req, res);
    if (!entry) return;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 64) : '';
    const accountType = ['personal', 'savings', 'business', 'cash'].includes(String(req.body?.accountType))
      ? String(req.body.accountType)
      : 'savings';
    if (name.length < 2) {
      res.status(400).json({ error: 'Ange ett kontonamn (minst 2 tecken).' });
      return;
    }
    const accNum = `MKP-${Math.floor(100000 + Math.random() * 900000)}`;
    const isFirstAccount = entry.snapshot!.accounts.length === 0;
    const initialBalance = isFirstAccount ? 10000 : 0;
    entry.snapshot!.accounts.push({ name, accountNumber: accNum, accountType, balance: initialBalance, status: 'active' });
    entry.snapshot!.totalBalance = entry.snapshot!.accounts
      .filter((a) => a.status !== 'closed')
      .reduce((sum, a) => sum + (Number(a.balance) || 0), 0);
    if (isFirstAccount) {
      const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
      entry.snapshot!.transactions = [
        {
          id: txId,
          fromLabel: 'MKK Välkomstbonus',
          toLabel: name,
          amount: 10000,
          channel: 'deposit',
          note: 'Gratis startbonus när du skapade ditt Mitt MKK-konto',
          receiptHash: hmacSign(RECEIPT_SECRET, `${txId}|10000|deposit|mkk_welcome|${entry.uid}`).slice(0, 24),
          createdAt: new Date().toISOString(),
        },
        ...(entry.snapshot!.transactions || []),
      ].slice(0, 60);
    }
    entry.updatedAt = Date.now();
    saveRegistryToDisk();
    res.json({ ok: true, snapshot: entry.snapshot });
  });

  // Issue a digital card or toggle freeze on an existing card without Google login.
  app.post('/api/mkk/auth/code-card', (req: Request, res: Response) => {
    const entry = requireCodeEntry(req, res);
    if (!entry) return;
    const action = req.body?.action;
    if (action === 'toggle' && typeof req.body?.last4 === 'string') {
      const target = entry.snapshot!.cards.find((c) => c.last4 === req.body.last4);
      if (!target) {
        res.status(404).json({ error: 'Kortet hittades inte.' });
        return;
      }
      target.status = target.status === 'frozen' ? 'active' : 'frozen';
    } else if (action === 'create') {
      const label = typeof req.body?.cardLabel === 'string' && req.body.cardLabel.trim().length >= 2
        ? req.body.cardLabel.trim().slice(0, 64)
        : 'Marsvinspay Digital';
      const last4 = String(Math.floor(1000 + Math.random() * 9000));
      entry.snapshot!.cards.push({
        cardLabel: label,
        maskedNumber: `5390 •••• •••• ${last4}`,
        last4,
        status: 'active',
      });
    } else {
      res.status(400).json({ error: 'Ogiltig kortåtgärd.' });
      return;
    }
    entry.updatedAt = Date.now();
    saveRegistryToDisk();
    res.json({ ok: true, snapshot: entry.snapshot });
  });

  // Send an MKP Swish transfer by recipient phone number directly between synced accounts.
  app.post('/api/mkk/auth/code-transfer', (req: Request, res: Response) => {
    const entry = requireCodeEntry(req, res);
    if (!entry) return;
    const recipientPhone = typeof req.body?.recipientPhone === 'string' ? req.body.recipientPhone.replace(/\D/g, '') : '';
    const amount = Number(req.body?.amount);
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : '';
    if (recipientPhone.length < 8 || recipientPhone.length > 15) {
      res.status(400).json({ error: 'Ange mottagarens telefonnummer (8–15 siffror).' });
      return;
    }
    if (!isFinitePositive(amount, 1_000_000)) {
      res.status(400).json({ error: 'Ange ett giltigt belopp i MKP.' });
      return;
    }
    const rounded = Math.round(amount * 100) / 100;
    const senderAcc = entry.snapshot!.accounts.find((a) => a.accountType === 'personal') ?? entry.snapshot!.accounts[0];
    if (!senderAcc || senderAcc.balance < rounded) {
      res.status(400).json({ error: 'Otillräckligt saldo på ditt konto.' });
      return;
    }

    let recipientEntry: MkkCodeRegistryEntry | undefined;
    for (const candidate of mkkCodeRegistry.values()) {
      const candPhone = (candidate.snapshot?.phone || '').replace(/\D/g, '');
      if (candPhone && (candPhone === recipientPhone || candPhone.endsWith(recipientPhone.slice(-8)))) {
        recipientEntry = candidate;
        break;
      }
    }
    if (!recipientEntry || !recipientEntry.snapshot) {
      res.status(404).json({ error: 'Hittade ingen mottagare med det telefonnumret i Mitt MKK-registret.' });
      return;
    }
    if (recipientEntry.uid === entry.uid) {
      res.status(400).json({ error: 'Du kan inte swisha till dig själv här.' });
      return;
    }
    let recAcc = recipientEntry.snapshot.accounts.find((a) => a.accountType === 'personal') ?? recipientEntry.snapshot.accounts[0];
    if (!recAcc) {
      recAcc = { name: 'MKP Privatkonto', accountNumber: `MKP-${Math.floor(100000 + Math.random() * 900000)}`, accountType: 'personal', balance: 0, status: 'active' };
      recipientEntry.snapshot.accounts.push(recAcc);
    }

    senderAcc.balance = Math.round((senderAcc.balance - rounded) * 100) / 100;
    entry.snapshot!.totalBalance = entry.snapshot!.accounts
      .filter((a) => a.status !== 'closed')
      .reduce((sum, a) => sum + (Number(a.balance) || 0), 0);

    recAcc.balance = Math.round((recAcc.balance + rounded) * 100) / 100;
    recipientEntry.snapshot.totalBalance = recipientEntry.snapshot.accounts
      .filter((a) => a.status !== 'closed')
      .reduce((sum, a) => sum + (Number(a.balance) || 0), 0);

    const txId = `tx_${crypto.randomBytes(6).toString('hex')}`;
    const receiptHash = hmacSign(RECEIPT_SECRET, `${txId}|${rounded}|swish|${entry.uid}|${recipientEntry.uid}`).slice(0, 24);
    const nowIso = new Date().toISOString();
    const txRecord = {
      id: txId,
      fromLabel: entry.displayName,
      toLabel: `${recipientEntry.displayName} (${recipientPhone})`,
      amount: rounded,
      channel: 'swish',
      note,
      receiptHash,
      createdAt: nowIso,
    };
    entry.snapshot!.transactions = [txRecord, ...(entry.snapshot!.transactions || [])].slice(0, 60);
    recipientEntry.snapshot.transactions = [txRecord, ...(recipientEntry.snapshot.transactions || [])].slice(0, 60);
    entry.updatedAt = Date.now();
    recipientEntry.updatedAt = Date.now();
    saveRegistryToDisk();
    res.json({ ok: true, snapshot: entry.snapshot, transaction: txRecord });
  });

  // Create a child account directly without Google login (also registered so the child can log in on their phone!).
  app.post('/api/mkk/auth/code-child', (req: Request, res: Response) => {
    const entry = requireCodeEntry(req, res);
    if (!entry) return;
    const b = req.body ?? {};
    const displayName = typeof b.displayName === 'string' ? b.displayName.trim().slice(0, 80) : '';
    if (displayName.length < 2) {
      res.status(400).json({ error: 'Ange barnets namn (minst 2 tecken).' });
      return;
    }
    const rawPin = typeof b.pin === 'string' ? b.pin.replace(/\D/g, '') : '';
    const pin = isValidNumericCode(rawPin) ? rawPin : String(Math.floor(100000 + Math.random() * 900000));
    const { salt: pinSalt, hash: pinHash } = hashSecret(pin);
    const childId = `cld_${crypto.randomBytes(6).toString('hex')}`;
    const childCode = `BARN-${Math.floor(1000 + Math.random() * 9000)}`;
    const guardian1Name = typeof b.guardian1Name === 'string' && b.guardian1Name.trim() ? b.guardian1Name.trim().slice(0, 80) : entry.displayName;
    const guardian1Phone = typeof b.guardian1Phone === 'string' ? b.guardian1Phone.trim().slice(0, 32) : entry.snapshot!.phone;
    const licenseType: ServerLicenseType = typeof b.licenseType === 'string' && VALID_LICENSE_TYPES.has(b.licenseType) ? (b.licenseType as ServerLicenseType) : 'none';
    const idCardActive = b.idCardActive !== false;
    const cardLast4 = String(Math.floor(1000 + Math.random() * 9000));

    const childRecord: ChildRegistryEntry = {
      childId,
      ownerId: entry.uid,
      childCode,
      displayName,
      parentName: guardian1Name,
      guardian1Name,
      guardian1Phone,
      guardian2Name: typeof b.guardian2Name === 'string' ? b.guardian2Name.trim().slice(0, 80) : '',
      guardian2Phone: typeof b.guardian2Phone === 'string' ? b.guardian2Phone.trim().slice(0, 32) : '',
      birthYear: typeof b.birthYear === 'number' && Number.isFinite(b.birthYear) ? Math.floor(b.birthYear) : 2012,
      idCardNumber: idCardActive ? `ID-${Math.floor(100000 + Math.random() * 900000)}` : '',
      idCardActive,
      licenseType,
      licenseNumber: licenseType !== 'none' ? `KK-${Math.floor(100000 + Math.random() * 900000)}` : '',
      cardLast4,
      cardMaskedNumber: `5390 •••• •••• ${cardLast4}`,
      cardStatus: 'active',
      ageGroup: b.ageGroup === 'youth' ? 'youth' : 'child',
      pinHash,
      pinSalt,
      mkkCodeHash: '',
      mkkCodeSalt: '',
      balance: 0,
      weeklyAllowance: Math.max(0, Number(b.weeklyAllowance) || 100),
      spendingLimit: Math.max(0, Number(b.spendingLimit) || 200),
      status: 'active',
      updatedAt: Date.now(),
    };
    childRegistry.set(childCode, childRecord);
    childIdToCode.set(childId, childCode);
    entry.snapshot!.children.push({
      displayName,
      childCode,
      balance: 0,
      idCardActive,
      licenseType,
    });
    entry.updatedAt = Date.now();
    saveRegistryToDisk();
    res.json({ ok: true, childCode, pin, displayName, snapshot: entry.snapshot });
  });

  // Submit a police report (Polisanmälan) without Google login.
  app.post('/api/mkk/auth/code-police', (req: Request, res: Response) => {
    const entry = requireCodeEntry(req, res);
    if (!entry) return;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 1000) : '';
    const category = typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 48) : 'Anmälan';
    if (title.length < 2 || description.length < 5) {
      res.status(400).json({ error: 'Fyll i titel (minst 2 tecken) och beskrivning (minst 5 tecken).' });
      return;
    }
    entry.snapshot!.policeReports!.unshift({
      id: `pol_${crypto.randomBytes(4).toString('hex')}`,
      title,
      description,
      category,
      status: 'received',
      createdAt: new Date().toISOString(),
    });
    entry.updatedAt = Date.now();
    saveRegistryToDisk();
    res.json({ ok: true, snapshot: entry.snapshot });
  });

  // Submit an insurance case (Försäkringskassan) without Google login.
  app.post('/api/mkk/auth/code-insurance', (req: Request, res: Response) => {
    const entry = requireCodeEntry(req, res);
    if (!entry) return;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 1000) : '';
    const caseType = ['sick_leave', 'vab', 'application'].includes(String(req.body?.caseType))
      ? String(req.body.caseType)
      : 'application';
    if (title.length < 2 || description.length < 4) {
      res.status(400).json({ error: 'Fyll i titel och beskrivning.' });
      return;
    }
    entry.snapshot!.insuranceCases!.unshift({
      id: `ins_${crypto.randomBytes(4).toString('hex')}`,
      title,
      caseType,
      description,
      status: 'submitted',
      createdAt: new Date().toISOString(),
    });
    entry.updatedAt = Date.now();
    saveRegistryToDisk();
    res.json({ ok: true, snapshot: entry.snapshot });
  });

  // Add a calendar event without Google login.
  app.post('/api/mkk/auth/code-event', (req: Request, res: Response) => {
    const entry = requireCodeEntry(req, res);
    if (!entry) return;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
    const eventDate = typeof req.body?.eventDate === 'string' ? req.body.eventDate.trim().slice(0, 16) : '';
    const eventTime = typeof req.body?.eventTime === 'string' ? req.body.eventTime.trim().slice(0, 8) : '12:00';
    const location = typeof req.body?.location === 'string' ? req.body.location.trim().slice(0, 120) : '';
    if (title.length < 2 || !eventDate) {
      res.status(400).json({ error: 'Fyll i titel och datum.' });
      return;
    }
    entry.snapshot!.events!.unshift({
      id: `evt_${crypto.randomBytes(4).toString('hex')}`,
      title,
      eventDate,
      eventTime,
      location,
    });
    entry.updatedAt = Date.now();
    saveRegistryToDisk();
    res.json({ ok: true, snapshot: entry.snapshot });
  });

  // Sync a parent's child account record (hashed secrets only) into the server registry.
  app.post('/api/mkk/child/sync', (req: Request, res: Response) => {
    const b = req.body ?? {};
    const childId = isNonEmptyString(b.childId, 128) ? b.childId.trim() : '';
    const ownerId = isNonEmptyString(b.ownerId, 128) ? b.ownerId.trim() : '';
    const childCode = normalizeChildCode(b.childCode);
    const displayName = isNonEmptyString(b.displayName, 80) ? b.displayName.trim() : '';
    const parentName = isNonEmptyString(b.parentName, 80) ? b.parentName.trim() : 'Förälder';
    const guardian1Name = typeof b.guardian1Name === 'string' && b.guardian1Name.trim() ? b.guardian1Name.trim().slice(0, 80) : parentName;
    const guardian1Phone = typeof b.guardian1Phone === 'string' ? b.guardian1Phone.trim().slice(0, 32) : '';
    const guardian2Name = typeof b.guardian2Name === 'string' ? b.guardian2Name.trim().slice(0, 80) : '';
    const guardian2Phone = typeof b.guardian2Phone === 'string' ? b.guardian2Phone.trim().slice(0, 32) : '';
    const birthYear = typeof b.birthYear === 'number' && Number.isFinite(b.birthYear) && b.birthYear >= 1950 && b.birthYear <= 2030 ? Math.floor(b.birthYear) : 2012;
    const idCardNumber = typeof b.idCardNumber === 'string' ? b.idCardNumber.trim().slice(0, 32) : '';
    const idCardActive = b.idCardActive !== false;
    const licenseType: ServerLicenseType = typeof b.licenseType === 'string' && VALID_LICENSE_TYPES.has(b.licenseType) ? (b.licenseType as ServerLicenseType) : 'none';
    const licenseNumber = typeof b.licenseNumber === 'string' ? b.licenseNumber.trim().slice(0, 32) : '';
    const cardLast4 = typeof b.cardLast4 === 'string' ? b.cardLast4.trim().slice(0, 4) : '0000';
    const cardMaskedNumber = typeof b.cardMaskedNumber === 'string' && b.cardMaskedNumber.trim() ? b.cardMaskedNumber.trim().slice(0, 24) : `5390 •••• •••• ${cardLast4}`;
    const cardStatus: 'active' | 'frozen' = b.cardStatus === 'frozen' ? 'frozen' : 'active';
    const ageGroup = b.ageGroup === 'youth' ? 'youth' : 'child';
    const pinHash = isNonEmptyString(b.pinHash, 256) ? b.pinHash.trim() : '';
    const pinSalt = isNonEmptyString(b.pinSalt, 128) ? b.pinSalt.trim() : '';
    const incomingMkkHash = typeof b.mkkCodeHash === 'string' ? b.mkkCodeHash.trim().slice(0, 256) : '';
    const incomingMkkSalt = typeof b.mkkCodeSalt === 'string' ? b.mkkCodeSalt.trim().slice(0, 128) : '';
    const balance = typeof b.balance === 'number' && Number.isFinite(b.balance) && b.balance >= 0 ? Math.min(b.balance, 1_000_000_000) : 0;
    const weeklyAllowance =
      typeof b.weeklyAllowance === 'number' && Number.isFinite(b.weeklyAllowance) && b.weeklyAllowance >= 0
        ? Math.min(b.weeklyAllowance, 1_000_000)
        : 0;
    const spendingLimit =
      typeof b.spendingLimit === 'number' && Number.isFinite(b.spendingLimit) && b.spendingLimit >= 0
        ? Math.min(b.spendingLimit, 1_000_000)
        : 0;
    const status: 'active' | 'paused' = b.status === 'paused' ? 'paused' : 'active';
    const resetMkkCode = Boolean(b.resetMkkCode);

    if (!childId || !ownerId || !childCode || !displayName || !pinHash || !pinSalt) {
      res.status(400).json({ error: 'Ofullständiga barnkontouppgifter för synkronisering.' });
      return;
    }

    const prevCode = childIdToCode.get(childId);
    const existing = (prevCode ? childRegistry.get(prevCode) : undefined) || childRegistry.get(childCode);
    if (existing && existing.ownerId !== ownerId) {
      res.status(403).json({ error: 'Barnkoden används redan av ett annat konto.' });
      return;
    }
    if (prevCode && prevCode !== childCode) {
      childRegistry.delete(prevCode);
    }

    const preservedMkkHash = resetMkkCode ? '' : incomingMkkHash || existing?.mkkCodeHash || '';
    const preservedMkkSalt = resetMkkCode ? '' : incomingMkkSalt || existing?.mkkCodeSalt || '';

    const entry: ChildRegistryEntry = {
      childId,
      ownerId,
      childCode,
      displayName,
      parentName,
      guardian1Name,
      guardian1Phone,
      guardian2Name,
      guardian2Phone,
      birthYear,
      idCardNumber,
      idCardActive,
      licenseType,
      licenseNumber,
      cardLast4,
      cardMaskedNumber,
      cardStatus,
      ageGroup,
      pinHash,
      pinSalt,
      mkkCodeHash: preservedMkkHash,
      mkkCodeSalt: preservedMkkSalt,
      balance,
      weeklyAllowance,
      spendingLimit,
      status,
      updatedAt: Date.now(),
    };

    childRegistry.set(childCode, entry);
    childIdToCode.set(childId, childCode);
    saveRegistryToDisk();
    res.json({ ok: true, childCode, hasMkkCode: Boolean(preservedMkkHash && preservedMkkSalt) });
  });

  // Sync non-sensitive public news & business summaries for Child Mode read-only view.
  app.post('/api/mkk/public-feed/sync', (req: Request, res: Response) => {
    const rawNews = Array.isArray(req.body?.news) ? req.body.news : [];
    const rawBusinesses = Array.isArray(req.body?.businesses) ? req.body.businesses : [];

    if (rawNews.length > 0) {
      cachedFeedNews = rawNews.slice(0, 20).map((n: Record<string, unknown>) => ({
        id: String(n.id ?? '').slice(0, 80),
        title: String(n.title ?? '').slice(0, 120),
        summary: String(n.summary ?? '').slice(0, 300),
        category: String(n.category ?? 'kommun').slice(0, 32),
        authorName: String(n.authorName ?? 'Mitt MKK').slice(0, 80),
        imageUrl: typeof n.imageUrl === 'string' ? n.imageUrl.slice(0, 300) : '',
      }));
    }
    if (rawBusinesses.length > 0) {
      cachedFeedBusinesses = rawBusinesses.slice(0, 25).map((biz: Record<string, unknown>) => ({
        id: String(biz.id ?? '').slice(0, 80),
        name: String(biz.name ?? '').slice(0, 80),
        category: String(biz.category ?? '').slice(0, 48),
        description: String(biz.description ?? '').slice(0, 240),
        status: String(biz.status ?? 'active').slice(0, 24),
      }));
    }
    saveRegistryToDisk();
    res.json({ ok: true, newsCount: cachedFeedNews.length, businessCount: cachedFeedBusinesses.length });
  });

  // Authenticated read-only feed for Child/Youth mode (NO card terminal data).
  app.get('/api/mkk/child/feed', (req: Request, res: Response) => {
    const authData = verifyChildToken(req.header('Authorization'));
    if (!authData) {
      res.status(401).json({ error: 'Ogiltig barnsession.' });
      return;
    }
    const myNotes = childPoliceNotes.filter((n) => n.childId === authData.childId).slice(0, 10);
    res.json({
      news: cachedFeedNews,
      businesses: cachedFeedBusinesses,
      policeNotes: myNotes,
    });
  });

  // Allow a signed-in child/youth to submit a simulated MKK Polisen safety report/tip.
  app.post('/api/mkk/child/police-note', (req: Request, res: Response) => {
    const authData = verifyChildToken(req.header('Authorization'));
    if (!authData) {
      res.status(401).json({ error: 'Logga in som barn/ungdom igen.' });
      return;
    }
    const entry = childRegistry.get(authData.childCode);
    if (!entry || entry.status !== 'active') {
      res.status(403).json({ error: 'Barnkontot är inte aktivt.' });
      return;
    }
    const title = isNonEmptyString(req.body?.title, 80) ? req.body.title.trim() : '';
    const description = isNonEmptyString(req.body?.description, 600) ? req.body.description.trim() : '';
    if (!title || !description) {
      res.status(400).json({ error: 'Fyll i rubrik och beskrivning.' });
      return;
    }
    const note: ChildPoliceNote = {
      id: `POL-B-${Date.now().toString(36).toUpperCase()}`,
      childId: entry.childId,
      childName: entry.displayName,
      title,
      description,
      createdAt: new Date().toISOString(),
    };
    childPoliceNotes.unshift(note);
    if (childPoliceNotes.length > 200) childPoliceNotes.pop();
    saveRegistryToDisk();
    res.json({ ok: true, note });
  });

  app.delete('/api/mkk/child/sync/:childCode', (req: Request, res: Response) => {
    const childCode = normalizeChildCode(req.params.childCode);
    if (!childCode) {
      res.status(400).json({ error: 'Ogiltig barnkod.' });
      return;
    }
    const existing = childRegistry.get(childCode);
    if (existing) {
      childIdToCode.delete(existing.childId);
      childRegistry.delete(childCode);
      saveRegistryToDisk();
    }
    res.json({ ok: true });
  });

  // Child/Youth login endpoint using parent PIN or child's own MKK-kod. Issues signed Bearer token.
  app.post('/api/mkk/child/login', (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const childCode = normalizeChildCode(req.body?.childCode);
    const rateKey = `child:${clientIp}:${childCode || 'empty'}`;
    const limit = checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: `För många försök. Vänta ${limit.retryAfterSec} sekunder och försök igen.`,
      });
      return;
    }

    const mode: 'pin' | 'mkkCode' = req.body?.mode === 'mkkCode' || (!req.body?.pin && Boolean(req.body?.mkkCode)) ? 'mkkCode' : 'pin';
    const rawSecret =
      typeof req.body?.secret === 'string'
        ? req.body.secret.trim()
        : mode === 'mkkCode'
          ? typeof req.body?.mkkCode === 'string'
            ? req.body.mkkCode.trim()
            : ''
          : typeof req.body?.pin === 'string'
            ? req.body.pin.trim()
            : '';

    if (!childCode || !isValidNumericCode(rawSecret)) {
      res.status(400).json({ error: 'Fyll i barnkod (t.ex. BARN-1234) och en 4–8-siffrig kod.' });
      return;
    }

    const entry = childRegistry.get(childCode);
    if (!entry) {
      res.status(404).json({ error: 'Hittade inget Mitt MKK-barnkonto med den barnkoden. Kontrollera koden med föräldern.' });
      return;
    }

    if (entry.status !== 'active') {
      res.status(403).json({ error: 'Det här barnkontot är pausat av föräldern.' });
      return;
    }

    const valid =
      mode === 'mkkCode'
        ? Boolean(entry.mkkCodeHash && entry.mkkCodeSalt) && verifySecret(rawSecret, entry.mkkCodeSalt, entry.mkkCodeHash)
        : verifySecret(rawSecret, entry.pinSalt, entry.pinHash);

    if (!valid) {
      res.status(401).json({
        error: mode === 'mkkCode' ? 'Felaktig MKK-kod eller så har ingen MKK-kod skapats ännu.' : 'Felaktig PIN-kod från föräldern.',
      });
      return;
    }

    clearRateLimit(rateKey);
    const token = signChildToken(entry.childId, entry.childCode, entry.ownerId);
    res.json({ token, session: toPublicChildSession(entry, token) });
  });

  // Retrieve current child session state using signed Bearer token.
  app.get('/api/mkk/child/me', (req: Request, res: Response) => {
    const authData = verifyChildToken(req.header('Authorization'));
    if (!authData) {
      res.status(401).json({ error: 'Ogiltig eller utgången barnsession.' });
      return;
    }
    const entry = childRegistry.get(authData.childCode);
    if (!entry || entry.childId !== authData.childId || entry.status !== 'active') {
      res.status(403).json({ error: 'Barnkontot är inte längre aktivt.' });
      return;
    }
    const token = req.header('Authorization')!.slice(7).trim();
    res.json({ session: toPublicChildSession(entry, token) });
  });

  // Allow a signed-in child/youth to create or update their personal MKK-kod.
  app.post('/api/mkk/child/set-mkk-code', (req: Request, res: Response) => {
    const authData = verifyChildToken(req.header('Authorization'));
    if (!authData) {
      res.status(401).json({ error: 'Logga in som barn/ungdom igen för att spara din MKK-kod.' });
      return;
    }
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!isValidNumericCode(rawCode)) {
      res.status(400).json({ error: 'Din MKK-kod måste bestå av 4–8 siffror.' });
      return;
    }
    const entry = childRegistry.get(authData.childCode);
    if (!entry || entry.childId !== authData.childId || entry.status !== 'active') {
      res.status(403).json({ error: 'Barnkontot är inte aktivt.' });
      return;
    }
    const { salt, hash } = hashSecret(rawCode);
    entry.mkkCodeSalt = salt;
    entry.mkkCodeHash = hash;
    entry.updatedAt = Date.now();
    childRegistry.set(authData.childCode, entry);
    saveRegistryToDisk();

    const token = req.header('Authorization')!.slice(7).trim();
    res.json({ ok: true, hasMkkCode: true, session: toPublicChildSession(entry, token) });
  });

  // 112 AI emergency-simulation chat (collects real Swedish 112 details and returns structured citizen summary).
  app.post('/api/mkk/112/chat', async (req: Request, res: Response) => {
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const citizenName = typeof req.body?.citizenName === 'string' ? req.body.citizenName.trim().slice(0, 80) : '';
    const citizenPhone = typeof req.body?.citizenPhone === 'string' ? req.body.citizenPhone.trim().slice(0, 32) : '';

    if (rawMessages.length === 0) {
      res.status(400).json({ error: 'Skriv vad som har hänt för att starta 112-chatten.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'AI-tjänsten för 112-chatten saknar GEMINI_API_KEY på servern. Kontrollera Settings > Secrets.',
      });
      return;
    }

    const sanitizedTranscript = rawMessages
      .slice(-20)
      .map((m: { role?: string; text?: string }) => {
        const label = m.role === 'assistant' ? '112-operatör' : 'Medborgare';
        return `${label}: ${String(m.text ?? '').trim().slice(0, 600)}`;
      })
      .join('\n');

    const systemInstruction = `Du är en lugn, professionell och tydlig 112-operatör i Mitt MKK:s interna nödanmälanssimulering (MarsvinsKattkommunen).
VIKTIGT: Påminn kort om att detta är en simulering i Mitt MKK och att man vid verklig nödsituation alltid ska ringa riktiga 112.
Svara alltid på svenska. Ställ korta, tydliga frågor för att samla in EXAKT samma uppgifter som riktiga svenska 112:
1. Vad har hänt? (incidentType: t.ex. trafikolycka, brand, sjukdom/skada, pågående brott)
2. Var har det hänt? (location: exakt adress, gatunamn, kommun, riktmärke)
3. Skadeläge & inblandade personer (peopleInvolved, injuries)
4. Pågår faran just nu? (ongoingDanger: ja/nej och kort förklaring)
5. Namn och telefonnummer till uppringaren (callerName, callerPhone — förifyll känt namn "${citizenName}" eller telefon "${citizenPhone}" om användaren bekräftar/inte uppger annat)
6. Vilka resurser behövs? (neededServices: Polis, Ambulans, Räddningstjänst)

Sätt "complete": true så snart du har fått in åtminstone: vad som hänt, plats/adress, skadeläge/inblandade och pågående fara. När "complete" är true ska du i "reply" sammanfatta alla uppgifter tydligt för Medborgaren och meddela att sammanfattningen nu skickas till Medborgaren.
Returnera endast giltig JSON enligt angivet schema.`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Konversation hittills:\n${sanitizedTranscript}\n\nSvara som 112-operatör i JSON.`,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string', description: 'Lugnt, tydligt svar på svenska från 112-operatören.' },
              complete: { type: 'boolean', description: 'True när alla viktiga 112-uppgifter är insamlade.' },
              summary: {
                type: 'object',
                properties: {
                  incidentType: { type: 'string' },
                  location: { type: 'string' },
                  peopleInvolved: { type: 'string' },
                  injuries: { type: 'string' },
                  ongoingDanger: { type: 'string' },
                  callerName: { type: 'string' },
                  callerPhone: { type: 'string' },
                  neededServices: { type: 'string' },
                  priority: { type: 'string' },
                  advice: { type: 'string' },
                },
                required: [
                  'incidentType',
                  'location',
                  'peopleInvolved',
                  'injuries',
                  'ongoingDanger',
                  'callerName',
                  'callerPhone',
                  'neededServices',
                  'priority',
                  'advice',
                ],
              },
            },
            required: ['reply', 'complete', 'summary'],
          },
        },
      });

      const rawText = (interaction.output_text?.trim() || '{}')
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      let parsed: {
        reply?: string;
        complete?: boolean;
        summary?: Record<string, string>;
      } = {};
      try {
        parsed = JSON.parse(rawText) as typeof parsed;
      } catch {
        const start = rawText.indexOf('{');
        const end = rawText.lastIndexOf('}');
        if (start >= 0 && end > start) {
          try {
            parsed = JSON.parse(rawText.slice(start, end + 1)) as typeof parsed;
          } catch {
            parsed = { reply: rawText || 'Berätta lugnt vad som har hänt och exakt var du befinner dig.' };
          }
        } else {
          parsed = { reply: rawText || 'Berätta lugnt vad som har hänt och exakt var du befinner dig.' };
        }
      }

      res.json({
        reply: parsed.reply || 'Berätta lugnt vad som har hänt och exakt var du befinner dig.',
        complete: Boolean(parsed.complete),
        summary: {
          incidentType: parsed.summary?.incidentType || '',
          location: parsed.summary?.location || '',
          peopleInvolved: parsed.summary?.peopleInvolved || '',
          injuries: parsed.summary?.injuries || '',
          ongoingDanger: parsed.summary?.ongoingDanger || '',
          callerName: parsed.summary?.callerName || citizenName,
          callerPhone: parsed.summary?.callerPhone || citizenPhone,
          neededServices: parsed.summary?.neededServices || '',
          priority: parsed.summary?.priority || 'Prio 1',
          advice: parsed.summary?.advice || '',
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Kunde inte nå 112 AI-operatören.';
      res.status(502).json({ error: msg });
    }
  });

  // Job applications (Jobbansökan) shared by Google-auth and MKK-kod sessions.
  app.post('/api/mkk/jobs/apply', (req: Request, res: Response) => {
    const tokenCtx = verifyCodeSessionToken(req.header('Authorization'));
    const b = req.body ?? {};
    const ownerId = tokenCtx?.uid || (isNonEmptyString(b.ownerId, 128) ? b.ownerId.trim() : '');
    const applicantName = typeof b.applicantName === 'string' ? b.applicantName.trim().slice(0, 80) : '';
    const email = typeof b.email === 'string' ? b.email.trim().slice(0, 160) : tokenCtx?.email || '';
    const phone = typeof b.phone === 'string' ? b.phone.trim().slice(0, 32) : '';
    const department = typeof b.department === 'string' ? b.department.trim().slice(0, 64) : '';
    const position = typeof b.position === 'string' ? b.position.trim().slice(0, 80) : '';
    const experience = typeof b.experience === 'string' ? b.experience.trim().slice(0, 600) : '';
    const motivation = typeof b.motivation === 'string' ? b.motivation.trim().slice(0, 1200) : '';

    if (!ownerId || applicantName.length < 2 || position.length < 2 || department.length < 2 || motivation.length < 10) {
      res.status(400).json({ error: 'Fyll i namn, avdelning, tjänst och en kort motivering (minst 10 tecken).' });
      return;
    }

    const record: JobApplicationRecord = {
      id: `job_${crypto.randomBytes(5).toString('hex')}`,
      caseNumber: `JOB-${Math.floor(10000 + Math.random() * 90000)}`,
      ownerId,
      applicantName,
      email,
      phone,
      department,
      position,
      experience,
      motivation,
      status: 'submitted',
      reviewerNote: '',
      createdAt: new Date().toISOString(),
    };
    jobApplications = [record, ...jobApplications].slice(0, 300);
    saveRegistryToDisk();
    res.json({ ok: true, application: record });
  });

  app.get('/api/mkk/jobs/mine', (req: Request, res: Response) => {
    const tokenCtx = verifyCodeSessionToken(req.header('Authorization'));
    const queryOwner = typeof req.query.ownerId === 'string' ? req.query.ownerId.trim() : '';
    const ownerId = tokenCtx?.uid || queryOwner;
    if (!ownerId) {
      res.status(400).json({ error: 'Saknar användar-ID.' });
      return;
    }
    const items = jobApplications.filter((j) => j.ownerId === ownerId);
    res.json({ applications: items });
  });

  app.get('/api/mkk/jobs/all', (_req: Request, res: Response) => {
    res.json({ applications: jobApplications.slice(0, 100) });
  });

  app.post('/api/mkk/jobs/status', (req: Request, res: Response) => {
    const { id, status, reviewerNote } = req.body ?? {};
    const validStatuses = new Set(['submitted', 'reviewing', 'approved', 'rejected']);
    if (!isNonEmptyString(id, 64) || !validStatuses.has(String(status))) {
      res.status(400).json({ error: 'Ogiltig statusuppdatering.' });
      return;
    }
    const target = jobApplications.find((j) => j.id === id);
    if (!target) {
      res.status(404).json({ error: 'Ansökan hittades inte.' });
      return;
    }
    target.status = status as JobApplicationRecord['status'];
    if (typeof reviewerNote === 'string') {
      target.reviewerNote = reviewerNote.trim().slice(0, 400);
    }
    saveRegistryToDisk();
    res.json({ ok: true, application: target });
  });

  // Server-side cryptographic receipt signing for MKP transfers & store orders.
  app.post('/api/mkk/receipts/sign', (req: Request, res: Response) => {
    const { reference, amount, channel, fromAccountId, toAccountId } = req.body ?? {};
    if (!isNonEmptyString(reference, 64) || !isFinitePositive(amount, 100_000_000) || !isNonEmptyString(channel, 24)) {
      res.status(400).json({ error: 'Ogiltiga kvittouppgifter.' });
      return;
    }
    const roundedAmount = Math.round(amount * 100) / 100;
    const payload = `${reference}|${roundedAmount}|${channel}|${String(fromAccountId ?? '')}|${String(toAccountId ?? '')}`;
    const receiptHash = hmacSign(RECEIPT_SECRET, payload).slice(0, 32);
    res.json({ receiptHash, algorithm: 'HMAC-SHA256' });
  });

  // Real Swedish-inspired MKK tax calculation endpoint (Skatteverket simulation).
  app.post('/api/mkk/tax/calculate', (req: Request, res: Response) => {
    const { grossIncome, deductions = 0, type = 'personal' } = req.body ?? {};
    if (typeof grossIncome !== 'number' || !Number.isFinite(grossIncome) || grossIncome < 0 || grossIncome > 1_000_000_000) {
      res.status(400).json({ error: 'Ange en giltig inkomst i MKP.' });
      return;
    }
    const safeDeductions =
      typeof deductions === 'number' && Number.isFinite(deductions) && deductions >= 0
        ? Math.min(deductions, grossIncome)
        : 0;

    const taxable = Math.max(0, grossIncome - safeDeductions);

    if (type === 'business') {
      const corporateRate = 0.206;
      const employerFeeRate = 0.3142;
      const vatRate = 0.25;
      const corporateTax = Math.round(taxable * corporateRate * 100) / 100;
      const employerFee = Math.round(taxable * 0.2 * employerFeeRate * 100) / 100;
      const estimatedVat = Math.round(grossIncome * vatRate * 100) / 100;
      const totalTax = Math.round((corporateTax + employerFee) * 100) / 100;
      const netIncome = Math.round(Math.max(0, grossIncome - safeDeductions - totalTax) * 100) / 100;

      res.json({
        type: 'business',
        taxable,
        municipalTax: corporateTax,
        stateTax: 0,
        employerFee,
        estimatedVat,
        totalTax,
        netIncome,
        effectiveRate: grossIncome > 0 ? Math.round((totalTax / grossIncome) * 1000) / 10 : 0,
      });
      return;
    }

    const basicAllowance = Math.min(taxable, 24000);
    const baseAfterAllowance = Math.max(0, taxable - basicAllowance);
    const municipalTax = Math.round(baseAfterAllowance * 0.312 * 100) / 100;
    const stateThreshold = 615300;
    const stateTax = baseAfterAllowance > stateThreshold ? Math.round((baseAfterAllowance - stateThreshold) * 0.2 * 100) / 100 : 0;
    const totalTax = Math.round((municipalTax + stateTax) * 100) / 100;
    const netIncome = Math.round(Math.max(0, grossIncome - totalTax) * 100) / 100;

    res.json({
      type: 'personal',
      taxable,
      basicAllowance,
      municipalTax,
      stateTax,
      employerFee: 0,
      estimatedVat: 0,
      totalTax,
      netIncome,
      effectiveRate: grossIncome > 0 ? Math.round((totalTax / grossIncome) * 1000) / 10 : 0,
    });
  });

  // Shared bridge specification & HMAC verification endpoint for external MKK Minecraft backend.
  app.get('/api/mkk/bridge/spec', (_req: Request, res: Response) => {
    res.json({
      protocol: 'MKK-MKP-Bridge-1.0',
      sharedEntities: [
        'MKK ID (users)',
        'MKP Accounts (accounts)',
        'MKP Cards (cards)',
        'MKP Ledger (transactions)',
        'Businesses (businesses)',
      ],
      authHeader: 'X-MKK-Bridge-Signature: HMAC-SHA256(timestamp + "." + rawBody, MKK_BRIDGE_SECRET)',
      timestampHeader: 'X-MKK-Bridge-Timestamp (unix ms, max skew 300000ms)',
      currency: 'MKP',
      note: 'Ingen Minecraft-klientlogik finns i Mitt MKK. Den externa servern autentiserar mot gemensamt API.',
    });
  });

  app.post('/api/mkk/bridge/verify-signature', (req: Request, res: Response) => {
    const timestamp = req.header('X-MKK-Bridge-Timestamp') || '';
    const signature = req.header('X-MKK-Bridge-Signature') || '';
    if (!timestamp || !signature) {
      res.status(401).json({ verified: false, error: 'Saknar bridge-signaturhuvuden.' });
      return;
    }
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 300_000) {
      res.status(401).json({ verified: false, error: 'Ogiltig eller utgången tidsstämpel.' });
      return;
    }
    const expected = hmacSign(BRIDGE_SECRET, `${timestamp}.${JSON.stringify(req.body ?? {})}`);
    if (!timingSafeHexEqual(signature, expected)) {
      res.status(401).json({ verified: false, error: 'Ogiltig HMAC-signatur.' });
      return;
    }
    res.json({ verified: true, receivedAt: new Date().toISOString() });
  });

  // Mount Vite middlewares in development or static dist/ in production.
  if (!isProduction) {
    app.get('/manifest.webmanifest', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.json({
        id: '/',
        name: 'Mitt MKK',
        short_name: 'Mitt MKK',
        description:
          'Mitt MKK – MarsvinsKattkommunens app med Banken, Marsvinspay (MKP), NFC, Swish, barn- och ungdomskonton, företag och chatt.',
        theme_color: '#050914',
        background_color: '#050914',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      });
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MKK backend server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MKK server:', err);
  process.exit(1);
});
