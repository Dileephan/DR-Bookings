// Service abstraction layer for DR Bookings.
// Backed by Express + SQLite API for authentication, RBAC, atomic seat locking,
// transactional bookings, poster CRUD, showtime CRUD, and Tamil Nadu theatre CSV import.
// Easily pointed to a separate Java 21 + Spring Boot 3 REST backend via VITE_API_BASE_URL.

import {
  CITIES,
  FOOD_MENU,
  MOVIES,
  SAMPLE_REVIEWS,
  SHOW_DATES,
  SHOW_TIMES,
  THEATRES,
} from '../data/cinemaData';
import { TAMIL_NADU_DISTRICTS } from '../data/tamilNaduDistricts';

export const API_CONFIG = {
  baseUrl: import.meta.env.VITE_API_BASE_URL || '/api',
  mode: 'EXPRESS_SQLITE_AUTH',
  currency: 'INR',
  timezone: 'Asia/Kolkata',
};

// In-memory session token (never stored in localStorage/sessionStorage for security)
let inMemoryAuthToken = '';

export function setInMemoryAuthToken(token) {
  inMemoryAuthToken = token ? String(token) : '';
}

async function apiFetch(url, options = {}) {
  const headers = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers || {}),
  };
  if (inMemoryAuthToken) {
    headers.Authorization = `Bearer ${inMemoryAuthToken}`;
  }
  return fetch(url, {
    credentials: 'include',
    ...options,
    headers,
  });
}

export function getSeatPricing(basePrice = 160) {
  return {
    regular: basePrice,
    executive: basePrice + 40,
    premium: basePrice + 90,
    recliner: basePrice + 220,
  };
}

