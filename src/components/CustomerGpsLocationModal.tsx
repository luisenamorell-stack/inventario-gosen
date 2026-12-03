import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapPin,
  Navigation,
  Crosshair,
  CheckCircle2,
  X,
  RefreshCw,
  ExternalLink,
  AlertCircle,
  Compass,
  Search,
  Layers,
  Phone,
  User,
  Sparkles,
} from 'lucide-react';
import { SaleRecord, CreditAccountControlMeta } from '../types';

export interface CapturedGpsData {
  lat: number;
  lng: number;
  accuracy?: number;
  formattedAddress: string;
  plusCode?: string;
}

export interface MapPlaceSearchResult {
  displayName: string;
  lat: number;
  lng: number;
  type?: string;
  address?: Record<string, string>;
}

export async function reverseGeocodeCoordinates(
  lat: number,
  lng: number
): Promise<{ formattedAddress: string; plusCode?: string }> {
  try {
    const resp = await fetch(
      `/api/maps/reverse-geocode?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(
        String(lng)
      )}`
    );
    if (resp.ok) {
      const data = await resp.json();
      if (data?.formattedAddress) {
        return {
          formattedAddress: String(data.formattedAddress),
          plusCode: data.plusCode ? String(data.plusCode) : undefined,
        };
      }
    }
  } catch (err) {
    console.warn('Error consulting reverse geocode endpoint:', err);
  }
  return {
    formattedAddress: `Ubicación GPS (${lat.toFixed(6)}, ${lng.toFixed(6)})`,
  };
}

export async function searchPlacesByQuery(query: string): Promise<MapPlaceSearchResult[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  try {
    const resp = await fetch(`/api/maps/search?q=${encodeURIComponent(clean)}&countrycodes=hn`);
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data?.results)) {
        return data.results.filter(
          (item: any) =>
            typeof item?.lat === 'number' &&
            typeof item?.lng === 'number' &&
            !Number.isNaN(item.lat) &&
            !Number.isNaN(item.lng)
        );
      }
    }
  } catch (err) {
    console.warn('Error searching map places:', err);
  }
  return [];
}

/**
 * Extracts latitude/longitude from plain coordinates ("14.0818, -87.2068")
 * or shared Google Maps / WhatsApp / Waze / Apple Maps links.
 */
export function parseCoordinatesFromInput(rawInput: string): { lat: number; lng: number } | null {
  const text = rawInput.trim();
  if (!text) return null;

  const isValidCoord = (lat: number, lng: number) =>
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0);

  // Pattern 1: !3dLAT!4dLNG (Google Maps place URLs)
  const bangMatch = text.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/i);
  if (bangMatch) {
    const lat = Number(bangMatch[1]);
    const lng = Number(bangMatch[2]);
    if (isValidCoord(lat, lng)) return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  }

  // Pattern 2: @lat,lng or q=lat,lng or ll=lat,lng or destination=lat,lng or query=lat,lng
  const paramMatch = text.match(
    /(?:@|[?&](?:q|ll|query|destination|center|daddr|sll)=)(-?\d{1,2}\.\d+)\s*[,+%2C\s]+\s*(-?\d{1,3}\.\d+)/i
  );
  if (paramMatch) {
    const lat = Number(paramMatch[1]);
    const lng = Number(paramMatch[2]);
    if (isValidCoord(lat, lng)) return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  }

  // Pattern 3: Plain lat, lng or lat lng
  const plainMatch = text.match(/^(-?\d{1,2}\.\d+)\s*[,\s;]+\s*(-?\d{1,3}\.\d+)$/);
  if (plainMatch) {
    const lat = Number(plainMatch[1]);
    const lng = Number(plainMatch[2]);
    if (isValidCoord(lat, lng)) return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  }

  return null;
}

export function captureDeviceGpsLocation(): Promise<{
  lat: number;
  lng: number;
  accuracy: number;
}> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Tu dispositivo o navegador no soporta geolocalización GPS.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
      },
      (err) => {
        if (err.code === 1) {
          reject(
            new Error(
              'Permiso de ubicación denegado. Puedes marcar el punto directamente tocando el mapa o buscando la colonia.'
            )
          );
        } else if (err.code === 2) {
          reject(
            new Error(
              'Señal GPS no disponible en este dispositivo. Toca cualquier punto del mapa para colocar el marcador del cliente.'
            )
          );
        } else {
          reject(
            new Error(
              'Tiempo agotado al obtener señal GPS. Puedes colocar el punto manualmente tocando el mapa.'
            )
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  });
}

