/// <reference types="vite/client" />
import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  MapPin,
  Navigation,
  Compass,
  Phone,
  User,
  X,
  Maximize2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  LocateFixed,
  Layers,
  Tag,
  Banknote,
  FileText,
  Search,
} from 'lucide-react';
import type { CreditAccountControlMeta, SaleRecord } from '../types';

export interface CreditMapAccountItem {
  sale: SaleRecord;
  controlMeta?: CreditAccountControlMeta;
  balanceDue: number;
  isPaid: boolean;
  alertStatus: string;
  effectiveNextDate?: string;
}

export interface CreditCustomersMapPanelProps {
  accounts: CreditMapAccountItem[];
  variant: 'inline' | 'modal';
  onClose?: () => void;
  onExpandFullScreen?: () => void;
  onEditCustomerPin: (sale: SaleRecord) => void;
  onRegisterAbone?: (sale: SaleRecord) => void;
  onOpenAccountControl?: (sale: SaleRecord) => void;
  defaultExpanded?: boolean;
}

const DEFAULT_HONDURAS_CENTER = { lat: 14.0723, lng: -87.1921 };
const BUILD_TIME_GOOGLE_MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

let cachedRuntimeMapsKey: string = BUILD_TIME_GOOGLE_MAPS_KEY;
let hasResolvedRuntimeMapsKey: boolean = Boolean(BUILD_TIME_GOOGLE_MAPS_KEY);
let inFlightMapsKeyPromise: Promise<string> | null = null;

async function resolveGoogleMapsApiKey(): Promise<string> {
  if (hasResolvedRuntimeMapsKey) return cachedRuntimeMapsKey;
  if (!inFlightMapsKeyPromise) {
    inFlightMapsKeyPromise = (async () => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch('/api/maps/config', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) return '';
        const data = await res.json();
        const key = typeof data?.apiKey === 'string' ? data.apiKey.trim() : '';
        cachedRuntimeMapsKey = key;
        return key;
      } catch {
        return '';
      } finally {
        window.clearTimeout(timeoutId);
        hasResolvedRuntimeMapsKey = true;
        inFlightMapsKeyPromise = null;
      }
    })();
  }
  return inFlightMapsKeyPromise;
}

type PinStatusKey = 'overdue' | 'due_today' | 'current' | 'paid';

interface PinVisualStyle {
  key: PinStatusKey;
  label: string;
  bg: string;
  border: string;
  badgeClass: string;
  dotClass: string;
}

const getPinStyle = (acc: CreditMapAccountItem): PinVisualStyle => {
  if (acc.isPaid) {
    return {
      key: 'paid',
      label: 'Pagada',
      bg: '#059669',
      border: '#064e3b',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      dotClass: 'bg-emerald-600',
    };
  }
  if (acc.alertStatus === 'overdue') {
    return {
      key: 'overdue',
      label: 'Atrasado',
      bg: '#e11d48',
      border: '#881337',
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
      dotClass: 'bg-rose-600',
    };
  }
  if (acc.alertStatus === 'due_today') {
    return {
      key: 'due_today',
      label: 'Toca Hoy',
      bg: '#d97706',
      border: '#78350f',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
      dotClass: 'bg-amber-500',
    };
  }
  return {
    key: 'current',
    label: 'Al Día',
    bg: '#0f766e',
    border: '#134e4a',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-200',
    dotClass: 'bg-teal-600',
  };
};

const hasValidGps = (meta?: CreditAccountControlMeta): boolean =>
  typeof meta?.customerGpsLat === 'number' &&
  !Number.isNaN(meta.customerGpsLat) &&
  typeof meta?.customerGpsLng === 'number' &&
  !Number.isNaN(meta.customerGpsLng);

const getShortCustomerName = (rawName?: string): string => {
  const clean = (rawName || 'Cliente').trim();
  if (clean.length <= 16) return clean;
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    const combined = `${parts[0]} ${parts[1][0]}.`;
    return combined.length <= 18 ? combined : parts[0].slice(0, 15) + '…';
  }
  return clean.slice(0, 15) + '…';
};

// ==================== GOOGLE MAPS CAMERA CONTROLLER ====================
interface MapCameraControllerProps {
  boundsKey: string;
  fitRequestVersion: number;
  focusKey: string;
  pinnedCoords: Array<{ lat: number; lng: number }>;
}

const MapCameraController: React.FC<MapCameraControllerProps> = ({
  boundsKey,
  fitRequestVersion,
  focusKey,
  pinnedCoords,
}) => {
  const map = useMap();
  const coordsRef = useRef(pinnedCoords);
  coordsRef.current = pinnedCoords;

  useEffect(() => {
    if (!map) return;
    const coords = coordsRef.current;
    if (coords.length === 0) return;

    if (coords.length === 1) {
      map.panTo(coords[0]);
      map.setZoom(16);
      return;
    }

    const gmaps = (window as unknown as { google?: typeof google }).google?.maps;
    if (!gmaps?.LatLngBounds) return;

    const bounds = new gmaps.LatLngBounds();
    coords.forEach((pt) => bounds.extend(pt));
    map.fitBounds(bounds, { top: 48, right: 48, bottom: 48, left: 48 });

    const listener = gmaps.event.addListenerOnce(map, 'idle', () => {
      const currentZoom = map.getZoom();
      if (typeof currentZoom === 'number' && currentZoom > 16) {
        map.setZoom(16);
      }
    });

    return () => {
      gmaps.event.removeListener(listener);
    };
  }, [map, boundsKey, fitRequestVersion]);

  useEffect(() => {
    if (!map || !focusKey) return;
    const [latStr, lngStr, zoomStr] = focusKey.split('|');
    const lat = Number(latStr);
    const lng = Number(lngStr);
    const targetZoom = Number(zoomStr) || 17;
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      map.panTo({ lat, lng });
      map.setZoom(targetZoom);
    }
  }, [map, focusKey]);

  return null;
};

