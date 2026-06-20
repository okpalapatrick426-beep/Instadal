"use client";
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useCart } from '../CartContext';
import DalWidget from '../components/DalWidget';

// ─────────────────────────────────────────────────────────────────────────────
// SPLASH: We check sessionStorage synchronously via useLayoutEffect so the
// homepage DOM is NEVER painted before the splash overlay is in place.
// useLayoutEffect fires before the browser has a chance to paint, which
// eliminates the "homepage flash" that happens when you use useEffect.
// ─────────────────────────────────────────────────────────────────────────────

const DEFAULT_BANNERS = [
  {
    id: 'b1',
    title: 'FAST. FRESH. DELIVERED.',
    subtitle: 'Order from your favourite restaurants and supermarkets near you.',
    bg_class: 'bg-gradient-to-r from-orange-500 to-amber-600',
  },
  {
    id: 'b2',
    title: 'INSTANT DELIVERY',
    subtitle: 'Stock your kitchen directly from local vendors with zero delay.',
    bg_class: 'bg-gradient-to-r from-blue-600 to-indigo-700',
  },
];

// Fallback city list — only used if the API is unreachable
const FALLBACK_CITIES = ['Port Harcourt', 'Awka', 'Onitsha', 'Nnewi', 'Lagos', 'Abuja'];

// City-centre coordinates for GPS matching — used to pick the closest known
// city when a user's GPS doesn't match a city name exactly
const CITY_COORDS = {
  'Port Harcourt': { lat: 4.8156, lng: 7.0498 },
  'Choba':         { lat: 4.8800, lng: 7.0100 },
  'Awka':          { lat: 6.2104, lng: 7.0699 },
  'Onitsha':       { lat: 6.1436, lng: 6.7880 },
  'Nnewi':         { lat: 6.0132, lng: 6.9167 },
  'Lagos':         { lat: 6.5244, lng: 3.3792 },
  'Ikeja':         { lat: 6.6018, lng: 3.3515 },
  'Lekki':         { lat: 6.4698, lng: 3.5852 },
  'Yaba':          { lat: 6.5144, lng: 3.3741 },
  'Abuja':         { lat: 9.0765, lng: 7.3986 },
};

