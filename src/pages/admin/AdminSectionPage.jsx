import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Edit3,
  ImagePlus,
  Plus,
  Power,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { FOOD_MENU } from '../../data/cinemaData';
import { cinemaService, formatINR, getSeatPricing } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { useDocumentTitle } from '../../hooks/useCinemaHooks';
import MoviePoster from '../../components/MoviePoster';
import AdminLayout from './AdminLayout';

const SAMPLE_CSV_TEMPLATE = `name,city,district,state,area,pin_code,lat,lng,operator,screens_count,verification_status,google_maps_url
Inox National Mall,Chennai,Chennai,Tamil Nadu,"Virugambakkam, Chennai",600092,13.0531,80.1912,PVR INOX,5,VERIFIED,https://www.google.com/maps/search/?api=1&query=INOX+National+Virugambakkam+600092`;

export default function AdminSectionPage({ section }) {
  const {
    bookings,
    movies,
    refreshMovies,
    dbTheatres,
    refreshTheatres,
    showtimes,
    refreshShowtimes,
  } = useApp();
  useDocumentTitle(`Admin · ${section}`);

  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [adminUsers, setAdminUsers] = useState([]);

  // Movie CRUD states
  const [posterEdits, setPosterEdits] = useState({});
  const [editingMovieId, setEditingMovieId] = useState('');
  const [movieEditForm, setMovieEditForm] = useState({
    title: '',
    language: 'Tamil',
    duration: '2h 20m',
    releaseDate: '',
    status: 'NOW_SHOWING',
    director: '',
  });
  const [newTitle, setNewTitle] = useState('');
  const [newLang, setNewLang] = useState('Tamil');
  const [newDirector, setNewDirector] = useState('');
  const [newReleaseDate, setNewReleaseDate] = useState('12 Dec 2026');
  const [newPosterUrl, setNewPosterUrl] = useState('');

  // Theatre CRUD states
  const [newTheatre, setNewTheatre] = useState({
    name: '',
    city: 'Chennai',
    district: 'Chennai',
    area: '',
    pinCode: '',
    operator: 'Independent Theatre',
    basePrice: '180',
  });
  const [editingTheatreId, setEditingTheatreId] = useState('');
  const [theatreEditForm, setTheatreEditForm] = useState({
    name: '',
    city: '',
    district: '',
    pinCode: '',
    operator: '',
    basePrice: '180',
    verificationStatus: 'VERIFIED',
  });
  const [csvText, setCsvText] = useState('');
  const [csvStatus, setCsvStatus] = useState('');

  // Screen CRUD states
  const [screenTheatreId, setScreenTheatreId] = useState('');
  const [newScreen, setNewScreen] = useState({
    name: '',
    format: '4K Dolby Atmos',
    capacity: '220',
  });

  // Showtime CRUD states
  const [newShow, setNewShow] = useState({
    time: '',
    format: '4K Dolby Atmos',
    filling: 'Available',
  });
  const [editingShowId, setEditingShowId] = useState('');
  const [showEditForm, setShowEditForm] = useState({
    time: '',
    format: '',
    filling: 'Available',
  });

  const reloadAdminData = useCallback(async () => {
    try {
      const overview = await cinemaService.fetchAdminOverview();
      if (Array.isArray(overview.users)) {
        setAdminUsers(overview.users);
      }
      await Promise.all([refreshMovies(true), refreshTheatres(true), refreshShowtimes(true)]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch admin records.');
    }
  }, [refreshMovies, refreshTheatres, refreshShowtimes]);

  useEffect(() => {
    reloadAdminData();
  }, [reloadAdminData]);

  useEffect(() => {
    if (!screenTheatreId && dbTheatres.length > 0) {
      setScreenTheatreId(dbTheatres[0].id);
    }
  }, [dbTheatres, screenTheatreId]);

  const notify = (msg) => {
    setErrorMsg('');
    setStatusMsg(msg);
  };

  const notifyErr = (err, fallback) => {
    setStatusMsg('');
    setErrorMsg(err instanceof Error ? err.message : fallback);
  };

  // ---------------- MOVIE HANDLERS ----------------
  const handlePosterReplace = async (movieId, rawInput) => {
    try {
      await cinemaService.updateMoviePoster(movieId, rawInput);
      await refreshMovies(true);
      notify('Movie poster updated successfully.');
    } catch (err) {
      notifyErr(err, 'Unable to update poster.');
    }
  };

  const handlePosterRemove = async (movieId) => {
    try {
      await cinemaService.removeMoviePoster(movieId);
      await refreshMovies(true);
      notify('Movie poster removed; fallback card is now active.');
    } catch (err) {
      notifyErr(err, 'Unable to remove poster.');
    }
  };

  const handleFileToPoster = (movieId, file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        await handlePosterReplace(movieId, reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddMovie = async (e) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      await cinemaService.addMovieAdmin({
        title: newTitle.trim(),
        language: newLang,
        director: newDirector.trim() || 'Tamil Cinema Unit',
        releaseDate: newReleaseDate.trim() || '12 Dec 2026',
        posterImage: newPosterUrl.trim(),
        status: 'NOW_SHOWING',
      });
      await refreshMovies(true);
      setNewTitle('');
      setNewDirector('');
      setNewPosterUrl('');
      notify('Added new movie to DR Bookings catalog.');
    } catch (err) {
      notifyErr(err, 'Failed to add movie.');
    }
  };

  const startEditMovie = (m) => {
    setEditingMovieId(m.id);
    setMovieEditForm({
      title: m.title,
      language: m.language,
      duration: m.duration || '2h 20m',
      releaseDate: m.releaseDate,
      status: m.status,
      director: m.director,
    });
  };

  const saveEditMovie = async (movieId) => {
    try {
      await cinemaService.updateMovieAdmin(movieId, movieEditForm);
      await refreshMovies(true);
      setEditingMovieId('');
      notify('Updated movie details.');
    } catch (err) {
      notifyErr(err, 'Failed to update movie.');
    }
  };

  const toggleMovieStatus = async (m) => {
    const nextStatus = m.status === 'INACTIVE' ? 'NOW_SHOWING' : 'INACTIVE';
    try {
      await cinemaService.updateMovieAdmin(m.id, { status: nextStatus });
      await refreshMovies(true);
      notify(`${m.title} marked ${nextStatus}.`);
    } catch (err) {
      notifyErr(err, 'Failed to update movie status.');
    }
  };

  const handleDeleteMovie = async (m) => {
    try {
      await cinemaService.deleteMovieAdmin(m.id);
      await refreshMovies(true);
      notify(`Deleted movie "${m.title}".`);
    } catch (err) {
      notifyErr(err, 'Failed to delete movie.');
    }
  };

  // ---------------- THEATRE & SCREEN HANDLERS ----------------
  const handleAddTheatre = async (e) => {
    e.preventDefault();
    if (!newTheatre.name.trim() || !newTheatre.district.trim() || !newTheatre.pinCode.trim()) {
      setErrorMsg('Theatre name, district, and PIN code are required.');
      return;
    }
    try {
      await cinemaService.addTheatreAdmin({
        ...newTheatre,
        basePrice: Number(newTheatre.basePrice) || 180,
        verificationStatus: 'VERIFIED',
      });
      await refreshTheatres(true);
      setNewTheatre({
        name: '',
        city: 'Chennai',
        district: 'Chennai',
        area: '',
        pinCode: '',
        operator: 'Independent Theatre',
        basePrice: '180',
      });
      notify('Added theatre to DR Bookings registry.');
    } catch (err) {
      notifyErr(err, 'Failed to add theatre.');
    }
  };

  const startEditTheatre = (t) => {
    setEditingTheatreId(t.id);
    setTheatreEditForm({
      name: t.name,
      city: t.city,
      district: t.district || t.city,
      pinCode: t.pinCode,
      operator: t.operator || '',
      basePrice: String(t.basePrice || 180),
      verificationStatus: t.verificationStatus || 'VERIFIED',
    });
  };

  const saveEditTheatre = async (theatreId) => {
    try {
      await cinemaService.updateTheatreAdmin(theatreId, {
        ...theatreEditForm,
        basePrice: Number(theatreEditForm.basePrice) || 180,
      });
      await refreshTheatres(true);
      setEditingTheatreId('');
      notify('Updated theatre information.');
    } catch (err) {
      notifyErr(err, 'Failed to update theatre.');
    }
  };

  const toggleTheatreActive = async (t) => {
    try {
      await cinemaService.updateTheatreAdmin(t.id, { active: !t.active });
      await refreshTheatres(true);
      notify(`${t.name} ${t.active ? 'deactivated' : 'activated'}.`);
    } catch (err) {
      notifyErr(err, 'Failed to change theatre status.');
    }
  };

  const handleDeleteTheatre = async (t) => {
    try {
      await cinemaService.deleteTheatreAdmin(t.id);
      await refreshTheatres(true);
      notify(`Deleted theatre "${t.name}".`);
    } catch (err) {
      notifyErr(err, 'Failed to delete theatre.');
    }
  };

  const handleAddScreen = async (e) => {
    e.preventDefault();
    if (!screenTheatreId || !newScreen.name.trim()) return;
    try {
      await cinemaService.addScreenAdmin(screenTheatreId, {
        name: newScreen.name.trim(),
        format: newScreen.format.trim() || '4K Dolby Atmos',
        capacity: Number(newScreen.capacity) || 200,
      });
      await refreshTheatres(true);
      setNewScreen({ name: '', format: '4K Dolby Atmos', capacity: '220' });
      notify('Screen added to theatre.');
    } catch (err) {
      notifyErr(err, 'Failed to add screen.');
    }
  };

  const handleDeleteScreen = async (theatreId, screenId) => {
    try {
      await cinemaService.deleteScreenAdmin(theatreId, screenId);
      await refreshTheatres(true);
      notify('Removed screen from theatre.');
    } catch (err) {
      notifyErr(err, 'Failed to remove screen.');
    }
  };

  const handleCsvFileUpload = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCsvText(reader.result);
    };
    reader.readAsText(file);
  };

  const handleCsvImport = async () => {
    if (!csvText.trim()) {
      setCsvStatus('Paste CSV rows or upload a CSV file first.');
      return;
    }
    setCsvStatus('Importing verified theatre records...');
    try {
      const res = await cinemaService.importTheatresCsv(csvText);
      await refreshTheatres(true);
      setCsvStatus(
        `Import complete: ${res.inserted} theatres added, ${res.skipped} duplicate/invalid rows skipped.`
      );
    } catch (err) {
      setCsvStatus(err instanceof Error ? err.message : 'CSV import failed.');
    }
  };

  // ---------------- SHOWTIME HANDLERS ----------------
  const handleAddShow = async (e) => {
    e.preventDefault();
    if (!newShow.time.trim()) return;
    try {
      await cinemaService.addShowtimeAdmin(newShow);
      await refreshShowtimes(true);
      setNewShow({ time: '', format: '4K Dolby Atmos', filling: 'Available' });
      notify('Added new IST showtime slot.');
    } catch (err) {
      notifyErr(err, 'Failed to add showtime.');
    }
  };

  const startEditShow = (s) => {
    setEditingShowId(s.id);
    setShowEditForm({
      time: s.time,
      format: s.format,
      filling: s.filling || 'Available',
    });
  };

  const saveEditShow = async (showId) => {
    try {
      await cinemaService.updateShowtimeAdmin(showId, showEditForm);
      await refreshShowtimes(true);
      setEditingShowId('');
      notify('Updated showtime slot.');
    } catch (err) {
      notifyErr(err, 'Failed to update showtime.');
    }
  };

  const toggleShowActive = async (s) => {
    try {
      await cinemaService.updateShowtimeAdmin(s.id, { active: !s.active });
      await refreshShowtimes(true);
      notify(`Showtime ${s.time} ${s.active ? 'deactivated' : 'activated'}.`);
    } catch (err) {
      notifyErr(err, 'Failed to toggle showtime.');
    }
  };

  const handleDeleteShow = async (s) => {
    try {
      await cinemaService.deleteShowtimeAdmin(s.id);
      await refreshShowtimes(true);
      notify(`Deleted showtime ${s.time}.`);
    } catch (err) {
      notifyErr(err, 'Failed to delete showtime.');
    }
  };

  const meta = {
    movies: {
      title: 'Movies & Poster Management',
      subtitle:
        'Add, edit, activate/deactivate, or delete films and upload 2:3 theatrical posters.',
    },
    theatres: {
      title: 'Tamil Nadu Theatre Registry & CSV Import',
      subtitle:
        'Add, edit, deactivate, delete venues or import verified CSV lists toward the 800–1,000 target.',
    },
    screens: {
      title: 'Screen Management',
      subtitle: 'Add or remove auditorium screens, projection formats, and seating capacities.',
    },
    seats: {
      title: 'Seat Category Architecture',
      subtitle: '4-tier layout: Recliner, Premium, Executive, and Regular with 3D perspective.',
    },
    shows: {
      title: 'Showtime Management',
      subtitle: 'Add, edit, activate/deactivate, or delete IST (Asia/Kolkata) showtime slots.',
    },
    bookings: {
      title: 'Booking Management',
      subtitle: 'Confirmed DR Bookings reservations persisted in SQLite with seat lock protection.',
    },
    pricing: {
      title: 'Pricing Management',
      subtitle: 'Ticket tier pricing structure in Indian Rupees (₹).',
    },
    food: {
      title: 'Food & Beverage Management',
      subtitle: 'Theatre snacks, combos, and pricing menu.',
    },
    users: {
      title: 'User & Role Management',
      subtitle: 'Verified accounts registered in SQLite with server-enforced RBAC roles.',
    },
    reports: {
      title: 'Platform Reports',
      subtitle: 'Catalog metrics, district coverage, and occupancy summaries.',
    },
  }[section] || { title: 'Admin Management', subtitle: 'DR Bookings operations' };

  const verifiedCount = dbTheatres.filter((t) => t.verificationStatus === 'VERIFIED').length;
  const activeScreenTheatre =
    dbTheatres.find((t) => t.id === screenTheatreId) || dbTheatres[0] || null;

  return (
    <AdminLayout title={meta.title} subtitle={meta.subtitle}>
      <div className="space-y-6">
        {(statusMsg || errorMsg) && (
          <div
            role={errorMsg ? 'alert' : 'status'}
            className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
              errorMsg
                ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {errorMsg || statusMsg}
          </div>
        )}

        {section === 'movies' && (
          <>
            {/* Add Movie Form */}
            <form
              onSubmit={handleAddMovie}
              className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/80 dark:bg-[#141416]"
            >
              <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-white">
                Add New Movie &amp; Poster
              </h2>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Movie Title"
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                />
                <select
                  value={newLang}
                  onChange={(e) => setNewLang(e.target.value)}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                >
                  {['Tamil', 'Telugu', 'Malayalam', 'Hindi', 'Kannada', 'English'].map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newDirector}
                  onChange={(e) => setNewDirector(e.target.value)}
                  placeholder="Director"
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                />
                <input
                  type="text"
                  value={newReleaseDate}
                  onChange={(e) => setNewReleaseDate(e.target.value)}
                  placeholder="Release Date (e.g. 12 Dec 2026)"
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                />
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  value={newPosterUrl}
                  onChange={(e) => setNewPosterUrl(e.target.value)}
                  placeholder="Poster path or URL (e.g. /posters/my-film.jpg or https://...)"
                  className="flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                />
                <button
                  type="submit"
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#E50914] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B20710]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Movie</span>
                </button>
              </div>
            </form>

            {/* Movie List with Full CRUD */}
            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/80 dark:bg-[#141416]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-800 dark:bg-[#0D0D10] dark:text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Poster</th>
                      <th className="px-4 py-3 font-medium">Title &amp; Details</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Poster URL / Upload</th>
                      <th className="px-4 py-3 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 text-zinc-800 dark:divide-zinc-800/70 dark:text-zinc-200">
                    {movies.map((m) => {
                      const isEditing = editingMovieId === m.id;
                      return (
                        <tr key={m.id}>
                          <td className="px-4 py-3">
                            <div className="w-12 aspect-[2/3] overflow-hidden rounded border border-zinc-200 dark:border-zinc-800">
                              <MoviePoster movie={m} className="h-full w-full rounded" />
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {isEditing ? (
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                <input
                                  type="text"
                                  value={movieEditForm.title}
                                  onChange={(e) =>
                                    setMovieEditForm((f) => ({ ...f, title: e.target.value }))
                                  }
                                  className="rounded border border-zinc-300 bg-zinc-50 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-[#09090B]"
                                />
                                <input
                                  type="text"
                                  value={movieEditForm.director}
                                  onChange={(e) =>
                                    setMovieEditForm((f) => ({ ...f, director: e.target.value }))
                                  }
                                  className="rounded border border-zinc-300 bg-zinc-50 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-[#09090B]"
                                />
                                <input
                                  type="text"
                                  value={movieEditForm.language}
                                  onChange={(e) =>
                                    setMovieEditForm((f) => ({ ...f, language: e.target.value }))
                                  }
                                  className="rounded border border-zinc-300 bg-zinc-50 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-[#09090B]"
                                />
                                <input
                                  type="text"
                                  value={movieEditForm.releaseDate}
                                  onChange={(e) =>
                                    setMovieEditForm((f) => ({ ...f, releaseDate: e.target.value }))
                                  }
                                  className="rounded border border-zinc-300 bg-zinc-50 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-[#09090B]"
                                />
                              </div>
                            ) : (
                              <>
                                <Link
                                  to={`/movies/${m.id}`}
                                  className="font-semibold text-zinc-950 hover:text-[#E50914] dark:text-white"
                                >
                                  {m.title}
                                </Link>
                                <div className="mt-0.5 text-[11px] text-zinc-500">
                                  {m.language} · {m.duration} · {m.releaseDate} · Dir. {m.director}
                                </div>
                              </>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                                m.status === 'INACTIVE'
                                  ? 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-400'
                                  : m.status === 'UPCOMING'
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {m.status}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
                              <input
                                type="text"
                                value={posterEdits[m.id] ?? m.posterImage ?? ''}
                                onChange={(e) =>
                                  setPosterEdits((prev) => ({ ...prev, [m.id]: e.target.value }))
                                }
                                placeholder="/posters/..."
                                className="w-36 rounded border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                              />
                              <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
                                <ImagePlus className="h-3 w-3 text-[#E50914]" />
                                <span>Upload</span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                  className="sr-only"
                                  onChange={(e) => handleFileToPoster(m.id, e.target.files?.[0])}
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  handlePosterReplace(m.id, posterEdits[m.id] ?? m.posterImage ?? '')
                                }
                                className="cursor-pointer rounded bg-zinc-900 px-2 py-1 text-[10px] font-semibold text-white dark:bg-zinc-700"
                              >
                                Poster
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePosterRemove(m.id)}
                                title="Clear poster"
                                className="cursor-pointer rounded border border-zinc-200 px-1.5 py-1 text-[10px] text-zinc-500 hover:text-red-500 dark:border-zinc-700"
                              >
                                Clear
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isEditing ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => saveEditMovie(m.id)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white"
                                  >
                                    <Check className="h-3 w-3" />
                                    <span>Save</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingMovieId('')}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-300 px-2 py-1 text-[11px] dark:border-zinc-700"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEditMovie(m)}
                                    title="Edit movie"
                                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-200 px-2 py-1 text-[11px] hover:border-[#E50914] dark:border-zinc-700"
                                  >
                                    <Edit3 className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleMovieStatus(m)}
                                    title={m.status === 'INACTIVE' ? 'Activate movie' : 'Deactivate movie'}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-200 px-2 py-1 text-[11px] hover:border-amber-500 dark:border-zinc-700"
                                  >
                                    <Power className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteMovie(m)}
                                    title="Delete movie"
                                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-200 px-2 py-1 text-[11px] text-zinc-600 hover:border-red-500 hover:text-red-600 dark:border-zinc-700 dark:text-zinc-300"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {section === 'theatres' && (
          <div className="space-y-6">
            {/* Add Single Theatre Form */}
            <form
              onSubmit={handleAddTheatre}
              className="space-y-3 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/80 dark:bg-[#141416]"
            >
              <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-white">
                Add New Theatre Venue
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <input
                  type="text"
                  value={newTheatre.name}
                  onChange={(e) => setNewTheatre((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Theatre Name"
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                />
                <input
                  type="text"
                  value={newTheatre.city}
                  onChange={(e) => setNewTheatre((p) => ({ ...p, city: e.target.value }))}
                  placeholder="City"
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                />
                <input
                  type="text"
                  value={newTheatre.district}
                  onChange={(e) => setNewTheatre((p) => ({ ...p, district: e.target.value }))}
                  placeholder="Tamil Nadu District"
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                />
                <input
                  type="text"
                  value={newTheatre.pinCode}
                  onChange={(e) => setNewTheatre((p) => ({ ...p, pinCode: e.target.value }))}
                  placeholder="PIN Code (e.g. 600014)"
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                />
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  value={newTheatre.area}
                  onChange={(e) => setNewTheatre((p) => ({ ...p, area: e.target.value }))}
                  placeholder="Street Address / Area"
                  className="flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                />
                <input
                  type="text"
                  value={newTheatre.operator}
                  onChange={(e) => setNewTheatre((p) => ({ ...p, operator: e.target.value }))}
                  placeholder="Operator (e.g. PVR INOX)"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white sm:w-44"
                />
                <input
                  type="number"
                  value={newTheatre.basePrice}
                  onChange={(e) => setNewTheatre((p) => ({ ...p, basePrice: e.target.value }))}
                  placeholder="Base ₹"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white sm:w-28"
                />
                <button
                  type="submit"
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#E50914] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B20710]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Theatre</span>
                </button>
              </div>
            </form>

            {/* Bulk Verified CSV Importer */}
            <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/80 dark:bg-[#141416]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-white">
                    Bulk CSV Theatre Importer (Target: 800–1,000 Verified TN Theatres)
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    Current database: <strong>{dbTheatres.length}</strong> theatres ({verifiedCount}{' '}
                    VERIFIED). Duplicate (name, pin_code) pairs are automatically skipped.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCsvText(SAMPLE_CSV_TEMPLATE)}
                  className="cursor-pointer rounded border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-zinc-400 dark:border-zinc-700 dark:text-zinc-300"
                >
                  Load Sample Row
                </button>
              </div>

              <textarea
                rows={4}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder="Paste CSV with headers: name,city,district,state,area,pin_code,lat,lng,operator,screens_count,verification_status,google_maps_url"
                className="mt-4 w-full rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-[11px] text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-zinc-200"
              />

              <div className="mt-3 flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-medium text-zinc-800 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
                  <Upload className="h-3.5 w-3.5 text-[#E50914]" />
                  <span>Upload .csv File</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={(e) => handleCsvFileUpload(e.target.files?.[0])}
                  />
                </label>

                <button
                  type="button"
                  onClick={handleCsvImport}
                  className="cursor-pointer rounded-md bg-[#E50914] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B20710]"
                >
                  Import CSV to SQLite
                </button>

                {csvStatus && (
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {csvStatus}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {section === 'screens' && (
          <div className="space-y-6">
            <form
              onSubmit={handleAddScreen}
              className="space-y-3 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/80 dark:bg-[#141416]"
            >
              <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-white">
                Add Auditorium Screen to Theatre
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <select
                  value={screenTheatreId}
                  onChange={(e) => setScreenTheatreId(e.target.value)}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                >
                  {dbTheatres.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.city})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newScreen.name}
                  onChange={(e) => setNewScreen((s) => ({ ...s, name: e.target.value }))}
                  placeholder="Screen Name (e.g. Audi 3 · Atmos)"
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                />
                <input
                  type="text"
                  value={newScreen.format}
                  onChange={(e) => setNewScreen((s) => ({ ...s, format: e.target.value }))}
                  placeholder="Format (e.g. IMAX / 4K Laser)"
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="40"
                    value={newScreen.capacity}
                    onChange={(e) => setNewScreen((s) => ({ ...s, capacity: e.target.value }))}
                    placeholder="Seats"
                    className="w-24 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                  />
                  <button
                    type="submit"
                    className="flex-1 cursor-pointer rounded-md bg-[#E50914] px-3 py-2 text-xs font-semibold text-white hover:bg-[#B20710]"
                  >
                    Add Screen
                  </button>
                </div>
              </div>
            </form>

            {activeScreenTheatre && (
              <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/80 dark:bg-[#141416]">
                <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-white">
                  Configured Screens · {activeScreenTheatre.name} ({activeScreenTheatre.screens?.length || 0})
                </h3>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {(activeScreenTheatre.screens || []).map((sc) => (
                    <div
                      key={sc.id}
                      className="flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 text-xs dark:border-zinc-800 dark:bg-[#09090B]"
                    >
                      <div>
                        <div className="font-semibold text-zinc-900 dark:text-white">{sc.name}</div>
                        <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          {sc.format} · {sc.capacity} seats
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteScreen(activeScreenTheatre.id, sc.id)}
                        className="cursor-pointer rounded border border-zinc-200 p-1.5 text-zinc-500 hover:border-red-500 hover:text-red-500 dark:border-zinc-700"
                        title="Remove screen"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {(section === 'theatres' || section === 'screens' || section === 'pricing') && (
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/80 dark:bg-[#141416]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-800 dark:bg-[#0D0D10] dark:text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Theatre</th>
                    <th className="px-4 py-3 font-medium">District / PIN</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Reg / Exec / Prem / Recl</th>
                    {section === 'theatres' && <th className="px-4 py-3 font-medium">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-zinc-800 dark:divide-zinc-800/70 dark:text-zinc-200">
                  {dbTheatres.map((t) => {
                    const p = getSeatPricing(t.basePrice);
                    const isEditing = editingTheatreId === t.id;
                    return (
                      <tr key={t.id}>
                        <td className="px-4 py-3 font-medium text-zinc-950 dark:text-white">
                          {isEditing ? (
                            <input
                              type="text"
                              value={theatreEditForm.name}
                              onChange={(e) =>
                                setTheatreEditForm((f) => ({ ...f, name: e.target.value }))
                              }
                              className="w-full rounded border border-zinc-300 bg-zinc-50 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-[#09090B]"
                            />
                          ) : (
                            <Link to={`/theatres/${t.id}`} className="hover:text-[#E50914]">
                              {t.name}
                            </Link>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {isEditing ? (
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                value={theatreEditForm.district}
                                onChange={(e) =>
                                  setTheatreEditForm((f) => ({ ...f, district: e.target.value }))
                                }
                                className="w-24 rounded border border-zinc-300 bg-zinc-50 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-[#09090B]"
                              />
                              <input
                                type="text"
                                value={theatreEditForm.pinCode}
                                onChange={(e) =>
                                  setTheatreEditForm((f) => ({ ...f, pinCode: e.target.value }))
                                }
                                className="w-20 rounded border border-zinc-300 bg-zinc-50 px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-[#09090B]"
                              />
                            </div>
                          ) : (
                            <>
                              {t.district} · <span className="font-mono">{t.pinCode}</span>
                            </>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                                t.active !== false
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                              }`}
                            >
                              {t.active !== false ? 'ACTIVE' : 'INACTIVE'}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                                t.verificationStatus === 'VERIFIED'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {t.verificationStatus}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                          {isEditing ? (
                            <input
                              type="number"
                              value={theatreEditForm.basePrice}
                              onChange={(e) =>
                                setTheatreEditForm((f) => ({ ...f, basePrice: e.target.value }))
                              }
                              className="w-20 rounded border border-zinc-300 bg-zinc-50 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-[#09090B]"
                            />
                          ) : (
                            <>
                              {formatINR(p.regular)} / {formatINR(p.executive)} / {formatINR(p.premium)} /{' '}
                              {formatINR(p.recliner)}
                            </>
                          )}
                        </td>
                        {section === 'theatres' && (
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              {isEditing ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => saveEditTheatre(t.id)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white"
                                  >
                                    <Check className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingTheatreId('')}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-300 px-2 py-1 text-[11px] dark:border-zinc-700"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEditTheatre(t)}
                                    title="Edit theatre"
                                    className="cursor-pointer rounded border border-zinc-200 p-1 hover:border-[#E50914] dark:border-zinc-700"
                                  >
                                    <Edit3 className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleTheatreActive(t)}
                                    title={t.active !== false ? 'Deactivate' : 'Activate'}
                                    className="cursor-pointer rounded border border-zinc-200 p-1 hover:border-amber-500 dark:border-zinc-700"
                                  >
                                    <Power className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTheatre(t)}
                                    title="Delete theatre"
                                    className="cursor-pointer rounded border border-zinc-200 p-1 text-zinc-500 hover:border-red-500 hover:text-red-500 dark:border-zinc-700"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {section === 'seats' && (
          <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800/80 dark:bg-[#141416]">
            <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-white">
              4-Tier Auditorium Row Configuration &amp; Atomic Seat Locking
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Rows A–C (Regular · 36 seats), Rows D–E (Executive · 24 seats), Rows F–G (Premium · 24
              seats), Row H (Recliner · 8 seats). Backed by SQLite seat_locks and booking_seats
              constraints preventing concurrent double-booking.
            </p>
            <Link
              to="/shows/om-operation-mole__pvr-sathyam-royapettah__2026-12-02__sh-1915/seats"
              className="inline-block rounded-md bg-[#E50914] px-4 py-2 text-xs font-semibold text-white"
            >
              Inspect Live Seat Map &amp; 3D View
            </Link>
          </div>
        )}

        {section === 'shows' && (
          <div className="space-y-6">
            <form
              onSubmit={handleAddShow}
              className="space-y-3 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/80 dark:bg-[#141416]"
            >
              <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-white">
                Add IST Showtime Slot (Asia/Kolkata)
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <input
                  type="text"
                  value={newShow.time}
                  onChange={(e) => setNewShow((s) => ({ ...s, time: e.target.value }))}
                  placeholder="Time (e.g. 11:00 PM)"
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                />
                <input
                  type="text"
                  value={newShow.format}
                  onChange={(e) => setNewShow((s) => ({ ...s, format: e.target.value }))}
                  placeholder="Format (e.g. 4K Dolby Atmos)"
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                />
                <select
                  value={newShow.filling}
                  onChange={(e) => setNewShow((s) => ({ ...s, filling: e.target.value }))}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-white"
                >
                  <option value="Available">Available</option>
                  <option value="Filling Fast">Filling Fast</option>
                  <option value="Almost Full">Almost Full</option>
                </select>
                <button
                  type="submit"
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#E50914] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B20710]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Showtime</span>
                </button>
              </div>
            </form>

            <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800/80 dark:bg-[#141416]">
              <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-white">
                Configured IST Showtime Slots ({showtimes.length})
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {showtimes.map((s) => {
                  const isEditing = editingShowId === s.id;
                  return (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 text-xs dark:border-zinc-800 dark:bg-[#09090B]"
                    >
                      {isEditing ? (
                        <div className="flex flex-1 flex-wrap gap-1.5">
                          <input
                            type="text"
                            value={showEditForm.time}
                            onChange={(e) =>
                              setShowEditForm((f) => ({ ...f, time: e.target.value }))
                            }
                            className="w-24 rounded border border-zinc-300 bg-white px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-[#141416]"
                          />
                          <input
                            type="text"
                            value={showEditForm.format}
                            onChange={(e) =>
                              setShowEditForm((f) => ({ ...f, format: e.target.value }))
                            }
                            className="w-32 rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-[#141416]"
                          />
                          <button
                            type="button"
                            onClick={() => saveEditShow(s.id)}
                            className="cursor-pointer rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingShowId('')}
                            className="cursor-pointer rounded border border-zinc-300 px-2 py-1 text-[11px] dark:border-zinc-700"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <div>
                            <div className="font-mono font-semibold text-zinc-900 dark:text-white">
                              {s.time} IST
                            </div>
                            <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                              {s.format} · {s.filling} · {s.active === false ? 'INACTIVE' : 'ACTIVE'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEditShow(s)}
                              title="Edit showtime"
                              className="cursor-pointer rounded border border-zinc-200 p-1.5 hover:border-[#E50914] dark:border-zinc-700"
                            >
                              <Edit3 className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleShowActive(s)}
                              title={s.active === false ? 'Activate' : 'Deactivate'}
                              className="cursor-pointer rounded border border-zinc-200 p-1.5 hover:border-amber-500 dark:border-zinc-700"
                            >
                              <Power className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteShow(s)}
                              title="Delete showtime"
                              className="cursor-pointer rounded border border-zinc-200 p-1.5 text-zinc-500 hover:border-red-500 hover:text-red-500 dark:border-zinc-700"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {section === 'bookings' && (
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/80 dark:bg-[#141416]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-800 dark:bg-[#0D0D10] dark:text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Reference</th>
                    <th className="px-4 py-3 font-medium">Customer</th>
                    <th className="px-4 py-3 font-medium">Movie</th>
                    <th className="px-4 py-3 font-medium">Theatre</th>
                    <th className="px-4 py-3 font-medium">Seats</th>
                    <th className="px-4 py-3 font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-zinc-800 dark:divide-zinc-800/70 dark:text-zinc-200">
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td className="px-4 py-3 font-mono text-zinc-950 dark:text-white">
                        <Link to={`/ticket/${b.id}`} className="hover:text-[#E50914]">
                          {b.id}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300">
                        {b.customerName || b.customerEmail || 'Verified Patron'}
                      </td>
                      <td className="px-4 py-3">{b.movieTitle}</td>
                      <td className="px-4 py-3">{b.theatreName}</td>
                      <td className="px-4 py-3 font-mono">{b.seats.join(', ')}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        {formatINR(b.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {section === 'food' && (
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/80 dark:bg-[#141416]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-800 dark:bg-[#0D0D10] dark:text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Item</th>
                    <th className="px-4 py-3 font-medium">Category</th>
                    <th className="px-4 py-3 font-medium">Calories</th>
                    <th className="px-4 py-3 font-medium">Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-zinc-800 dark:divide-zinc-800/70 dark:text-zinc-200">
                  {FOOD_MENU.map((f) => (
                    <tr key={f.id}>
                      <td className="px-4 py-3 font-medium text-zinc-950 dark:text-white">
                        {f.name}
                      </td>
                      <td className="px-4 py-3">{f.category}</td>
                      <td className="px-4 py-3 text-zinc-500 dark:text-zinc-400">{f.calories}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">{formatINR(f.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {section === 'users' && (
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/80 dark:bg-[#141416]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-800 dark:bg-[#0D0D10] dark:text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Email</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium">City / Scope</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-zinc-800 dark:divide-zinc-800/70 dark:text-zinc-200">
                  {adminUsers.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-medium text-zinc-950 dark:text-white">
                        {u.name}
                      </td>
                      <td className="px-4 py-3 font-mono">{u.email}</td>
                      <td className="px-4 py-3 font-semibold text-[#E50914]">{u.role}</td>
                      <td className="px-4 py-3">{u.assignedTheatre || u.preferredCity || 'India'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {section === 'reports' && (
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800/80 dark:bg-[#141416] sm:grid-cols-3">
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-[#09090B]">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Poster Coverage</div>
              <div className="mt-2 font-display text-2xl font-bold tabular-nums text-zinc-900 dark:text-white">
                {movies.filter((m) => Boolean(m.posterImage)).length} / {movies.length}
              </div>
              <div className="mt-1 text-xs text-zinc-500">Unique 2:3 movie posters</div>
            </div>
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-[#09090B]">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Verified TN Theatres</div>
              <div className="mt-2 font-display text-2xl font-bold tabular-nums text-zinc-900 dark:text-white">
                {verifiedCount} / {dbTheatres.length}
              </div>
              <div className="mt-1 text-xs text-zinc-500">Target: 800–1,000 via CSV</div>
            </div>
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-[#09090B]">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Confirmed Bookings</div>
              <div className="mt-2 font-display text-2xl font-bold tabular-nums text-zinc-900 dark:text-white">
                {bookings.length}
              </div>
              <div className="mt-1 text-xs text-zinc-500">Atomic seat lock enabled</div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