// ==================== AUTOMATIC INTERACTIVE LEAFLET FALLBACK CANVAS ====================
// Activated seamlessly ONLY if Google Maps API key is unavailable in the host environment
// or if Google Maps JS fails to load/authenticate (e.g., mobile custom domain / referrer restriction).
function buildLeafletTiles(mapType: 'roadmap' | 'hybrid'): L.LayerGroup {
  if (mapType === 'hybrid') {
    const imagery = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, attribution: 'Satélite © Esri' }
    );
    const labels = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, opacity: 0.92 }
    );
    return L.layerGroup([imagery, labels]);
  }
  const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap',
  });
  return L.layerGroup([osm]);
}

function buildSafeLeafletMarkerIcon(
  acc: CreditMapAccountItem,
  style: PinVisualStyle,
  isSelected: boolean,
  showLabels: boolean
): L.DivIcon {
  const wrapper = document.createElement('div');
  wrapper.className = 'flex flex-col items-center select-none';

  if (showLabels) {
    const pill = document.createElement('div');
    pill.className = isSelected
      ? 'px-2 py-0.5 rounded-lg border shadow-md flex items-center gap-1.5 bg-slate-900 text-white border-white ring-2 ring-amber-400'
      : 'px-2 py-0.5 rounded-lg border shadow-md flex items-center gap-1.5 bg-white/95 text-slate-900 border-slate-300';

    const dot = document.createElement('span');
    dot.className = `w-2 h-2 rounded-full shrink-0 ${style.dotClass}`;

    const nameEl = document.createElement('span');
    nameEl.className = 'text-[11px] font-black leading-tight whitespace-nowrap';
    nameEl.textContent = getShortCustomerName(acc.sale.customerName);

    const amtEl = document.createElement('span');
    amtEl.className = isSelected
      ? 'text-[10px] font-bold tabular-nums whitespace-nowrap text-amber-300'
      : 'text-[10px] font-bold tabular-nums whitespace-nowrap text-slate-600';
    amtEl.textContent = `L.${Math.round(acc.balanceDue)}`;

    pill.appendChild(dot);
    pill.appendChild(nameEl);
    pill.appendChild(amtEl);

    const anchorDot = document.createElement('div');
    anchorDot.className = `w-3.5 h-3.5 rounded-full border-2 border-white shadow-md -mt-0.5 ${style.dotClass}`;

    wrapper.appendChild(pill);
    wrapper.appendChild(anchorDot);

    return L.divIcon({
      className: 'credit-map-leaflet-label-pin',
      html: wrapper.outerHTML,
      iconSize: [0, 0],
      iconAnchor: [0, 28],
    });
  }

  const size = isSelected ? 22 : 16;
  const circle = document.createElement('div');
  circle.className = `rounded-full border-2 border-white shadow-md ${style.dotClass}`;
  circle.style.width = `${size}px`;
  circle.style.height = `${size}px`;
  if (isSelected) {
    circle.className += ' ring-2 ring-amber-400';
  }
  wrapper.appendChild(circle);

  return L.divIcon({
    className: 'credit-map-leaflet-dot-pin',
    html: wrapper.outerHTML,
    iconSize: [size, size],
    iconAnchor: [Math.round(size / 2), Math.round(size / 2)],
  });
}

interface LeafletFallbackMapProps {
  accounts: CreditMapAccountItem[];
  selectedSaleId: string | null;
  mapType: 'roadmap' | 'hybrid';
  showPinLabels: boolean;
  collectorLocation: { lat: number; lng: number } | null;
  boundsKey: string;
  fitRequestVersion: number;
  focusKey: string;
  onSelectCustomer: (acc: CreditMapAccountItem) => void;
}

