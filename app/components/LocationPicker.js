"use client";
import React, { useState, useEffect, useRef, useCallback } from 'react';

// ─────────────────────────────────────────────────────────────────────────────
// LOCATION PICKER — precise, pin-accurate delivery location
//
// WHY THIS EXISTS:
// Before this, "manual" address entry was a free-text box — a customer
// could type anything, including a wrong street or a vague description,
// and there was no way to catch it. GPS mode trusted the device's raw
// coordinates blindly, which can be off by tens or hundreds of meters
// indoors or in dense areas (common in Nigerian cities).
//
// This component fixes both: it's a map with a fixed center pin (the
// classic Uber/Bolt pattern — you drag the MAP, the pin stays centered,
// which is more reliable on mobile than dragging a marker). The address
// shown is always reverse-geocoded from the exact pin position, and the
// lat/lng that gets submitted with the order is always the exact pin
// position too — never a typed guess.
//
// PROVIDERS (free, no API key required):
//   - Map tiles: OpenStreetMap standard tile server
//   - Search + reverse geocoding: Nominatim (OSM's free geocoder)
//
// Nominatim's usage policy caps free use at ~1 request/second and asks for
// a descriptive User-Agent/Referer, which browsers send automatically, and
// debouncing search input keeps us well under that. For higher production
// volume later, swapping in Google Places/Geocoding (or Mapbox) is a
// drop-in replacement — only the two fetch calls below would need to change.
// ─────────────────────────────────────────────────────────────────────────────

let leafletPromise = null;
function loadLeaflet() {
  if (!leafletPromise) {
    leafletPromise = import('leaflet').then((mod) => {
      // Leaflet's default marker icons reference image files via relative
      // paths that don't survive bundling — point them at a CDN instead.
      const L = mod.default || mod;
      delete L.Icon.Default.prototype._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
        iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
        shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
      });
      return L;
    });
  }
  return leafletPromise;
}

const AWKA_LAT = 6.2104;
const AWKA_LNG = 7.0699;

function formatAddress(d) {
  const a = d.address || {};
  const parts = [
    a.road || a.pedestrian || a.footway || '',
    a.suburb || a.neighbourhood || a.village || '',
    a.city || a.town || a.county || '',
    a.state || '',
  ].filter(Boolean);
  return parts.join(', ') || d.display_name || '';
}

/**
 * @param initialCoords {lat, lng} | null — where to center the map on open
 * @param onConfirm     ({ lat, lng, address }) => void
 * @param onClose        () => void
 */