function haversineKm(lat1, lon1, lat2, lon2) {
  const R    = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Given a lat/lng and the list of known cities, return the closest city name
// that is within 30km. Returns null if nothing is close enough.
function matchCityByCoords(lat, lng, cityList) {
  let best     = null;
  let bestDist = Infinity;

  for (const city of cityList) {
    const ref = CITY_COORDS[city];
    if (!ref) continue;
    const d = haversineKm(lat, lng, ref.lat, ref.lng);
    if (d < bestDist) { bestDist = d; best = city; }
  }

  return bestDist <= 30 ? best : null;
}

export default function Home() {
  const router          = useRouter();
  const { cart, addToCart } = useCart();

  // ── Splash state ────────────────────────────────────────────────────────────
  // Start as TRUE so the overlay is rendered on the very first paint.
  // useLayoutEffect (below) will immediately flip it to false if the session
  // flag says we've already shown the splash this session.
  const [showSplash,  setShowSplash]  = useState(true);
  const [fadeSplash,  setFadeSplash]  = useState(false);
  const [splashReady, setSplashReady] = useState(false); // gate: don't show anything until we know

  // ── City / location ─────────────────────────────────────────────────────────
  const [selectedCity,   setSelectedCity]   = useState('');       // empty until resolved
  const [cityReady,      setCityReady]      = useState(false);
  const [locationModal,  setLocationModal]  = useState(false);
  const [gpsCity,        setGpsCity]        = useState(null);     // city matched from GPS

  // ── Content ─────────────────────────────────────────────────────────────────
  const [vendors,          setVendors]          = useState([]);
  const [closedCount,      setClosedCount]      = useState(0);
  const [openCount,        setOpenCount]        = useState(0);
  const [closingSoonCount, setClosingSoonCount] = useState(0);
  const [scheduleModal,    setScheduleModal]    = useState(false);
  const [scheduleVendor,   setScheduleVendor]   = useState(null);
  const [scheduleError,    setScheduleError]    = useState('');
  const scheduleInputRef = useRef(null);
  const [banners,          setBanners]          = useState(DEFAULT_BANNERS);
  const [loading,          setLoading]          = useState(true);
  const [searchTerm,       setSearchTerm]       = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [currentSlide,     setCurrentSlide]     = useState(0);
  const [glowing,          setGlowing]          = useState({});
  const [cities,           setAPIcities]        = useState(FALLBACK_CITIES);
  const [categories,       setAPIcategories]    = useState(['All']);

  // ── SPLASH: run synchronously before first paint ─────────────────────────────
  // useLayoutEffect is the correct hook here — it fires BEFORE the browser
  // paints, so the splash overlay is in position before anything is visible.
  useLayoutEffect(() => {
    const shown = sessionStorage.getItem('instadal_splash_shown');

    if (!shown) {
      // First visit this session — play the splash
      sessionStorage.setItem('instadal_splash_shown', '1');
      setShowSplash(true);
      setSplashReady(true);
      setTimeout(() => setFadeSplash(true),  4000);
      setTimeout(() => setShowSplash(false), 4500);
    } else {
      // Already seen — skip splash immediately
      setShowSplash(false);
      setSplashReady(true);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── CITY AUTO-DETECT ────────────────────────────────────────────────────────
  // Priority: 1) saved localStorage  2) GPS detection  3) ask the user (no silent wrong guess)
  //
  // IMPORTANT: we never silently default to a specific city like "Port Harcourt"
  // when detection fails. A wrong silent guess is worse than asking — it
  // quietly shows someone the wrong vendors with no indication anything went
  // wrong. If GPS is denied, unavailable, or doesn't match any known city
  // closely enough, we open the city picker directly instead.
  useEffect(() => {
    const saved = localStorage.getItem('instadal_city');

    if (saved) {
      // User already chose a city — respect that choice, no GPS needed
      setSelectedCity(saved);
      setCityReady(true);
      return;
    }

    // No saved city — try GPS auto-detect
    if (!navigator.geolocation) {
      setCityReady(true);
      setLocationModal(true); // ask, don't guess
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;

        // First try Nominatim for a raw city/LGA name — Nigerian reverse
        // geocoding frequently returns the Local Government Area name
        // (e.g. "Awka South") rather than the city name itself, so we lean
        // more heavily on coordinate-proximity matching than on the raw
        // string match, since LGA names rarely match our known city list
        // exactly.
        fetch(
          `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json&zoom=10`,
          { headers: { 'Accept-Language': 'en' } }
        )
          .then(r => r.json())
          .then(d => {
            const rawCity =
              (d.address && d.address.city)    ||
              (d.address && d.address.town)    ||
              (d.address && d.address.county)  ||
              (d.address && d.address.state_district) ||
              null;

            const cityList = cities;

            // Proximity match FIRST — this is the most reliable signal we
            // have, since it's based on actual coordinates rather than
            // potentially-mismatched place names. Direct name match is a
            // secondary signal only used to break ties or sanity-check.
            const proximityMatch = matchCityByCoords(latitude, longitude, cityList);

            let nameMatch = null;
            if (rawCity) {
              nameMatch = cityList.find(
                c => c.toLowerCase() === rawCity.toLowerCase()
              ) || null;
            }

            // Prefer proximity match — it's grounded in real coordinates.
            // Only fall back to name match if proximity found nothing
            // within range (e.g. user is genuinely outside all known
            // delivery zones, but Nominatim happened to return an exact
            // known city name anyway).
            const matched = proximityMatch || nameMatch;

            if (matched) {
              setSelectedCity(matched);
              setGpsCity(matched);
              // Do NOT persist to localStorage — user hasn't explicitly
              // confirmed yet. They tap "Confirm" to save it.
            } else {
              // Honest "we don't know" — open the picker instead of guessing
              setLocationModal(true);
            }
          })
          .catch(() => {
            // Nominatim failed — fall back to coordinate matching only
            const matched = matchCityByCoords(latitude, longitude, cities);
            if (matched) {
              setSelectedCity(matched);
              setGpsCity(matched);
            } else {
              setLocationModal(true);
            }
          })
          .finally(() => setCityReady(true));
      },
      () => {
        // GPS denied or unavailable — ask, don't guess
        setCityReady(true);
        setLocationModal(true);
      },
      // enableHighAccuracy: true forces the browser to use real GPS hardware
      // when available (phones) rather than settling for fast-but-imprecise
      // WiFi/IP-based positioning, which is what was causing wrong-city
      // results on laptops without GPS chips.
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── BANNER AUTO-SCROLL ───────────────────────────────────────────────────────
  // The carousel is a real horizontal scroll-snap track (swipeable by hand),
  // so "auto-advance" means programmatically scrolling it — not toggling
  // opacity. We pause auto-advance for a few seconds after the person
  // manually swipes, so it doesn't fight their thumb.
  const bannerTrackRef = useRef(null);
  const bannerPausedRef = useRef(false);
  const bannerPauseTimerRef = useRef(null);

  useEffect(() => {
    const t = setInterval(() => {
      if (bannerPausedRef.current) return;
      const track = bannerTrackRef.current;
      if (!track || banners.length === 0) return;
      const next = (currentSlide + 1) % banners.length;
      const slideWidth = track.clientWidth;
      track.scrollTo({ left: next * slideWidth, behavior: 'smooth' });
      setCurrentSlide(next);
    }, 5000);
    return () => clearInterval(t);
  }, [banners.length, currentSlide]);

  // Fires on every scroll tick (manual swipe or programmatic) — keeps the
  // dot indicator in sync with whatever slide is actually centered.
  const handleBannerScroll = () => {
    const track = bannerTrackRef.current;
    if (!track) return;
    const slideWidth = track.clientWidth || 1;
    const idx = Math.round(track.scrollLeft / slideWidth);
    setCurrentSlide(idx);
  };

  // Manual swipe pauses auto-advance for 6s so it doesn't yank the carousel
  // out from under the person's thumb mid-gesture.
  const handleBannerTouchStart = () => {
    bannerPausedRef.current = true;
    if (bannerPauseTimerRef.current) clearTimeout(bannerPauseTimerRef.current);
    bannerPauseTimerRef.current = setTimeout(() => { bannerPausedRef.current = false; }, 6000);
  };

  const goToBannerSlide = (i) => {
    const track = bannerTrackRef.current;
    if (!track) return;
    track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
    setCurrentSlide(i);
  };

  // Tap target for a banner: a specific vendor's store, an external/custom
  // URL, or nothing (purely decorative). Vendor links and internal paths
  // (e.g. "/category/food") use the router for fast SPA navigation; true
  // external URLs (e.g. a WhatsApp group link) get a hard navigation since
  // the router can't handle those.
  const handleBannerTap = (b) => {
    if (b.link_type === 'vendor' && b.link_target) {
      router.push('/store/' + b.link_target);
    } else if (b.link_type === 'url' && b.link_target) {
      if (b.link_target.startsWith('/')) {
        router.push(b.link_target);
      } else {
        document.location.assign(b.link_target);
      }
    }
  };

  // ── DEV SHORTCUTS ────────────────────────────────────────────────────────────
  useEffect(() => {
    const h = (e) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault(); router.push('/admin/login');
      }
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault(); router.push('/merchant/login');
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [router]);

  // ── STOREFRONT FETCH ─────────────────────────────────────────────────────────
  // Waits for city to be resolved first so we never fire with an empty city
  useEffect(() => {
    if (!cityReady || !selectedCity) return;
    setLoading(true);

    fetch('/api/storefront?city=' + encodeURIComponent(selectedCity))
      .then(r => r.json())
      .then(d => {
        setVendors(d.vendors || []);
        if (d.banners && d.banners.length > 0) setBanners(d.banners);
        if (d.categories && d.categories.length > 0) setAPIcategories(['All', ...d.categories]);
        if (d.cities     && d.cities.length     > 0) setAPIcities(d.cities);
        // Status counts tell Dal and the UI WHY the orderable list might be
        // small or empty — "4 closed right now, 0 open" is very different
        // from "0 vendors registered here at all".
        setClosedCount(typeof d.closedCount === 'number' ? d.closedCount : 0);
        setOpenCount(typeof d.openCount === 'number' ? d.openCount : 0);
        setClosingSoonCount(typeof d.closingSoonCount === 'number' ? d.closingSoonCount : 0);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [selectedCity, cityReady]);

  // ── ADD TO CART ──────────────────────────────────────────────────────────────
  // Guards against adding items from a vendor that's closed or past its
  // last-order cutoff — closed vendors are shown (not hidden) so customers
  // understand why ordering is unavailable, and can schedule instead.
  const addItem = (item, vendor) => {
    if (vendor.can_order_now === false) {
      setScheduleVendor(vendor);
      setScheduleError('');
      setScheduleModal(true);
      return;
    }
    addToCart({
      ...item,
      vendorId:  vendor.id,
      vendorLat: vendor.latitude  || null,
      vendorLng: vendor.longitude || null,
    });
    setGlowing(p => ({ ...p, [item.id]: true }));
    setTimeout(() => setGlowing(p => ({ ...p, [item.id]: false })), 800);
  };

  // ── CITY SELECT ──────────────────────────────────────────────────────────────
  const handleCitySelect = (city) => {
    setSelectedCity(city);
    localStorage.setItem('instadal_city', city);
    setLocationModal(false);
  };

  // ── FILTERING ────────────────────────────────────────────────────────────────
  const filteredVendors = vendors.filter(v =>
    (selectedCategory === 'All' || v.category === selectedCategory) &&
    (!searchTerm ||
      v.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.products.some(p => p.name.toLowerCase().includes(searchTerm.toLowerCase())))
  );

  const searchProducts = searchTerm
    ? vendors.flatMap(v =>
        v.products
          .filter(p =>
            p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (p.description || '').toLowerCase().includes(searchTerm.toLowerCase())
          )
          .map(p => ({
            ...p,
            vendorId:   v.id,
            vendorName: v.name,
            vendorLat:  v.latitude,
            vendorLng:  v.longitude,
          }))
      )
    : [];

  const totalCartItems = cart.length;

  // ── GPS BADGE: shows when city was auto-detected (not user-selected) ─────────
  const showGpsBadge = gpsCity && gpsCity === selectedCity && !localStorage.getItem('instadal_city');

  // ── RENDER ───────────────────────────────────────────────────────────────────
  // Don't render anything until we know whether to show splash.
  // This prevents a content flash on first load while useLayoutEffect fires.
  if (!splashReady) return null;

  return (
    <div className="min-h-screen bg-white text-gray-900 font-sans relative">

      {/* ── SPLASH OVERLAY ─────────────────────────────────────────────────────
          z-[200] so it sits above everything including the sticky header.
          Fades out via opacity transition before being unmounted.
          The homepage is fully rendered underneath — the overlay hides it.

          BRAND PALETTE: black, orange, yellow, white — matching the logo,
          which already has a black background, so the logo sits directly on
          the splash background with no white card needed.

          MOTION: a diagonal "speed streak" sweeps across on load (echoing
          the motorbike mark / "in an instant" energy), the logo pops in
          with a soft glow pulse, the tagline reveals letter-by-letter, and
          a slim progress bar tracks the full splash duration so it never
          feels like a dead pause.
      ────────────────────────────────────────────────────────────────────────── */}
      {showSplash && (
        <div
          className={
            'fixed inset-0 z-[200] flex flex-col items-center justify-center overflow-hidden ' +
            'transition-opacity duration-500 ' +
            (fadeSplash ? 'opacity-0 pointer-events-none' : 'opacity-100')
          }
          style={{ background: '#000000' }}
        >
          <style>{`
            @keyframes idSplashGlow {
              0%   { opacity: 0; transform: scale(.82); filter: drop-shadow(0 0 0 rgba(251,146,60,0)); }
              45%  { opacity: 1; transform: scale(1.06); filter: drop-shadow(0 0 38px rgba(251,146,60,.55)); }
              65%  { transform: scale(.99); }
              100% { opacity: 1; transform: scale(1); filter: drop-shadow(0 0 22px rgba(251,146,60,.35)); }
            }
            @keyframes idSplashStreak {
              0%   { transform: translateX(-130%) skewX(-12deg); opacity: 0; }
              8%   { opacity: .9; }
              45%  { opacity: .9; }
              60%  { transform: translateX(160%) skewX(-12deg); opacity: 0; }
              100% { transform: translateX(160%) skewX(-12deg); opacity: 0; }
            }
            @keyframes idSplashWord {
              0%   { opacity: 0; transform: translateY(8px); }
              100% { opacity: 1; transform: translateY(0); }
            }
            @keyframes idSplashBar {
              0%   { width: 0%; }
              100% { width: 100%; }
            }
            @keyframes idSplashPulse {
              0%, 100% { opacity: .35; transform: scale(1); }
              50%      { opacity: .9;  transform: scale(1.4); }
            }
            .id-splash-logo  { animation: idSplashGlow .9s cubic-bezier(.22,1,.36,1) both; }
            .id-splash-streak{ animation: idSplashStreak 1.8s ease-out .15s both; }
            .id-splash-word  { opacity: 0; animation: idSplashWord .5s ease-out forwards; }
            .id-splash-bar   { animation: idSplashBar 4.4s linear forwards; }
            .id-splash-dot   { animation: idSplashPulse 1.1s ease-in-out infinite; }
          `}</style>

          {/* Decorative yellow glow blobs */}
          <div
            className="absolute top-0 right-0 w-72 h-72 rounded-full opacity-[0.08]"
            style={{
              background: 'radial-gradient(circle,#facc15 0%,transparent 70%)',
              transform: 'translate(30%,-30%)',
            }}
          />
          <div
            className="absolute bottom-0 left-0 w-96 h-96 rounded-full opacity-[0.08]"
            style={{
              background: 'radial-gradient(circle,#facc15 0%,transparent 70%)',
              transform: 'translate(-30%,30%)',
            }}
          />

          {/* Speed streak sweep — diagonal orange-to-yellow band of light */}
          <div
            className="id-splash-streak absolute top-0 left-0 h-full w-1/3"
            style={{
              background: 'linear-gradient(100deg, transparent 0%, rgba(251,146,60,.18) 45%, rgba(250,204,21,.28) 50%, rgba(251,146,60,.18) 55%, transparent 100%)',
            }}
          />

          <div className="flex flex-col items-center gap-9 relative z-10 px-6">
            {/* Logo pops in with a brand-orange glow pulse */}
            <img
              src="/logo.jpeg"
              alt="Instadal"
              className="id-splash-logo w-60 sm:w-64 h-auto object-contain rounded-2xl"
            />

            <div className="flex flex-col items-center gap-3">
              <p className="text-white font-black text-base sm:text-lg tracking-tight text-center leading-tight">
                <span className="id-splash-word" style={{ animationDelay: '.55s' }}>Whatever&nbsp;you&nbsp;need —</span>{' '}
                <span
                  className="id-splash-word text-transparent bg-clip-text bg-gradient-to-r from-orange-400 to-yellow-300"
                  style={{ animationDelay: '.85s' }}
                >
                  in&nbsp;an&nbsp;instant.
                </span>
              </p>
              <p
                className="id-splash-word text-gray-400 font-bold text-[11px] tracking-widest uppercase"
                style={{ animationDelay: '1.15s' }}
              >
                Food · Groceries · Pharmacy · More
              </p>
            </div>

            {/* Pulsing dots */}
            <div className="flex gap-2.5">
              {[0, 200, 400].map(d => (
                <div
                  key={d}
                  className="id-splash-dot w-2 h-2 rounded-full bg-yellow-400"
                  style={{ animationDelay: d + 'ms' }}
                />
              ))}
            </div>
          </div>

          {/* Progress bar — fills over the full splash duration */}
          <div className="absolute bottom-10 left-1/2 -translate-x-1/2 w-40 h-1 rounded-full bg-white/10 overflow-hidden">
            <div className="id-splash-bar h-full rounded-full bg-gradient-to-r from-orange-500 to-yellow-400" />
          </div>
        </div>
      )}

      {/* ── HEADER ─────────────────────────────────────────────────────────────
          Black background for premium app-like contrast with the orange logo.
          All icon buttons updated to white-on-dark-glass style.
      ────────────────────────────────────────────────────────────────────────── */}
      <header className="bg-black sticky top-0 z-40 px-4 flex items-center justify-between max-w-[600px] mx-auto border-b border-white/10 h-20 overflow-hidden">

        {/* Logo — sized to comfortably fill the header's fixed height
            (h-20 = 80px) with a little breathing room, so it reads large
            without ever spilling past the header's bottom edge regardless
            of the source image's aspect ratio. overflow-hidden on the
            header is the real safety net here. */}
        <div
          className="cursor-pointer shrink-0 h-full flex items-center"
          onClick={() => { setSearchTerm(''); setSelectedCategory('All'); }}
        >
          <img src="/logo.jpeg" alt="Instadal" className="h-16 w-auto object-contain" />
        </div>

        {/* City selector — shows GPS badge if auto-detected */}
        <button
          onClick={() => setLocationModal(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl hover:bg-white/10 transition-colors"
        >
          <svg fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor"
            className="w-3.5 h-3.5 text-orange-400 shrink-0">
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
          </svg>
          <div className="text-left">
            <span className="text-[9px] text-gray-400 font-black block uppercase tracking-wider leading-none">
              Deliver to
            </span>
            <span className="text-xs font-black text-white flex items-center gap-1 leading-tight">
              {selectedCity || '…'}
              {showGpsBadge && (
                <span className="text-[8px] bg-orange-500 text-white px-1 py-0.5 rounded-full font-black leading-none">
                  GPS
                </span>
              )}
              <svg fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor"
                className="w-2.5 h-2.5 text-gray-400 shrink-0">
                <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
              </svg>
            </span>
          </div>
        </button>

        {/* Action buttons */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => router.push('/orders')}
            className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-gray-300 hover:text-white hover:bg-white/20 transition-colors"
          >
            <svg fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
              <path strokeLinecap="round" strokeLinejoin="round"
                d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>
              <rect x="9" y="3" width="6" height="4" rx="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6M9 16h4"/>
            </svg>
          </button>

          <button
            onClick={() => router.push('/checkout')}
            className={
              totalCartItems > 0
                ? 'bg-orange-500 hover:bg-orange-400 text-white px-3 py-2 rounded-full text-xs font-black flex items-center gap-1.5 transition-colors'
                : 'w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-gray-300 hover:text-white hover:bg-white/20 transition-colors'
            }
          >
            <svg fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-5 h-5">
              <path strokeLinecap="round" strokeLinejoin="round"
                d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 0 0-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 0 0-16.536-1.84M7.5 14.25 5.106 5.272M6 20.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm12.75 0a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />
            </svg>
            {totalCartItems > 0 && totalCartItems}
          </button>
        </div>
      </header>

      {/* ── MAIN CONTENT ──────────────────────────────────────────────────────── */}
      <main className="max-w-[600px] mx-auto px-4 py-4 space-y-6">

        {/* GPS auto-detect banner — shown once until user explicitly confirms city */}
        {showGpsBadge && (
          <div className="bg-orange-50 border border-orange-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-orange-500 text-base">📍</span>
              <div>
                <p className="text-xs font-black text-orange-800">Delivering to {selectedCity}</p>
                <p className="text-[10px] text-orange-600">Auto-detected from your location</p>
              </div>
            </div>
            <button
              onClick={() => handleCitySelect(selectedCity)}
              className="text-[10px] font-black text-white bg-orange-500 px-3 py-1.5 rounded-full whitespace-nowrap hover:bg-orange-600 transition-colors"
            >
              Confirm ✓
            </button>
          </div>
        )}

        {/* Banner Carousel — real horizontal scroll-snap track (swipeable),
            with auto-advance and tap-to-shop on banners that have a link. */}
        <div className="relative w-full">
          <div
            ref={bannerTrackRef}
            onScroll={handleBannerScroll}
            onTouchStart={handleBannerTouchStart}
            onMouseDown={handleBannerTouchStart}
            className="flex w-full h-36 overflow-x-auto snap-x snap-mandatory rounded-3xl scrollbar-none"
            style={{ scrollBehavior: 'smooth' }}
          >
            {banners.map((b) => {
              const isClickable = (b.link_type === 'vendor' || b.link_type === 'url') && b.link_target;
              return (
                <div
                  key={b.id}
                  onClick={() => isClickable && handleBannerTap(b)}
                  className={
                    'relative w-full h-36 shrink-0 snap-center flex flex-col justify-center text-white overflow-hidden ' +
                    (isClickable ? 'cursor-pointer' : '')
                  }
                >
                  {b.image_url
                    ? <img
                        src={b.image_url}
                        alt={b.title || 'Instadal'}
                        draggable={false}
                        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                        style={{ objectPosition: b.image_position || '50% 50%' }}
                      />
                    : <div className={'absolute inset-0 ' + (b.bg_class || 'bg-gradient-to-r from-orange-500 to-amber-600')} />
                  }
                  {/* Subtle bottom scrim so text/CTA stay legible over any image */}
                  {(b.title || b.subtitle || isClickable) && (
                    <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent pointer-events-none" />
                  )}
                  {(b.title || b.subtitle || isClickable) && (
                    <div className="relative z-10 px-6 flex items-end justify-between gap-3 h-full pb-4 pt-4">
                      <div className="min-w-0">
                        {b.title && <p className="font-black text-lg leading-tight drop-shadow-sm">{b.title}</p>}
                        {b.subtitle && <p className="text-xs mt-1 opacity-90 leading-snug">{b.subtitle}</p>}
                      </div>
                      {isClickable && (
                        <span className="shrink-0 bg-white text-gray-900 text-[10px] font-black px-3 py-1.5 rounded-full whitespace-nowrap shadow-lg">
                          {b.link_type === 'vendor' ? 'Shop now →' : 'View →'}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {banners.length > 1 && (
            <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex gap-1.5 z-20">
              {banners.map((_, i) => (
                <button
                  key={i}
                  onClick={() => goToBannerSlide(i)}
                  className={'rounded-full transition-all ' + (i === currentSlide ? 'bg-white w-3 h-1.5' : 'bg-white/40 w-1.5 h-1.5')}
                />
              ))}
            </div>
          )}
        </div>

        {/* Search */}
        <div className="relative">
          <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4"
            fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
          </svg>
          <input
            type="text"
            placeholder="Search stores or dishes..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-gray-50 border border-gray-100 rounded-2xl py-3 pl-10 pr-4 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-orange-300 focus:bg-white transition-colors"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 font-black text-lg leading-none"
            >
              ×
            </button>
          )}
        </div>

        {/* Category pills */}
        {!searchTerm && (
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={
                  'text-xs font-black px-4 py-2 rounded-full whitespace-nowrap transition-colors ' +
                  (selectedCategory === cat
                    ? 'bg-orange-600 text-white'
                    : 'bg-gray-50 text-gray-600 hover:bg-gray-100')
                }
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {/* Deep search results */}
        {searchTerm && searchProducts.length > 0 ? (
          <div>
            <h3 className="text-sm font-black text-gray-950 mb-3">
              Products matching &quot;{searchTerm}&quot;
            </h3>
            <div className="grid grid-cols-2 gap-3">
              {searchProducts.map(item => {
                const isGlowing = glowing[item.id];
                return (
                  <div
                    key={item.id + item.vendorId}
                    className="bg-white border border-gray-100 rounded-2xl p-3 flex flex-col gap-2"
                  >
                    {(item.image_urls && item.image_urls[0]) && (
                      <div className="w-full h-24 rounded-xl overflow-hidden bg-gray-50">
                        <img
                          src={item.image_urls[0]}
                          alt={item.name}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      </div>
                    )}
                    <div className="flex-1">
                      <p className="text-xs font-black text-gray-900 leading-tight">{item.name}</p>
                      <p className="text-[9px] text-orange-500 font-bold mt-0.5">{item.vendorName}</p>
                      {item.description && (
                        <p className="text-[9px] text-gray-400 line-clamp-1 mt-0.5">{item.description}</p>
                      )}
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-black text-orange-600">
                        ₦{(item.customer_price || 0).toLocaleString()}
                      </span>
                      <button
                        onClick={() => addItem(
                          { id: item.id, name: item.name, price: item.customer_price },
                          { id: item.vendorId, latitude: item.vendorLat, longitude: item.vendorLng }
                        )}
                        className={
                          'w-6 h-6 rounded-full text-xs font-black flex items-center justify-center transition-all ' +
                          (isGlowing ? 'bg-green-600 text-white scale-110' : 'bg-orange-50 text-orange-600')
                        }
                      >
                        {isGlowing ? '✓' : '+'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : searchTerm && searchProducts.length === 0 ? (
          <p className="text-xs font-bold text-gray-400 bg-gray-50 p-4 rounded-xl text-center">
            No products match &quot;{searchTerm}&quot;
          </p>
        ) : (
          // Main vendor feed
          <div className="space-y-4">
            <h3 className="text-sm font-black text-gray-950 tracking-tight">
              {loading
                ? 'Finding stores near you…'
                : `Active Stores in ${selectedCity}`}
            </h3>

            {loading ? (
              <div className="grid grid-cols-1 gap-5">
                {[1, 2, 3].map(i => (
                  <div key={i} className="bg-gray-50 rounded-3xl h-48 animate-pulse" />
                ))}
              </div>
            ) : filteredVendors.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-gray-400 text-xs font-bold">
                  {closedCount + closingSoonCount > 0
                    ? `${closedCount + closingSoonCount} vendor${closedCount + closingSoonCount === 1 ? '' : 's'} in ${selectedCity} ${closedCount + closingSoonCount === 1 ? 'is' : 'are'} closed right now.`
                    : `No vendors registered in ${selectedCity} yet.`}
                </p>
                <p className="text-gray-300 text-xs mt-1">Try switching your delivery zone.</p>
                <button
                  onClick={() => setLocationModal(true)}
                  className="mt-3 text-xs font-black text-orange-600 hover:underline"
                >
                  Change city →
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5">
                {filteredVendors.map(v => {
                  const isClosed      = v.status === 'closed';
                  const isClosingSoon = v.status === 'closing_soon';
                  return (
                    <div
                      key={v.id}
                      onClick={() => {
                        if (isClosed) {
                          setScheduleVendor(v);
                          setScheduleError('');
                          setScheduleModal(true);
                        } else {
                          router.push('/store/' + v.id);
                        }
                      }}
                      className={
                        'bg-white border rounded-3xl overflow-hidden cursor-pointer transition-colors group ' +
                        (isClosed ? 'border-gray-100 opacity-60' : 'border-gray-100 hover:border-orange-200')
                      }
                    >
                      <div className="h-40 w-full overflow-hidden bg-gray-50 relative">
                        {v.logo_url
                          ? <img
                              src={v.logo_url}
                              alt={v.name}
                              className={'w-full h-full object-cover ' + (isClosed ? 'grayscale' : '')}
                              loading="lazy"
                            />
                          : <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-orange-50 to-amber-50">
                              <svg width="48" height="48" fill="none" stroke="#fdba74"
                                strokeWidth="1" viewBox="0 0 24 24">
                                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                                <polyline points="9 22 9 12 15 12 15 22"/>
                              </svg>
                            </div>
                        }
                        <div className="absolute top-3 right-3 flex gap-1.5">
                          {isClosed && (
                            <span className="text-[9px] font-black bg-gray-900/90 text-white px-2.5 py-1 rounded-full">
                              Closed
                            </span>
                          )}
                          {isClosingSoon && (
                            <span className="text-[9px] font-black bg-amber-500/90 text-white px-2.5 py-1 rounded-full">
                              Closing Soon
                            </span>
                          )}
                          <span className="text-[9px] font-black bg-white/90 text-gray-900 px-2.5 py-1 rounded-full">
                            {v.products.length} items
                          </span>
                        </div>
                      </div>
                      <div className="p-4 flex justify-between items-center">
                        <div>
                          <h4 className="font-black text-gray-950 text-sm tracking-tight">{v.name}</h4>
                          <p className="text-xs text-gray-400 font-bold">
                            {v.category} · {v.prep_time_minutes || 30}–{(v.prep_time_minutes || 30) + 15} min
                          </p>
                          {isClosed ? (
                            <p className="text-[10px] text-gray-400 mt-0.5">
                              Opens {v.opens_at || '8:00 AM'} · Tap to schedule an order
                            </p>
                          ) : isClosingSoon ? (
                            <p className="text-[10px] text-amber-600 font-bold mt-0.5">
                              Last orders closing soon
                            </p>
                          ) : v.description ? (
                            <p className="text-[10px] text-gray-400 mt-0.5 line-clamp-1">{v.description}</p>
                          ) : null}
                        </div>
                        <div className={
                          'w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 ' +
                          (isClosed ? 'bg-gray-100 text-gray-500' : 'bg-orange-50 text-orange-600')
                        }>
                          {isClosed ? '⏰' : '→'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* ── CITY MODAL ────────────────────────────────────────────────────────── */}
      {locationModal && (
        <div className="fixed inset-0 bg-gray-950/60 z-50 flex items-end sm:items-center justify-center backdrop-blur-sm">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-6 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5">
              <div>
                <h3 className="font-black text-base text-gray-900">Select Delivery City</h3>
                {gpsCity && (
                  <p className="text-[10px] text-orange-500 font-bold mt-0.5">
                    📍 Detected: {gpsCity}
                  </p>
                )}
              </div>
              <button
                onClick={() => setLocationModal(false)}
                className="text-2xl text-gray-400 leading-none hover:text-gray-700"
              >
                &times;
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {cities.map(city => (
                <button
                  key={city}
                  onClick={() => handleCitySelect(city)}
                  className={
                    'w-full text-left text-xs font-black p-3 rounded-xl transition-colors flex items-center gap-2 ' +
                    (selectedCity === city
                      ? 'bg-orange-600 text-white'
                      : 'bg-gray-50 text-gray-700 hover:bg-gray-100')
                  }
                >
                  {gpsCity === city && selectedCity !== city && (
                    <span className="text-orange-500 text-[8px]">📍</span>
                  )}
                  {city}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── SCHEDULE ORDER MODAL ──────────────────────────────────────────────────
          Shown when a customer taps a closed vendor (or one in its
          closing_soon cutoff window). Lets them pick a delivery time and
          proceeds to that vendor's store page — they can still browse and
          add items, but checkout will show their requested time and the
          order is flagged as scheduled rather than rejected outright.
      ────────────────────────────────────────────────────────────────────────── */}
      {scheduleModal && scheduleVendor && (
        <div className="fixed inset-0 bg-gray-950/60 z-50 flex items-end sm:items-center justify-center backdrop-blur-sm">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-6 shadow-xl">
            <div className="flex justify-between items-start mb-1">
              <div>
                <h3 className="font-black text-base text-gray-900">{scheduleVendor.name} is closed</h3>
                <p className="text-xs text-gray-400 mt-1">
                  Opens {scheduleVendor.opens_at || '8:00 AM'} · Schedule your order for when they&apos;re back
                </p>
              </div>
              <button
                onClick={() => { setScheduleModal(false); setScheduleVendor(null); }}
                className="text-2xl text-gray-400 leading-none hover:text-gray-700 shrink-0"
              >
                &times;
              </button>
            </div>

            <div className="mt-5 space-y-3">
              <div>
                <label className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-1.5 block">
                  I want my order delivered by
                </label>
                <input
                  type="datetime-local"
                  id="schedule-datetime-input"
                  ref={scheduleInputRef}
                  min={new Date(Date.now() + 15 * 60000).toISOString().slice(0, 16)}
                  onChange={() => setScheduleError('')}
                  onClick={(e) => { if (e.target.showPicker) { try { e.target.showPicker(); } catch {} } }}
                  className={
                    'w-full bg-gray-50 border rounded-xl px-4 py-3 text-sm text-gray-900 focus:outline-none transition-colors ' +
                    (scheduleError ? 'border-red-300 focus:border-red-400' : 'border-gray-200 focus:border-orange-300')
                  }
                />
                {scheduleError && (
                  <p className="text-[10px] font-bold text-red-500 mt-1.5">{scheduleError}</p>
                )}
              </div>

              <button
                onClick={() => {
                  const input = scheduleInputRef.current;
                  const val = input ? input.value : '';
                  if (!val) {
                    setScheduleError('Pick a delivery date and time first — tap the box above.');
                    return;
                  }
                  try {
                    localStorage.setItem('instadal_scheduled_for', new Date(val).toISOString());
                    localStorage.setItem('instadal_scheduled_vendor', scheduleVendor.name);
                  } catch {
                    // Storage can fail in some restrictive PWA/webview contexts —
                    // don't let that silently block the customer from browsing.
                  }
                  setScheduleError('');
                  setScheduleModal(false);
                  setScheduleVendor(null);
                  router.push('/store/' + scheduleVendor.id);
                }}
                className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-2xl transition-colors"
              >
                Browse Menu & Schedule →
              </button>

              <p className="text-[10px] text-gray-400 text-center leading-relaxed">
                You can still browse {scheduleVendor.name}&apos;s full menu now. Your order won&apos;t be sent to the vendor until closer to your scheduled time.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ── DAL — AI ORDERING ASSISTANT ──────────────────────────────────────────
          Mounted only after splash has finished and vendors have loaded, so
          Dal always has real menu context the moment a user opens it.
          locationSource tells Dal HOW the city was determined, so its
          greeting can acknowledge GPS auto-detection naturally.
      ────────────────────────────────────────────────────────────────────────── */}
      {!showSplash && !loading && (
        <DalWidget
          vendors={vendors}
          city={selectedCity}
          closedCount={closedCount}
          locationSource={
            showGpsBadge ? 'gps' : (selectedCity ? 'manual' : 'unknown')
          }
        />
      )}
    </div>
  );
}
