import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { INITIAL_DEMO_BOOKING, MOVIES, SHOW_TIMES, THEATRES } from './src/data/cinemaData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral fallback ensures no hardcoded signing key exists in source control
const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE_NAME = 'drb_session';
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOCK_TTL_MS = 5 * 60 * 1000;

interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'CUSTOMER' | 'THEATRE_ADMIN' | 'SUPER_ADMIN';
  assignedTheatre: string | null;
  preferredCity: string;
}

interface AuthedRequest extends Request {
  authUser?: AuthUser;
  authViaCookieOnly?: boolean;
}

// Preserve existing SQLite database file and records
const dbPath = path.resolve(__dirname, 'cinebook.db');
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS movies (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    language TEXT NOT NULL,
    languages_json TEXT NOT NULL,
    genres_json TEXT NOT NULL,
    duration TEXT NOT NULL,
    certificate TEXT NOT NULL,
    rating TEXT NOT NULL,
    votes TEXT NOT NULL,
    release_year INTEGER NOT NULL,
    release_date TEXT NOT NULL,
    status TEXT NOT NULL,
    trending INTEGER NOT NULL DEFAULT 0,
    featured INTEGER NOT NULL DEFAULT 0,
    formats_json TEXT NOT NULL,
    director TEXT NOT NULL,
    cast_names TEXT NOT NULL,
    music TEXT NOT NULL,
    synopsis TEXT NOT NULL,
    trailer_url TEXT,
    banner_image TEXT,
    poster_image TEXT,
    data_source TEXT NOT NULL DEFAULT 'VERIFIED_LISTING',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS theatres (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    district TEXT NOT NULL,
    state TEXT NOT NULL,
    area TEXT NOT NULL,
    pin_code TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    operator TEXT NOT NULL,
    screens_count INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1,
    verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
    google_maps_url TEXT NOT NULL,
    amenities_json TEXT NOT NULL,
    rating TEXT NOT NULL DEFAULT '4.5',
    popular INTEGER NOT NULL DEFAULT 0,
    base_price INTEGER NOT NULL DEFAULT 160,
    image TEXT NOT NULL,
    screens_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(name, pin_code)
  );

  CREATE TABLE IF NOT EXISTS showtimes (
    id TEXT PRIMARY KEY,
    time_label TEXT NOT NULL,
    format TEXT NOT NULL DEFAULT '2D',
    filling_status TEXT NOT NULL DEFAULT 'Available',
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'CUSTOMER',
    assigned_theatre TEXT,
    preferred_city TEXT NOT NULL DEFAULT 'Chennai',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS seat_locks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    show_id TEXT NOT NULL,
    seat_code TEXT NOT NULL,
    session_id TEXT NOT NULL,
    locked_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    UNIQUE(show_id, seat_code)
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    movie_id TEXT NOT NULL,
    movie_title TEXT NOT NULL,
    poster_image TEXT,
    language TEXT NOT NULL,
    certificate TEXT NOT NULL,
    theatre_id TEXT,
    theatre_name TEXT NOT NULL,
    city TEXT NOT NULL,
    screen_name TEXT NOT NULL,
    format TEXT NOT NULL,
    show_date TEXT NOT NULL,
    show_time TEXT NOT NULL,
    show_id TEXT,
    seats_json TEXT NOT NULL,
    seat_category TEXT NOT NULL,
    ticket_total INTEGER NOT NULL,
    food_total INTEGER NOT NULL DEFAULT 0,
    convenience_fee INTEGER NOT NULL DEFAULT 0,
    total_amount INTEGER NOT NULL,
    payment_method TEXT NOT NULL,
    booked_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'CONFIRMED',
    customer_name TEXT,
    customer_email TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS booking_seats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id TEXT NOT NULL,
    show_id TEXT NOT NULL,
    seat_code TEXT NOT NULL,
    category TEXT NOT NULL,
    price INTEGER NOT NULL,
    UNIQUE(show_id, seat_code)
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    booking_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    method TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_theatres_district ON theatres(district);
  CREATE INDEX IF NOT EXISTS idx_theatres_pin ON theatres(pin_code);
  CREATE INDEX IF NOT EXISTS idx_seat_locks_show ON seat_locks(show_id, expires_at);
  CREATE INDEX IF NOT EXISTS idx_booking_seats_show ON booking_seats(show_id);
`);

// Safe additive migration for existing SQLite databases created prior to auth upgrade
try {
  db.exec('ALTER TABLE bookings ADD COLUMN user_id TEXT;');
} catch {
  // Column already exists
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function signToken(payload: { sub: string; role: string; exp: number }): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string): { sub: string; role: string; exp: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest();
    const actualSig = Buffer.from(sig, 'base64url');
    if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
      sub: string;
      role: string;
      exp: number;
    };
    if (!parsed.sub || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function setSessionCookie(res: Response, token: string, maxAgeSeconds = Math.floor(TOKEN_TTL_MS / 1000)) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(
      token
    )}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearSessionCookie(res: Response) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function mapUserRow(row: Record<string, unknown>): AuthUser {
  const rawRole = String(row.role || 'CUSTOMER');
  const role: AuthUser['role'] =
    rawRole === 'SUPER_ADMIN' || rawRole === 'THEATRE_ADMIN' ? rawRole : 'CUSTOMER';
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    phone: String(row.phone || ''),
    role,
    assignedTheatre: row.assigned_theatre ? String(row.assigned_theatre) : null,
    preferredCity: String(row.preferred_city || 'Chennai'),
  };
}

function resolveAuthenticatedUser(req: AuthedRequest): { user: AuthUser | null; viaCookieOnly: boolean } {
  const authHeader = String(req.headers.authorization || '');
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME] || '';
  const rawToken = bearer || cookieToken;
  if (!rawToken) return { user: null, viaCookieOnly: false };

  const decoded = verifyToken(rawToken);
  if (!decoded) return { user: null, viaCookieOnly: false };

  const row = db
    .prepare(
      'SELECT id, name, email, phone, role, assigned_theatre, preferred_city FROM users WHERE id = ?'
    )
    .get(decoded.sub) as Record<string, unknown> | undefined;
  if (!row) return { user: null, viaCookieOnly: false };

  return {
    user: mapUserRow(row),
    viaCookieOnly: !bearer && Boolean(cookieToken),
  };
}

function assertCsrfSafeIfCookie(req: AuthedRequest, res: Response): boolean {
  if (!req.authViaCookieOnly) return true;
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

  const hasCustomHeader = Boolean(req.headers['x-requested-with']);
  const origin = String(req.headers.origin || '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  let originMatchesHost = false;
  if (origin && host) {
    try {
      originMatchesHost = new URL(origin).host === host;
    } catch {
      originMatchesHost = false;
    }
  }
  if (!hasCustomHeader && !originMatchesHost) {
    res.status(403).json({ error: 'Cross-site request validation failed.' });
    return false;
  }
  return true;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const { user, viaCookieOnly } = resolveAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }
  req.authUser = user;
  req.authViaCookieOnly = viaCookieOnly;
  if (!assertCsrfSafeIfCookie(req, res)) return;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    res.status(401).json({ error: 'Administrator sign-in required.' });
    return;
  }
  if (req.authUser.role !== 'SUPER_ADMIN' && req.authUser.role !== 'THEATRE_ADMIN') {
    res.status(403).json({
      error: 'Access denied. Only authenticated administrator accounts can perform this operation.',
    });
    return;
  }
  next();
}

function isAdminUser(user: AuthUser | null | undefined): boolean {
  return Boolean(user && (user.role === 'SUPER_ADMIN' || user.role === 'THEATRE_ADMIN'));
}

function seedInitialData() {
  const nowIso = new Date().toISOString();

  const insertMovie = db.prepare(`
    INSERT OR IGNORE INTO movies (
      id, title, language, languages_json, genres_json, duration, certificate,
      rating, votes, release_year, release_date, status, trending, featured,
      formats_json, director, cast_names, music, synopsis, trailer_url,
      banner_image, poster_image, data_source, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const m of MOVIES) {
    insertMovie.run(
      m.id,
      m.title,
      m.language,
      JSON.stringify(m.languagesAvailable || [m.language]),
      JSON.stringify(m.genres || ['Drama']),
      m.duration,
      m.certificate,
      m.rating,
      m.votes,
      m.releaseYear || 2026,
      m.releaseDate,
      m.status,
      m.trending ? 1 : 0,
      m.featured ? 1 : 0,
      JSON.stringify(m.formats || ['2D']),
      m.director,
      m.cast,
      m.music || 'TBA',
      m.synopsis,
      m.trailerUrl || '',
      m.bannerImage || '',
      m.posterImage || '',
      m.dataSource || 'VERIFIED_LISTING',
      nowIso
    );
  }

  const insertTheatre = db.prepare(`
    INSERT OR IGNORE INTO theatres (
      id, name, city, district, state, area, pin_code, lat, lng,
      operator, screens_count, active, verification_status, google_maps_url,
      amenities_json, rating, popular, base_price, image, screens_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const t of THEATRES) {
    insertTheatre.run(
      t.id,
      t.name,
      t.city,
      t.district,
      t.state,
      t.area,
      t.pinCode,
      t.lat,
      t.lng,
      t.operator,
      t.screensCount || 1,
      t.active ? 1 : 0,
      t.verificationStatus || 'UNVERIFIED',
      t.googleMapsUrl,
      JSON.stringify(t.amenities || []),
      t.rating || '4.5',
      t.popular ? 1 : 0,
      t.basePrice || 160,
      t.image || '/src/assets/images/cinema_auditorium_luxe_1796139134135.jpg',
      JSON.stringify(t.screens || []),
      nowIso
    );
  }

  const existingShowtimes = db.prepare('SELECT COUNT(*) as count FROM showtimes').get() as { count: number };
  if (existingShowtimes.count === 0) {
    const insertShow = db.prepare(
      'INSERT OR IGNORE INTO showtimes (id, time_label, format, filling_status, active, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    SHOW_TIMES.forEach((slot, idx) => {
      insertShow.run(slot.id, slot.time, slot.format, slot.filling, 1, idx + 1, nowIso);
    });
  }

  // Ensure demo customer record exists in users table (strictly CUSTOMER role)
  db.prepare(`
    INSERT OR IGNORE INTO users (
      id, name, email, phone, password_hash, role, assigned_theatre, preferred_city, created_at
    ) VALUES (?, ?, ?, ?, ?, 'CUSTOMER', NULL, 'Chennai', ?)
  `).run(
    'usr-demo-customer',
    'Karthik Subramanian',
    'karthik.chennai@drbookings.demo',
    '9840112233',
    hashPassword(`demo-${crypto.randomBytes(8).toString('hex')}`),
    nowIso
  );

  const existingBookings = db.prepare('SELECT COUNT(*) as count FROM bookings').get() as { count: number };
  if (existingBookings.count === 0) {
    const b = INITIAL_DEMO_BOOKING;
    const defaultShowId = 'om-operation-mole__pvr-sathyam-royapettah__2026-12-02__sh-1915';
    db.prepare(`
      INSERT INTO bookings (
        id, user_id, movie_id, movie_title, poster_image, language, certificate,
        theatre_id, theatre_name, city, screen_name, format, show_date, show_time,
        show_id, seats_json, seat_category, ticket_total, food_total, convenience_fee,
        total_amount, payment_method, booked_at, status, customer_name, customer_email, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      b.id,
      'usr-demo-customer',
      b.movieId,
      b.movieTitle,
      b.posterImage,
      b.language,
      b.certificate,
      'pvr-sathyam-royapettah',
      b.theatreName,
      b.city,
      b.screenName,
      b.format,
      b.showDate,
      b.showTime,
      defaultShowId,
      JSON.stringify(b.seats),
      b.seatCategory,
      b.ticketTotal,
      b.foodTotal,
      b.convenienceFee,
      b.totalAmount,
      b.paymentMethod,
      b.bookedAt,
      b.status,
      'Karthik Subramanian',
      'karthik.chennai@drbookings.demo',
      Date.now()
    );

    const insertSeat = db.prepare(
      'INSERT OR IGNORE INTO booking_seats (booking_id, show_id, seat_code, category, price) VALUES (?, ?, ?, ?, ?)'
    );
    for (const seatCode of b.seats) {
      insertSeat.run(b.id, defaultShowId, seatCode, b.seatCategory, 250);
    }
  }
}

seedInitialData();

function mapMovieRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    title: String(row.title),
    language: String(row.language),
    languagesAvailable: JSON.parse(String(row.languages_json || '[]')),
    genres: JSON.parse(String(row.genres_json || '[]')),
    duration: String(row.duration),
    certificate: String(row.certificate),
    rating: String(row.rating),
    votes: String(row.votes),
    releaseYear: Number(row.release_year || 2026),
    releaseDate: String(row.release_date),
    status: String(row.status),
    trending: Boolean(row.trending),
    featured: Boolean(row.featured),
    formats: JSON.parse(String(row.formats_json || '["2D"]')),
    director: String(row.director),
    cast: String(row.cast_names),
    music: String(row.music),
    synopsis: String(row.synopsis),
    trailerUrl: String(row.trailer_url || ''),
    bannerImage: String(row.banner_image || ''),
    posterImage: row.poster_image ? String(row.poster_image) : '',
    dataSource: String(row.data_source || 'VERIFIED_LISTING'),
  };
}

function mapTheatreRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    name: String(row.name),
    city: String(row.city),
    district: String(row.district),
    state: String(row.state),
    area: String(row.area),
    pinCode: String(row.pin_code),
    lat: Number(row.lat),
    lng: Number(row.lng),
    operator: String(row.operator),
    screensCount: Number(row.screens_count),
    active: Boolean(row.active),
    verificationStatus: String(row.verification_status),
    googleMapsUrl: String(row.google_maps_url),
    amenities: JSON.parse(String(row.amenities_json || '[]')),
    rating: String(row.rating),
    popular: Boolean(row.popular),
    basePrice: Number(row.base_price),
    image: String(row.image),
    screens: JSON.parse(String(row.screens_json || '[]')),
  };
}

function mapShowtimeRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    time: String(row.time_label),
    format: String(row.format),
    filling: String(row.filling_status),
    active: Boolean(row.active),
    sortOrder: Number(row.sort_order || 0),
  };
}

function mapBookingRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    userId: row.user_id ? String(row.user_id) : '',
    movieId: String(row.movie_id),
    movieTitle: String(row.movie_title),
    posterImage: row.poster_image ? String(row.poster_image) : '',
    language: String(row.language),
    certificate: String(row.certificate),
    theatreId: row.theatre_id ? String(row.theatre_id) : '',
    theatreName: String(row.theatre_name),
    city: String(row.city),
    screenName: String(row.screen_name),
    format: String(row.format),
    showDate: String(row.show_date),
    showTime: String(row.show_time),
    showId: row.show_id ? String(row.show_id) : '',
    seats: JSON.parse(String(row.seats_json || '[]')),
    seatCategory: String(row.seat_category),
    ticketTotal: Number(row.ticket_total),
    foodTotal: Number(row.food_total),
    convenienceFee: Number(row.convenience_fee),
    totalAmount: Number(row.total_amount),
    paymentMethod: String(row.payment_method),
    bookedAt: String(row.booked_at),
    status: String(row.status),
    customerName: row.customer_name ? String(row.customer_name) : '',
    customerEmail: row.customer_email ? String(row.customer_email) : '',
  };
}

