import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Compass,
  ImageOff,
  Layers,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Pencil,
  Search,
  X,
} from 'lucide-react';
import type { BuildingInfo, LocationInfo } from '@/lib/types';
import { dataApi, storageFileUrl } from '@/lib/dataApi';
import { jenisKodLokasi } from '@/lib/kodLokasi';

interface DirektoriLokasiMapViewProps {
  locations: LocationInfo[];
  onEditLocation?: (location: LocationInfo) => void;
  onNavigateToSchedule?: (jadualId?: string) => void;
  highlightLocationId?: string;
}

interface ImageSize {
  width: number;
  height: number;
}

const FALLBACK_SIZE: ImageSize = { width: 1000, height: 1000 };

const isNum = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const hasMapPos = (item: { mapX?: number | null; mapY?: number | null }): boolean =>
  isNum(item.mapX) && isNum(item.mapY);

const isBox = (building: BuildingInfo): boolean =>
  isNum(building.mapW) && isNum(building.mapH) && building.mapW > 0 && building.mapH > 0;

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const normalizeName = (value?: string): string => (value ?? '').trim().toLowerCase();

/** Warna kotak/pin mengikut status agregat lokasi dalam bangunan. */
function buildingColor(stats: { total: number; selesai: number; sedang: number }): string {
  if (stats.total > 0 && stats.selesai === stats.total) return '#059669';
  if (stats.sedang > 0) return '#d97706';
  return '#64748b';
}

interface BuildingWithRooms extends BuildingInfo {
  rooms: LocationInfo[];
  selesai: number;
  sedang: number;
  belum: number;
  aset: number;
  pinned: boolean;
  /** Bangunan pseudo Luar Bangunan (KAW) — lokasi dipaparkan terus (pin sendiri jika ditanda). */
  isKawasan: boolean;
}

/**
 * Peta visual direktori lokasi menggunakan **imej peta kampus** yang dimuat naik
 * pentadbir di Tetapan. Tiada GPS/lokasi peranti diperlukan — lokasi dikumpul di
 * bawah bangunan yang ditanda pada imej.
 */
