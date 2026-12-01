import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, MapPin, Monitor, Navigation, ShieldCheck, Ticket } from 'lucide-react';
import { SHOW_DATES, SHOW_TIMES } from '../data/cinemaData';
import { cinemaService } from '../services/api';
import { useApp } from '../context/AppContext';
import { useDocumentTitle } from '../hooks/useCinemaHooks';
import MoviePoster from '../components/MoviePoster';
import TheatreMap from '../components/TheatreMap';

export default function TheatreDetailsPage() {
  const { id } = useParams();
  const { movies, theatres } = useApp();
  const theatre = cinemaService.getTheatreById(id, theatres);

  useDocumentTitle(theatre ? theatre.name : 'Theatre Details');

  if (!theatre) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-white">
          Theatre not found
        </h1>
        <Link
          to="/theatres"
          className="mt-6 inline-flex items-center gap-2 rounded-md bg-[#E50914] px-5 py-2.5 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Theatres
        </Link>
      </div>
    );
  }

  const playingMovies = movies.filter((m) => m.status === 'NOW_SHOWING').slice(0, 6);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        to="/theatres"
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>All Theatres &amp; Districts</span>
      </Link>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
        <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 lg:col-span-5">
          <img
            src={theatre.image}
            alt={`${theatre.name} auditorium interior`}
            referrerPolicy="no-referrer"
            className="h-full min-h-[240px] w-full object-cover"
          />
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800/80 dark:bg-[#141416] sm:p-8 lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#E50914]">
                <MapPin className="h-3.5 w-3.5" />
                {theatre.district || theatre.city}, {theatre.state}
              </span>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="h-3 w-3" /> {theatre.verificationStatus}
                </span>
                <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                  ★ {theatre.rating}/5
                </span>
              </div>
            </div>

            <h1 className="mt-2 font-display text-2xl font-bold text-zinc-900 dark:text-white sm:text-3xl">
              {theatre.name}
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              {theatre.area} · PIN {theatre.pinCode} · Operator: {theatre.operator}
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {theatre.screens.map((screen) => (
                <div
                  key={screen.id}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-[#09090B]"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-white">
                    <Monitor className="h-3.5 w-3.5 text-[#E50914]" />
                    <span>{screen.name}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-400">{screen.format}</p>
                  <p className="mt-2 font-mono text-[11px] tabular-nums text-zinc-500">
                    {screen.capacity} Seats
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-zinc-200 pt-5 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
            <span>{theatre.amenities.join(' · ')}</span>
            <div className="flex items-center gap-4">
              <a
                href={theatre.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#E50914] hover:underline"
              >
                <Navigation className="h-3.5 w-3.5" />
                <span>Google Maps Directions</span>
                <ExternalLink className="h-3 w-3" />
              </a>
              <span className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-white">
                Base Price ₹{theatre.basePrice}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Venue Pin on Google Maps */}
      <div className="mt-8">
        <TheatreMap
          theatres={[theatre]}
          selectedDistrict={theatre.district || theatre.city}
        />
      </div>

      {/* Movies & Showtimes at this Theatre */}
      <div className="mt-12">
        <h2 className="font-display text-2xl font-bold text-zinc-900 dark:text-white">
          Showtimes (IST · Asia/Kolkata)
        </h2>
        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
          Demonstration Show Schedule · Select any showtime to view interactive seat availability and
          temporarily lock seats.
        </p>

        <div className="mt-6 space-y-4">
          {playingMovies.map((movie, idx) => (
            <div
              key={movie.id}
              className="flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/80 dark:bg-[#141416] md:flex-row md:items-center md:justify-between"
            >
              <div className="flex items-center gap-4">
                <Link to={`/movies/${movie.id}`} className="w-12 shrink-0 aspect-[2/3] overflow-hidden rounded-md">
                  <MoviePoster movie={movie} className="h-full w-full rounded-md" />
                </Link>
                <div>
                  <Link
                    to={`/movies/${movie.id}`}
                    className="font-display text-lg font-semibold text-zinc-900 hover:text-[#E50914] dark:text-white"
                  >
                    {movie.title}
                  </Link>
                  <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                    {movie.language} · {movie.certificate} · {movie.duration} · {movie.genres.join(' / ')}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {SHOW_TIMES.slice(0, 4).map((slot, sIdx) => {
                  const showId = `${movie.id}__${theatre.id}__${SHOW_DATES[0].id}__${slot.id}`;
                  return (
                    <Link
                      key={slot.id}
                      to={`/shows/${showId}/seats`}
                      className="group rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-2 text-center transition-colors hover:border-[#E50914] dark:border-zinc-700 dark:bg-[#09090B]"
                    >
                      <div className="font-mono text-xs font-semibold tabular-nums text-zinc-900 group-hover:text-[#E50914] dark:text-white">
                        {slot.time}
                      </div>
                      <div className="mt-0.5 text-[10px] text-zinc-500">
                        {theatre.screens[(idx + sIdx) % theatre.screens.length]?.name || 'Screen 1'}
                      </div>
                    </Link>
                  );
                })}
                <Link
                  to={`/movies/${movie.id}/shows`}
                  className="inline-flex items-center gap-1 px-2 py-2 text-xs font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
                >
                  <Ticket className="h-3.5 w-3.5" />
                  <span>All Theatres</span>
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
