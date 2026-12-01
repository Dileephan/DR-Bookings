import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Compass,
  ExternalLink,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Search,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { TAMIL_NADU_DISTRICTS } from '../data/tamilNaduDistricts';
import { calculateDistanceKm, cinemaService } from '../services/api';
import { useApp } from '../context/AppContext';
import { useDocumentTitle } from '../hooks/useCinemaHooks';
import TheatreMap from '../components/TheatreMap';

export default function TheatresPage() {
  useDocumentTitle('Theatres · Tamil Nadu & India');
  const {
    selectedCity,
    selectedDistrict,
    setSelectedDistrict,
    setSelectedCity,
    userCoords,
    setUserCoords,
    theatres,
    dbTheatres,
    addDiscoveredTheatres,
  } = useApp();

  const [districtFilter, setDistrictFilter] = useState(selectedDistrict || 'All');
  const [verificationFilter, setVerificationFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState('split'); // 'list' | 'map' | 'split'
  const [locating, setLocating] = useState(false);
  const [geoMsg, setGeoMsg] = useState('');

  const verifiedCount = dbTheatres.filter((t) => t.verificationStatus === 'VERIFIED').length;

  const filteredTheatres = useMemo(() => {
    const list = cinemaService.getTheatres(
      {
        district: districtFilter,
        search,
        verification: verificationFilter,
      },
      theatres
    );

    if (userCoords) {
      return [...list]
        .map((t) => ({
          ...t,
          distanceKm: calculateDistanceKm(userCoords.lat, userCoords.lng, t.lat, t.lng),
        }))
        .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    }
    return list;
  }, [districtFilter, search, verificationFilter, theatres, userCoords]);

  const handleDetectNearby = () => {
    if (!navigator.geolocation) {
      setGeoMsg('Geolocation is unavailable in this browser.');
      return;
    }
    setLocating(true);
    setGeoMsg('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserCoords(coords);
        setDistrictFilter('All');
        setLocating(false);
        setGeoMsg('Sorted theatres by distance from your detected GPS coordinates.');
      },
      () => {
        setLocating(false);
        setGeoMsg('Location permission declined. Filter by any of the 38 Tamil Nadu districts below.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const renderBadge = (status) => {
    if (status === 'VERIFIED') {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="h-3 w-3" /> VERIFIED
        </span>
      );
    }
    if (status === 'GOOGLE_PLACES_LIVE') {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
          GOOGLE PLACES LIVE
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
        <AlertTriangle className="h-3 w-3" /> UNVERIFIED
      </span>
    );
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header & Honest Database Progress Banner */}
      <div className="flex flex-col gap-4 border-b border-zinc-200 pb-8 dark:border-zinc-800/80 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-[#E50914]">
            Tamil Nadu Cinema Directory · {selectedCity}
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-4xl">
            Theatres, Districts &amp; Live Map
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">
            Search verified venues across all 38 Tamil Nadu districts by name or 6-digit PIN code,
            discover live theatres via Google Places, or open Google Maps navigation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleDetectNearby}
            disabled={locating}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E50914]/40 bg-[#E50914]/10 px-4 py-2.5 text-xs font-semibold text-[#E50914] hover:bg-[#E50914]/15 disabled:opacity-60"
          >
            {locating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Compass className="h-3.5 w-3.5" />}
            <span>{locating ? 'Locating...' : 'Find Nearby'}</span>
          </button>

          <div className="flex rounded-lg border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-[#141416]">
            {[
              { id: 'split', label: 'Map + List', icon: MapIcon },
              { id: 'map', label: 'Map Only', icon: MapPin },
              { id: 'list', label: 'List Only', icon: List },
            ].map((mode) => {
              const Icon = mode.icon;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setViewMode(mode.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    viewMode === mode.id
                      ? 'bg-[#E50914] text-white'
                      : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Honest Database Coverage Tracker */}
      <div className="mt-6 flex flex-col justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#141416] sm:flex-row sm:items-center">
        <div className="text-xs text-zinc-600 dark:text-zinc-400">
          <span className="font-semibold text-zinc-900 dark:text-white">
            Tamil Nadu Registry Status:
          </span>{' '}
          <span className="font-mono font-semibold text-[#E50914]">{dbTheatres.length}</span> seeded
          records ({verifiedCount} VERIFIED, {dbTheatres.length - verifiedCount} UNVERIFIED) imported
          toward the <strong className="text-zinc-900 dark:text-white">800–1,000</strong> target. Use
          the map below to discover real theatres live via Google Places or{' '}
          <Link to="/admin/theatres" className="font-semibold text-[#E50914] underline">
            bulk-import verified CSV records
          </Link>
          .
        </div>
        <span className="shrink-0 font-mono text-xs text-zinc-500">
          38 / 38 TN Districts Indexed
        </span>
      </div>

      {geoMsg && (
        <p className="mt-4 rounded-lg border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-800 dark:text-sky-200">
          {geoMsg}
        </p>
      )}

      {/* Search & Filter Controls */}
      <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="relative md:col-span-5">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by theatre name, locality, or 6-digit PIN code (e.g. 600014)..."
            className="w-full rounded-lg border border-zinc-200 bg-white py-2.5 pl-10 pr-4 text-sm text-zinc-900 placeholder-zinc-400 focus:border-[#E50914] focus:outline-none dark:border-zinc-800 dark:bg-[#141416] dark:text-white dark:placeholder-zinc-500"
          />
        </div>

        <div className="md:col-span-4">
          <select
            value={districtFilter}
            onChange={(e) => {
              const val = e.target.value;
              setDistrictFilter(val);
              if (val !== 'All') {
                setSelectedDistrict(val);
                setSelectedCity(val);
              }
            }}
            aria-label="Select Tamil Nadu District"
            className="w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#E50914] focus:outline-none dark:border-zinc-800 dark:bg-[#141416] dark:text-white"
          >
            <option value="All">All 38 Tamil Nadu Districts &amp; Metros</option>
            {TAMIL_NADU_DISTRICTS.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name} District ({d.zone} Zone)
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <select
            value={verificationFilter}
            onChange={(e) => setVerificationFilter(e.target.value)}
            aria-label="Filter by verification status"
            className="w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#E50914] focus:outline-none dark:border-zinc-800 dark:bg-[#141416] dark:text-white"
          >
            <option value="ALL">All Records ({theatres.length})</option>
            <option value="VERIFIED">Verified Registry Only</option>
            <option value="GOOGLE_PLACES_LIVE">Google Places Live</option>
            <option value="UNVERIFIED">Unverified Pending Check</option>
          </select>
        </div>
      </div>

      {/* Interactive Google Map View */}
      {(viewMode === 'map' || viewMode === 'split') && (
        <div className="mt-6">
          <TheatreMap
            theatres={filteredTheatres}
            selectedDistrict={districtFilter === 'All' ? selectedDistrict : districtFilter}
            userCoords={userCoords}
            onPlacesDiscovered={(places) => addDiscoveredTheatres(places)}
          />
        </div>
      )}

      {/* Results Count */}
      <div className="mt-6 flex items-center justify-between text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
        <span>
          Showing {filteredTheatres.length} {filteredTheatres.length === 1 ? 'theatre' : 'theatres'}
        </span>
        {(districtFilter !== 'All' || verificationFilter !== 'ALL' || search) && (
          <button
            type="button"
            onClick={() => {
              setDistrictFilter('All');
              setVerificationFilter('ALL');
              setSearch('');
            }}
            className="cursor-pointer font-sans font-medium text-[#E50914] hover:underline"
          >
            Clear all filters
          </button>
        )}
      </div>

      {/* Theatre Grid List */}
      {(viewMode === 'list' || viewMode === 'split') && (
        <>
          {filteredTheatres.length === 0 ? (
            <div className="mt-6 rounded-xl border border-zinc-200 bg-white p-10 text-center dark:border-zinc-800 dark:bg-[#141416]">
              <p className="font-display text-lg font-semibold text-zinc-900 dark:text-white">
                No theatres in local registry for this filter yet
              </p>
              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                Click &ldquo;Discover Live Theatres&rdquo; in the map panel above to query real venues
                for {districtFilter === 'All' ? selectedDistrict : districtFilter} via Google Places.
              </p>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredTheatres.map((theatre) => (
                <div
                  key={theatre.id}
                  className="group flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-6 shadow-sm transition-colors hover:border-zinc-300 dark:border-zinc-800/80 dark:bg-[#141416] dark:shadow-none dark:hover:border-zinc-700"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-medium text-[#E50914]">
                        <MapPin className="h-3.5 w-3.5" />
                        {theatre.district || theatre.city}
                      </span>
                      {renderBadge(theatre.verificationStatus)}
                    </div>

                    <h2 className="mt-2.5 font-display text-lg font-semibold text-zinc-900 dark:text-white">
                      {theatre.name}
                    </h2>
                    <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                      {theatre.area}
                      {theatre.pinCode && theatre.pinCode !== 'N/A' ? ` · PIN ${theatre.pinCode}` : ''}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500">
                      <span>Operator: {theatre.operator}</span>
                      <span>·</span>
                      <span>★ {theatre.rating}</span>
                      {theatre.distanceKm !== undefined && theatre.distanceKm !== null && (
                        <>
                          <span>·</span>
                          <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                            {theatre.distanceKm} km away
                          </span>
                        </>
                      )}
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                      {theatre.amenities.join(' · ')}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-zinc-100 pt-4 text-xs dark:border-zinc-800/80">
                    <a
                      href={theatre.googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-zinc-700 hover:text-[#E50914] dark:text-zinc-300"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      <span>Directions</span>
                      <ExternalLink className="h-3 w-3 opacity-60" />
                    </a>

                    {theatre.verificationStatus !== 'GOOGLE_PLACES_LIVE' ? (
                      <Link
                        to={`/theatres/${theatre.id}`}
                        className="inline-flex items-center gap-1 rounded-md bg-[#E50914] px-3 py-1.5 font-semibold text-white hover:bg-[#B20710]"
                      >
                        Showtimes <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    ) : (
                      <Link
                        to={`/movies`}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-3 py-1.5 font-medium text-zinc-800 hover:border-zinc-400 dark:border-zinc-700 dark:text-zinc-200"
                      >
                        Browse Movies
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
