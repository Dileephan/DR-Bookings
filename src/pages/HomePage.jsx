import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Armchair,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  MapPin,
  QrCode,
  Search,
  Sparkles,
  Star,
  Ticket,
} from 'lucide-react';
import { LANGUAGES } from '../data/cinemaData';
import { useApp } from '../context/AppContext';
import { useDocumentTitle } from '../hooks/useCinemaHooks';
import MovieCard from '../components/MovieCard';

export default function HomePage() {
  useDocumentTitle('Home');
  const { selectedCity, selectedDistrict, setCityModalOpen, setSearchQuery, movies, theatres } =
    useApp();
  const [heroIndex, setHeroIndex] = useState(0);
  const [localSearch, setLocalSearch] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState('Tamil');
  const navigate = useNavigate();

  const featuredMovies = movies.filter((m) => m.featured);
  const activeFeatured = featuredMovies.length > 0 ? featuredMovies : movies.slice(0, 3);
  const heroMovie = activeFeatured[heroIndex % activeFeatured.length] || movies[0];

  const nowShowing = movies.filter((m) => m.status === 'NOW_SHOWING').slice(0, 8);
  const upcomingMovies = movies.filter((m) => m.status === 'UPCOMING').slice(0, 4);
  const trendingTamil = movies.filter((m) => m.language === 'Tamil' && m.trending).slice(0, 4);
  const languageMovies = movies
    .filter(
      (m) =>
        m.language === selectedLanguage ||
        (m.languagesAvailable && m.languagesAvailable.includes(selectedLanguage))
    )
    .slice(0, 4);

  const cityTheatres = theatres.filter(
    (t) =>
      t.city.toLowerCase() === selectedCity.toLowerCase() ||
      (t.district && t.district.toLowerCase() === selectedDistrict.toLowerCase())
  );
  const popularTheatres = (
    cityTheatres.length >= 2
      ? cityTheatres
      : [...cityTheatres, ...theatres.filter((t) => t.popular && t.city !== selectedCity)]
  ).slice(0, 4);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setSearchQuery(localSearch);
    navigate(`/movies?q=${encodeURIComponent(localSearch.trim())}`);
  };

  const nextSlide = () => setHeroIndex((prev) => (prev + 1) % activeFeatured.length);
  const prevSlide = () =>
    setHeroIndex((prev) => (prev - 1 + activeFeatured.length) % activeFeatured.length);

  return (
    <div className="bg-zinc-50 dark:bg-[#09090B]">
      {/* Featured Cinema Hero Banner (Always dark atmospheric backdrop for cinema contrast) */}
      <section className="relative overflow-hidden border-b border-zinc-200 dark:border-zinc-800/80">
        <div className="relative min-h-[480px] w-full bg-[#09090B] sm:min-h-[540px] lg:min-h-[580px]">
          <img
            src={heroMovie.bannerImage || heroMovie.posterImage}
            alt={`${heroMovie.title} featured backdrop`}
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#09090B] via-[#09090B]/85 to-[#09090B]/30" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-transparent to-[#09090B]/40" />

          <div className="relative z-10 mx-auto flex min-h-[480px] max-w-7xl flex-col justify-end px-4 pb-12 pt-16 sm:min-h-[540px] sm:px-6 lg:min-h-[580px] lg:px-8">
            <div className="max-w-2xl">
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-zinc-300">
                <span className="font-semibold text-[#E50914]">Featured Premiere · Dec 2026</span>
                <span aria-hidden="true">·</span>
                <span>{heroMovie.language}</span>
                <span aria-hidden="true">·</span>
                <span>{heroMovie.genres.join(' / ')}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{heroMovie.duration}</span>
              </div>

              <h1 className="text-balance font-display text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
                {heroMovie.title}
              </h1>

              <p className="mt-4 max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">
                {heroMovie.synopsis}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
                <span>Directed by {heroMovie.director}</span>
                <span aria-hidden="true">·</span>
                <span>Music by {heroMovie.music}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-zinc-200">
                  <Star className="h-3.5 w-3.5 fill-[#E50914] text-[#E50914]" />
                  {heroMovie.rating}/10 ({heroMovie.votes})
                </span>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to={`/movies/${heroMovie.id}/shows`}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-[#E50914] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#B20710]"
                >
                  <Ticket className="h-4 w-4" aria-hidden="true" />
                  <span>Book Tickets in {selectedCity}</span>
                </Link>
                <Link
                  to={`/movies/${heroMovie.id}`}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-md border border-zinc-700 bg-zinc-900/80 px-5 py-3 text-sm font-medium text-white transition-colors hover:border-zinc-500"
                >
                  <span>Movie Details</span>
                </Link>
              </div>
            </div>

            {/* Banner Switcher Controls */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5">
              <div className="flex flex-wrap items-center gap-2">
                {activeFeatured.map((m, idx) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setHeroIndex(idx)}
                    className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      idx === heroIndex
                        ? 'bg-white text-zinc-950'
                        : 'bg-zinc-900/80 text-zinc-300 hover:text-white'
                    }`}
                  >
                    {m.title}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={prevSlide}
                  aria-label="Previous featured movie"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={nextSlide}
                  aria-label="Next featured movie"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Search & Location Discovery Strip */}
      <section className="border-b border-zinc-200 bg-white dark:border-zinc-800/80 dark:bg-[#0D0D10]">
        <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-col gap-3 md:flex-row md:items-center"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Search Dec 2026 Tamil, Telugu, Malayalam, Hindi movies, actors, or directors..."
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 py-3 pl-10 pr-4 text-sm text-zinc-900 placeholder-zinc-400 focus:border-[#E50914] focus:outline-none dark:border-zinc-800 dark:bg-[#09090B] dark:text-white dark:placeholder-zinc-500"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setCityModalOpen(true)}
                className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-zinc-200 bg-zinc-100 px-4 py-3 text-sm font-medium text-zinc-800 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:text-white md:flex-none"
              >
                <MapPin className="h-4 w-4 text-[#E50914]" />
                <span>Location: {selectedCity}</span>
              </button>

              <button
                type="submit"
                className="inline-flex cursor-pointer items-center justify-center whitespace-nowrap rounded-lg bg-[#E50914] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#B20710]"
              >
                Search Movies
              </button>
            </div>
          </form>

          <p className="mt-2.5 text-xs text-zinc-500">
            December 2, 2026 Theatrical Slate · Currency: INR (₹) · Showtimes in IST (Asia/Kolkata) · 38 Tamil Nadu Districts Ready
          </p>
        </div>
      </section>

      {/* Now Showing Section */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-7 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-[#E50914]">
              In Theatres · {selectedCity}
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
              Now Showing
            </h2>
          </div>
          <Link
            to="/movies"
            className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
          >
            <span>Explore all {movies.length} movies</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {nowShowing.map((movie) => (
            <MovieCard key={movie.id} movie={movie} />
          ))}
        </div>
      </section>

      {/* Trending Tamil Movies */}
      <section className="border-y border-zinc-200 bg-zinc-100/80 dark:border-zinc-800/80 dark:bg-[#0C0C0F]">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="mb-7 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium text-[#E50914]">Tamil Cinema Spotlight</p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
                Trending Tamil Movies
              </h2>
            </div>
            <Link
              to="/movies?lang=Tamil"
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
            >
              <span>All Tamil releases</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {trendingTamil.map((movie) => (
              <MovieCard key={movie.id} movie={movie} />
            ))}
          </div>
        </div>
      </section>

      {/* Movies by Language */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-7 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium text-[#E50914]">Pan-Indian Selection</p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
              Movies by Language
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-[#141416]">
            {LANGUAGES.filter((l) => l !== 'All').map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setSelectedLanguage(lang)}
                className={`cursor-pointer whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
                  selectedLanguage === lang
                    ? 'bg-[#E50914] text-white'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {languageMovies.map((movie) => (
            <MovieCard key={movie.id} movie={movie} />
          ))}
        </div>
      </section>

      {/* Upcoming Movies */}
      <section className="border-t border-zinc-200 bg-zinc-100/80 dark:border-zinc-800/80 dark:bg-[#0C0C0F]">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="mb-7 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium text-[#E50914]">Coming Soon · Dec 2026</p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
                Upcoming Releases
              </h2>
            </div>
            <Link
              to="/movies?status=UPCOMING"
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
            >
              <span>View upcoming slate</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {upcomingMovies.map((movie) => (
              <MovieCard key={movie.id} movie={movie} />
            ))}
          </div>
        </div>
      </section>

      {/* Popular Theatres */}
      <section className="mx-auto max-w-7xl border-t border-zinc-200 px-4 py-12 dark:border-zinc-800/80 sm:px-6 lg:px-8">
        <div className="mb-7 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-[#E50914]">
              Tamil Nadu &amp; Indian Cinema Network
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
              Popular Theatres
            </h2>
          </div>
          <Link
            to="/theatres"
            className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
          >
            <span>Explore Theatres &amp; Interactive Map</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {popularTheatres.map((theatre) => (
            <Link
              key={theatre.id}
              to={`/theatres/${theatre.id}`}
              className="group flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-6 shadow-sm transition-colors hover:border-zinc-300 dark:border-zinc-800/80 dark:bg-[#141416] dark:shadow-none dark:hover:border-zinc-700"
            >
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-[#E50914]">
                      {theatre.district || theatre.city} · {theatre.screensCount} Screens ·{' '}
                      {theatre.verificationStatus}
                    </div>
                    <h3 className="mt-1 font-display text-xl font-semibold text-zinc-900 transition-colors group-hover:text-[#E50914] dark:text-white">
                      {theatre.name}
                    </h3>
                    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                      {theatre.area} · PIN {theatre.pinCode}
                    </p>
                  </div>
                  <span className="font-mono text-sm tabular-nums text-zinc-800 dark:text-zinc-200">
                    ★ {theatre.rating}
                  </span>
                </div>

                <p className="mt-4 text-xs text-zinc-500 dark:text-zinc-400">
                  {theatre.amenities.join(' · ')}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-zinc-100 pt-4 text-xs dark:border-zinc-800/80">
                <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                  Tickets from ₹{theatre.basePrice}
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-zinc-900 group-hover:text-[#E50914] dark:text-white">
                  View Showtimes <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Why Choose DR Bookings */}
      <section className="border-t border-zinc-200 bg-zinc-100/80 dark:border-zinc-800/80 dark:bg-[#0C0C0F]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#E50914]">Platform Architecture</p>
            <h2 className="mt-1 text-balance font-display text-2xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
              Why Choose DR Bookings
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Built for Tamil Nadu and pan-Indian audiences with transparent INR pricing, atomic seat
              locking, Google Maps theatre discovery across 38 districts, and instant QR entry passes.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800/80 dark:bg-[#141416]">
              <Armchair className="h-5 w-5 text-[#E50914]" aria-hidden="true" />
              <h3 className="mt-4 font-display text-base font-semibold text-zinc-900 dark:text-white">
                01. Atomic Seat Locking
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Choose across Regular, Executive, Premium, and Recliner rows with server-backed
                temporary seat locks preventing double bookings.
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800/80 dark:bg-[#141416]">
              <Compass className="h-5 w-5 text-[#E50914]" aria-hidden="true" />
              <h3 className="mt-4 font-display text-base font-semibold text-zinc-900 dark:text-white">
                02. 38-District Maps
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Detect your GPS coordinates, search by 6-digit PIN code, and discover real cinema
                venues on interactive Google Maps.
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800/80 dark:bg-[#141416]">
              <Clock className="h-5 w-5 text-[#E50914]" aria-hidden="true" />
              <h3 className="mt-4 font-display text-base font-semibold text-zinc-900 dark:text-white">
                03. Transparent Pricing
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Compare IST showtimes, 2D/3D/IMAX formats, and verified venue amenities with clear
                demo schedule badges.
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800/80 dark:bg-[#141416]">
              <QrCode className="h-5 w-5 text-[#E50914]" aria-hidden="true" />
              <h3 className="mt-4 font-display text-base font-semibold text-zinc-900 dark:text-white">
                04. Instant QR Entry
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Receive unique booking references and scannable QR tickets paired with theatre
                snack pre-ordering.
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800/80 dark:bg-[#141416]">
            <div className="flex items-start gap-3">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[#E50914]" />
              <div>
                <h3 className="font-display text-base font-semibold text-zinc-900 dark:text-white">
                  Theatre Operators &amp; Registry Admins
                </h3>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  Manage movie posters, bulk-import verified Tamil Nadu theatres via CSV, and control
                  show schedules and INR tiers.
                </p>
              </div>
            </div>
            <Link
              to="/admin"
              className="whitespace-nowrap rounded-md border border-zinc-200 bg-zinc-100 px-5 py-2.5 text-sm font-medium text-zinc-900 transition-colors hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white dark:hover:border-zinc-500"
            >
              Open Admin Console
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