function createPinDivIcon(colorHex: string = '#059669', ringHex: string = '#064e3b', scale: number = 1) {
  const width = Math.round(34 * scale);
  const height = Math.round(44 * scale);
  return L.divIcon({
    className: 'custom-leaflet-customer-pin',
    html: `<div style="width:${width}px;height:${height}px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 5px rgba(15,23,42,0.42));cursor:grab;">
      <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 34 44" fill="none">
        <path d="M17 2C8.71573 2 2 8.71573 2 17C2 28.25 17 42 17 42C17 42 32 28.25 32 17C32 8.71573 25.2843 2 17 2Z" fill="${colorHex}" stroke="${ringHex}" stroke-width="2.5"/>
        <circle cx="17" cy="16.5" r="6" fill="#FFFFFF"/>
      </svg>
    </div>`,
    iconSize: [width, height],
    iconAnchor: [Math.round(width / 2), height],
    popupAnchor: [0, -height + 4],
  });
}

function buildTileLayerGroup(mode: 'streets' | 'satellite'): L.LayerGroup {
  if (mode === 'satellite') {
    const imagery = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: 'Imágenes Satelitales © Esri',
      }
    );
    const labels = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        opacity: 0.9,
      }
    );
    return L.layerGroup([imagery, labels]);
  }
  const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap',
  });
  return L.layerGroup([osm]);
}

const DEFAULT_HONDURAS_CENTER = { lat: 14.0818, lng: -87.2068 };

const QUICK_HONDURAS_CITIES = [
  { label: 'Tegucigalpa', lat: 14.0818, lng: -87.2068 },
  { label: 'San Pedro Sula', lat: 15.5042, lng: -88.025 },
  { label: 'La Ceiba', lat: 15.7702, lng: -86.7918 },
  { label: 'Choluteca', lat: 13.3003, lng: -87.1908 },
  { label: 'Comayagua', lat: 14.4514, lng: -87.6375 },
  { label: 'El Progreso', lat: 15.4, lng: -87.8 },
];