export function calculateDistanceKm(lat1, lng1, lat2, lng2) {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return null;
  }
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function formatINR(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export const cinemaService = {
  getCities() {
    return CITIES;
  },

  getDistricts() {
    return TAMIL_NADU_DISTRICTS;
  },

  // ---------------- AUTHENTICATION ----------------
  async fetchCurrentUser() {
    try {
      const res = await apiFetch('/api/auth/me');
      if (!res.ok) return null;
      const data = await res.json();
      return data.user || null;
    } catch {
      return null;
    }
  },

  async fetchAdminStatus() {
    try {
      const res = await apiFetch('/api/auth/admin-status');
      if (!res.ok) return { adminConfigured: true, hasDbAdmin: true, envPasscodeActive: false };
      return await res.json();
    } catch {
      return { adminConfigured: true, hasDbAdmin: true, envPasscodeActive: false };
    }
  },

  async bootstrapAdmin(payload) {
    const res = await apiFetch('/api/auth/admin-bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Admin setup failed');
    setInMemoryAuthToken(data.token);
    return data.user;
  },

  async registerCustomer(payload) {
    const res = await apiFetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Registration failed');
    setInMemoryAuthToken(data.token);
    return data.user;
  },

  async login(email, password) {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Sign in failed');
    setInMemoryAuthToken(data.token);
    return data.user;
  },

  async loginCustomerDemo() {
    const res = await apiFetch('/api/auth/customer-demo', {
      method: 'POST',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Customer demo sign in failed');
    setInMemoryAuthToken(data.token);
    return data.user;
  },

  async logout() {
    setInMemoryAuthToken('');
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network failure on logout
    }
  },

  // ---------------- PUBLIC BROWSING ----------------
  async fetchMovies(includeInactive = false) {
    try {
      const qs = includeInactive ? '?includeInactive=1' : '';
      const res = await apiFetch(`/api/movies${qs}`);
      if (!res.ok) throw new Error('Failed to load movies');
      const data = await res.json();
      return Array.isArray(data.movies) && data.movies.length > 0 ? data.movies : MOVIES;
    } catch {
      return MOVIES;
    }
  },

  async fetchTheatres(includeInactive = false) {
    try {
      const qs = includeInactive ? '?includeInactive=1' : '';
      const res = await apiFetch(`/api/theatres${qs}`);
      if (!res.ok) throw new Error('Failed to load theatres');
      const data = await res.json();
      return Array.isArray(data.theatres) && data.theatres.length > 0 ? data.theatres : THEATRES;
    } catch {
      return THEATRES;
    }
  },

  async fetchShowtimes(includeInactive = false) {
    try {
      const qs = includeInactive ? '?includeInactive=1' : '';
      const res = await apiFetch(`/api/showtimes${qs}`);
      if (!res.ok) throw new Error('Failed to load showtimes');
      const data = await res.json();
      return Array.isArray(data.showtimes) && data.showtimes.length > 0 ? data.showtimes : SHOW_TIMES;
    } catch {
      return SHOW_TIMES;
    }
  },

  async fetchShowSeats(showId) {
    const res = await apiFetch(`/api/shows/${encodeURIComponent(showId)}/seats`);
    if (!res.ok) throw new Error('Unable to fetch show seat status');
    return res.json();
  },

  async lockSeats(showId, sessionId, seats) {
    const res = await apiFetch(`/api/shows/${encodeURIComponent(showId)}/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, seats }),
    });
    const data = await res.json();
    if (!res.ok) {
      const error = new Error(data.error || 'Unable to lock selected seats');
      error.status = res.status;
      error.conflicts = data.conflicts || [];
      throw error;
    }
    return data;
  },

  async unlockSeats(showId, sessionId) {
    try {
      await apiFetch(`/api/shows/${encodeURIComponent(showId)}/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
    } catch {
      // ignore unlock cleanup failures
    }
  },

  // ---------------- AUTHENTICATED CUSTOMER BOOKINGS ----------------
  async fetchBookings() {
    try {
      const res = await apiFetch('/api/bookings');
      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data.bookings) ? data.bookings : [];
    } catch {
      return null;
    }
  },

  async createBooking(payload) {
    const res = await apiFetch('/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      const error = new Error(data.error || 'Booking failed');
      error.status = res.status;
      error.conflicts = data.conflicts || [];
      throw error;
    }
    return data.booking;
  },

  // ---------------- ADMIN-ONLY OPERATIONS ----------------
  async fetchAdminOverview() {
    const res = await apiFetch('/api/admin/overview');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Administrator access denied');
    return data;
  },

  async addMovieAdmin(moviePayload) {
    const res = await apiFetch('/api/admin/movies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(moviePayload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to add movie');
    return data.movie;
  },

  async updateMovieAdmin(movieId, payload) {
    const res = await apiFetch(`/api/admin/movies/${encodeURIComponent(movieId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update movie');
    return data.movie;
  },

  async deleteMovieAdmin(movieId) {
    const res = await apiFetch(`/api/admin/movies/${encodeURIComponent(movieId)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete movie');
    return data;
  },

  async updateMoviePoster(movieId, posterImage) {
    const res = await apiFetch(`/api/admin/movies/${encodeURIComponent(movieId)}/poster`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ posterImage }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update poster');
    return data.movie;
  },

  async removeMoviePoster(movieId) {
    const res = await apiFetch(`/api/admin/movies/${encodeURIComponent(movieId)}/poster`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to remove poster');
    return data.movie;
  },

  async addTheatreAdmin(payload) {
    const res = await apiFetch('/api/admin/theatres', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to add theatre');
    return data.theatre;
  },

  async updateTheatreAdmin(theatreId, payload) {
    const res = await apiFetch(`/api/admin/theatres/${encodeURIComponent(theatreId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update theatre');
    return data.theatre;
  },

  async deleteTheatreAdmin(theatreId) {
    const res = await apiFetch(`/api/admin/theatres/${encodeURIComponent(theatreId)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete theatre');
    return data;
  },

  async addScreenAdmin(theatreId, payload) {
    const res = await apiFetch(`/api/admin/theatres/${encodeURIComponent(theatreId)}/screens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save screen');
    return data.theatre;
  },

  async deleteScreenAdmin(theatreId, screenId) {
    const res = await apiFetch(
      `/api/admin/theatres/${encodeURIComponent(theatreId)}/screens/${encodeURIComponent(screenId)}`,
      { method: 'DELETE' }
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to remove screen');
    return data.theatre;
  },

  async addShowtimeAdmin(payload) {
    const res = await apiFetch('/api/admin/shows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to add showtime');
    return data.showtime;
  },

  async updateShowtimeAdmin(showtimeId, payload) {
    const res = await apiFetch(`/api/admin/shows/${encodeURIComponent(showtimeId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update showtime');
    return data.showtime;
  },

  async deleteShowtimeAdmin(showtimeId) {
    const res = await apiFetch(`/api/admin/shows/${encodeURIComponent(showtimeId)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete showtime');
    return data;
  },

  async importTheatresCsv(csvText) {
    const res = await apiFetch('/api/admin/theatres/import-csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csv: csvText }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to import CSV');
    return data;
  },

  // ---------------- CLIENT FILTER & SHOWTIME HELPERS ----------------
  getMovies({ language = 'All', genre = 'All', search = '', status = 'ALL' } = {}, sourceList = MOVIES) {
    const query = search.trim().toLowerCase();
    return sourceList.filter((movie) => {
      if (movie.status === 'INACTIVE') return false;
      const langs = movie.languagesAvailable || [movie.language];
      const matchesLang =
        language === 'All' || movie.language === language || langs.includes(language);
      const matchesGenre = genre === 'All' || movie.genres.includes(genre);
      const matchesStatus = status === 'ALL' || movie.status === status;
      const matchesQuery =
        !query ||
        movie.title.toLowerCase().includes(query) ||
        movie.director.toLowerCase().includes(query) ||
        movie.cast.toLowerCase().includes(query) ||
        movie.language.toLowerCase().includes(query) ||
        movie.genres.some((g) => g.toLowerCase().includes(query));
      return matchesLang && matchesGenre && matchesStatus && matchesQuery;
    });
  },

  getMovieById(id, sourceList = MOVIES) {
    return sourceList.find((m) => m.id === id) || null;
  },

  getTheatres(
    { city = 'All', district = 'All', search = '', verification = 'ALL' } = {},
    sourceList = THEATRES
  ) {
    const query = search.trim().toLowerCase();
    return sourceList.filter((t) => {
      if (t.active === false) return false;
      const matchesCity =
        city === 'All' ||
        t.city.toLowerCase() === city.toLowerCase() ||
        (t.district && t.district.toLowerCase() === city.toLowerCase());
      const matchesDistrict =
        district === 'All' || (t.district && t.district.toLowerCase() === district.toLowerCase());
      const matchesVerification =
        verification === 'ALL' || t.verificationStatus === verification;
      const matchesQuery =
        !query ||
        t.name.toLowerCase().includes(query) ||
        t.area.toLowerCase().includes(query) ||
        t.city.toLowerCase().includes(query) ||
        (t.district && t.district.toLowerCase().includes(query)) ||
        (t.pinCode && t.pinCode.toLowerCase().includes(query));
      return matchesCity && matchesDistrict && matchesVerification && matchesQuery;
    });
  },

  getTheatreById(id, sourceList = THEATRES) {
    return sourceList.find((t) => t.id === id) || null;
  },

  getShowsForMovie(
    movieId,
    location = 'Chennai',
    dateId = SHOW_DATES[0].id,
    movieList = MOVIES,
    theatreList = THEATRES,
    showtimeList = SHOW_TIMES
  ) {
    const normalized = location.toLowerCase();
    const activeTheatres = theatreList.filter((t) => t.active !== false);
    const matchedTheatres = activeTheatres.filter(
      (t) =>
        t.city.toLowerCase() === normalized ||
        (t.district && t.district.toLowerCase() === normalized)
    );
    const theatresToUse =
      matchedTheatres.length > 0 ? matchedTheatres : activeTheatres.slice(0, 4);
    const movie = movieList.find((m) => m.id === movieId) || movieList[0];
    const activeSlots = (showtimeList || SHOW_TIMES).filter((s) => s.active !== false);

    return theatresToUse.map((theatre, index) => ({
      theatre,
      dateId,
      movie,
      shows: activeSlots
        .map((slot, slotIdx) => ({
          showId: `${movie.id}__${theatre.id}__${dateId}__${slot.id}`,
          movieId: movie.id,
          theatreId: theatre.id,
          theatreName: theatre.name,
          city: theatre.city,
          screenName: theatre.screens?.[slotIdx % Math.max(1, theatre.screens?.length || 1)]?.name || 'Screen 1',
          dateId,
          time: slot.time,
          format: slot.format,
          filling: slot.filling,
          pricing: getSeatPricing(theatre.basePrice || 160),
        }))
        .slice(0, Math.max(4, index % 2 === 0 ? 5 : 4)),
    }));
  },

  parseShowId(showId, movieList = MOVIES, theatreList = THEATRES, showtimeList = SHOW_TIMES) {
    const slots = showtimeList && showtimeList.length > 0 ? showtimeList : SHOW_TIMES;
    if (!showId) return null;
    const parts = showId.split('__');
    if (parts.length !== 4) {
      const defaultTheatre = theatreList[0] || THEATRES[0];
      return {
        showId,
        movie: movieList[0] || MOVIES[0],
        theatre: defaultTheatre,
        date: SHOW_DATES[0],
        slot: slots[3] || slots[0],
        screenName: defaultTheatre.screens?.[0]?.name || 'Screen 1',
        pricing: getSeatPricing(defaultTheatre.basePrice || 160),
      };
    }
    const [movieId, theatreId, dateId, slotId] = parts;
    const movie = movieList.find((m) => m.id === movieId) || movieList[0] || MOVIES[0];
    const theatre = theatreList.find((t) => t.id === theatreId) || theatreList[0] || THEATRES[0];
    const date = SHOW_DATES.find((d) => d.id === dateId) || SHOW_DATES[0];
    const slot = slots.find((s) => s.id === slotId) || slots[0];
    return {
      showId,
      movie,
      theatre,
      date,
      slot,
      screenName: theatre.screens?.[0]?.name || 'Screen 1',
      pricing: getSeatPricing(theatre.basePrice || 160),
    };
  },

  getFoodMenu() {
    return FOOD_MENU;
  },

  getReviews() {
    return SAMPLE_REVIEWS;
  },
};