function sanitizePosterInput(rawPoster: unknown, slugHint: string): string {
  if (!rawPoster || typeof rawPoster !== 'string') return '';
  const trimmed = rawPoster.trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('/posters/') || trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }

  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return trimmed;
      }
    } catch {
      return '';
    }
  }

  const dataMatch = trimmed.match(/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)$/);
  if (dataMatch) {
    const extRaw = dataMatch[1];
    const ext = extRaw === 'jpeg' ? 'jpg' : extRaw === 'svg+xml' ? 'svg' : extRaw;
    const base64Data = dataMatch[2];
    const safeSlug = slugHint.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/(^-|-$)/g, '') || 'movie-poster';
    const fileName = `${safeSlug}-${Date.now()}.${ext}`;
    const postersDir = path.resolve(__dirname, 'public', 'posters');
    fs.mkdirSync(postersDir, { recursive: true });
    const resolvedTarget = path.resolve(postersDir, fileName);
    if (!resolvedTarget.startsWith(postersDir + path.sep)) {
      throw new Error('Invalid poster file destination.');
    }
    fs.writeFileSync(resolvedTarget, Buffer.from(base64Data, 'base64'));
    return `/posters/${fileName}`;
  }

  throw new Error('Invalid poster image URL or unsupported image format.');
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const theatreStats = db
      .prepare(
        "SELECT COUNT(*) as total, SUM(CASE WHEN verification_status = 'VERIFIED' THEN 1 ELSE 0 END) as verified FROM theatres WHERE active = 1"
      )
      .get() as { total: number; verified: number };
    const movieStats = db
      .prepare("SELECT COUNT(*) as total FROM movies WHERE status != 'INACTIVE'")
      .get() as { total: number };
    res.json({
      status: 'ok',
      service: 'DR Bookings API',
      moviesCount: movieStats.total,
      theatresCount: theatreStats.total,
      verifiedTheatresCount: theatreStats.verified || 0,
      targetTheatreCount: '800-1000',
    });
  });

  // =========================================================================
  // AUTHENTICATION & ADMIN BOOTSTRAP ENDPOINTS
  // =========================================================================

  app.get('/api/auth/me', (req: AuthedRequest, res: Response) => {
    const { user } = resolveAuthenticatedUser(req);
    res.json({ user });
  });

  app.get('/api/auth/admin-status', (_req: Request, res: Response) => {
    const row = db
      .prepare("SELECT COUNT(*) as count FROM users WHERE role IN ('SUPER_ADMIN', 'THEATRE_ADMIN')")
      .get() as { count: number };
    const envCode = String(process.env.ADMIN_ACCESS_CODE || '').trim();
    res.json({
      adminConfigured: row.count > 0 || Boolean(envCode),
      hasDbAdmin: row.count > 0,
      envPasscodeActive: Boolean(envCode),
    });
  });

  // First-run Administrator Claim/Setup — permanently locks once claimed or when ADMIN_ACCESS_CODE is set
  app.post('/api/auth/admin-bootstrap', (req: Request, res: Response) => {
    const envCode = String(process.env.ADMIN_ACCESS_CODE || '').trim();
    if (envCode) {
      res.status(403).json({
        error: 'First-run admin claim is disabled because ADMIN_ACCESS_CODE is configured in server environment.',
      });
      return;
    }

    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const phone = String(req.body?.phone || '9840001122').trim();

    if (!name || !email || !email.includes('@') || password.length < 8) {
      res.status(400).json({
        error: 'Administrator name, valid email, and an 8+ character password are required.',
      });
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      const existingAdmins = db
        .prepare("SELECT COUNT(*) as count FROM users WHERE role IN ('SUPER_ADMIN', 'THEATRE_ADMIN')")
        .get() as { count: number };

      if (existingAdmins.count > 0) {
        db.exec('ROLLBACK');
        res.status(403).json({
          error: 'An administrator account has already been claimed. Sign in with your credentials.',
        });
        return;
      }

      const existingEmail = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
      if (existingEmail) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'This email is already registered. Use a dedicated admin email.' });
        return;
      }

      const adminId = `adm-${crypto.randomUUID()}`;
      const passwordHash = hashPassword(password);
      const nowIso = new Date().toISOString();

      db.prepare(`
        INSERT INTO users (id, name, email, phone, password_hash, role, assigned_theatre, preferred_city, created_at)
        VALUES (?, ?, ?, ?, ?, 'SUPER_ADMIN', 'All Tamil Nadu & India Network', 'Chennai', ?)
      `).run(adminId, name, email, phone, passwordHash, nowIso);

      db.exec('COMMIT');

      const user: AuthUser = {
        id: adminId,
        name,
        email,
        phone,
        role: 'SUPER_ADMIN',
        assignedTheatre: 'All Tamil Nadu & India Network',
        preferredCity: 'Chennai',
      };
      const token = signToken({ sub: user.id, role: user.role, exp: Date.now() + TOKEN_TTL_MS });
      setSessionCookie(res, token);
      res.status(201).json({ user, token });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Admin setup failed.' });
    }
  });

  // Public Customer Registration — ALWAYS enforces CUSTOMER role on the server
  app.post('/api/auth/register', (req: Request, res: Response) => {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');
    const preferredCity = String(req.body?.city || 'Chennai').trim() || 'Chennai';

    if (!name || !email || !email.includes('@') || phone.length < 10 || password.length < 6) {
      res.status(400).json({
        error: 'Name, valid email, 10-digit mobile number, and 6+ character password are required.',
      });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const userId = `usr-${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);
    const nowIso = new Date().toISOString();

    db.prepare(`
      INSERT INTO users (id, name, email, phone, password_hash, role, assigned_theatre, preferred_city, created_at)
      VALUES (?, ?, ?, ?, ?, 'CUSTOMER', NULL, ?, ?)
    `).run(userId, name, email, phone, passwordHash, preferredCity, nowIso);

    const user: AuthUser = {
      id: userId,
      name,
      email,
      phone,
      role: 'CUSTOMER',
      assignedTheatre: null,
      preferredCity,
    };
    const token = signToken({ sub: user.id, role: user.role, exp: Date.now() + TOKEN_TTL_MS });
    setSessionCookie(res, token);
    res.status(201).json({ user, token });
  });

  // Sign In (verifies password against SQLite scrypt hash, or optional server ADMIN_ACCESS_CODE for admin login)
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const envCode = String(process.env.ADMIN_ACCESS_CODE || '').trim();
    const row = db.prepare('SELECT * FROM users WHERE LOWER(email) = ?').get(email) as
      | Record<string, unknown>
      | undefined;

    // Allow env-configured ADMIN_ACCESS_CODE login if configured in server Secrets
    if (envCode) {
      const passBuf = Buffer.from(password, 'utf8');
      const envBuf = Buffer.from(envCode, 'utf8');
      if (passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf)) {
        if (!row) {
          const adminId = `adm-${crypto.randomUUID()}`;
          const nowIso = new Date().toISOString();
          db.prepare(`
            INSERT INTO users (id, name, email, phone, password_hash, role, assigned_theatre, preferred_city, created_at)
            VALUES (?, ?, ?, '', ?, 'SUPER_ADMIN', 'All Tamil Nadu & India Network', 'Chennai', ?)
          `).run(adminId, email.split('@')[0] || 'DR Bookings Admin', email, hashPassword(password), nowIso);
          const createdRow = db.prepare('SELECT * FROM users WHERE id = ?').get(adminId) as Record<string, unknown>;
          const user = mapUserRow(createdRow);
          const token = signToken({ sub: user.id, role: user.role, exp: Date.now() + TOKEN_TTL_MS });
          setSessionCookie(res, token);
          res.json({ user, token });
          return;
        }
        if (row.role === 'SUPER_ADMIN' || row.role === 'THEATRE_ADMIN') {
          const user = mapUserRow(row);
          const token = signToken({ sub: user.id, role: user.role, exp: Date.now() + TOKEN_TTL_MS });
          setSessionCookie(res, token);
          res.json({ user, token });
          return;
        }
      }
    }

    if (!row || !verifyPassword(password, String(row.password_hash || ''))) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user = mapUserRow(row);
    const token = signToken({ sub: user.id, role: user.role, exp: Date.now() + TOKEN_TTL_MS });
    setSessionCookie(res, token);
    res.json({ user, token });
  });

  // One-click Customer Demo session (strictly CUSTOMER role — never grants admin access)
  app.post('/api/auth/customer-demo', (_req: Request, res: Response) => {
    const row = db
      .prepare("SELECT * FROM users WHERE id = 'usr-demo-customer' AND role = 'CUSTOMER'")
      .get() as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Customer demo profile unavailable.' });
      return;
    }
    const user = mapUserRow(row);
    const token = signToken({ sub: user.id, role: 'CUSTOMER', exp: Date.now() + TOKEN_TTL_MS });
    setSessionCookie(res, token);
    res.json({ user, token });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ loggedOut: true });
  });

  // =========================================================================
  // PUBLIC BROWSING ENDPOINTS (Movies, Theatres, Showtimes, Seat Map & Locks)
  // =========================================================================

  app.get('/api/movies', (req: AuthedRequest, res: Response) => {
    const { user } = resolveAuthenticatedUser(req);
    const includeInactive = req.query.includeInactive === '1' && isAdminUser(user);
    const rows = includeInactive
      ? db.prepare('SELECT * FROM movies ORDER BY featured DESC, trending DESC, release_year DESC').all()
      : db
          .prepare(
            "SELECT * FROM movies WHERE status != 'INACTIVE' ORDER BY featured DESC, trending DESC, release_year DESC"
          )
          .all();
    res.json({ movies: rows.map((r) => mapMovieRow(r as Record<string, unknown>)) });
  });

  app.get('/api/theatres', (req: AuthedRequest, res: Response) => {
    const { user } = resolveAuthenticatedUser(req);
    const includeInactive = req.query.includeInactive === '1' && isAdminUser(user);
    const rows = includeInactive
      ? db.prepare('SELECT * FROM theatres ORDER BY popular DESC, district ASC, name ASC').all()
      : db
          .prepare('SELECT * FROM theatres WHERE active = 1 ORDER BY popular DESC, district ASC, name ASC')
          .all();
    res.json({
      theatres: rows.map((r) => mapTheatreRow(r as Record<string, unknown>)),
      meta: {
        totalCount: rows.length,
        verifiedCount: rows.filter((r) => (r as Record<string, unknown>).verification_status === 'VERIFIED').length,
        targetRange: '800-1000',
      },
    });
  });

  app.get('/api/showtimes', (req: AuthedRequest, res: Response) => {
    const { user } = resolveAuthenticatedUser(req);
    const includeInactive = req.query.includeInactive === '1' && isAdminUser(user);
    const rows = includeInactive
      ? db.prepare('SELECT * FROM showtimes ORDER BY sort_order ASC, id ASC').all()
      : db.prepare('SELECT * FROM showtimes WHERE active = 1 ORDER BY sort_order ASC, id ASC').all();
    res.json({ showtimes: rows.map((r) => mapShowtimeRow(r as Record<string, unknown>)) });
  });

  app.get('/api/shows/:showId/seats', (req: Request, res: Response) => {
    const showId = String(req.params.showId || '');
    const now = Date.now();

    db.prepare('DELETE FROM seat_locks WHERE expires_at <= ?').run(now);

    const bookedRows = db
      .prepare('SELECT seat_code FROM booking_seats WHERE show_id = ?')
      .all(showId) as Array<{ seat_code: string }>;
    const lockRows = db
      .prepare('SELECT seat_code, session_id, expires_at FROM seat_locks WHERE show_id = ? AND expires_at > ?')
      .all(showId, now) as Array<{ seat_code: string; session_id: string; expires_at: number }>;

    res.json({
      showId,
      bookedSeats: bookedRows.map((r) => r.seat_code),
      lockedSeats: lockRows.map((r) => ({
        seatCode: r.seat_code,
        sessionId: r.session_id,
        expiresAt: r.expires_at,
      })),
      serverTime: now,
    });
  });

  app.post('/api/shows/:showId/lock', (req: Request, res: Response) => {
    const showId = String(req.params.showId || '');
    const sessionId = String(req.body?.sessionId || '').trim();
    const seats = Array.isArray(req.body?.seats)
      ? req.body.seats.map((s: unknown) => String(s).trim()).filter(Boolean)
      : [];

    if (!showId || !sessionId || seats.length === 0) {
      res.status(400).json({ error: 'showId, sessionId, and seats array are required.' });
      return;
    }

    const now = Date.now();
    const expiresAt = now + LOCK_TTL_MS;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM seat_locks WHERE expires_at <= ?').run(now);

      const conflicts: string[] = [];
      for (const seatCode of seats) {
        const booked = db
          .prepare('SELECT id FROM booking_seats WHERE show_id = ? AND seat_code = ?')
          .get(showId, seatCode);
        if (booked) {
          conflicts.push(seatCode);
          continue;
        }
        const lockedByOther = db
          .prepare('SELECT session_id FROM seat_locks WHERE show_id = ? AND seat_code = ? AND expires_at > ?')
          .get(showId, seatCode, now) as { session_id: string } | undefined;
        if (lockedByOther && lockedByOther.session_id !== sessionId) {
          conflicts.push(seatCode);
        }
      }

      if (conflicts.length > 0) {
        db.exec('ROLLBACK');
        res.status(409).json({
          error: `Seat(s) ${conflicts.join(', ')} are already booked or temporarily locked by another customer.`,
          conflicts,
        });
        return;
      }

      db.prepare('DELETE FROM seat_locks WHERE show_id = ? AND session_id = ?').run(showId, sessionId);

      const insertLock = db.prepare(`
        INSERT OR REPLACE INTO seat_locks (show_id, seat_code, session_id, locked_at, expires_at)
        VALUES (?, ?, ?, ?, ?)
      `);
      for (const seatCode of seats) {
        insertLock.run(showId, seatCode, sessionId, now, expiresAt);
      }

      db.exec('COMMIT');
      res.json({ showId, sessionId, seats, expiresAt });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to lock seats.' });
    }
  });

  app.post('/api/shows/:showId/unlock', (req: Request, res: Response) => {
    const showId = String(req.params.showId || '');
    const sessionId = String(req.body?.sessionId || '').trim();
    if (!sessionId) {
      res.status(400).json({ error: 'sessionId is required.' });
      return;
    }
    db.prepare('DELETE FROM seat_locks WHERE show_id = ? AND session_id = ?').run(showId, sessionId);
    res.json({ unlocked: true });
  });

  // =========================================================================
  // AUTHENTICATED CUSTOMER ENDPOINTS (Bookings, Tickets, Ownership Checks)
  // =========================================================================

  app.get('/api/bookings', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const rows = isAdminUser(user)
      ? db.prepare('SELECT * FROM bookings ORDER BY created_at DESC').all()
      : db
          .prepare(
            'SELECT * FROM bookings WHERE user_id = ? OR LOWER(customer_email) = LOWER(?) ORDER BY created_at DESC'
          )
          .all(user.id, user.email);
    res.json({ bookings: rows.map((r) => mapBookingRow(r as Record<string, unknown>)) });
  });

  app.get('/api/bookings/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const booking = mapBookingRow(row);
    const user = req.authUser!;
    if (
      !isAdminUser(user) &&
      booking.userId !== user.id &&
      booking.customerEmail.toLowerCase() !== user.email.toLowerCase()
    ) {
      res.status(403).json({ error: 'Access denied to this booking.' });
      return;
    }
    res.json({ booking });
  });

  app.post('/api/bookings', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const body = req.body || {};
    const bookingId = String(body.id || `DR-TN-${Math.floor(100000 + Math.random() * 900000)}`);
    const showId = String(body.showId || '');
    const sessionId = String(body.sessionId || '');
    const seats = Array.isArray(body.seats)
      ? body.seats.map((s: unknown) => String(s).trim()).filter(Boolean)
      : [];

    if (!showId || seats.length === 0) {
      res.status(400).json({ error: 'showId and selected seats are required.' });
      return;
    }

    const now = Date.now();

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM seat_locks WHERE expires_at <= ?').run(now);

      const conflicts: string[] = [];
      for (const seatCode of seats) {
        const alreadyBooked = db
          .prepare('SELECT id FROM booking_seats WHERE show_id = ? AND seat_code = ?')
          .get(showId, seatCode);
        if (alreadyBooked) {
          conflicts.push(seatCode);
          continue;
        }
        const activeLock = db
          .prepare('SELECT session_id FROM seat_locks WHERE show_id = ? AND seat_code = ? AND expires_at > ?')
          .get(showId, seatCode, now) as { session_id: string } | undefined;
        if (activeLock && sessionId && activeLock.session_id !== sessionId) {
          conflicts.push(seatCode);
        }
      }

      if (conflicts.length > 0) {
        db.exec('ROLLBACK');
        res.status(409).json({
          error: `Booking failed: Seat(s) ${conflicts.join(', ')} were just booked or locked by another patron.`,
          conflicts,
        });
        return;
      }

      db.prepare(`
        INSERT INTO bookings (
          id, user_id, movie_id, movie_title, poster_image, language, certificate,
          theatre_id, theatre_name, city, screen_name, format, show_date, show_time,
          show_id, seats_json, seat_category, ticket_total, food_total, convenience_fee,
          total_amount, payment_method, booked_at, status, customer_name, customer_email, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        bookingId,
        user.id,
        String(body.movieId || ''),
        String(body.movieTitle || ''),
        String(body.posterImage || ''),
        String(body.language || 'Tamil'),
        String(body.certificate || 'UA 13+'),
        String(body.theatreId || ''),
        String(body.theatreName || ''),
        String(body.city || 'Chennai'),
        String(body.screenName || 'Screen 1'),
        String(body.format || '2D'),
        String(body.showDate || '02 Dec 2026'),
        String(body.showTime || '07:15 PM IST'),
        showId,
        JSON.stringify(seats),
        String(body.seatCategory || 'Regular'),
        Number(body.ticketTotal || 0),
        Number(body.foodTotal || 0),
        Number(body.convenienceFee || 0),
        Number(body.totalAmount || 0),
        String(body.paymentMethod || 'Demo UPI'),
        String(body.bookedAt || new Date().toLocaleString('en-IN')),
        'CONFIRMED',
        String(body.customerName || user.name),
        String(body.customerEmail || user.email),
        now
      );

      const insertSeat = db.prepare(
        'INSERT INTO booking_seats (booking_id, show_id, seat_code, category, price) VALUES (?, ?, ?, ?, ?)'
      );
      const seatAvgPrice = Math.round(Number(body.ticketTotal || 0) / seats.length) || 180;
      for (const seatCode of seats) {
        insertSeat.run(bookingId, showId, seatCode, String(body.seatCategory || 'Regular'), seatAvgPrice);
      }

      db.prepare(`
        INSERT INTO payments (id, booking_id, amount, method, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        `PAY-${bookingId}`,
        bookingId,
        Number(body.totalAmount || 0),
        String(body.paymentMethod || 'Demo UPI'),
        'SUCCESS',
        now
      );

      for (const seatCode of seats) {
        db.prepare('DELETE FROM seat_locks WHERE show_id = ? AND seat_code = ?').run(showId, seatCode);
      }

      db.exec('COMMIT');

      const created = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId) as Record<string, unknown>;
      res.status(201).json({ booking: mapBookingRow(created) });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to complete booking.' });
    }
  });

  // =========================================================================
  // ADMINISTRATOR-ONLY ENDPOINTS (Strict Server-Side RBAC Enforcement)
  // =========================================================================

  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const movieRows = db
      .prepare('SELECT * FROM movies ORDER BY featured DESC, trending DESC, release_year DESC')
      .all();
    const theatreRows = db
      .prepare('SELECT * FROM theatres ORDER BY popular DESC, district ASC, name ASC')
      .all();
    const showtimeRows = db.prepare('SELECT * FROM showtimes ORDER BY sort_order ASC, id ASC').all();
    const bookingRows = db.prepare('SELECT * FROM bookings ORDER BY created_at DESC').all();
    const userRows = db
      .prepare('SELECT id, name, email, phone, role, assigned_theatre, preferred_city, created_at FROM users ORDER BY created_at DESC')
      .all();

    res.json({
      movies: movieRows.map((r) => mapMovieRow(r as Record<string, unknown>)),
      theatres: theatreRows.map((r) => mapTheatreRow(r as Record<string, unknown>)),
      showtimes: showtimeRows.map((r) => mapShowtimeRow(r as Record<string, unknown>)),
      bookings: bookingRows.map((r) => mapBookingRow(r as Record<string, unknown>)),
      users: userRows.map((r) => mapUserRow(r as Record<string, unknown>)),
    });
  });

  // Admin: Movies CRUD
  app.post('/api/admin/movies', requireAuth, requireAdmin, (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const title = String(body.title || '').trim();
      if (!title) {
        res.status(400).json({ error: 'Movie title is required.' });
        return;
      }
      const slug =
        String(body.id || '')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-') ||
        `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${Date.now()}`;
      const posterImage = sanitizePosterInput(body.posterImage, slug);

      db.prepare(`
        INSERT OR REPLACE INTO movies (
          id, title, language, languages_json, genres_json, duration, certificate,
          rating, votes, release_year, release_date, status, trending, featured,
          formats_json, director, cast_names, music, synopsis, trailer_url,
          banner_image, poster_image, data_source, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        slug,
        title,
        String(body.language || 'Tamil'),
        JSON.stringify(
          Array.isArray(body.languagesAvailable) ? body.languagesAvailable : [String(body.language || 'Tamil')]
        ),
        JSON.stringify(Array.isArray(body.genres) ? body.genres : ['Drama']),
        String(body.duration || '2h 20m'),
        String(body.certificate || 'UA 13+'),
        String(body.rating || '8.2'),
        String(body.votes || '10K'),
        2026,
        String(body.releaseDate || '02 Dec 2026'),
        body.status === 'UPCOMING' ? 'UPCOMING' : body.status === 'INACTIVE' ? 'INACTIVE' : 'NOW_SHOWING',
        body.trending ? 1 : 0,
        body.featured ? 1 : 0,
        JSON.stringify(Array.isArray(body.formats) ? body.formats : ['2D']),
        String(body.director || 'TBA'),
        String(body.cast || 'Ensemble Cast'),
        String(body.music || 'TBA'),
        String(body.synopsis || 'Verified cinema release added via DR Bookings Admin Hub.'),
        String(body.trailerUrl || ''),
        '',
        posterImage,
        'ADMIN_ADDED',
        new Date().toISOString()
      );

      const created = db.prepare('SELECT * FROM movies WHERE id = ?').get(slug) as Record<string, unknown>;
      res.status(201).json({ movie: mapMovieRow(created) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to add movie.' });
    }
  });

  app.patch('/api/admin/movies/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      const existing = db.prepare('SELECT * FROM movies WHERE id = ?').get(id) as Record<string, unknown> | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Movie not found.' });
        return;
      }
      const body = req.body || {};
      const nextStatus =
        body.status !== undefined
          ? ['NOW_SHOWING', 'UPCOMING', 'INACTIVE'].includes(String(body.status))
            ? String(body.status)
            : String(existing.status)
          : String(existing.status);
      const nextPoster =
        body.posterImage !== undefined
          ? sanitizePosterInput(body.posterImage, id)
          : String(existing.poster_image || '');

      db.prepare(`
        UPDATE movies SET
          title = ?,
          language = ?,
          duration = ?,
          certificate = ?,
          release_date = ?,
          status = ?,
          director = ?,
          synopsis = ?,
          poster_image = ?
        WHERE id = ?
      `).run(
        body.title !== undefined ? String(body.title).trim() : String(existing.title),
        body.language !== undefined ? String(body.language).trim() : String(existing.language),
        body.duration !== undefined ? String(body.duration).trim() : String(existing.duration),
        body.certificate !== undefined ? String(body.certificate).trim() : String(existing.certificate),
        body.releaseDate !== undefined ? String(body.releaseDate).trim() : String(existing.release_date),
        nextStatus,
        body.director !== undefined ? String(body.director).trim() : String(existing.director),
        body.synopsis !== undefined ? String(body.synopsis).trim() : String(existing.synopsis),
        nextPoster,
        id
      );

      const updated = db.prepare('SELECT * FROM movies WHERE id = ?').get(id) as Record<string, unknown>;
      res.json({ movie: mapMovieRow(updated) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update movie.' });
    }
  });

  app.delete('/api/admin/movies/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const existing = db.prepare('SELECT id FROM movies WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Movie not found.' });
      return;
    }
    db.prepare('DELETE FROM movies WHERE id = ?').run(id);
    res.json({ deleted: true, id });
  });

  app.patch('/api/admin/movies/:id/poster', requireAuth, requireAdmin, (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      const existing = db.prepare('SELECT id FROM movies WHERE id = ?').get(id);
      if (!existing) {
        res.status(404).json({ error: 'Movie not found.' });
        return;
      }
      const posterImage = sanitizePosterInput(req.body?.posterImage, id);
      db.prepare('UPDATE movies SET poster_image = ? WHERE id = ?').run(posterImage, id);
      const updated = db.prepare('SELECT * FROM movies WHERE id = ?').get(id) as Record<string, unknown>;
      res.json({ movie: mapMovieRow(updated) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid poster payload.' });
    }
  });

  app.delete('/api/admin/movies/:id/poster', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const existing = db.prepare('SELECT id FROM movies WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Movie not found.' });
      return;
    }
    db.prepare("UPDATE movies SET poster_image = '' WHERE id = ?").run(id);
    const updated = db.prepare('SELECT * FROM movies WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ movie: mapMovieRow(updated) });
  });

  // Admin: Theatres CRUD & CSV Import
  app.post('/api/admin/theatres', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const district = String(body.district || body.city || '').trim();
    const pinCode = String(body.pinCode || '').trim();
    if (!name || !district || !pinCode) {
      res.status(400).json({ error: 'Theatre name, district, and PIN code are required.' });
      return;
    }
    const city = String(body.city || district).trim();
    const state = String(body.state || 'Tamil Nadu').trim();
    const area = String(body.area || `${city}, ${district}`).trim();
    const id =
      String(body.id || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-') ||
      `${name}-${pinCode}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const lat = Number.isFinite(Number(body.lat)) ? Number(body.lat) : 13.0827;
    const lng = Number.isFinite(Number(body.lng)) ? Number(body.lng) : 80.2707;
    const basePrice = Number.isFinite(Number(body.basePrice)) ? Number(body.basePrice) : 160;
    const verificationStatus = String(body.verificationStatus || 'UNVERIFIED').toUpperCase() === 'VERIFIED'
      ? 'VERIFIED'
      : 'UNVERIFIED';

    db.prepare(`
      INSERT OR REPLACE INTO theatres (
        id, name, city, district, state, area, pin_code, lat, lng,
        operator, screens_count, active, verification_status, google_maps_url,
        amenities_json, rating, popular, base_price, image, screens_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      name,
      city,
      district,
      state,
      area,
      pinCode,
      lat,
      lng,
      String(body.operator || 'Independent Theatre'),
      Number(body.screensCount || 1),
      body.active === false ? 0 : 1,
      verificationStatus,
      String(body.googleMapsUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${city} ${pinCode}`)}`),
      JSON.stringify(Array.isArray(body.amenities) ? body.amenities : ['4K Projection', 'Dolby Audio']),
      String(body.rating || '4.4'),
      body.popular ? 1 : 0,
      basePrice,
      '/src/assets/images/cinema_auditorium_luxe_1796139134135.jpg',
      JSON.stringify(
        Array.isArray(body.screens) && body.screens.length > 0
          ? body.screens
          : [{ id: `${id}-sc1`, name: 'Screen 1', format: '2D / 4K', capacity: 220 }]
      ),
      new Date().toISOString()
    );

    const created = db.prepare('SELECT * FROM theatres WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ theatre: mapTheatreRow(created) });
  });

  app.patch('/api/admin/theatres/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const existing = db.prepare('SELECT * FROM theatres WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Theatre not found.' });
      return;
    }
    const body = req.body || {};
    const nextActive = body.active !== undefined ? (body.active ? 1 : 0) : Number(existing.active);
    const nextPrice =
      body.basePrice !== undefined && Number.isFinite(Number(body.basePrice))
        ? Number(body.basePrice)
        : Number(existing.base_price);

    db.prepare(`
      UPDATE theatres SET
        name = ?,
        city = ?,
        district = ?,
        area = ?,
        pin_code = ?,
        operator = ?,
        base_price = ?,
        active = ?,
        verification_status = ?
      WHERE id = ?
    `).run(
      body.name !== undefined ? String(body.name).trim() : String(existing.name),
      body.city !== undefined ? String(body.city).trim() : String(existing.city),
      body.district !== undefined ? String(body.district).trim() : String(existing.district),
      body.area !== undefined ? String(body.area).trim() : String(existing.area),
      body.pinCode !== undefined ? String(body.pinCode).trim() : String(existing.pin_code),
      body.operator !== undefined ? String(body.operator).trim() : String(existing.operator),
      nextPrice,
      nextActive,
      body.verificationStatus !== undefined ? String(body.verificationStatus).toUpperCase() : String(existing.verification_status),
      id
    );

    const updated = db.prepare('SELECT * FROM theatres WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ theatre: mapTheatreRow(updated) });
  });

  app.delete('/api/admin/theatres/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const existing = db.prepare('SELECT id FROM theatres WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Theatre not found.' });
      return;
    }
    db.prepare('DELETE FROM theatres WHERE id = ?').run(id);
    res.json({ deleted: true, id });
  });

  // Admin: Screens management inside a theatre
  app.post('/api/admin/theatres/:id/screens', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const existing = db.prepare('SELECT * FROM theatres WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Theatre not found.' });
      return;
    }
    const name = String(req.body?.name || '').trim();
    const format = String(req.body?.format || '4K Dolby Atmos').trim();
    const capacity = Math.max(40, Number(req.body?.capacity || 200));
    if (!name) {
      res.status(400).json({ error: 'Screen name is required.' });
      return;
    }
    const screens = JSON.parse(String(existing.screens_json || '[]')) as Array<{
      id: string;
      name: string;
      format: string;
      capacity: number;
    }>;
    const screenId = String(req.body?.screenId || `${id}-sc-${Date.now()}`);
    const existingIdx = screens.findIndex((s) => s.id === screenId);
    if (existingIdx >= 0) {
      screens[existingIdx] = { id: screenId, name, format, capacity };
    } else {
      screens.push({ id: screenId, name, format, capacity });
    }
    db.prepare('UPDATE theatres SET screens_json = ?, screens_count = ? WHERE id = ?').run(
      JSON.stringify(screens),
      screens.length,
      id
    );
    const updated = db.prepare('SELECT * FROM theatres WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ theatre: mapTheatreRow(updated) });
  });

  app.delete('/api/admin/theatres/:id/screens/:screenId', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const screenId = String(req.params.screenId || '').trim();
    const existing = db.prepare('SELECT * FROM theatres WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Theatre not found.' });
      return;
    }
    const screens = JSON.parse(String(existing.screens_json || '[]')) as Array<{ id: string }>;
    const filtered = screens.filter((s) => s.id !== screenId);
    db.prepare('UPDATE theatres SET screens_json = ?, screens_count = ? WHERE id = ?').run(
      JSON.stringify(filtered),
      Math.max(1, filtered.length),
      id
    );
    const updated = db.prepare('SELECT * FROM theatres WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ theatre: mapTheatreRow(updated) });
  });

  // Admin: Showtimes CRUD
  app.post('/api/admin/shows', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const time = String(req.body?.time || '').trim();
    const format = String(req.body?.format || '4K Dolby Atmos').trim();
    const filling = String(req.body?.filling || 'Available').trim();
    if (!time) {
      res.status(400).json({ error: 'Showtime label (e.g. 10:30 PM) is required.' });
      return;
    }
    const id = `sh-${Date.now().toString(36)}`;
    const maxSort = db.prepare('SELECT COALESCE(MAX(sort_order), 0) as maxOrder FROM showtimes').get() as {
      maxOrder: number;
    };
    db.prepare(
      'INSERT INTO showtimes (id, time_label, format, filling_status, active, sort_order, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)'
    ).run(id, time, format, filling, maxSort.maxOrder + 1, new Date().toISOString());
    const created = db.prepare('SELECT * FROM showtimes WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ showtime: mapShowtimeRow(created) });
  });

  app.patch('/api/admin/shows/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const existing = db.prepare('SELECT * FROM showtimes WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Showtime not found.' });
      return;
    }
    const body = req.body || {};
    db.prepare('UPDATE showtimes SET time_label = ?, format = ?, filling_status = ?, active = ? WHERE id = ?').run(
      body.time !== undefined ? String(body.time).trim() : String(existing.time_label),
      body.format !== undefined ? String(body.format).trim() : String(existing.format),
      body.filling !== undefined ? String(body.filling).trim() : String(existing.filling_status),
      body.active !== undefined ? (body.active ? 1 : 0) : Number(existing.active),
      id
    );
    const updated = db.prepare('SELECT * FROM showtimes WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ showtime: mapShowtimeRow(updated) });
  });

  app.delete('/api/admin/shows/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const existing = db.prepare('SELECT id FROM showtimes WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Showtime not found.' });
      return;
    }
    db.prepare('DELETE FROM showtimes WHERE id = ?').run(id);
    res.json({ deleted: true, id });
  });

  app.post('/api/admin/theatres/import-csv', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const csvText = String(req.body?.csv || '').trim();
    if (!csvText) {
      res.status(400).json({ error: 'CSV payload is required.' });
      return;
    }

    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      res.status(400).json({ error: 'CSV must include header row and at least one theatre record.' });
      return;
    }

    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const idx = (col: string) => headers.indexOf(col);

    const nameIdx = idx('name');
    const cityIdx = idx('city');
    const districtIdx = idx('district');
    const stateIdx = idx('state');
    const areaIdx = idx('area');
    const pinIdx = idx('pin_code');
    const latIdx = idx('lat');
    const lngIdx = idx('lng');
    const opIdx = idx('operator');
    const screensIdx = idx('screens_count');
    const statusIdx = idx('verification_status');
    const mapsIdx = idx('google_maps_url');

    if (nameIdx === -1 || districtIdx === -1 || pinIdx === -1) {
      res.status(400).json({ error: 'CSV headers must include name, district, and pin_code.' });
      return;
    }

    const insertStmt = db.prepare(`
      INSERT OR IGNORE INTO theatres (
        id, name, city, district, state, area, pin_code, lat, lng,
        operator, screens_count, active, verification_status, google_maps_url,
        amenities_json, rating, popular, base_price, image, screens_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let inserted = 0;
    let skipped = 0;

    db.exec('BEGIN IMMEDIATE');
    try {
      for (let i = 1; i < Math.min(lines.length, 1500); i += 1) {
        const cols = parseCsvLine(lines[i]);
        const name = cols[nameIdx] || '';
        const district = cols[districtIdx] || '';
        const pinCode = cols[pinIdx] || '';
        if (!name || !district || !pinCode) {
          skipped += 1;
          continue;
        }
        const city = (cityIdx >= 0 ? cols[cityIdx] : '') || district;
        const state = (stateIdx >= 0 ? cols[stateIdx] : '') || 'Tamil Nadu';
        const area = (areaIdx >= 0 ? cols[areaIdx] : '') || `${city}, ${district}`;
        const lat = latIdx >= 0 && Number.isFinite(Number(cols[latIdx])) ? Number(cols[latIdx]) : 11.1271;
        const lng = lngIdx >= 0 && Number.isFinite(Number(cols[lngIdx])) ? Number(cols[lngIdx]) : 78.6569;
        const operator = (opIdx >= 0 ? cols[opIdx] : '') || 'Independent Theatre';
        const screensCount =
          screensIdx >= 0 && Number.isFinite(Number(cols[screensIdx])) ? Number(cols[screensIdx]) : 2;
        const rawVer = (statusIdx >= 0 ? cols[statusIdx] : 'UNVERIFIED').toUpperCase();
        const verificationStatus = rawVer === 'VERIFIED' ? 'VERIFIED' : 'UNVERIFIED';
        const googleMapsUrl =
          (mapsIdx >= 0 ? cols[mapsIdx] : '') ||
          `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${city} ${pinCode}`)}`;
        const id = `${name}-${pinCode}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '');

        const result = insertStmt.run(
          id,
          name,
          city,
          district,
          state,
          area,
          pinCode,
          lat,
          lng,
          operator,
          screensCount,
          1,
          verificationStatus,
          googleMapsUrl,
          JSON.stringify(['4K Projection', 'Dolby Audio']),
          '4.5',
          0,
          150,
          '/src/assets/images/cinema_auditorium_luxe_1796139134135.jpg',
          JSON.stringify([{ id: `${id}-sc1`, name: 'Screen 1', format: '2D / 4K', capacity: 220 }]),
          new Date().toISOString()
        );

        if (result.changes > 0) inserted += 1;
        else skipped += 1;
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'CSV import failed.' });
      return;
    }

    const rows = db.prepare('SELECT * FROM theatres ORDER BY popular DESC, district ASC, name ASC').all();
    res.json({
      inserted,
      skipped,
      theatres: rows.map((r) => mapTheatreRow(r as Record<string, unknown>)),
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } 

} else {
  const distPath = path.resolve(__dirname, 'dist');

  // Serve uploaded movie posters
  const postersPath = path.resolve(__dirname, 'public', 'posters');
  fs.mkdirSync(postersPath, { recursive: true });
  app.use('/posters', express.static(postersPath));

  // Serve React frontend
  app.use(express.static(distPath));

  app.get('*', (_req: Request, res: Response) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DR Bookings server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