const LeafletFallbackMap: React.FC<LeafletFallbackMapProps> = ({
  accounts,
  selectedSaleId,
  mapType,
  showPinLabels,
  collectorLocation,
  boundsKey,
  fitRequestVersion,
  focusKey,
  onSelectCustomer,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const collectorMarkerRef = useRef<L.CircleMarker | null>(null);
  const onSelectRef = useRef(onSelectCustomer);
  onSelectRef.current = onSelectCustomer;
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [DEFAULT_HONDURAS_CENTER.lat, DEFAULT_HONDURAS_CENTER.lng],
      zoom: 7,
      zoomControl: true,
    });

    const tiles = buildLeafletTiles(mapType);
    tiles.addTo(map);
    tileLayerRef.current = tiles;

    const markersLayer = L.layerGroup().addTo(map);
    markersLayerRef.current = markersLayer;
    mapRef.current = map;

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.invalidateSize()) : null;
    if (ro) ro.observe(el);
    const t1 = window.setTimeout(() => map.invalidateSize(), 120);
    const t2 = window.setTimeout(() => map.invalidateSize(), 420);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      if (ro) ro.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      collectorMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) map.removeLayer(tileLayerRef.current);
    const nextTiles = buildLeafletTiles(mapType);
    nextTiles.addTo(map);
    tileLayerRef.current = nextTiles;
  }, [mapType]);

  // Render customer pins
  useEffect(() => {
    const markersLayer = markersLayerRef.current;
    if (!markersLayer) return;
    markersLayer.clearLayers();

    accounts.forEach((acc) => {
      if (!hasValidGps(acc.controlMeta)) return;
      const lat = acc.controlMeta!.customerGpsLat!;
      const lng = acc.controlMeta!.customerGpsLng!;
      const style = getPinStyle(acc);
      const isSelected = selectedSaleId === acc.sale.id;
      const zOffset = isSelected
        ? 1000
        : style.key === 'overdue'
        ? 600
        : style.key === 'due_today'
        ? 400
        : 200;

      const marker = L.marker([lat, lng], {
        icon: buildSafeLeafletMarkerIcon(acc, style, isSelected, showPinLabels),
        zIndexOffset: zOffset,
        title: `${acc.sale.customerName || 'Cliente'} — Saldo L. ${acc.balanceDue.toFixed(2)}`,
      });
      marker.on('click', () => onSelectRef.current(acc));
      marker.addTo(markersLayer);
    });
  }, [accounts, selectedSaleId, showPinLabels]);

  // Collector current location blue dot
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (collectorMarkerRef.current) {
      map.removeLayer(collectorMarkerRef.current);
      collectorMarkerRef.current = null;
    }
    if (collectorLocation) {
      collectorMarkerRef.current = L.circleMarker([collectorLocation.lat, collectorLocation.lng], {
        radius: 8,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#0284c7',
        fillOpacity: 1,
      }).addTo(map);
    }
  }, [collectorLocation]);

  // Auto-fit bounds
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const coords: [number, number][] = accountsRef.current
      .filter((a) => hasValidGps(a.controlMeta))
      .map((a) => [a.controlMeta!.customerGpsLat!, a.controlMeta!.customerGpsLng!]);

    if (coords.length === 0) return;
    if (coords.length === 1) {
      map.setView(coords[0], 16, { animate: false });
    } else {
      map.fitBounds(coords, { padding: [44, 44], maxZoom: 16 });
    }
  }, [boundsKey, fitRequestVersion]);

  // Smooth pan to selected customer or collector GPS
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusKey) return;
    const [latStr, lngStr, zoomStr] = focusKey.split('|');
    const lat = Number(latStr);
    const lng = Number(lngStr);
    const targetZoom = Number(zoomStr) || 17;
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      map.setView([lat, lng], targetZoom, { animate: true });
    }
  }, [focusKey]);

  return <div ref={containerRef} className="w-full h-full z-0" />;
};

