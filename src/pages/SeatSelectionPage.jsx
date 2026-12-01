import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Compass,
  Eye,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { cinemaService, formatINR } from '../services/api';
import { useApp } from '../context/AppContext';
import { useDocumentTitle } from '../hooks/useCinemaHooks';
import MoviePoster from '../components/MoviePoster';
import CinemaSeat3DView from '../components/CinemaSeat3DView';

const ROWS = [
  { row: 'H', category: 'Recliner', count: 8 },
  { row: 'G', category: 'Premium', count: 12 },
  { row: 'F', category: 'Premium', count: 12 },
  { row: 'E', category: 'Executive', count: 12 },
  { row: 'D', category: 'Executive', count: 12 },
  { row: 'C', category: 'Regular', count: 12 },
  { row: 'B', category: 'Regular', count: 12 },
  { row: 'A', category: 'Regular', count: 12 },
];

const BASE_DEMO_BOOKED = ['F5', 'F6', 'E7', 'E8', 'G4', 'H3', 'H4', 'C6'];

export default function SeatSelectionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    user,
    bookingDraft,
    setBookingDraft,
    movies,
    theatres,
    showtimes,
    sessionId,
  } = useApp();

  const showInfo = useMemo(
    () => cinemaService.parseShowId(id, movies, theatres, showtimes),
    [id, movies, theatres, showtimes]
  );
  useDocumentTitle(`Select Seats · ${showInfo.movie.title}`);

  const [selectedSeats, setSelectedSeats] = useState([]);
  const [serverBookedSeats, setServerBookedSeats] = useState([]);
  const [serverLockedByOthers, setServerLockedByOthers] = useState([]);
  const [locking, setLocking] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [show3DView, setShow3DView] = useState(false);

  const getSeatPrice = useCallback(
    (category) => {
      if (category === 'Recliner') return showInfo.pricing.recliner;
      if (category === 'Premium') return showInfo.pricing.premium;
      if (category === 'Executive') return showInfo.pricing.executive;
      return showInfo.pricing.regular;
    },
    [showInfo.pricing]
  );

  // Restore seats if customer previously selected seats for this show before logging in
  useEffect(() => {
    if (
      bookingDraft &&
      bookingDraft.showId === showInfo.showId &&
      Array.isArray(bookingDraft.seats) &&
      bookingDraft.seats.length > 0
    ) {
      const rowCategoryMap = Object.fromEntries(ROWS.map((r) => [r.row, r.category]));
      setSelectedSeats(
        bookingDraft.seats.map((seatCode) => {
          const cat = rowCategoryMap[seatCode[0]] || 'Regular';
          return { id: seatCode, category: cat, price: getSeatPrice(cat) };
        })
      );
    }
  }, [bookingDraft, showInfo.showId, getSeatPrice]);

  const syncLiveSeats = useCallback(async () => {
    try {
      const data = await cinemaService.fetchShowSeats(showInfo.showId);
      setServerBookedSeats(data.bookedSeats || []);
      const otherLocks = (data.lockedSeats || [])
        .filter((l) => l.sessionId !== sessionId)
        .map((l) => l.seatCode);
      setServerLockedByOthers(otherLocks);
    } catch {
      // ignore background polling error
    }
  }, [showInfo.showId, sessionId]);

  useEffect(() => {
    syncLiveSeats();
    const timer = setInterval(syncLiveSeats, 5000);
    return () => clearInterval(timer);
  }, [syncLiveSeats]);

  const bookedSet = useMemo(
    () => new Set([...BASE_DEMO_BOOKED, ...serverBookedSeats]),
    [serverBookedSeats]
  );
  const lockedSet = useMemo(() => new Set(serverLockedByOthers), [serverLockedByOthers]);

  const toggleSeat = (seatId, category) => {
    if (bookedSet.has(seatId) || lockedSet.has(seatId)) return;
    setErrorMsg('');
    setSelectedSeats((prev) => {
      const exists = prev.find((s) => s.id === seatId);
      if (exists) return prev.filter((s) => s.id !== seatId);
      if (prev.length >= 8) {
        setErrorMsg('You can select up to 8 seats in a single booking.');
        return prev;
      }
      return [...prev, { id: seatId, category, price: getSeatPrice(category) }];
    });
  };

  const ticketTotal = selectedSeats.reduce((sum, s) => sum + s.price, 0);

  const handleContinue = async () => {
    if (selectedSeats.length === 0 || locking) return;
    setLocking(true);
    setErrorMsg('');

    try {
      const seatCodes = selectedSeats.map((s) => s.id);
      const lockResp = await cinemaService.lockSeats(showInfo.showId, sessionId, seatCodes);

      setBookingDraft({
        showId: showInfo.showId,
        movieId: showInfo.movie.id,
        movieTitle: showInfo.movie.title,
        posterImage: showInfo.movie.posterImage || '',
        language: showInfo.movie.language,
        certificate: showInfo.movie.certificate,
        theatreId: showInfo.theatre.id,
        theatreName: showInfo.theatre.name,
        city: showInfo.theatre.city,
        screenName: showInfo.screenName,
        format: showInfo.slot.format,
        showDate: `${showInfo.date.date} 2026`,
        showTime: `${showInfo.slot.time} IST`,
        seats: seatCodes,
        seatCategory: [...new Set(selectedSeats.map((s) => s.category))].join(', '),
        ticketTotal,
        lockExpiresAt: lockResp.expiresAt,
      });

      if (!user) {
        navigate('/login', {
          state: { from: '/checkout', bookingPending: true },
        });
        return;
      }

      navigate('/checkout');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Selected seats could not be locked. Refreshing live layout.'
      );
      await syncLiveSeats();
      if (Array.isArray(err?.conflicts) && err.conflicts.length > 0) {
        setSelectedSeats((prev) => prev.filter((s) => !err.conflicts.includes(s.id)));
      }
    } finally {
      setLocking(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Booking Progress */}
      <div className="mb-6 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-[#141416] dark:text-zinc-400">
        <span className="font-semibold text-emerald-600 dark:text-emerald-400">1–5. Show Selected</span>
        <span>→</span>
        <span className="font-semibold text-[#E50914]">6–7. Interactive Seats &amp; 3D Preview</span>
        <span>→</span>
        <span>8–10. Sign In, Checkout &amp; Ticket</span>
      </div>

      <div className="flex flex-col gap-4 border-b border-zinc-200 pb-6 dark:border-zinc-800/80 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <div className="hidden w-14 shrink-0 aspect-[2/3] overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800 sm:block">
            <MoviePoster movie={showInfo.movie} className="h-full w-full rounded-lg" />
          </div>
          <div>
            <Link
              to={`/movies/${showInfo.movie.id}/shows`}
              className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Change Showtime</span>
            </Link>
            <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-white sm:text-3xl">
              {showInfo.movie.title}
            </h1>
            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
              {showInfo.theatre.name} · {showInfo.screenName} · {showInfo.date.date} ·{' '}
              {showInfo.slot.time} IST · {showInfo.slot.format}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShow3DView(true)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#E50914] px-4 py-2.5 text-xs font-bold tracking-wide text-white shadow-sm transition-colors hover:bg-[#B20710]"
          >
            <Eye className="h-4 w-4" />
            <span>VIEW FROM YOUR SEAT</span>
          </button>

          <button
            type="button"
            onClick={syncLiveSeats}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[#141416] dark:text-zinc-300"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#E50914]" />
            <span>Refresh Availability</span>
          </button>

          <div className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-[#141416] dark:text-zinc-300">
            <div className="flex items-center gap-2 font-medium text-zinc-900 dark:text-white">
              <Compass className="h-4 w-4 text-[#E50914]" />
              <span>Atomic 5-Min Lock</span>
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              Preserved across sign-in
            </p>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mt-6 flex items-center gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Legend */}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-6 text-xs text-zinc-600 dark:text-zinc-400">
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded border border-zinc-300 bg-white dark:border-zinc-600 dark:bg-zinc-900" />
          Available
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded bg-[#E50914]" />
          Selected
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded bg-zinc-300 dark:bg-zinc-700/80" />
          Booked
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded border border-amber-500/60 bg-amber-500/20" />
          Temporarily Locked
        </span>
      </div>

      {/* Auditorium Seat Grid (4 Tiers: Recliner, Premium, Executive, Regular) */}
      <div className="mt-8 overflow-x-auto pb-4">
        <div className="mx-auto min-w-[640px] max-w-3xl space-y-6">
          {['Recliner', 'Premium', 'Executive', 'Regular'].map((cat) => {
            const catRows = ROWS.filter((r) => r.category === cat);
            return (
              <div key={cat} className="space-y-2.5">
                <div className="flex items-center justify-between border-b border-zinc-200 pb-1.5 text-xs dark:border-zinc-800/80">
                  <span className="font-semibold text-zinc-800 dark:text-zinc-200">{cat}</span>
                  <span className="font-mono font-semibold tabular-nums text-zinc-600 dark:text-zinc-400">
                    {formatINR(getSeatPrice(cat))}
                  </span>
                </div>

                {catRows.map((rowObj) => (
                  <div key={rowObj.row} className="flex items-center justify-center gap-3">
                    <span className="w-6 font-mono text-xs font-semibold text-zinc-500">
                      {rowObj.row}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {Array.from({ length: rowObj.count }, (_, idx) => {
                        const num = idx + 1;
                        const seatId = `${rowObj.row}${num}`;
                        const isBooked = bookedSet.has(seatId);
                        const isLocked = lockedSet.has(seatId);
                        const isSelected = selectedSeats.some((s) => s.id === seatId);
                        const aisleGap = num === Math.floor(rowObj.count / 2) ? 'mr-4' : '';

                        return (
                          <button
                            key={seatId}
                            type="button"
                            disabled={isBooked || isLocked}
                            onClick={() => toggleSeat(seatId, rowObj.category)}
                            title={`${seatId} · ${rowObj.category} · ${formatINR(
                              getSeatPrice(rowObj.category)
                            )}`}
                            className={`h-8 w-8 rounded font-mono text-[11px] tabular-nums transition-colors ${aisleGap} ${
                              isBooked
                                ? 'cursor-not-allowed bg-zinc-200 text-zinc-400 dark:bg-zinc-800/80 dark:text-zinc-600'
                                : isLocked
                                ? 'cursor-not-allowed border border-amber-500/50 bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : isSelected
                                ? 'cursor-pointer bg-[#E50914] font-semibold text-white'
                                : 'cursor-pointer border border-zinc-300 bg-white text-zinc-700 hover:border-[#E50914] hover:text-zinc-950 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-[#E50914] dark:hover:text-white'
                            }`}
                          >
                            {num}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}

          {/* Screen Direction */}
          <div className="pt-8 text-center">
            <div className="mx-auto h-2 w-3/4 rounded-full bg-gradient-to-r from-transparent via-zinc-400 to-transparent opacity-80" />
            <p className="mt-2 text-[11px] font-medium tracking-widest text-zinc-500">
              ALL EYES THIS WAY · CINEMA SCREEN
            </p>
          </div>
        </div>
      </div>

      {/* Summary Action Bar */}
      <div className="mt-6 flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-[#141416] dark:shadow-none sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
            <Clock className="h-3.5 w-3.5 text-[#E50914]" />
            <span>
              {selectedSeats.length > 0
                ? `Selected (${selectedSeats.length}/8): ${selectedSeats.map((s) => s.id).join(', ')}`
                : 'Select up to 8 seats above or preview inside the 3D auditorium'}
            </span>
          </div>
          <div className="mt-1 font-display text-xl font-bold tabular-nums text-zinc-900 dark:text-white">
            Ticket Total: {formatINR(ticketTotal)}
          </div>
          {!user && selectedSeats.length > 0 && (
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-amber-600 dark:text-amber-400">
              <Lock className="h-3 w-3 shrink-0" />
              <span>Your seats will be saved while you sign in to confirm checkout.</span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShow3DView(true)}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border border-zinc-300 bg-zinc-100 px-4 py-3 text-xs font-bold tracking-wide text-zinc-900 transition-colors hover:border-[#E50914] dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
          >
            <Eye className="h-4 w-4 text-[#E50914]" />
            <span>VIEW FROM YOUR SEAT</span>
          </button>

          <button
            type="button"
            disabled={selectedSeats.length === 0 || locking}
            onClick={handleContinue}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md bg-[#E50914] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#B20710] disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-500 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500"
          >
            <span>
              {locking
                ? 'Locking Seats...'
                : user
                ? 'Lock Seats & Proceed to Checkout'
                : 'Sign In & Proceed to Checkout'}
            </span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Interactive 3D Auditorium Preview Modal */}
      <CinemaSeat3DView
        isOpen={show3DView}
        onClose={() => setShow3DView(false)}
        rows={ROWS}
        selectedSeats={selectedSeats}
        bookedSet={bookedSet}
        lockedSet={lockedSet}
        onToggleSeat={toggleSeat}
        showInfo={showInfo}
        getSeatPrice={getSeatPrice}
      />
    </div>
  );
}
