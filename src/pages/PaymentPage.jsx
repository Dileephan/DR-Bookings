import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Building2, CreditCard, ShieldCheck, Smartphone } from 'lucide-react';
import { cinemaService, formatINR } from '../services/api';
import { useApp } from '../context/AppContext';
import { useDocumentTitle } from '../hooks/useCinemaHooks';

const METHODS = [
  { id: 'Demo UPI', label: 'Demo UPI (GPay / PhonePe Simulation)', icon: Smartphone },
  { id: 'Demo Card', label: 'Demo Card (Simulated Test Card)', icon: CreditCard },
  { id: 'Demo Net Banking', label: 'Demo Net Banking (Simulated Bank)', icon: Building2 },
];

export default function PaymentPage() {
  useDocumentTitle('Demo Payment');
  const navigate = useNavigate();
  const { bookingDraft, setBookingDraft, addBooking, clearFoodCart, movies, sessionId } = useApp();
  const [method, setMethod] = useState('Demo UPI');
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const defaultMovie = movies[0];
  const draft = bookingDraft || {
    showId: `${defaultMovie?.id || 'om-operation-mole'}__pvr-sathyam-royapettah__2026-12-02__sh-1915`,
    movieId: defaultMovie?.id || 'om-operation-mole',
    movieTitle: defaultMovie?.title || 'O.M: Operation Mole',
    posterImage: defaultMovie?.posterImage || '/posters/om-operation-mole.jpg',
    language: defaultMovie?.language || 'Tamil',
    certificate: defaultMovie?.certificate || 'UA 16+',
    theatreId: 'pvr-sathyam-royapettah',
    theatreName: 'PVR Sathyam Cinemas',
    city: 'Chennai',
    screenName: 'Sathyam Main Screen',
    format: '4K Dolby Atmos',
    showDate: '02 Dec 2026',
    showTime: '07:15 PM IST',
    seats: ['G9', 'G10'],
    seatCategory: 'Premium',
    ticketTotal: 560,
    foodTotal: 0,
    convenienceFee: 68,
    totalAmount: 628,
  };

  const handleConfirmDemoPayment = async () => {
    setProcessing(true);
    setErrorMsg('');
    const refId = `DR-TN-${Math.floor(100000 + Math.random() * 900000)}`;
    const payload = {
      ...draft,
      id: refId,
      sessionId,
      paymentMethod: method,
      bookedAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
      status: 'CONFIRMED',
    };

    try {
      const savedBooking = await cinemaService.createBooking(payload);
      addBooking(savedBooking);
      clearFoodCart();
      setBookingDraft(null);
      navigate('/booking-success', { state: { booking: savedBooking } });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Seats could not be finalized due to a booking conflict.'
      );
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-[#141416] dark:shadow-none sm:p-8">
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
          <div>
            <p className="text-xs font-medium text-[#E50914]">
              Step 10 · Demonstration Payment Flow
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-zinc-900 dark:text-white">
              Complete Demo Payment
            </h1>
          </div>
          <span className="font-mono text-xl font-bold tabular-nums text-zinc-900 dark:text-white">
            {formatINR(draft.totalAmount)}
          </span>
        </div>

        <div className="mt-5 flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Demonstration Mode Only: Never enter real bank credentials, UPI PINs, or card numbers.
            Confirming commits your locked seats atomically into the database so no duplicate booking
            can occur.
          </p>
        </div>

        {errorMsg && (
          <div className="mt-5 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-700 dark:text-red-300">
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="h-4 w-4" />
              <span>{errorMsg}</span>
            </div>
            <Link
              to={`/shows/${draft.showId}/seats`}
              className="mt-2 inline-block font-semibold underline"
            >
              Return to Seat Selection
            </Link>
          </div>
        )}

        <div className="mt-6 space-y-3">
          {METHODS.map((item) => {
            const Icon = item.icon;
            const active = method === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMethod(item.id)}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-lg border px-4 py-3.5 text-left text-sm transition-colors ${
                  active
                    ? 'border-[#E50914] bg-[#E50914]/15 text-zinc-950 dark:text-white'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[#09090B] dark:text-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                <Icon className="h-4 w-4 text-[#E50914]" />
                <span className="font-medium">{item.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={processing}
          onClick={handleConfirmDemoPayment}
          className="mt-8 w-full cursor-pointer rounded-md bg-[#E50914] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#B20710] disabled:opacity-60"
        >
          {processing
            ? 'Confirming Seat Transaction...'
            : `Confirm ${method} (${formatINR(draft.totalAmount)})`}
        </button>
      </div>
    </div>
  );
}