export interface CustomerGpsLocationModalProps {
  sale?: SaleRecord | null;
  controlMeta?: CreditAccountControlMeta;
  customerNameOverride?: string;
  subtitleOverride?: string;
  initialCoords?: { lat: number; lng: number; accuracy?: number } | null;
  initialAddress?: string;
  currentUserName: string;
  onClose: () => void;
  onSaveGpsAddress: (payload: {
    addressOrRoute: string;
    lat: number;
    lng: number;
    accuracy?: number;
    formattedAddress: string;
    plusCode?: string;
  }) => Promise<void> | void;
  showToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

export const CustomerGpsLocationModal: React.FC<CustomerGpsLocationModalProps> = ({
  sale,
  controlMeta,
  customerNameOverride,
  subtitleOverride,
  initialCoords,
  initialAddress,
  currentUserName,
  onClose,
  onSaveGpsAddress,
  showToast,
}) => {
  const existingLat =
    typeof initialCoords?.lat === 'number'
      ? initialCoords.lat
      : controlMeta?.customerGpsLat;
  const existingLng =
    typeof initialCoords?.lng === 'number'
      ? initialCoords.lng
      : controlMeta?.customerGpsLng;
  const hasExistingCoords =
    typeof existingLat === 'number' &&
    !Number.isNaN(existingLat) &&
    typeof existingLng === 'number' &&
    !Number.isNaN(existingLng);

  const displayCustomerName =
    (customerNameOverride || sale?.customerName || '').trim() || 'Cliente';
  const displaySubtitle =
    subtitleOverride ||
    (sale ? `${displayCustomerName} • Factura ${sale.saleNumber}` : displayCustomerName);

  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(() =>
    hasExistingCoords ? { lat: existingLat!, lng: existingLng! } : null
  );
  const [mapLayerMode, setMapLayerMode] = useState<'streets' | 'satellite'>('streets');
  const [accuracy, setAccuracy] = useState<number | undefined>(
    initialCoords?.accuracy ?? controlMeta?.customerGpsAccuracy
  );
  const [formattedAddress, setFormattedAddress] = useState<string>(
    controlMeta?.customerGpsFormattedAddress || ''
  );
  const [plusCode, setPlusCode] = useState<string>(controlMeta?.customerGpsPlusCode || '');
  const [addressOrRouteInput, setAddressOrRouteInput] = useState<string>(
    initialAddress ?? controlMeta?.customerAddressOrRoute ?? sale?.customerAddress ?? ''
  );
  const [referenceNotes, setReferenceNotes] = useState<string>('');
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [isReverseGeocoding, setIsReverseGeocoding] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Search / paste link state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<MapPlaceSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState<boolean>(false);

  // Leaflet refs
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const updateSelectedCoordinates = useCallback(
    async (
      newLat: number,
      newLng: number,
      options?: { newAccuracy?: number; panToPoint?: boolean; zoom?: number; overwriteAddress?: boolean }
    ) => {
      const cleanLat = Number(newLat.toFixed(6));
      const cleanLng = Number(newLng.toFixed(6));
      setCoords({ lat: cleanLat, lng: cleanLng });
      setAccuracy(options?.newAccuracy);
      setGpsError(null);

      if (options?.panToPoint && mapInstanceRef.current) {
        const currentZoom = mapInstanceRef.current.getZoom();
        const targetZoom = options.zoom ?? Math.max(currentZoom, 16);
        mapInstanceRef.current.setView([cleanLat, cleanLng], targetZoom, { animate: true });
      }

      setIsReverseGeocoding(true);
      try {
        const geo = await reverseGeocodeCoordinates(cleanLat, cleanLng);
        setFormattedAddress(geo.formattedAddress);
        if (geo.plusCode) setPlusCode(geo.plusCode);
        setAddressOrRouteInput((prev) => {
          const cleanPrev = prev.trim();
          if (
            options?.overwriteAddress ||
            !cleanPrev ||
            cleanPrev.startsWith('Ubicación GPS')
          ) {
            return geo.formattedAddress;
          }
          return cleanPrev;
        });
      } finally {
        setIsReverseGeocoding(false);
      }
    },
    []
  );

  // Keep latest callback ref for Leaflet event listeners
  const updateCoordsRef = useRef(updateSelectedCoordinates);
  useEffect(() => {
    updateCoordsRef.current = updateSelectedCoordinates;
  }, [updateSelectedCoordinates]);

  // Initialize Leaflet Map once on mount
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapInstanceRef.current) return;

    const initialCenter: [number, number] = hasExistingCoords
      ? [existingLat!, existingLng!]
      : [DEFAULT_HONDURAS_CENTER.lat, DEFAULT_HONDURAS_CENTER.lng];
    const initialZoom = hasExistingCoords ? 17 : 12;