export default function DirektoriLokasiMapView({
  locations,
  onEditLocation,
  highlightLocationId,
}: DirektoriLokasiMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const leafletRef = useRef<any>(null);
  const shapeLayerRef = useRef<any>(null);
  const imageSizeRef = useRef<ImageSize>(FALLBACK_SIZE);
  const shapeRefs = useRef<Map<string, any>>(new Map());
  const selectBuildingRef = useRef<(id: string | null) => void>(() => {});
  const resizeObserverRef = useRef<ResizeObserver | null>(null);

  const [buildings, setBuildings] = useState<BuildingInfo[]>([]);
  const [mapImage, setMapImage] = useState<{ url: string; size: ImageSize } | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState<boolean>(false);
  const [mapReady, setMapReady] = useState<boolean>(false);
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(
    highlightLocationId ?? null
  );
  const [showLocationList, setShowLocationList] = useState<boolean>(true);
  const [listSearchTerm, setListSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Muatkan bangunan + imej peta kampus daripada Tetapan.
  useEffect(() => {
    let active = true;
    setIsLoading(true);
    Promise.all([dataApi.buildings.list(), dataApi.settings.get()])
      .then(([list, settings]) => {
        if (!active) return;
        setBuildings(list);
        const url = storageFileUrl(settings.petaKampusKey);
        if (!url) {
          setMapImage(null);
          return;
        }
        const width = Number(settings.petaKampusLebar);
        const height = Number(settings.petaKampusTinggi);
        setMapImage({
          url,
          size: {
            width: isNum(width) && width > 0 ? width : FALLBACK_SIZE.width,
            height: isNum(height) && height > 0 ? height : FALLBACK_SIZE.height,
          },
        });
      })
      .catch((error: any) => {
        if (active) setLoadError(error?.message ?? 'Gagal memuatkan peta kampus.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  /**
   * Senarai lokasi bagi setiap bangunan. `buildingId` ialah pautan kanonik (sama
   * seperti kiraan "lokasi" di Peta Bangunan); nama hanya sandaran untuk rekod
   * lama yang belum membawa `buildingId`.
   */
  const buildingsWithRooms = useMemo<BuildingWithRooms[]>(() => {
    const byId = new Map<string, LocationInfo[]>();
    const byName = new Map<string, LocationInfo[]>();
    locations.forEach((location) => {
      if (location.buildingId) {
        const list = byId.get(location.buildingId) ?? [];
        list.push(location);
        byId.set(location.buildingId, list);
        return;
      }
      const key = normalizeName(location.bangunan);
      if (!key) return;
      const list = byName.get(key) ?? [];
      list.push(location);
      byName.set(key, list);
    });

    return buildings
      .map((building) => {
        const rooms = [
          ...(byId.get(building.id) ?? []),
          ...(byName.get(normalizeName(building.nama)) ?? []),
        ];
        const selesai = rooms.filter((room) => room.statusPemeriksaan === 'Selesai').length;
        const sedang = rooms.filter(
          (room) => room.statusPemeriksaan === 'Sedang Dijalankan'
        ).length;
        return {
          ...building,
          rooms,
          selesai,
          sedang,
          belum: rooms.length - selesai - sedang,
          aset: rooms.reduce((total, room) => total + (Number(room.anggaranAset) || 0), 0),
          pinned: hasMapPos(building),
          isKawasan: (building.kod || '').trim().toUpperCase() === 'KAW',
        };
      })
      .sort((a, b) => {
        // Yang ada lokasi & ditanda dahulu, kemudian ikut nama.
        if (a.rooms.length !== b.rooms.length) return b.rooms.length - a.rooms.length;
        return a.nama.localeCompare(b.nama);
      });
  }, [buildings, locations]);

  /**
   * Luar Bangunan (KAW) tidak mempunyai pin bangunan — lokasinya terselerak.
   * Ia dipaparkan sebagai kumpulan lokasi langsung dalam senarai.
   */
  const kawasanBuilding = useMemo(
    () => buildingsWithRooms.find((building) => building.isKawasan) ?? null,
    [buildingsWithRooms]
  );

  /** Lokasi Luar Bangunan yang sudah mempunyai pin sendiri pada imej peta. */
  const kawasanBerpin = useMemo(
    () =>
      locations.filter(
        (location) => jenisKodLokasi(location.kodRuang) === 'KAW' && hasMapPos(location)
      ).length,
    [locations]
  );

  /** Bangunan sebenar yang mempunyai lokasi tetapi belum ditanda pada imej. */
  const unpinnedWithRooms = useMemo(
    () =>
      buildingsWithRooms.filter(
        (building) => !building.isKawasan && building.rooms.length > 0 && !building.pinned
      ),
    [buildingsWithRooms]
  );

  const selectedBuilding = useMemo(
    () => buildingsWithRooms.find((building) => building.id === selectedBuildingId) ?? null,
    [buildingsWithRooms, selectedBuildingId]
  );

  const selectedRoomIds = useMemo(
    () => new Set(selectedBuilding?.rooms.map((room) => room.id) ?? []),
    [selectedBuilding]
  );

  const filteredRooms = useMemo(() => {
    const keyword = listSearchTerm.trim().toLowerCase();
    return locations.filter((location) => {
      if (selectedBuilding && !selectedRoomIds.has(location.id)) return false;
      if (statusFilter !== 'all' && location.statusPemeriksaan !== statusFilter) return false;
      if (!keyword) return true;
      return (
        location.kodRuang.toLowerCase().includes(keyword) ||
        location.nama.toLowerCase().includes(keyword) ||
        location.bangunan.toLowerCase().includes(keyword) ||
        location.penjaga.toLowerCase().includes(keyword)
      );
    });
  }, [locations, selectedBuilding, selectedRoomIds, listSearchTerm, statusFilter]);

  const pctToLatLng = (x: number, y: number): [number, number] => {
    const { width, height } = imageSizeRef.current;
    return [height * (1 - y / 100), width * (x / 100)];
  };

  const shapeBounds = (building: BuildingWithRooms) => {
    const L = leafletRef.current;
    if (!L) return null;
    return L.latLngBounds(
      pctToLatLng(building.mapX! - building.mapW! / 2, building.mapY! + building.mapH! / 2),
      pctToLatLng(building.mapX! + building.mapW! / 2, building.mapY! - building.mapH! / 2)
    );
  };

  const focusBuilding = (buildingId: string | null) => {
    setSelectedBuildingId(buildingId);
    const map = mapInstanceRef.current;
    if (!map) return;
    if (!buildingId) {
      const L = leafletRef.current;
      const pinned = buildingsWithRooms.filter((building) => building.pinned);
      const pinLuar = locations.filter(
        (location) => jenisKodLokasi(location.kodRuang) === 'KAW' && hasMapPos(location)
      );
      if (L && (pinned.length > 0 || pinLuar.length > 0)) {
        const bounds = L.latLngBounds([]);
        pinned.forEach((building) => {
          if (isBox(building)) {
            const box = shapeBounds(building);
            if (box) bounds.extend(box);
          } else {
            bounds.extend(pctToLatLng(building.mapX!, building.mapY!));
          }
        });
        pinLuar.forEach((location) =>
          bounds.extend(pctToLatLng(Number(location.mapX), Number(location.mapY)))
        );
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 1.5 });
      }
      return;
    }

    const building = buildingsWithRooms.find((item) => item.id === buildingId);
    if (!building || !building.pinned) return;

    if (isBox(building)) {
      const bounds = shapeBounds(building);
      if (bounds) map.fitBounds(bounds, { padding: [70, 70], maxZoom: 2.5 });
    } else {
      map.setView(
        pctToLatLng(building.mapX!, building.mapY!),
        Math.min(Math.max(map.getZoom(), 1), 2.5)
      );
    }

    const shape = shapeRefs.current.get(buildingId);
    if (shape?.openTooltip) shape.openTooltip();
  };

  // Klik kotak/pin bangunan → tapis senarai lokasi bangunan itu.
  useEffect(() => {
    selectBuildingRef.current = (id: string | null) => focusBuilding(id);
  });

  // Inisialisasi peta imej kampus.
  useEffect(() => {
    if (!mapImage) return;
    let isMounted = true;
    const shapeMap = shapeRefs.current;

    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }
    setMapReady(false);

    import('leaflet').then((L) => {
      if (!isMounted || !mapContainerRef.current) return;
      leafletRef.current = L;

      const height = 100;
      const width = height * (mapImage.size.width / mapImage.size.height);
      imageSizeRef.current = { width, height };

      const map = L.map(mapContainerRef.current, {
        crs: L.CRS.Simple,
        zoomControl: true,
        minZoom: -3,
        maxZoom: 4,
        zoomSnap: 0.25,
        attributionControl: false,
      });

      const bounds = L.latLngBounds([0, 0], [height, width]);
      const overlay = L.imageOverlay(mapImage.url, bounds).addTo(map);
      overlay.on('load', () => setImageFailed(false));
      overlay.on('error', () => setImageFailed(true));
      map.fitBounds(bounds);
      map.setMaxBounds(bounds.pad(0.5));

      shapeLayerRef.current = L.layerGroup().addTo(map);

      mapInstanceRef.current = map;
      setMapReady(true);

      const invalidate = () => mapInstanceRef.current?.invalidateSize();
      [0, 120, 300, 700].forEach((delay) => window.setTimeout(invalidate, delay));
      if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
        resizeObserverRef.current = new ResizeObserver(invalidate);
        resizeObserverRef.current.observe(mapContainerRef.current);
      }
    });

    return () => {
      isMounted = false;
      resizeObserverRef.current?.disconnect();
      resizeObserverRef.current = null;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      shapeLayerRef.current = null;
      shapeMap.clear();
      setMapReady(false);
    };
  }, [mapImage?.url]);

  // Lukis kotak/pin bangunan dengan warna status agregat.
  useEffect(() => {
    if (!mapReady) return;
    const L = leafletRef.current;
    const layerGroup = shapeLayerRef.current;
    if (!L || !layerGroup) return;

    layerGroup.clearLayers();
    shapeRefs.current.clear();

    buildingsWithRooms.forEach((building) => {
      if (!building.pinned) return;

      const isSelected = selectedBuildingId === building.id;
      const color = buildingColor({
        total: building.rooms.length,
        selesai: building.selesai,
        sedang: building.sedang,
      });
      const roomCount = building.rooms.length;
      const label = escapeHtml(building.nama);
      const tooltip = `${label} • ${roomCount} lokasi • ${building.selesai} selesai • ${building.aset} aset`;

      if (isBox(building)) {
        const bounds = shapeBounds(building);
        if (!bounds) return;
        const rect = L.rectangle(bounds, {
          color: isSelected ? '#fbbf24' : color,
          weight: isSelected ? 4 : 2,
          fillColor: color,
          fillOpacity: isSelected ? 0.4 : 0.25,
          bubblingMouseEvents: false,
        });
        rect.bindTooltip(tooltip, { sticky: true });
        rect.on('click', (event: any) => {
          L.DomEvent.stopPropagation(event);
          selectBuildingRef.current(building.id);
        });
        rect.addTo(layerGroup);
        shapeRefs.current.set(building.id, rect);
        return;
      }

      const icon = L.divIcon({
        className: 'lokasi-building-pin',
        html: `
          <div style="display:flex; flex-direction:column; align-items:center; transform:translate(-50%,-100%);">
            <div style="
              display:flex; align-items:center; gap:5px;
              background:${color}; color:#ffffff;
              border:2px solid ${isSelected ? '#fbbf24' : '#ffffff'};
              border-radius:10px; padding:3px 8px; font-size:11px; font-weight:800;
              white-space:nowrap; box-shadow:0 8px 18px rgba(0,0,0,0.45); font-family:inherit;
            ">
              <span>🏢</span>
              <span>${label}</span>
              <span style="background:rgba(0,0,0,0.35); border-radius:9999px; padding:0 5px; font-size:9px; font-weight:800;">
                ${roomCount}
              </span>
            </div>
            <div style="width:12px;height:12px;margin-top:2px;border-radius:50%;background:${color};border:2px solid #ffffff;"></div>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker(pctToLatLng(building.mapX!, building.mapY!), {
        icon,
        zIndexOffset: 500,
      });
      marker.bindTooltip(tooltip, { direction: 'top', offset: [0, -20] });
      marker.on('click', () => selectBuildingRef.current(building.id));
      marker.addTo(layerGroup);
      shapeRefs.current.set(building.id, marker);
    });

    // Pin lokasi Luar Bangunan: tiada bangunan, jadi lokasi ditanda terus pada imej.
    locations
      .filter(
        (location) => jenisKodLokasi(location.kodRuang) === 'KAW' && hasMapPos(location)
      )
      .forEach((location) => {
        const isSelected = selectedLocationId === location.id;
        const color = isSelected ? '#fbbf24' : '#6366f1';
        const icon = L.divIcon({
          className: 'lokasi-luar-pin',
          html: `
            <div style="
              display:flex; align-items:center; justify-content:center;
              width:24px; height:24px; border-radius:9999px;
              background:${color}; border:2px solid #ffffff;
              box-shadow:0 6px 14px rgba(0,0,0,0.45);
              transform:translate(-50%,-50%); font-size:11px;
            ">📍</div>
          `,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = L.marker(
          pctToLatLng(Number(location.mapX), Number(location.mapY)),
          { icon, zIndexOffset: 650 }
        );
        marker.bindTooltip(
          `${escapeHtml(location.nama)} • ${escapeHtml(location.kodRuang)} • Luar Bangunan`,
          { direction: 'top' }
        );
        marker.on('click', () => {
          setSelectedLocationId(location.id);
          const kawasan = buildingsWithRooms.find((building) => building.isKawasan);
          if (kawasan) focusBuilding(kawasan.id);
        });
        marker.addTo(layerGroup);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildingsWithRooms, selectedBuildingId, selectedLocationId, mapReady]);

  useEffect(() => {
    const timer = setTimeout(() => mapInstanceRef.current?.invalidateSize(), 220);
    return () => clearTimeout(timer);
  }, [isFullscreen, showLocationList]);

  /** Fokus pin lokasi (Luar Bangunan) jika ada; jika tidak, fokus bangunan. */
  const fokusLokasi = (room: LocationInfo) => {
    setSelectedLocationId(room.id);
    if (hasMapPos(room)) {
      const map = mapInstanceRef.current;
      if (map) {
        map.setView(
          pctToLatLng(Number(room.mapX), Number(room.mapY)),
          Math.min(Math.max(map.getZoom(), 1), 2.5)
        );
      }
      const kawasan = buildingsWithRooms.find((building) => building.isKawasan);
      if (kawasan) setSelectedBuildingId(kawasan.id);
      return true;
    }
    return false;
  };

  // Sorot lokasi yang diminta daripada direktori.
  useEffect(() => {
    if (!highlightLocationId || !mapReady) return;
    const room = locations.find((location) => location.id === highlightLocationId);
    if (!room) return;
    if (fokusLokasi(room)) return;
    setSelectedLocationId(room.id);
    const building = buildingsWithRooms.find(
      (item) =>
        (room.buildingId ? item.id === room.buildingId : false) ||
        normalizeName(item.nama) === normalizeName(room.bangunan)
    );
    if (building?.pinned) focusBuilding(building.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightLocationId, mapReady]);

  const handleFocusRoom = (room: LocationInfo) => {
    if (fokusLokasi(room)) return;
    setSelectedLocationId(room.id);
    const building = buildingsWithRooms.find(
      (item) =>
        (room.buildingId ? item.id === room.buildingId : false) ||
        normalizeName(item.nama) === normalizeName(room.bangunan)
    );
    if (building) focusBuilding(building.id);
  };

  const statusCounts = useMemo(() => {
    const selesai = locations.filter((room) => room.statusPemeriksaan === 'Selesai').length;
    const sedang = locations.filter(
      (room) => room.statusPemeriksaan === 'Sedang Dijalankan'
    ).length;
    return { selesai, sedang, belum: locations.length - selesai - sedang };
  }, [locations]);

  const pinnedBuildings = buildingsWithRooms.filter((building) => building.pinned);

  if (isLoading) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 flex items-center justify-center gap-2 text-slate-300 text-xs">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Memuatkan peta kampus…</span>
      </div>
    );
  }

  if (!mapImage) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-3">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center">
          <ImageOff className="w-6 h-6 text-amber-400" />
        </div>
        <h3 className="text-sm font-bold text-white">Imej peta kampus belum dimuat naik</h3>
        <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
          Peta visual ini menggunakan imej kampus (tanpa GPS). Pentadbir Sistem perlu memuat naik
          imej peta di <strong className="text-slate-200">Tetapan → 4. Peta Kampus</strong> dan
          menanda bangunan di <strong className="text-slate-200">Direktori Lokasi → Peta Bangunan</strong>.
        </p>
        {loadError && <p className="text-[11px] text-rose-300">{loadError}</p>}
      </div>
    );
  }

  return (
    <div
      className={`relative bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm transition-all duration-300 ${
        isFullscreen ? 'fixed inset-4 z-50 rounded-2xl shadow-2xl' : 'w-full'
      }`}
    >
      {/* Header */}
      <div className="bg-slate-950 p-3 sm:p-4 border-b border-slate-800 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center font-bold shrink-0">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs sm:text-sm font-bold tracking-tight text-white">
                Peta Visual Direktori Lokasi & Makmal
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-400/15 text-emerald-300 border border-emerald-400/30">
                Peta Imej Kampus
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {locations.length} lokasi dalam {pinnedBuildings.length} bangunan ditanda
              {kawasanBuilding && kawasanBuilding.rooms.length > 0
                ? ` · ${kawasanBuilding.rooms.length} luar bangunan (${kawasanBerpin} dipin)`
                : ''}{' '}
              &bull; Tanpa GPS — klik bangunan/pin untuk lihat lokasi
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLocationList(!showLocationList)}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
              showLocationList
                ? 'bg-slate-800 text-amber-300 border-slate-700'
                : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
            }`}
            title="Buka / Tutup Senarai Bilik & Makmal"
          >
            <Layers className="w-4 h-4" />
            <span className="hidden sm:inline">Senarai Lokasi</span>
            <span className="text-[10px] font-mono bg-slate-950 text-amber-300 px-1.5 py-0.2 rounded">
              {filteredRooms.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition cursor-pointer"
            title={isFullscreen ? 'Keluar Mod Skrin Penuh' : 'Mod Skrin Penuh'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {loadError && (
        <div className="bg-rose-950/80 border-b border-rose-800/60 p-2.5 px-4 text-rose-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {unpinnedWithRooms.length > 0 && (
        <div className="bg-amber-50 border-b border-amber-200 p-2.5 px-4 text-amber-900 text-[11px] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            {unpinnedWithRooms.length} bangunan ada lokasi tetapi belum ditanda pada imej (
            {unpinnedWithRooms.map((building) => building.nama).join(', ')}). Ruangnya tetap
            dipaparkan dalam senarai; tandakan bangunan di <strong>Peta Bangunan</strong> untuk
            memaparkannya di sini.
          </span>
        </div>
      )}

      {/* Bangunan quick-focus chips */}
      <div className="bg-slate-900/90 border-b border-slate-800 px-3 py-2 flex items-center gap-1.5 overflow-x-auto text-[11px] text-slate-300">
        <span className="font-bold text-slate-400 shrink-0 text-[10px] uppercase font-mono mr-1">
          Fokus Bangunan:
        </span>
        <button
          type="button"
          onClick={() => focusBuilding(null)}
          className={`px-2.5 py-1 rounded-lg font-medium border transition whitespace-nowrap cursor-pointer shrink-0 ${
            selectedBuildingId === null
              ? 'bg-amber-400 text-slate-950 border-amber-300'
              : 'bg-slate-800/80 hover:bg-amber-400 hover:text-slate-950 text-slate-200 border-slate-700/60'
          }`}
        >
          Semua ({locations.length})
        </button>
        {kawasanBuilding && kawasanBuilding.rooms.length > 0 && (
          <button
            type="button"
            onClick={() => focusBuilding(kawasanBuilding.id)}
            title={`${kawasanBuilding.rooms.length} lokasi Luar Bangunan (KAW) · ${kawasanBerpin} dipin pada peta`}
            className={`px-2.5 py-1 rounded-lg font-medium border transition whitespace-nowrap cursor-pointer shrink-0 ${
              selectedBuildingId === kawasanBuilding.id
                ? 'bg-indigo-400 text-slate-950 border-indigo-300'
                : 'bg-indigo-500/20 hover:bg-indigo-400 hover:text-slate-950 text-indigo-200 border-indigo-400/40'
            }`}
          >
            Luar Bangunan
            <span className="ml-1 font-mono text-[10px]">({kawasanBuilding.rooms.length})</span>
          </button>
        )}
        {pinnedBuildings.map((building) => (
          <button
            key={building.id}
            type="button"
            onClick={() => focusBuilding(building.id)}
            title={`${building.rooms.length} lokasi dalam ${building.nama}`}
            className={`px-2.5 py-1 rounded-lg font-medium border transition whitespace-nowrap cursor-pointer shrink-0 ${
              selectedBuildingId === building.id
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-slate-800/80 hover:bg-amber-400 hover:text-slate-950 text-slate-200 border-slate-700/60'
            }`}
          >
            {building.nama}
            <span className="ml-1 font-mono text-[10px] text-amber-300">
              ({building.rooms.length})
            </span>
          </button>
        ))}
      </div>

      {/* Map + side drawer */}
      <div className="relative flex flex-col md:flex-row h-[550px] sm:h-[620px] w-full">
        <div className="flex-1 h-full w-full relative z-0">
          <div
            ref={mapContainerRef}
            className="h-full w-full z-0 bg-slate-950"
            style={{ backgroundColor: '#0b1220' }}
          />

          {!mapReady && (
            <div className="absolute inset-0 grid place-items-center pointer-events-none bg-slate-950/70">
              <span className="text-[11px] font-semibold text-slate-300">Memuatkan peta…</span>
            </div>
          )}

          {imageFailed && (
            <div className="absolute inset-0 grid place-items-center bg-slate-950/80 p-6 text-center">
              <div className="space-y-1.5">
                <ImageOff className="w-8 h-8 mx-auto text-rose-400" />
                <p className="text-xs font-bold text-white">Imej peta gagal dimuatkan</p>
                <p className="text-[11px] text-slate-400">
                  Muat naik semula imej di Tetapan → Peta Kampus.
                </p>
              </div>
            </div>
          )}

          {/* Legend */}
          <div className="absolute bottom-3 left-3 z-10 bg-slate-900/95 backdrop-blur-md text-white p-2.5 rounded-xl border border-slate-700/80 shadow-lg text-[11px] space-y-1.5 pointer-events-none">
            <span className="font-bold text-slate-300 block text-[10px] uppercase tracking-wider font-mono">
              Petunjuk Status
            </span>
            <div className="flex flex-col gap-1 text-[11px]">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-sm bg-emerald-600 border border-white"></div>
                <span className="text-slate-200">Semua lokasi selesai</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-sm bg-amber-600 border border-white"></div>
                <span className="text-slate-200">Ada lokasi sedang diperiksa</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-sm bg-slate-500 border border-white"></div>
                <span className="text-slate-200">Belum mula / tiada lokasi</span>
              </div>
            </div>
            <div className="pt-1 border-t border-slate-800 text-[10px] font-mono text-slate-400">
              Selesai {statusCounts.selesai} &bull; Sedang {statusCounts.sedang} &bull; Belum{' '}
              {statusCounts.belum}
            </div>
          </div>
        </div>

        {showLocationList && (
          <div className="w-full md:w-80 lg:w-96 bg-slate-900 border-t md:border-t-0 md:border-l border-slate-800 flex flex-col h-72 md:h-full z-10 shrink-0">
            <div className="p-3 border-b border-slate-800 space-y-2 bg-slate-950">
              {selectedBuilding && (
                <div className="flex items-center justify-between gap-2 text-[11px] bg-amber-400/10 border border-amber-400/40 rounded-lg px-2 py-1.5">
                  <span className="font-bold text-amber-200 truncate">
                    {selectedBuilding.nama}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedBuildingId(null)}
                    className="text-amber-300 hover:text-white cursor-pointer"
                    title="Tunjuk semua bangunan"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={listSearchTerm}
                  onChange={(event) => setListSearchTerm(event.target.value)}
                  placeholder="Cari lokasi / makmal / penjaga…"
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-700 bg-slate-900 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-4 gap-1 text-[10px] font-semibold text-center">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`py-1 rounded cursor-pointer ${
                    statusFilter === 'all'
                      ? 'bg-amber-400 text-slate-950 font-bold'
                      : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  Semua ({locations.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('Selesai')}
                  className={`py-1 rounded cursor-pointer ${
                    statusFilter === 'Selesai'
                      ? 'bg-emerald-500 text-white font-bold'
                      : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  Selesai
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('Sedang Dijalankan')}
                  className={`py-1 rounded cursor-pointer ${
                    statusFilter === 'Sedang Dijalankan'
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  Sedang
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('Belum Mula')}
                  className={`py-1 rounded cursor-pointer ${
                    statusFilter === 'Belum Mula'
                      ? 'bg-slate-600 text-white font-bold'
                      : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  Belum
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60 p-1">
              {filteredRooms.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-xs">
                  <MapPin className="w-6 h-6 mx-auto mb-1.5 text-slate-600" />
                  Tiada lokasi sepadan penapis.
                </div>
              ) : (
                filteredRooms.map((room) => {
                  const isSelected = selectedLocationId === room.id;
                  const isSelesai = room.statusPemeriksaan === 'Selesai';
                  const isSedang = room.statusPemeriksaan === 'Sedang Dijalankan';

                  return (
                    <div
                      key={room.id}
                      onClick={() => handleFocusRoom(room)}
                      className={`p-3 cursor-pointer transition text-xs rounded-xl mx-1 my-0.5 ${
                        isSelected
                          ? 'bg-amber-400/15 border border-amber-400/50 text-white'
                          : 'hover:bg-slate-800/80 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="font-mono font-bold text-[11px] text-amber-300">
                          {room.kodRuang}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {onEditLocation && (
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                onEditLocation(room);
                              }}
                              className="p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                              title="Kemaskini maklumat lokasi"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isSelesai
                                ? 'bg-emerald-500'
                                : isSedang
                                ? 'bg-amber-500'
                                : 'bg-slate-500'
                            }`}
                          />
                        </div>
                      </div>

                      <div className="font-bold text-white leading-tight mb-1">{room.nama}</div>

                      <div className="text-[11px] text-slate-400 flex items-center justify-between">
                        <span className="flex items-center gap-1">
                          {jenisKodLokasi(room.kodRuang) === 'KAW' ? (
                            <MapPin className="w-3 h-3 text-indigo-400" />
                          ) : (
                            <Building2 className="w-3 h-3 text-slate-500" />
                          )}
                          {room.bangunan || (jenisKodLokasi(room.kodRuang) === 'KAW' ? 'Luar Bangunan' : '—')}
                          {hasMapPos(room) && (
                            <span className="font-mono text-[9px] text-indigo-300">• dipin</span>
                          )}
                        </span>
                        <span className="font-mono text-slate-500">{room.anggaranAset} aset</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-2.5 bg-slate-950 border-t border-slate-800 text-[10px] text-slate-400 text-center font-mono">
              {selectedBuilding ? (
                <span className="flex items-center justify-center gap-1 text-emerald-400">
                  <CheckCircle2 className="w-3 h-3" />
                  Menapis {selectedBuilding.nama}
                </span>
              ) : (
                'Klik lokasi untuk zum ke pin/bangunan pada peta'
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
