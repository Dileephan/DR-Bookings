import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, MapPin, Navigation } from 'lucide-react';
import { SHOW_DATES } from '../data/cinemaData';
import { cinemaService, getSeatPricing } from '../services/api';
import { useApp } from '../context/AppContext';
import { useDocumentTitle } from '../hooks/useCinemaHooks';
import MoviePoster from '../components/MoviePoster';

export default function ShowSelectionPage() {
  const { id } = useParams();
  const { selectedCity, selectedDistrict, setCityModalOpen, movies, theatres, showtimes } =
    useApp();
  const [selectedDate, setSelectedDate] = useState(SHOW_DATES[0].id);

  const movie = cinemaService.getMovieById(id, movies) || movies[0];
  useDocumentTitle(`Showtimes · ${movie.title}`);

  const theatreGroups = cinemaService.getShowsForMovie(
    movie.id,
    selectedDistrict || selectedCity,
    selectedDate,
    movies,
    theatres,
    showtimes
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        to={`/movies/${movie.id}`}
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to {movie.title}</span>
      </Link>

      {/* BookMyShow Step Progress Indicator */}
      <div className="mb-6 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-[#141416] dark:text-zinc-400">
        <span className="font-semibold text-emerald-600 dark:text-emerald-400">1. Movie</span>
        <span>→</span>
        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
          2. {selectedCity}
        </span>
        <span>→</span>
        <span className="font-semibold text-[#E50914]">3–5. Theatre, Date &amp; Showtime</span>
        <span>→</span>
        <span>6. Seats &amp; Lock</span>
        <span>→</span>
        <span>7. Summary &amp; Pay</span>
      </div>

      <div className="flex flex-col gap-5 border-b border-zinc-200 pb-6 dark:border-zinc-800/80 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <div className="w-16 shrink-0 aspect-[2/3] overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
            <MoviePoster movie={movie} className="h-full w-full rounded-lg" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#E50914]">
              {movie.language} · {movie.certificate} · {movie.duration}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-zinc-900 dark:text-white sm:text-3xl">
              {movie.title}
            </h1>
            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
              Demonstration Showtimes in IST (Asia/Kolkata) · Live theatre feeds vary by circuit.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCityModalOpen(true)}
          className="inline-flex cursor-pointer items-center gap-2 self-start rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-xs font-medium text-zinc-800 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[#141416] dark:text-zinc-200 dark:hover:border-zinc-700"
        >
          <MapPin className="h-3.5 w-3.5 text-[#E50914]" />
          <span>Location: {selectedCity}</span>
        </button>
      </div>

      {/* Date Picker */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {SHOW_DATES.map((d) => {
          const active = selectedDate === d.id;
          return (
            <button
              key={d.id}
              type="button"
              onClick={() => setSelectedDate(d.id)}
              className={`cursor-pointer rounded-lg border px-4 py-2.5 text-left transition-colors ${
                active
                  ? 'border-[#E50914] bg-[#E50914] text-white'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[#141416] dark:text-zinc-300 dark:hover:border-zinc-700'
              }`}
            >
              <div className="text-[11px] opacity-85">{d.label}</div>
              <div className="font-mono text-xs font-semibold tabular-nums">
                {d.day}, {d.date}
              </div>
            </button>
          );
        })}
      </div>

      {/* Theatres & Showtimes */}
      <div className="mt-8 space-y-5">
        {theatreGroups.map(({ theatre, shows }) => {
          const tiers = getSeatPricing(theatre.basePrice);
          return (
            <div
              key={theatre.id}
              className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800/80 dark:bg-[#141416]"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/theatres/${theatre.id}`}
                      className="font-display text-lg font-semibold text-zinc-900 hover:text-[#E50914] dark:text-white"
                    >
                      {theatre.name}
                    </Link>
                    <a
                      href={theatre.googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-[#E50914]"
                      title="Open theatre in Google Maps"
                    >
                      <Navigation className="h-3 w-3" />
                      <span>Map</span>
                    </a>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    {theatre.area}, {theatre.city} ({theatre.pinCode}) ·{' '}
                    {theatre.amenities.slice(0, 3).join(' · ')}
                  </p>
                </div>
                <div className="font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-300">
                  Reg ₹{tiers.regular} · Exec ₹{tiers.executive} · Prem ₹{tiers.premium} · Recl ₹
                  {tiers.recliner}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-3">
                {shows.map((show) => (
                  <Link
                    key={show.showId}
                    to={`/shows/${show.showId}/seats`}
                    className="group min-w-[144px] rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-2.5 transition-colors hover:border-[#E50914] dark:border-zinc-700 dark:bg-[#09090B]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold tabular-nums text-zinc-900 group-hover:text-[#E50914] dark:text-white">
                        {show.time}
                      </span>
                      <span
                        className={`text-[10px] font-medium ${
                          show.filling === 'Fast Filling'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {show.filling}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {show.format}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