    const map = L.map(container, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: true,
      attributionControl: true,
    });

    const initialTiles = buildTileLayerGroup('streets');
    initialTiles.addTo(map);
    tileGroupRef.current = initialTiles;

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const { lat, lng } = ev.latlng;
      updateCoordsRef.current(lat, lng, { newAccuracy: undefined, panToPoint: false });
    });

    mapInstanceRef.current = map;

    const t1 = window.setTimeout(() => map.invalidateSize(), 120);
    const t2 = window.setTimeout(() => map.invalidateSize(), 400);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      map.remove();
      mapInstanceRef.current = null;
      tileGroupRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch tile layers (Streets vs Satellite)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileGroupRef.current) {
      map.removeLayer(tileGroupRef.current);
    }
    const nextGroup = buildTileLayerGroup(mapLayerMode);
    nextGroup.addTo(map);
    tileGroupRef.current = nextGroup;
  }, [mapLayerMode]);

  // Sync draggable pin marker with coords state
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (!coords) {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
      return;
    }

    if (!markerRef.current) {
      const marker = L.marker([coords.lat, coords.lng], {
        draggable: true,
        icon: createPinDivIcon('#059669', '#064e3b', 1.08),
        title: `${displayCustomerName} — Arrastra para ajustar el punto`,
      }).addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        updateCoordsRef.current(pos.lat, pos.lng, { newAccuracy: undefined, panToPoint: false });
      });

      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([coords.lat, coords.lng]);
    }
  }, [coords, displayCustomerName]);

  const handleCaptureGpsNow = useCallback(async () => {
    setIsLocating(true);
    setGpsError(null);
    try {
      const pos = await captureDeviceGpsLocation();
      await updateSelectedCoordinates(pos.lat, pos.lng, {
        newAccuracy: pos.accuracy,
        panToPoint: true,
        zoom: 17,
      });
      showToast(
        `¡Ubicación GPS capturada! Precisión: ±${pos.accuracy}m`,
        'success'
      );
    } catch (err: any) {
      const msg = err?.message || 'No se pudo obtener la ubicación GPS del dispositivo.';
      setGpsError(msg);
      showToast(msg, 'warning');
    } finally {
      setIsLocating(false);
    }
  }, [showToast, updateSelectedCoordinates]);

  const handleSearchOrParse = async () => {
    const text = searchQuery.trim();
    if (!text) return;

    // 1. Check if user pasted coordinates or a WhatsApp / Google Maps URL
    const parsed = parseCoordinatesFromInput(text);
    if (parsed) {
      setShowSearchDropdown(false);
      setSearchResults([]);
      await updateSelectedCoordinates(parsed.lat, parsed.lng, {
        panToPoint: true,
        zoom: 17,
        overwriteAddress: !addressOrRouteInput.trim(),
      });
      showToast(
        `📍 Punto colocado desde enlace/coordenadas (${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)})`,
        'success'
      );
      return;
    }

    // 2. Otherwise search OpenStreetMap Nominatim via server proxy
    setIsSearching(true);
    setShowSearchDropdown(true);
    try {
      const results = await searchPlacesByQuery(text);
      setSearchResults(results);
      if (results.length === 0) {
        showToast(
          'No se encontraron lugares con ese nombre. Puedes tocar el mapa directamente para marcar el punto.',
          'info'
        );
      }
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectSearchResult = async (result: MapPlaceSearchResult) => {
    setShowSearchDropdown(false);
    setSearchQuery(result.displayName);
    await updateSelectedCoordinates(result.lat, result.lng, {
      panToPoint: true,
      zoom: 16,
      overwriteAddress: !addressOrRouteInput.trim(),
    });
  };

  const handleJumpToCity = (city: { label: string; lat: number; lng: number }) => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView([city.lat, city.lng], 13, { animate: true });
    }
  };

  const handleRecenterOnPin = () => {
    if (!mapInstanceRef.current) return;
    const target = coords || DEFAULT_HONDURAS_CENTER;
    mapInstanceRef.current.setView([target.lat, target.lng], coords ? 17 : 12, { animate: true });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coords) {
      showToast(
        'Primero toca cualquier punto del mapa, busca una colonia o presiona "Usar Mi GPS".',
        'warning'
      );
      return;
    }

    const baseAddr =
      addressOrRouteInput.trim() || formattedAddress || `GPS: ${coords.lat}, ${coords.lng}`;
    const finalAddr = referenceNotes.trim()
      ? `${baseAddr} — Ref: ${referenceNotes.trim()}`
      : baseAddr;

    setIsSaving(true);
    try {
      await onSaveGpsAddress({
        addressOrRoute: finalAddr,
        lat: coords.lat,
        lng: coords.lng,
        accuracy,
        formattedAddress: formattedAddress || finalAddr,
        plusCode: plusCode || undefined,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const currentLat = coords?.lat ?? DEFAULT_HONDURAS_CENTER.lat;
  const currentLng = coords?.lng ?? DEFAULT_HONDURAS_CENTER.lng;
  const googleMapsNavigationUrl = `https://www.google.com/maps/dir/?api=1&destination=${currentLat},${currentLng}`;
  const wazeNavigationUrl = `https://waze.com/ul?ll=${currentLat},${currentLng}&navigate=yes`;
  const appleMapsUrl = `https://maps.apple.com/?q=${currentLat},${currentLng}`;

  return (
    <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 z-[60] animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden max-h-[95vh] flex flex-col border border-emerald-200">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-emerald-700 via-teal-700 to-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-sm sm:text-base truncate">
                Marcar Punto de Ubicación en el Mapa
              </h3>
              <p className="text-[11px] text-emerald-100 truncate">{displaySubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-3.5 sm:p-5 overflow-y-auto space-y-3.5 scroll-container">
          {/* Search Bar + Paste WhatsApp Link / Coordinates + Use My GPS */}
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (!e.target.value.trim()) {
                      setShowSearchDropdown(false);
                      setSearchResults([]);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSearchOrParse();
                    }
                  }}
                  placeholder="Buscar colonia, barrio, ciudad o pegar link de Maps / WhatsApp..."
                  className="w-full pl-9 pr-20 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  onClick={handleSearchOrParse}
                  disabled={isSearching || !searchQuery.trim()}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white font-bold text-[11px] cursor-pointer"
                >
                  {isSearching ? '...' : 'Buscar'}
                </button>

                {showSearchDropdown && (searchResults.length > 0 || isSearching) && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-xl border border-slate-200 shadow-xl z-30 max-h-52 overflow-y-auto divide-y divide-slate-100">
                    {isSearching ? (
                      <div className="p-3 text-xs text-slate-500 flex items-center gap-2">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                        <span>Buscando ubicaciones en el mapa...</span>
                      </div>
                    ) : (
                      searchResults.map((res, idx) => (
                        <button
                          key={`${res.lat}-${res.lng}-${idx}`}
                          type="button"
                          onClick={() => handleSelectSearchResult(res)}
                          className="w-full text-left px-3 py-2.5 hover:bg-emerald-50 text-xs flex items-start gap-2 cursor-pointer transition-colors"
                        >
                          <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span className="text-slate-800 font-medium leading-snug">
                            {res.displayName}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleCaptureGpsNow}
                disabled={isLocating}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white font-black text-xs cursor-pointer shadow-xs flex items-center justify-center gap-1.5 shrink-0 transition-all active:scale-95"
                title="Capturar las coordenadas exactas donde te encuentras ahora con tu GPS"
              >
                {isLocating ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Ubicando...</span>
                  </>
                ) : (
                  <>
                    <Crosshair className="w-4 h-4" />
                    <span>Usar Mi GPS</span>
                  </>
                )}
              </button>
            </div>

            {/* Quick City Jump Strip (helpful on PC to pan fast and tap exact house) */}
            {!coords && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px]">
                <span className="text-slate-500 font-bold shrink-0">Ir rápido a:</span>
                {QUICK_HONDURAS_CITIES.map((city) => (
                  <button
                    key={city.label}
                    type="button"
                    onClick={() => handleJumpToCity(city)}
                    className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-emerald-100 hover:text-emerald-900 text-slate-700 font-semibold shrink-0 cursor-pointer transition-colors"
                  >
                    {city.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {gpsError && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p className="font-semibold leading-snug">{gpsError}</p>
            </div>
          )}

          {/* Interactive Leaflet Map Card */}
          <div className="rounded-2xl overflow-hidden border border-slate-300 shadow-xs bg-slate-100">
            {/* Map Top Toolbar */}
            <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-slate-700">
                <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                <span>
                  {coords
                    ? 'Toca otro lugar o arrastra el pin verde para moverlo'
                    : 'Toca cualquier punto del mapa para colocar el pin del cliente'}
                </span>
              </div>
              <div className="flex items-center gap-1 bg-slate-200/80 p-0.5 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setMapLayerMode('streets')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold transition-all cursor-pointer flex items-center gap-1 ${
                    mapLayerMode === 'streets'
                      ? 'bg-white text-emerald-950 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>Calles</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMapLayerMode('satellite')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold transition-all cursor-pointer flex items-center gap-1 ${
                    mapLayerMode === 'satellite'
                      ? 'bg-white text-emerald-950 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>Satélite</span>
                </button>
              </div>
            </div>

            {/* Interactive Leaflet Container */}
            <div className="relative w-full h-[300px] sm:h-[340px] z-0">
              <div ref={mapContainerRef} className="w-full h-full z-0" />
              {!coords && (
                <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-[400] px-3 py-1.5 rounded-full bg-slate-900/85 text-white text-[11px] font-bold shadow-lg whitespace-nowrap">
                  👆 Toca el mapa donde vive o trabaja el cliente
                </div>
              )}
            </div>

            {/* Map Bottom Bar */}
            <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <span className="font-mono font-semibold tabular-nums">
                {coords
                  ? `Pin: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}${
                      accuracy ? ` (±${accuracy}m)` : ''
                    }`
                  : 'Sin pin marcado aún'}
              </span>
              {coords && (
                <button
                  type="button"
                  onClick={handleRecenterOnPin}
                  className="font-bold text-emerald-700 hover:text-emerald-900 cursor-pointer flex items-center gap-1"
                >
                  <Crosshair className="w-3 h-3" />
                  <span>Centrar en Pin</span>
                </button>
              )}
            </div>
          </div>

          {/* Selected Coordinates Summary + Direct Turn-by-Turn App Links */}
          {coords && (
            <div className="p-3 rounded-xl bg-slate-900 text-white space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 font-black text-emerald-400">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Punto marcado correctamente en el mapa</span>
                  </div>
                  {isReverseGeocoding ? (
                    <p className="text-[11px] text-slate-300">
                      Identificando calle / colonia en el mapa...
                    </p>
                  ) : formattedAddress ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[11px] text-slate-200 leading-snug">
                        📍 {formattedAddress}
                      </p>
                      {addressOrRouteInput.trim() !== formattedAddress.trim() && (
                        <button
                          type="button"
                          onClick={() => setAddressOrRouteInput(formattedAddress)}
                          className="px-2 py-0.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold cursor-pointer flex items-center gap-1 shrink-0"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Usar esta dirección</span>
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-slate-800">
                <a
                  href={googleMapsNavigationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 text-center"
                >
                  <Navigation className="w-3.5 h-3.5 text-emerald-200 shrink-0" />
                  <span className="truncate">Google Maps</span>
                </a>
                <a
                  href={wazeNavigationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black text-[11px] flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 text-center"
                >
                  <Compass className="w-3.5 h-3.5 text-sky-200 shrink-0" />
                  <span className="truncate">Waze</span>
                </a>
                <a
                  href={appleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-black text-[11px] flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 text-center"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                  <span className="truncate">Apple Maps</span>
                </a>
              </div>
            </div>
          )}

          {/* Editable Street Address & House Reference */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Dirección / Colonia / Calle del Cliente *
              </label>
              <textarea
                rows={2}
                required
                placeholder="Ej. Col. Kennedy, Calle Principal, Tegucigalpa..."
                value={addressOrRouteInput}
                onChange={(e) => setAddressOrRouteInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Referencia Visual de la Casa / Local (Opcional)
              </label>
              <textarea
                rows={2}
                placeholder="Ej. Casa de dos plantas color verde, portón negro, frente a pulpería..."
                value={referenceNotes}
                onChange={(e) => setReferenceNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving || !coords}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-black text-xs cursor-pointer shadow-md flex items-center gap-1.5"
            >
              <MapPin className="w-4 h-4" />
              <span>
                {isSaving
                  ? 'Guardando Punto...'
                  : `Guardar Punto en el Mapa (${currentUserName})`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ==================== MULTI-CUSTOMER ROUTE MAP OVERVIEW MODAL ====================
export interface RouteMapAccountItem {
  sale: SaleRecord;
  controlMeta?: CreditAccountControlMeta;
  balanceDue: number;
  isPaid: boolean;
  alertStatus: string;
}

interface CustomersRouteMapModalProps {
  accounts: RouteMapAccountItem[];
  onClose: () => void;
  onEditCustomerPin: (sale: SaleRecord) => void;
}

export const CustomersRouteMapModal: React.FC<CustomersRouteMapModalProps> = ({
  accounts,
  onClose,
  onEditCustomerPin,
}) => {
  const [layerMode, setLayerMode] = useState<'streets' | 'satellite'>('streets');
  const [listFilter, setListFilter] = useState<'pinned' | 'unpinned'>('pinned');
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);

  const pinnedAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          typeof a.controlMeta?.customerGpsLat === 'number' &&
          !Number.isNaN(a.controlMeta.customerGpsLat) &&
          typeof a.controlMeta?.customerGpsLng === 'number' &&
          !Number.isNaN(a.controlMeta.customerGpsLng)
      ),
    [accounts]
  );

  const unpinnedAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          !(
            typeof a.controlMeta?.customerGpsLat === 'number' &&
            !Number.isNaN(a.controlMeta.customerGpsLat) &&
            typeof a.controlMeta?.customerGpsLng === 'number' &&
            !Number.isNaN(a.controlMeta.customerGpsLng)
          )
      ),
    [accounts]
  );

  const selectedAccount = useMemo(
    () => pinnedAccounts.find((a) => a.sale.id === selectedSaleId) || pinnedAccounts[0] || null,
    [pinnedAccounts, selectedSaleId]
  );

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [DEFAULT_HONDURAS_CENTER.lat, DEFAULT_HONDURAS_CENTER.lng],
      zoom: 12,
      zoomControl: true,
    });

    const tiles = buildTileLayerGroup('streets');
    tiles.addTo(map);
    tileGroupRef.current = tiles;

    const markersLayer = L.layerGroup().addTo(map);
    markersLayerRef.current = markersLayer;

    mapRef.current = map;

    const t1 = window.setTimeout(() => map.invalidateSize(), 120);
    const t2 = window.setTimeout(() => map.invalidateSize(), 400);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      map.remove();
      mapRef.current = null;
      tileGroupRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileGroupRef.current) map.removeLayer(tileGroupRef.current);
    const nextGroup = buildTileLayerGroup(layerMode);
    nextGroup.addTo(map);
    tileGroupRef.current = nextGroup;
  }, [layerMode]);

  useEffect(() => {
    const map = mapRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();
    if (pinnedAccounts.length === 0) return;

    const boundsCoords: [number, number][] = [];

    pinnedAccounts.forEach((acc) => {
      const lat = acc.controlMeta!.customerGpsLat!;
      const lng = acc.controlMeta!.customerGpsLng!;
      boundsCoords.push([lat, lng]);

      const color = acc.isPaid
        ? '#059669'
        : acc.alertStatus === 'overdue'
        ? '#e11d48'
        : acc.alertStatus === 'due_today'
        ? '#d97706'
        : '#0f766e';
      const ring = acc.isPaid
        ? '#064e3b'
        : acc.alertStatus === 'overdue'
        ? '#881337'
        : acc.alertStatus === 'due_today'
        ? '#78350f'
        : '#134e4a';

      const isSelected = selectedAccount?.sale.id === acc.sale.id;
      const marker = L.marker([lat, lng], {
        icon: createPinDivIcon(color, ring, isSelected ? 1.2 : 0.95),
        title: acc.sale.customerName || 'Cliente',
      });

      marker.on('click', () => {
        setSelectedSaleId(acc.sale.id);
      });

      marker.addTo(markersLayer);
    });

    if (boundsCoords.length === 1) {
      map.setView(boundsCoords[0], 16, { animate: false });
    } else if (boundsCoords.length > 1) {
      map.fitBounds(boundsCoords, { padding: [42, 42], maxZoom: 16 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinnedAccounts]);

  const handleFocusCustomer = (acc: RouteMapAccountItem) => {
    setSelectedSaleId(acc.sale.id);
    if (
      mapRef.current &&
      typeof acc.controlMeta?.customerGpsLat === 'number' &&
      typeof acc.controlMeta?.customerGpsLng === 'number'
    ) {
      mapRef.current.setView(
        [acc.controlMeta.customerGpsLat, acc.controlMeta.customerGpsLng],
        17,
        { animate: true }
      );
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 z-[60] animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full overflow-hidden max-h-[94vh] flex flex-col border border-slate-200">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-sm sm:text-base truncate">
                Mapa de Clientes — Cuentas por Cobrar
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                {pinnedAccounts.length} ubicado(s) en el mapa • {unpinnedAccounts.length} pendiente(s) de ubicar
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1 bg-slate-800 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => setLayerMode('streets')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                  layerMode === 'streets'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Calles
              </button>
              <button
                type="button"
                onClick={() => setLayerMode('satellite')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                  layerMode === 'satellite'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Satélite
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body: Split Map + Side List */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Map Area */}
          <div className="relative flex-1 min-h-[300px] sm:min-h-[380px] lg:min-h-[520px] bg-slate-100 flex flex-col">
            <div ref={mapContainerRef} className="w-full flex-1 z-0" />

            {/* Selected Customer Bottom Card */}
            {selectedAccount && (
              <div className="p-3 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-black text-sm text-slate-900 truncate">
                      {selectedAccount.sale.customerName || 'Cliente'}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {selectedAccount.sale.saleNumber}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                        selectedAccount.isPaid
                          ? 'bg-emerald-100 text-emerald-800'
                          : selectedAccount.alertStatus === 'overdue'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      Saldo: L. {selectedAccount.balanceDue.toFixed(2)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 truncate mt-0.5">
                    📍{' '}
                    {selectedAccount.controlMeta?.customerAddressOrRoute ||
                      selectedAccount.controlMeta?.customerGpsFormattedAddress ||
                      'Ubicación marcada en el mapa'}
                  </p>
                  {selectedAccount.sale.customerPhone && (
                    <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1 mt-0.5">
                      <Phone className="w-3 h-3" />
                      <span>{selectedAccount.sale.customerPhone}</span>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${selectedAccount.controlMeta?.customerGpsLat},${selectedAccount.controlMeta?.customerGpsLng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center gap-1.5"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Google Maps</span>
                  </a>
                  <a
                    href={`https://waze.com/ul?ll=${selectedAccount.controlMeta?.customerGpsLat},${selectedAccount.controlMeta?.customerGpsLng}&navigate=yes`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black text-xs flex items-center gap-1.5"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>Waze</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => onEditCustomerPin(selectedAccount.sale)}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs cursor-pointer flex items-center gap-1"
                  >
                    <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Mover Pin</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right/Bottom Accounts List */}
          <div className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col max-h-[260px] lg:max-h-none bg-slate-50">
            <div className="p-2.5 border-b border-slate-200 bg-white grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setListFilter('pinned')}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-black cursor-pointer ${
                  listFilter === 'pinned'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                En Mapa ({pinnedAccounts.length})
              </button>
              <button
                type="button"
                onClick={() => setListFilter('unpinned')}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-black cursor-pointer ${
                  listFilter === 'unpinned'
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Sin Pin ({unpinnedAccounts.length})
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200 scroll-container">
              {listFilter === 'pinned' ? (
                pinnedAccounts.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 space-y-2">
                    <MapPin className="w-8 h-8 mx-auto text-slate-300" />
                    <p className="font-bold text-slate-700">Ningún cliente tiene pin todavía</p>
                    <p className="text-[11px]">
                      Cambia a la pestaña <strong>Sin Pin</strong> para agregar el punto en el mapa de tus clientes.
                    </p>
                  </div>
                ) : (
                  pinnedAccounts.map((acc) => {
                    const isSel = selectedAccount?.sale.id === acc.sale.id;
                    return (
                      <button
                        key={acc.sale.id}
                        type="button"
                        onClick={() => handleFocusCustomer(acc)}
                        className={`w-full text-left p-3 transition-colors cursor-pointer ${
                          isSel ? 'bg-emerald-50 border-l-4 border-l-emerald-600' : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-xs text-slate-900 truncate flex items-center gap-1">
                            <User className="w-3 h-3 text-emerald-700 shrink-0" />
                            {acc.sale.customerName || 'Cliente'}
                          </span>
                          <span className="text-[11px] font-black text-amber-800 tabular-nums shrink-0">
                            L. {acc.balanceDue.toFixed(2)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {acc.controlMeta?.customerAddressOrRoute ||
                            acc.controlMeta?.customerGpsFormattedAddress ||
                            `${acc.controlMeta?.customerGpsLat?.toFixed(4)}, ${acc.controlMeta?.customerGpsLng?.toFixed(4)}`}
                        </p>
                      </button>
                    );
                  })
                )
              ) : unpinnedAccounts.length === 0 ? (
                <div className="p-6 text-center text-xs text-emerald-700 font-bold">
                  ¡Todos tus clientes en esta vista ya tienen punto en el mapa!
                </div>
              ) : (
                unpinnedAccounts.map((acc) => (
                  <div
                    key={acc.sale.id}
                    className="p-3 bg-white flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-xs text-slate-900 truncate">
                        {acc.sale.customerName || 'Cliente'}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {acc.sale.saleNumber} • Saldo L. {acc.balanceDue.toFixed(2)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onEditCustomerPin(acc.sale)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] shrink-0 cursor-pointer flex items-center gap-1"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>Agregar Pin</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