// ==================== MAIN CREDIT CUSTOMERS MAP PANEL ====================
export const CreditCustomersMapPanel: React.FC<CreditCustomersMapPanelProps> = ({
  accounts,
  variant,
  onClose,
  onExpandFullScreen,
  onEditCustomerPin,
  onRegisterAbone,
  onOpenAccountControl,
  defaultExpanded = true,
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(defaultExpanded);
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [showPinLabels, setShowPinLabels] = useState<boolean>(true);
  const [statusFilter, setStatusFilter] = useState<'all' | PinStatusKey>('all');
  const [listTab, setListTab] = useState<'pinned' | 'unpinned'>('pinned');
  const [directorySearch, setDirectorySearch] = useState<string>('');
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);
  const [infoWindowOpen, setInfoWindowOpen] = useState<boolean>(false);
  const [fitRequestVersion, setFitRequestVersion] = useState<number>(0);
  const [focusKey, setFocusKey] = useState<string>('');
  const [collectorLocation, setCollectorLocation] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [isLocatingUser, setIsLocatingUser] = useState<boolean>(false);
  const [geoError, setGeoError] = useState<string>('');
  const [mapsApiKey, setMapsApiKey] = useState<string>(cachedRuntimeMapsKey);
  const [isLoadingMapsKey, setIsLoadingMapsKey] = useState<boolean>(!hasResolvedRuntimeMapsKey);
  const [googleMapsFailed, setGoogleMapsFailed] = useState<boolean>(false);
  const googleMapHostRef = useRef<HTMLDivElement | null>(null);

  // Resolve runtime VITE_GOOGLE_MAPS_API_KEY from /api/maps/config if not embedded at build time
  useEffect(() => {
    if (hasResolvedRuntimeMapsKey) {
      setMapsApiKey(cachedRuntimeMapsKey);
      setIsLoadingMapsKey(false);
      return;
    }
    let active = true;
    setIsLoadingMapsKey(true);
    resolveGoogleMapsApiKey().then((resolvedKey) => {
      if (!active) return;
      setMapsApiKey(resolvedKey);
      setIsLoadingMapsKey(false);
    });
    return () => {
      active = false;
    };
  }, []);

  // Listen for Google Maps auth/referrer/billing failures so mobile NEVER gets stuck on a gray error screen
  useEffect(() => {
    if (!mapsApiKey || googleMapsFailed) return;
    const win = window as unknown as { gm_authFailure?: () => void };
    const previousHandler = win.gm_authFailure;
    win.gm_authFailure = () => {
      setGoogleMapsFailed(true);
      if (typeof previousHandler === 'function') {
        try {
          previousHandler();
        } catch {
          // ignore
        }
      }
    };

    const host = googleMapHostRef.current;
    let observer: MutationObserver | null = null;
    if (host && typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(() => {
        if (host.querySelector('.gm-err-container')) {
          setGoogleMapsFailed(true);
        }
      });
      observer.observe(host, { childList: true, subtree: true });
    }

    return () => {
      win.gm_authFailure = previousHandler;
      if (observer) observer.disconnect();
    };
  }, [mapsApiKey, googleMapsFailed]);

  const useGoogleMapsEngine = Boolean(mapsApiKey) && !googleMapsFailed;

  const allPinnedAccounts = useMemo(
    () => accounts.filter((a) => hasValidGps(a.controlMeta)),
    [accounts]
  );

  const allUnpinnedAccounts = useMemo(
    () => accounts.filter((a) => !hasValidGps(a.controlMeta)),
    [accounts]
  );

  const statusCounts = useMemo(() => {
    let overdue = 0;
    let due_today = 0;
    let current = 0;
    let paid = 0;
    allPinnedAccounts.forEach((a) => {
      const k = getPinStyle(a).key;
      if (k === 'overdue') overdue += 1;
      else if (k === 'due_today') due_today += 1;
      else if (k === 'paid') paid += 1;
      else current += 1;
    });
    return { overdue, due_today, current, paid, total: allPinnedAccounts.length };
  }, [allPinnedAccounts]);

  const visiblePinnedAccounts = useMemo(() => {
    if (statusFilter === 'all') return allPinnedAccounts;
    return allPinnedAccounts.filter((a) => getPinStyle(a).key === statusFilter);
  }, [allPinnedAccounts, statusFilter]);

  const filteredDirectoryPinned = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    if (!q) return visiblePinnedAccounts;
    return visiblePinnedAccounts.filter((a) => {
      const name = (a.sale.customerName || '').toLowerCase();
      const num = (a.sale.saleNumber || '').toLowerCase();
      const addr = (
        a.controlMeta?.customerAddressOrRoute ||
        a.controlMeta?.customerGpsFormattedAddress ||
        ''
      ).toLowerCase();
      return name.includes(q) || num.includes(q) || addr.includes(q);
    });
  }, [visiblePinnedAccounts, directorySearch]);

  const filteredDirectoryUnpinned = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    if (!q) return allUnpinnedAccounts;
    return allUnpinnedAccounts.filter((a) => {
      const name = (a.sale.customerName || '').toLowerCase();
      const num = (a.sale.saleNumber || '').toLowerCase();
      const addr = (a.controlMeta?.customerAddressOrRoute || '').toLowerCase();
      return name.includes(q) || num.includes(q) || addr.includes(q);
    });
  }, [allUnpinnedAccounts, directorySearch]);

  const selectedAccount = useMemo(() => {
    if (selectedSaleId) {
      const match = visiblePinnedAccounts.find((a) => a.sale.id === selectedSaleId);
      if (match) return match;
    }
    return visiblePinnedAccounts[0] || null;
  }, [visiblePinnedAccounts, selectedSaleId]);

  useEffect(() => {
    if (allPinnedAccounts.length === 0 && allUnpinnedAccounts.length > 0) {
      setListTab('unpinned');
    } else if (
      allPinnedAccounts.length > 0 &&
      listTab === 'unpinned' &&
      allUnpinnedAccounts.length === 0
    ) {
      setListTab('pinned');
    }
  }, [allPinnedAccounts.length, allUnpinnedAccounts.length, listTab]);

  const pinnedCoords = useMemo(
    () =>
      visiblePinnedAccounts.map((a) => ({
        lat: a.controlMeta!.customerGpsLat!,
        lng: a.controlMeta!.customerGpsLng!,
      })),
    [visiblePinnedAccounts]
  );

  const boundsKey = useMemo(
    () =>
      visiblePinnedAccounts
        .map(
          (a) =>
            `${a.sale.id}:${a.controlMeta!.customerGpsLat!.toFixed(5)},${a.controlMeta!.customerGpsLng!.toFixed(5)}`
        )
        .join(';'),
    [visiblePinnedAccounts]
  );

  const handleSelectCustomer = (acc: CreditMapAccountItem, panToPin = true) => {
    setSelectedSaleId(acc.sale.id);
    setInfoWindowOpen(true);
    if (panToPin && hasValidGps(acc.controlMeta)) {
      setFocusKey(
        `${acc.controlMeta!.customerGpsLat}|${acc.controlMeta!.customerGpsLng}|17|${Date.now()}`
      );
    }
  };

  const handleFitAllPins = () => {
    setInfoWindowOpen(false);
    setFitRequestVersion((v) => v + 1);
  };

  const handleLocateCollector = () => {
    if (!navigator.geolocation) {
      setGeoError('Tu navegador no soporta geolocalización.');
      return;
    }
    setIsLocatingUser(true);
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCollectorLocation({ lat, lng });
        setFocusKey(`${lat}|${lng}|15|${Date.now()}`);
        setIsLocatingUser(false);
      },
      () => {
        setGeoError('No se pudo obtener tu ubicación actual. Verifica el permiso de GPS.');
        setIsLocatingUser(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  };

  const mapContent = (
    <div
      className={`flex flex-col lg:flex-row min-h-0 overflow-hidden ${
        variant === 'modal' ? 'flex-1' : ''
      }`}
    >
      {/* ==================== LEFT / MAIN MAP COLUMN ==================== */}
      <div className="flex-1 min-w-0 flex flex-col bg-slate-100 relative">
        {/* Map Toolbar: Status Filters + Map Controls */}
        <div className="px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                statusFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Todos ({statusCounts.total})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('overdue')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                statusFilter === 'overdue'
                  ? 'bg-rose-600 text-white'
                  : 'bg-rose-50 text-rose-800 hover:bg-rose-100'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  statusFilter === 'overdue' ? 'bg-white' : 'bg-rose-600'
                }`}
              />
              Atrasados ({statusCounts.overdue})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('due_today')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                statusFilter === 'due_today'
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  statusFilter === 'due_today' ? 'bg-white' : 'bg-amber-500'
                }`}
              />
              Hoy ({statusCounts.due_today})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('current')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                statusFilter === 'current'
                  ? 'bg-teal-700 text-white'
                  : 'bg-teal-50 text-teal-800 hover:bg-teal-100'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  statusFilter === 'current' ? 'bg-white' : 'bg-teal-600'
                }`}
              />
              Al Día ({statusCounts.current})
            </button>
            {statusCounts.paid > 0 && (
              <button
                type="button"
                onClick={() => setStatusFilter('paid')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                  statusFilter === 'paid'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    statusFilter === 'paid' ? 'bg-white' : 'bg-emerald-600'
                  }`}
                />
                Pagados ({statusCounts.paid})
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowPinLabels((prev) => !prev)}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 border transition-colors ${
                showPinLabels
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
              title="Mostrar u ocultar nombres de clientes sobre los puntos del mapa"
            >
              <Tag className="w-3 h-3" />
              <span className="hidden sm:inline">Nombres</span>
            </button>

            <button
              type="button"
              onClick={() => setMapType((prev) => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 border transition-colors ${
                mapType === 'hybrid'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
              title="Alternar entre vista de Calles y vista Satélite"
            >
              <Layers className="w-3 h-3" />
              <span>{mapType === 'hybrid' ? 'Satélite' : 'Calles'}</span>
            </button>

            {visiblePinnedAccounts.length > 0 && (
              <button
                type="button"
                onClick={handleFitAllPins}
                className="px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                title="Centrar mapa para ver todos los clientes ubicados"
              >
                <Crosshair className="w-3 h-3" />
                <span className="hidden sm:inline">Ver Todos</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleLocateCollector}
              disabled={isLocatingUser}
              className="px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              title="Ubicar mi posición actual en el mapa"
            >
              <LocateFixed className="w-3 h-3 text-sky-600" />
              <span className="hidden sm:inline">{isLocatingUser ? 'GPS...' : 'Mi Ubicación'}</span>
            </button>
          </div>
        </div>

        {geoError && (
          <div className="px-3 py-1.5 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-900 flex items-center justify-between gap-2">
            <span>{geoError}</span>
            <button
              type="button"
              onClick={() => setGeoError('')}
              className="text-amber-700 hover:text-amber-950 font-bold cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* Map Canvas Container (Explicit Height per Google Maps CF2) */}
        <div
          ref={googleMapHostRef}
          className={`relative w-full bg-slate-200 ${
            variant === 'modal'
              ? 'flex-1 min-h-[340px] sm:min-h-[420px] lg:min-h-[520px]'
              : 'h-[360px] sm:h-[430px] lg:h-[480px]'
          }`}
        >
          {isLoadingMapsKey ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-slate-50 gap-2">
              <div className="w-7 h-7 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
              <p className="text-xs font-bold text-slate-600">Cargando mapa de clientes...</p>
            </div>
          ) : useGoogleMapsEngine ? (
            <APIProvider
              apiKey={mapsApiKey}
              libraries={['marker']}
              language="es"
              region="HN"
              onError={() => setGoogleMapsFailed(true)}
            >
              <GoogleMap
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                defaultCenter={DEFAULT_HONDURAS_CENTER}
                defaultZoom={7}
                mapTypeId={mapType}
                gestureHandling="greedy"
                streetViewControl={false}
                fullscreenControl={false}
                mapTypeControl={false}
                onClick={() => setInfoWindowOpen(false)}
                className="w-full h-full"
              >
                <MapCameraController
                  boundsKey={boundsKey}
                  fitRequestVersion={fitRequestVersion}
                  focusKey={focusKey}
                  pinnedCoords={pinnedCoords}
                />

                {collectorLocation && (
                  <AdvancedMarker
                    position={collectorLocation}
                    title="Tu ubicación actual"
                    zIndex={100}
                  >
                    <div className="relative flex items-center justify-center">
                      <span className="w-5 h-5 rounded-full bg-sky-500/30 animate-ping absolute" />
                      <span className="w-3.5 h-3.5 rounded-full bg-sky-600 border-2 border-white shadow-md relative" />
                    </div>
                  </AdvancedMarker>
                )}

                {visiblePinnedAccounts.map((acc) => {
                  const lat = acc.controlMeta!.customerGpsLat!;
                  const lng = acc.controlMeta!.customerGpsLng!;
                  const style = getPinStyle(acc);
                  const isSelected = selectedAccount?.sale.id === acc.sale.id;
                  const zIndex = isSelected
                    ? 60
                    : style.key === 'overdue'
                    ? 40
                    : style.key === 'due_today'
                    ? 30
                    : 20;

                  return (
                    <AdvancedMarker
                      key={acc.sale.id}
                      position={{ lat, lng }}
                      title={`${acc.sale.customerName || 'Cliente'} — Saldo L. ${acc.balanceDue.toFixed(2)}`}
                      zIndex={zIndex}
                      onClick={() => handleSelectCustomer(acc, false)}
                    >
                      {showPinLabels ? (
                        <div className="flex flex-col items-center cursor-pointer select-none group">
                          <div
                            className={`px-2 py-0.5 rounded-lg border shadow-md flex items-center gap-1.5 transition-transform ${
                              isSelected
                                ? 'bg-slate-900 text-white border-white scale-110 ring-2 ring-amber-400'
                                : 'bg-white/95 text-slate-900 border-slate-300 group-hover:scale-105'
                            }`}
                          >
                            <span className={`w-2 h-2 rounded-full shrink-0 ${style.dotClass}`} />
                            <span className="text-[11px] font-black leading-tight whitespace-nowrap">
                              {getShortCustomerName(acc.sale.customerName)}
                            </span>
                            <span
                              className={`text-[10px] font-bold tabular-nums whitespace-nowrap ${
                                isSelected ? 'text-amber-300' : 'text-slate-600'
                              }`}
                            >
                              L.{Math.round(acc.balanceDue)}
                            </span>
                          </div>
                          <div
                            className={`w-3.5 h-3.5 rounded-full border-2 border-white shadow-md -mt-0.5 ${style.dotClass} ${
                              isSelected ? 'scale-125' : ''
                            }`}
                          />
                        </div>
                      ) : (
                        <Pin
                          background={style.bg}
                          borderColor={style.border}
                          glyphColor="#ffffff"
                          scale={isSelected ? 1.25 : 1.0}
                        />
                      )}
                    </AdvancedMarker>
                  );
                })}

                {infoWindowOpen && selectedAccount && hasValidGps(selectedAccount.controlMeta) && (
                  <InfoWindow
                    position={{
                      lat: selectedAccount.controlMeta!.customerGpsLat!,
                      lng: selectedAccount.controlMeta!.customerGpsLng!,
                    }}
                    pixelOffset={[0, -34]}
                    maxWidth={270}
                    onCloseClick={() => setInfoWindowOpen(false)}
                  >
                    <div className="p-0.5 text-slate-900 space-y-1.5 font-sans">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-black text-xs text-slate-950 leading-tight">
                            {selectedAccount.sale.customerName || 'Cliente'}
                          </p>
                          <p className="text-[10px] text-slate-500 font-mono">
                            {selectedAccount.sale.saleNumber}
                          </p>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-black border shrink-0 ${
                            getPinStyle(selectedAccount).badgeClass
                          }`}
                        >
                          {getPinStyle(selectedAccount).label}
                        </span>
                      </div>

                      <div className="flex items-center justify-between bg-slate-50 rounded-lg px-2 py-1 border border-slate-200">
                        <span className="text-[10px] font-bold text-slate-500">Saldo:</span>
                        <span className="text-xs font-black text-slate-950 tabular-nums">
                          L. {selectedAccount.balanceDue.toFixed(2)}
                        </span>
                      </div>

                      {(selectedAccount.controlMeta?.customerAddressOrRoute ||
                        selectedAccount.controlMeta?.customerGpsFormattedAddress) && (
                        <p className="text-[11px] text-slate-600 leading-snug">
                          📍{' '}
                          {selectedAccount.controlMeta?.customerAddressOrRoute ||
                            selectedAccount.controlMeta?.customerGpsFormattedAddress}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-1 pt-1">
                        {onRegisterAbone && !selectedAccount.isPaid && (
                          <button
                            type="button"
                            onClick={() => onRegisterAbone(selectedAccount.sale)}
                            className="px-2 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] cursor-pointer"
                          >
                            💵 Abonar
                          </button>
                        )}
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${selectedAccount.controlMeta!.customerGpsLat},${selectedAccount.controlMeta!.customerGpsLng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px]"
                        >
                          Ir (Maps)
                        </a>
                        <a
                          href={`https://waze.com/ul?ll=${selectedAccount.controlMeta!.customerGpsLat},${selectedAccount.controlMeta!.customerGpsLng}&navigate=yes`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-bold text-[10px]"
                        >
                          Waze
                        </a>
                      </div>
                    </div>
                  </InfoWindow>
                )}
              </GoogleMap>
            </APIProvider>
          ) : (
            <LeafletFallbackMap
              accounts={visiblePinnedAccounts}
              selectedSaleId={selectedAccount?.sale.id || null}
              mapType={mapType}
              showPinLabels={showPinLabels}
              collectorLocation={collectorLocation}
              boundsKey={boundsKey}
              fitRequestVersion={fitRequestVersion}
              focusKey={focusKey}
              onSelectCustomer={(acc) => handleSelectCustomer(acc, false)}
            />
          )}

          {/* Friendly Floating Overlay when 0 customers are pinned yet */}
          {!isLoadingMapsKey && visiblePinnedAccounts.length === 0 && (
            <div className="absolute inset-x-3 bottom-3 sm:inset-x-auto sm:left-3 sm:max-w-sm bg-white/95 backdrop-blur-xs border border-slate-200 shadow-lg rounded-xl p-3 z-[400]">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-black text-slate-900">
                    {allPinnedAccounts.length === 0
                      ? 'Aún no hay ubicaciones marcadas'
                      : 'Ningún cliente ubicado en este estado'}
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                    {allPinnedAccounts.length === 0
                      ? 'Usa el botón "Ubicar" en la lista de clientes sin pin para marcar su casa o negocio y verlo aquí.'
                      : 'Cambia el filtro de estado arriba a "Todos" para ver tus clientes con pin.'}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Selected Customer Bottom Action Strip */}
        {selectedAccount && (
          <div className="p-3 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-black text-xs sm:text-sm text-slate-900 truncate">
                  {selectedAccount.sale.customerName || 'Cliente'}
                </span>
                <span className="text-[11px] font-mono text-slate-500">
                  {selectedAccount.sale.saleNumber}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${
                    getPinStyle(selectedAccount).badgeClass
                  }`}
                >
                  {getPinStyle(selectedAccount).label} · Saldo L.{' '}
                  {selectedAccount.balanceDue.toFixed(2)}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-600 truncate mt-0.5">
                📍{' '}
                {selectedAccount.controlMeta?.customerAddressOrRoute ||
                  selectedAccount.controlMeta?.customerGpsFormattedAddress ||
                  `${selectedAccount.controlMeta?.customerGpsLat?.toFixed(5)}, ${selectedAccount.controlMeta?.customerGpsLng?.toFixed(5)}`}
              </p>
              <div className="flex flex-wrap items-center gap-3 mt-0.5">
                {selectedAccount.sale.customerPhone && (
                  <a
                    href={`tel:${selectedAccount.sale.customerPhone}`}
                    className="text-[11px] text-emerald-700 hover:underline font-semibold flex items-center gap-1"
                  >
                    <Phone className="w-3 h-3" />
                    <span>{selectedAccount.sale.customerPhone}</span>
                  </a>
                )}
                {selectedAccount.effectiveNextDate && !selectedAccount.isPaid && (
                  <span className="text-[11px] text-slate-500 font-medium">
                    Próx. cobro: <strong>{selectedAccount.effectiveNextDate}</strong>
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {onRegisterAbone && !selectedAccount.isPaid && (
                <button
                  type="button"
                  onClick={() => onRegisterAbone(selectedAccount.sale)}
                  className="px-2.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs cursor-pointer flex items-center gap-1 shadow-2xs"
                >
                  <Banknote className="w-3.5 h-3.5" />
                  <span>Abonar</span>
                </button>
              )}
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${selectedAccount.controlMeta?.customerGpsLat},${selectedAccount.controlMeta?.customerGpsLng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center gap-1 shadow-2xs"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Cómo Llegar</span>
              </a>
              <a
                href={`https://waze.com/ul?ll=${selectedAccount.controlMeta?.customerGpsLat},${selectedAccount.controlMeta?.customerGpsLng}&navigate=yes`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black text-xs flex items-center gap-1 shadow-2xs"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Waze</span>
              </a>
              <button
                type="button"
                onClick={() => onEditCustomerPin(selectedAccount.sale)}
                className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs cursor-pointer flex items-center gap-1"
              >
                <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                <span>Mover Pin</span>
              </button>
              {onOpenAccountControl && (
                <button
                  type="button"
                  onClick={() => onOpenAccountControl(selectedAccount.sale)}
                  className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs cursor-pointer flex items-center gap-1"
                  title="Ver avisos, WhatsApp y detalles de la cuenta"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Cuenta</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ==================== RIGHT / BOTTOM CUSTOMER PINS DIRECTORY ==================== */}
      <div
        className={`w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col bg-slate-50 shrink-0 ${
          variant === 'modal'
            ? 'max-h-[260px] lg:max-h-none'
            : 'max-h-[260px] lg:max-h-[560px]'
        }`}
      >
        <div className="p-2.5 border-b border-slate-200 bg-white space-y-2 shrink-0">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setListTab('pinned')}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-black cursor-pointer transition-colors ${
                listTab === 'pinned'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Con Pin ({visiblePinnedAccounts.length})
            </button>
            <button
              type="button"
              onClick={() => setListTab('unpinned')}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-black cursor-pointer transition-colors ${
                listTab === 'unpinned'
                  ? 'bg-amber-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Sin Pin ({allUnpinnedAccounts.length})
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={directorySearch}
              onChange={(e) => setDirectorySearch(e.target.value)}
              placeholder="Filtrar cliente en el mapa..."
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            {directorySearch && (
              <button
                type="button"
                onClick={() => setDirectorySearch('')}
                aria-label="Limpiar filtro"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200 scroll-container">
          {listTab === 'pinned' ? (
            filteredDirectoryPinned.length === 0 ? (
              <div className="p-5 text-center text-xs text-slate-500 space-y-2">
                <MapPin className="w-7 h-7 mx-auto text-slate-300" />
                <p className="font-bold text-slate-700">
                  {allPinnedAccounts.length === 0
                    ? 'Ningún cliente tiene pin todavía'
                    : 'Sin coincidencias en este filtro'}
                </p>
                {allUnpinnedAccounts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setListTab('unpinned')}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] cursor-pointer"
                  >
                    Ver {allUnpinnedAccounts.length} cliente(s) sin ubicación
                  </button>
                )}
              </div>
            ) : (
              filteredDirectoryPinned.map((acc) => {
                const isSel = selectedAccount?.sale.id === acc.sale.id;
                const style = getPinStyle(acc);
                return (
                  <button
                    key={acc.sale.id}
                    type="button"
                    onClick={() => handleSelectCustomer(acc, true)}
                    className={`w-full text-left p-2.5 transition-colors cursor-pointer ${
                      isSel
                        ? 'bg-emerald-50 border-l-4 border-l-emerald-600'
                        : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-xs text-slate-900 truncate flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${style.dotClass}`} />
                        <span className="truncate">{acc.sale.customerName || 'Cliente'}</span>
                      </span>
                      <span className="text-[11px] font-black text-slate-900 tabular-nums shrink-0">
                        L. {acc.balanceDue.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-[11px] text-slate-500 truncate">
                        {acc.controlMeta?.customerAddressOrRoute ||
                          acc.controlMeta?.customerGpsFormattedAddress ||
                          `${acc.controlMeta?.customerGpsLat?.toFixed(4)}, ${acc.controlMeta?.customerGpsLng?.toFixed(4)}`}
                      </p>
                      <span className="text-[10px] font-bold text-slate-400 shrink-0">
                        {style.label}
                      </span>
                    </div>
                  </button>
                );
              })
            )
          ) : filteredDirectoryUnpinned.length === 0 ? (
            <div className="p-5 text-center text-xs text-emerald-700 font-bold">
              {allUnpinnedAccounts.length === 0
                ? '¡Todos tus clientes en esta vista ya tienen punto en el mapa!'
                : 'Sin coincidencias en clientes sin pin.'}
            </div>
          ) : (
            filteredDirectoryUnpinned.map((acc) => (
              <div
                key={acc.sale.id}
                className="p-2.5 bg-white flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-bold text-xs text-slate-900 truncate flex items-center gap-1">
                    <User className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">{acc.sale.customerName || 'Cliente'}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums truncate">
                    {acc.sale.saleNumber} · Saldo L. {acc.balanceDue.toFixed(2)}
                  </p>
                  {acc.controlMeta?.customerAddressOrRoute && (
                    <p className="text-[10px] text-slate-400 truncate">
                      {acc.controlMeta.customerAddressOrRoute}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onEditCustomerPin(acc.sale)}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] shrink-0 cursor-pointer flex items-center gap-1"
                >
                  <MapPin className="w-3 h-3" />
                  <span>Ubicar</span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );

  if (variant === 'modal') {
    return (
      <div className="fixed inset-0 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-[60] animate-in fade-in duration-150">
        <div className="bg-white rounded-2xl shadow-2xl max-w-6xl w-full overflow-hidden max-h-[94vh] flex flex-col border border-slate-200">
          <div className="px-4 sm:px-5 py-3 bg-slate-900 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5 text-emerald-300" />
              </div>
              <div className="min-w-0">
                <h3 className="font-black text-sm sm:text-base truncate">
                  Mapa de Clientes con Crédito — Cuentas por Cobrar
                </h3>
                <p className="text-[11px] text-slate-300 truncate">
                  {allPinnedAccounts.length} ubicado(s) en el mapa · {allUnpinnedAccounts.length}{' '}
                  sin ubicación GPS
                </p>
              </div>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar mapa"
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
          {mapContent}
        </div>
      </div>
    );
  }

  return (
    <section
      id="credit-customers-map-section"
      className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
    >
      <div className="px-3.5 sm:px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-300" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="font-black text-xs sm:text-sm text-white leading-tight">
                Mapa de Ubicación de Clientes con Crédito
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 whitespace-nowrap">
                {allPinnedAccounts.length} en mapa
              </span>
              {allUnpinnedAccounts.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/30 whitespace-nowrap">
                  {allUnpinnedAccounts.length} sin pin
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-300 truncate mt-0.5">
              Toca cualquier punto para ver el saldo del cliente, cobrar abono o abrir ruta en Google Maps / Waze.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onExpandFullScreen && (
            <button
              type="button"
              onClick={onExpandFullScreen}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-bold text-[11px] flex items-center gap-1.5 cursor-pointer"
              title="Abrir el mapa en pantalla completa"
            >
              <Maximize2 className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Pantalla Completa</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] flex items-center gap-1 cursor-pointer"
          >
            {isExpanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Ocultar</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Mostrar Mapa</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isExpanded && mapContent}
    </section>
  );
};