export default function LocationPicker({ initialCoords, onConfirm, onClose }) {
  const mapRef        = useRef(null);
  const mapInstance    = useRef(null);
  const [ready, setReady]           = useState(false);
  const [centerAddress, setCenterAddress] = useState('Move the map to set your location…');
  const [centerCity,    setCenterCity]    = useState(null);
  const [resolving, setResolving]   = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching]   = useState(false);
  const [locating, setLocating]     = useState(false);
  const [accuracyM, setAccuracyM]   = useState(null);
  const debounceRef = useRef(null);

  const reverseGeocode = useCallback(async (lat, lng) => {
    setResolving(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`,
        { headers: { 'Accept-Language': 'en' } }
      );
      const d = await res.json();
      setCenterAddress(formatAddress(d) || `${lat.toFixed(5)}, ${lng.toFixed(5)}`);
      const a = d.address || {};
      setCenterCity(a.city || a.town || a.county || null);
    } catch {
      setCenterAddress(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    } finally {
      setResolving(false);
    }
  }, []);

  // ── Initialize map once ──────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    let map;

    loadLeaflet().then((L) => {
      if (cancelled || !mapRef.current || mapInstance.current) return;

      const start = initialCoords || { lat: AWKA_LAT, lng: AWKA_LNG };
      map = L.map(mapRef.current, { zoomControl: false }).setView([start.lat, start.lng], 17);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);
      L.control.zoom({ position: 'bottomright' }).addTo(map);

      mapInstance.current = map;
      setReady(true);
      reverseGeocode(start.lat, start.lng);

      map.on('moveend', () => {
        const c = map.getCenter();
        reverseGeocode(c.lat, c.lng);
      });
    });

    return () => {
      cancelled = true;
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Search-as-you-type (debounced) ───────────────────────────────────────
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!searchQuery.trim() || searchQuery.trim().length < 3) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(searchQuery)}&countrycodes=ng&format=json&limit=6`,
          { headers: { 'Accept-Language': 'en' } }
        );
        const d = await res.json();
        setSearchResults(Array.isArray(d) ? d : []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 450);
    return () => clearTimeout(debounceRef.current);
  }, [searchQuery]);

  const flyTo = (lat, lng) => {
    if (mapInstance.current) {
      mapInstance.current.setView([lat, lng], 17, { animate: true });
    }
    setSearchResults([]);
    setSearchQuery('');
  };

  const handleSelectResult = (r) => flyTo(parseFloat(r.lat), parseFloat(r.lon));

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setAccuracyM(Math.round(pos.coords.accuracy));
        flyTo(pos.coords.latitude, pos.coords.longitude);
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleConfirm = () => {
    if (!mapInstance.current) return;
    const c = mapInstance.current.getCenter();
    onConfirm({ lat: c.lat, lng: c.lng, address: centerAddress, city: centerCity });
  };

  return (
    <div className="fixed inset-0 z-[1000] bg-black/40 flex items-end sm:items-center sm:justify-center">
      <div className="bg-white w-full sm:max-w-md sm:rounded-2xl rounded-t-2xl overflow-hidden flex flex-col" style={{ height: 'min(640px, 92vh)' }}>

        {/* Search bar */}
        <div className="p-3 border-b border-gray-100 relative shrink-0">
          <div className="flex items-center gap-2">
            <div className="flex-1 relative">
              <input
                autoFocus
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search street, area…"
                className="w-full bg-gray-100 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-orange-300"
              />
              {searching && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-orange-400 border-t-transparent animate-spin" />
              )}
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 shrink-0 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 text-lg font-bold"
              aria-label="Close"
            >
              ×
            </button>
          </div>

          {searchResults.length > 0 && (
            <div className="absolute left-3 right-3 top-full mt-1 bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden z-10 max-h-60 overflow-y-auto">
              {searchResults.map((r, i) => (
                <button
                  key={i}
                  onClick={() => handleSelectResult(r)}
                  className="w-full text-left px-4 py-2.5 text-xs text-gray-700 hover:bg-orange-50 border-b border-gray-50 last:border-0"
                >
                  {r.display_name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Map */}
        <div className="relative flex-1 min-h-0">
          <div ref={mapRef} className="absolute inset-0" />

          {/* Fixed center pin */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full z-[500] flex flex-col items-center">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none">
              <path d="M12 0C7.6 0 4 3.6 4 8c0 5.4 8 16 8 16s8-10.6 8-16c0-4.4-3.6-8-8-8z" fill="#f97316" />
              <circle cx="12" cy="8" r="3" fill="white" />
            </svg>
          </div>

          {/* Use my location button */}
          <button
            onClick={handleUseMyLocation}
            disabled={locating}
            className="absolute bottom-4 right-4 z-[500] w-11 h-11 rounded-full bg-black shadow-lg flex items-center justify-center"
            aria-label="Use my current location"
          >
            {locating ? (
              <div className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2v3M12 19v3M2 12h3M19 12h3" strokeLinecap="round" />
              </svg>
            )}
          </button>

          {!ready && (
            <div className="absolute inset-0 bg-gray-100 flex items-center justify-center">
              <div className="w-6 h-6 rounded-full border-2 border-orange-400 border-t-transparent animate-spin" />
            </div>
          )}
        </div>

        {/* Confirm bar */}
        <div className="p-4 border-t border-gray-100 shrink-0 bg-white">
          <div className="flex items-start gap-2 mb-3">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="#f97316" className="mt-0.5 shrink-0">
              <path d="M12 0C7.6 0 4 3.6 4 8c0 5.4 8 16 8 16s8-10.6 8-16c0-4.4-3.6-8-8-8z" />
            </svg>
            <p className="text-xs text-gray-700 leading-snug">
              {resolving ? 'Finding address…' : centerAddress}
              {accuracyM !== null && (
                <span className="block text-[10px] text-gray-400 mt-0.5">GPS accuracy: ~{accuracyM}m — drag the map to fine-tune the pin if needed</span>
              )}
            </p>
          </div>
          <button
            onClick={handleConfirm}
            disabled={!ready || resolving}
            className="w-full bg-orange-500 disabled:bg-gray-300 text-white font-bold py-3 rounded-xl text-sm flex items-center justify-center gap-2"
          >
            Confirm Location
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
              <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
