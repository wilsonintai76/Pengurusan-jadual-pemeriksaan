import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  CloudUpload,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  MousePointerClick,
  Pencil,
  RefreshCw,
  Save,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { BuildingInfo } from '@/lib/types';
import { dataApi, storageFileUrl } from '@/lib/dataApi';

interface DirektoriBangunanMapViewProps {
  canManage: boolean;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
  /** Dipanggil selepas bangunan disimpan/dipadam — lokasi merujuk nama bangunan. */
  onBuildingsChanged?: () => void | Promise<void>;
}

interface ImageSize {
  width: number;
  height: number;
}

type DrawMode = 'pin' | 'box';

const FALLBACK_SIZE: ImageSize = { width: 1000, height: 1000 };

interface BuildingDraft {
  id?: string;
  kod: string;
  nama: string;
  kampusZon: string;
  /** Kedudukan pada imej peta (peratus 0–100). */
  mapX: number | null;
  mapY: number | null;
  mapW: number;
  mapH: number;
  totalLokasi?: number;
}

const isNum = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const hasMapPos = (building: { mapX?: number | null; mapY?: number | null }): boolean =>
  isNum(building.mapX) && isNum(building.mapY);

const isBox = (building: { mapW?: number | null; mapH?: number | null }): boolean =>
  isNum(building.mapW) && isNum(building.mapH) && building.mapW > 0 && building.mapH > 0;

const clampPct = (value: number): number => Math.min(100, Math.max(0, value));

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const emptyDraft = (): BuildingDraft => ({
  kod: '',
  nama: '',
  kampusZon: '',
  mapX: null,
  mapY: null,
  mapW: 0,
  mapH: 0,
});

/**
 * Penetapan bangunan/blok pada imej peta kampus yang dimuat naik pentadbir dalam Tetapan.
 * Admin hanya perlu klik untuk meletakkan pin, atau seret untuk melukis kotak bangunan.
 */
export default function DirektoriBangunanMapView({
  canManage,
  onShowToast,
  onBuildingsChanged,
}: DirektoriBangunanMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const leafletRef = useRef<any>(null);
  const buildingLayerRef = useRef<any>(null);
  const draftLayerRef = useRef<any>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const imageSizeRef = useRef<ImageSize>(FALLBACK_SIZE);
  const drawStartRef = useRef<{ x: number; y: number } | null>(null);
  const previewRectRef = useRef<any>(null);

  const clickHandlerRef = useRef<(latlng: any) => void>(() => {});
  const mouseDownHandlerRef = useRef<(latlng: any) => void>(() => {});
  const mouseMoveHandlerRef = useRef<(latlng: any) => void>(() => {});
  const mouseUpHandlerRef = useRef<(latlng: any) => void>(() => {});

  const [buildings, setBuildings] = useState<BuildingInfo[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mapImage, setMapImage] = useState<{ url: string; size: ImageSize } | null>(null);
  const [mapReady, setMapReady] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [listFilter, setListFilter] = useState<'marked' | 'unmarked' | 'all'>('marked');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawMode, setDrawMode] = useState<DrawMode>('pin');
  const [form, setForm] = useState<BuildingDraft | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const editingId = form?.id ?? null;

  const notify = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    if (onShowToast) onShowToast(message, type);
    else if (type === 'error') console.error(message);
  };

  const pctToLatLng = (x: number, y: number): [number, number] => {
    const { width, height } = imageSizeRef.current;
    return [height * (1 - y / 100), width * (x / 100)];
  };

  const latLngToPct = (lat: number, lng: number): { x: number; y: number } => {
    const { width, height } = imageSizeRef.current;
    return {
      x: clampPct((lng / width) * 100),
      y: clampPct((1 - lat / height) * 100),
    };
  };

  // Klik peta: letak pin bangunan.
  useEffect(() => {
    clickHandlerRef.current = (latlng: any) => {
      if (!canManage || drawMode !== 'pin') return;
      const { x, y } = latLngToPct(latlng.lat, latlng.lng);
      setForm((prev) => ({ ...(prev ?? emptyDraft()), mapX: x, mapY: y, mapW: 0, mapH: 0 }));
    };
  }, [canManage, drawMode]);

  // Seret untuk melukis kotak bangunan.
  useEffect(() => {
    mouseDownHandlerRef.current = (latlng: any) => {
      if (!canManage || drawMode !== 'box') return;
      drawStartRef.current = latLngToPct(latlng.lat, latlng.lng);
    };

    mouseMoveHandlerRef.current = (latlng: any) => {
      const start = drawStartRef.current;
      const L = leafletRef.current;
      const map = mapInstanceRef.current;
      if (!start || !L || !map) return;

      const end = latLngToPct(latlng.lat, latlng.lng);
      const bounds = L.latLngBounds(
        pctToLatLng(Math.min(start.x, end.x), Math.max(start.y, end.y)),
        pctToLatLng(Math.max(start.x, end.x), Math.min(start.y, end.y))
      );

      if (previewRectRef.current) {
        previewRectRef.current.setBounds(bounds);
      } else {
        previewRectRef.current = L.rectangle(bounds, {
          color: '#f59e0b',
          weight: 2,
          dashArray: '6 4',
          fillColor: '#f59e0b',
          fillOpacity: 0.15,
          interactive: false,
        }).addTo(map);
      }
    };

    mouseUpHandlerRef.current = (latlng: any) => {
      const start = drawStartRef.current;
      const map = mapInstanceRef.current;
      if (!start || !map) return;

      drawStartRef.current = null;
      if (previewRectRef.current) {
        map.removeLayer(previewRectRef.current);
        previewRectRef.current = null;
      }

      const end = latLngToPct(latlng.lat, latlng.lng);
      const width = Math.abs(end.x - start.x);
      const height = Math.abs(end.y - start.y);
      if (width < 0.6 || height < 0.6) {
        notify('Kotak terlalu kecil — seret lebih luas untuk menanda bangunan.', 'info');
        return;
      }

      setForm((prev) => ({
        ...(prev ?? emptyDraft()),
        mapX: (start.x + end.x) / 2,
        mapY: (start.y + end.y) / 2,
        mapW: width,
        mapH: height,
      }));
    };
  }, [canManage, drawMode]);

  const loadBuildings = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [list, settings] = await Promise.all([dataApi.buildings.list(), dataApi.settings.get()]);
      setBuildings(list);
      const url = storageFileUrl(settings.petaKampusKey);
      if (!url) {
        setMapImage(null);
      } else {
        const width = Number(settings.petaKampusLebar);
        const height = Number(settings.petaKampusTinggi);
        setMapImage({
          url,
          size: {
            width: isNum(width) && width > 0 ? width : FALLBACK_SIZE.width,
            height: isNum(height) && height > 0 ? height : FALLBACK_SIZE.height,
          },
        });
      }
    } catch (error: any) {
      setLoadError(error?.message ?? 'Gagal memuatkan senarai bangunan.');
      setBuildings([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadBuildings();
  }, []);

  // Inisialisasi peta imej kampus.
  useEffect(() => {
    if (!mapImage) return;
    let isMounted = true;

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
      L.imageOverlay(mapImage.url, bounds).addTo(map);
      map.fitBounds(bounds);
      map.setMaxBounds(bounds.pad(0.5));

      buildingLayerRef.current = L.layerGroup().addTo(map);
      draftLayerRef.current = L.layerGroup().addTo(map);

      map.on('click', (event: any) => clickHandlerRef.current(event.latlng));
      map.on('mousedown', (event: any) => mouseDownHandlerRef.current(event.latlng));
      map.on('mousemove', (event: any) => mouseMoveHandlerRef.current(event.latlng));
      map.on('mouseup', (event: any) => mouseUpHandlerRef.current(event.latlng));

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
      buildingLayerRef.current = null;
      draftLayerRef.current = null;
      previewRectRef.current = null;
      drawStartRef.current = null;
      setMapReady(false);
    };
  }, [mapImage?.url]);

  // Mod kotak: halang seretan peta supaya seret melukis kotak.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (drawMode === 'box' && canManage) {
      map.dragging.disable();
      if (mapContainerRef.current) mapContainerRef.current.style.cursor = 'crosshair';
    } else {
      map.dragging.enable();
      if (mapContainerRef.current) mapContainerRef.current.style.cursor = '';
    }
  }, [drawMode, canManage, mapReady]);

  /** Pilih bangunan sedia ada untuk dikemas kini. */
  const selectBuilding = (building: BuildingInfo, fly = true) => {
    setSelectedId(building.id);
    setForm({
      id: building.id,
      kod: building.kod,
      nama: building.nama,
      kampusZon: building.kampusZon,
      mapX: hasMapPos(building) ? Number(building.mapX) : null,
      mapY: hasMapPos(building) ? Number(building.mapY) : null,
      mapW: isBox(building) ? Number(building.mapW) : 0,
      mapH: isBox(building) ? Number(building.mapH) : 0,
      totalLokasi: building.totalLokasi,
    });

    if (!fly || !mapInstanceRef.current || !hasMapPos(building)) return;
    const map = mapInstanceRef.current;

    if (isBox(building)) {
      const bounds = shapeBounds(building);
      if (bounds) map.fitBounds(bounds, { padding: [70, 70], maxZoom: 2.5 });
    } else {
      map.setView(
        pctToLatLng(Number(building.mapX), Number(building.mapY)),
        Math.min(Math.max(map.getZoom(), 1), 2.5)
      );
    }
  };

  const shapeBounds = (building: { mapX?: number | null; mapY?: number | null; mapW?: number | null; mapH?: number | null }) => {
    const L = leafletRef.current;
    if (!L || !hasMapPos(building) || !isBox(building)) return null;
    return L.latLngBounds(
      pctToLatLng(building.mapX! - building.mapW! / 2, building.mapY! + building.mapH! / 2),
      pctToLatLng(building.mapX! + building.mapW! / 2, building.mapY! - building.mapH! / 2)
    );
  };

  // Pin/kotak bangunan berdaftar.
  useEffect(() => {
    if (!mapReady) return;
    const L = leafletRef.current;
    const layerGroup = buildingLayerRef.current;
    if (!L || !layerGroup) return;

    layerGroup.clearLayers();

    buildings.forEach((building) => {
      // Bangunan yang sedang diedit dipaparkan melalui pin/kotak draf.
      if (editingId === building.id || !hasMapPos(building)) return;

      const isSelected = selectedId === building.id;
      const label = escapeHtml(building.nama);
      const tooltip = `${label} • ${building.totalLokasi} ruang`;

      if (isBox(building)) {
        const bounds = shapeBounds(building);
        if (!bounds) return;
        const rect = L.rectangle(bounds, {
          color: isSelected ? '#f59e0b' : '#fbbf24',
          weight: isSelected ? 3 : 2,
          fillColor: '#f59e0b',
          fillOpacity: isSelected ? 0.3 : 0.18,
          bubblingMouseEvents: false,
        });
        rect.bindTooltip(tooltip, { sticky: true });
        rect.on('click', (event: any) => {
          L.DomEvent.stopPropagation(event);
          selectBuilding(building);
        });
        rect.addTo(layerGroup);
        return;
      }

      const icon = L.divIcon({
        className: 'building-map-pin',
        html: `
          <div style="display:flex; flex-direction:column; align-items:center; transform:translate(-50%,-100%);">
            <div style="
              display:flex; align-items:center; gap:5px;
              background:${isSelected ? '#f59e0b' : '#0f172a'};
              color:${isSelected ? '#0f172a' : '#fbbf24'};
              border:2px solid ${isSelected ? '#fffbeb' : '#fbbf24'};
              border-radius:10px; padding:3px 8px; font-size:11px; font-weight:800;
              white-space:nowrap; box-shadow:0 8px 18px rgba(0,0,0,0.45); font-family:inherit;
            ">
              <span>🏢</span>
              <span>${label}</span>
              <span style="background:${isSelected ? '#0f172a' : '#fbbf24'}; color:${isSelected ? '#fbbf24' : '#0f172a'}; border-radius:9999px; padding:0 5px; font-size:9px; font-weight:800;">
                ${building.totalLokasi}
              </span>
            </div>
            <div style="width:12px;height:12px;margin-top:2px;border-radius:50%;background:${isSelected ? '#f59e0b' : '#fbbf24'};border:2px solid #0f172a;"></div>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker(pctToLatLng(Number(building.mapX), Number(building.mapY)), {
        icon,
        zIndexOffset: 500,
      });
      marker.bindTooltip(tooltip, { direction: 'top' });
      marker.on('click', () => selectBuilding(building, false));
      marker.addTo(layerGroup);
    });
  }, [buildings, selectedId, editingId, mapReady]);

  // Pin/kotak draf (belum disimpan).
  useEffect(() => {
    if (!mapReady) return;
    const L = leafletRef.current;
    const layerGroup = draftLayerRef.current;
    if (!L || !layerGroup) return;

    layerGroup.clearLayers();
    if (!form || form.mapX === null || form.mapY === null) return;

    const label = escapeHtml(form.nama.trim() || 'Bangunan baharu');
    const labelHtml = `
      <div style="
        background:#f59e0b; color:#0f172a; border:2px solid #fffbeb; border-radius:10px;
        padding:3px 9px; font-size:11px; font-weight:800; white-space:nowrap;
        box-shadow:0 8px 18px rgba(0,0,0,0.45); font-family:inherit;
      ">${label}${form.id ? '' : ' • baharu'}</div>
    `;

    if (form.mapW > 0 && form.mapH > 0) {
      const bounds = L.latLngBounds(
        pctToLatLng(form.mapX - form.mapW / 2, form.mapY + form.mapH / 2),
        pctToLatLng(form.mapX + form.mapW / 2, form.mapY - form.mapH / 2)
      );
      L.rectangle(bounds, {
        color: '#f59e0b',
        weight: 2,
        dashArray: '6 4',
        fillColor: '#f59e0b',
        fillOpacity: 0.18,
        interactive: false,
      })
        .bindTooltip(label, { sticky: true })
        .addTo(layerGroup);
      return;
    }

    const icon = L.divIcon({
      className: 'building-draft-pin',
      html: `
        <div style="display:flex; flex-direction:column; align-items:center; transform:translate(-50%,-100%);">
          ${labelHtml}
          <div style="width:14px;height:14px;margin-top:2px;border-radius:50%;background:#f59e0b;border:2px solid #ffffff;box-shadow:0 0 0 4px rgba(245,158,11,0.25);"></div>
        </div>
      `,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });

    const marker = L.marker(pctToLatLng(form.mapX, form.mapY), {
      icon,
      draggable: canManage,
      zIndexOffset: 900,
    }).addTo(layerGroup);

    if (canManage) {
      marker.on('dragend', (event: any) => {
        const position = event.target.getLatLng();
        const { x, y } = latLngToPct(position.lat, position.lng);
        setForm((prev) => (prev ? { ...prev, mapX: x, mapY: y } : prev));
      });
    }
  }, [form, canManage, mapReady]);

  useEffect(() => {
    const timer = setTimeout(() => mapInstanceRef.current?.invalidateSize(), 220);
    return () => clearTimeout(timer);
  }, [isFullscreen]);

  const markedCount = useMemo(
    () => buildings.filter((building) => hasMapPos(building)).length,
    [buildings]
  );
  const unmarkedCount = buildings.length - markedCount;

  const filteredBuildings = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();
    return buildings.filter((building) => {
      const marked = hasMapPos(building);
      if (listFilter === 'marked' && !marked) return false;
      if (listFilter === 'unmarked' && marked) return false;
      if (!keyword) return true;
      return (
        building.nama.toLowerCase().includes(keyword) ||
        building.kod.toLowerCase().includes(keyword) ||
        building.kampusZon.toLowerCase().includes(keyword)
      );
    });
  }, [buildings, searchTerm, listFilter]);

  /** Nama bertindih dengan bangunan sedia ada (bangunan dicipta automatik daripada KEW.PA-7). */
  const duplicateMatch = useMemo(() => {
    if (!form) return null;
    const keyword = form.nama.trim().toLowerCase();
    if (!keyword) return null;
    return (
      buildings.find(
        (building) => building.id !== form.id && building.nama.trim().toLowerCase() === keyword
      ) ?? null
    );
  }, [form, buildings]);

  const startNewBuilding = () => {
    setSelectedId(null);
    setForm(emptyDraft());
    notify(
      drawMode === 'box'
        ? 'Seret pada imej peta untuk melukis kotak bangunan.'
        : 'Klik pada imej peta untuk meletakkan pin bangunan.',
      'info'
    );
  };

  const cancelForm = () => {
    setForm(null);
    setSelectedId(null);
    drawStartRef.current = null;
    if (previewRectRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(previewRectRef.current);
      previewRectRef.current = null;
    }
  };

  const handleSave = async () => {
    if (!canManage || !form) return;
    const nama = form.nama.trim();
    if (!nama) {
      notify('Nama bangunan/blok wajib diisi.', 'error');
      return;
    }
    if (form.mapX === null || form.mapY === null) {
      notify('Klik atau seret pada imej peta untuk menanda kedudukan bangunan.', 'error');
      return;
    }
    if (!form.id && duplicateMatch) {
      notify(
        `Bangunan "${duplicateMatch.nama}" sudah wujud. Tekan "Guna bangunan sedia ada" untuk menanda pin/kotak pada rekod itu.`,
        'error'
      );
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        kod: form.kod.trim() || undefined,
        nama,
        kampusZon: form.kampusZon.trim() || 'Zon Lain',
        mapX: form.mapX,
        mapY: form.mapY,
        mapW: form.mapW,
        mapH: form.mapH,
      };

      const saved = form.id
        ? await dataApi.buildings.update(form.id, payload)
        : await dataApi.buildings.create(payload);

      await loadBuildings();
      setSelectedId(saved.id);
      setForm(null);
      notify(`Bangunan ${saved.nama} disimpan.`, 'success');
      await onBuildingsChanged?.();
    } catch (error: any) {
      notify(error?.message ?? 'Gagal menyimpan bangunan.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!canManage || !form?.id) return;
    if (!window.confirm(`Padam bangunan "${form.nama}"? Tindakan ini tidak boleh dibatalkan.`)) return;

    setIsSaving(true);
    try {
      await dataApi.buildings.remove(form.id);
      await loadBuildings();
      cancelForm();
      notify('Bangunan dipadam.', 'success');
      await onBuildingsChanged?.();
    } catch (error: any) {
      notify(error?.message ?? 'Gagal memadam bangunan.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const redrawShape = () => {
    if (!form) return;
    setForm({ ...form, mapX: null, mapY: null, mapW: 0, mapH: 0 });
  };

  /** Guna rekod bangunan sedia ada (elak pendua) sambil kekalkan tanda peta semasa. */
  const useExistingBuilding = () => {
    if (!form || !duplicateMatch) return;
    setSelectedId(duplicateMatch.id);
    setForm({
      ...form,
      id: duplicateMatch.id,
      kod: duplicateMatch.kod,
      nama: duplicateMatch.nama,
      kampusZon: duplicateMatch.kampusZon,
      totalLokasi: duplicateMatch.totalLokasi,
    });
  };

  if (isLoading) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 flex items-center justify-center gap-2 text-slate-300 text-xs">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Memuatkan peta bangunan…</span>
      </div>
    );
  }

  if (!mapImage) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-3">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center">
          <CloudUpload className="w-6 h-6 text-amber-400" />
        </div>
        <h3 className="text-sm font-bold text-white">Imej peta kampus belum dimuat naik</h3>
        <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
          Muat naik imej peta kampus di <strong className="text-slate-200">Tetapan → 4. Peta Kampus</strong>,
          kemudian kembali ke sini untuk menanda pin atau kotak setiap bangunan/blok.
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
      {/* Toolbar */}
      <div className="bg-slate-950 p-3 sm:p-4 border-b border-slate-800 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center font-bold shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs sm:text-sm font-bold tracking-tight text-white">
                Peta Bangunan & Blok Utama Kampus
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-400/15 text-emerald-300 border border-emerald-400/30">
                Peta Imej Kampus
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                {buildings.length} bangunan &bull; {markedCount} ditanda
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {canManage
                ? 'Pilih Pin atau Kotak, tanda pada imej peta, kemudian simpan nama, kod dan zon bangunan.'
                : 'Paparan sahaja — pin bangunan ditetapkan oleh Pentadbir Sistem.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <>
              <div className="flex items-center rounded-xl bg-slate-900 border border-slate-800 p-0.5">
                <button
                  type="button"
                  onClick={() => setDrawMode('pin')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
                    drawMode === 'pin' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                  title="Tanda bangunan dengan pin"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Pin</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDrawMode('box')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
                    drawMode === 'box' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                  title="Seret untuk melukis kotak bangunan"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Kotak</span>
                </button>
              </div>

              <button
                type="button"
                onClick={startNewBuilding}
                className="px-3 py-2 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 border border-amber-300 transition flex items-center gap-1.5 cursor-pointer"
              >
                <MapPin className="w-4 h-4" />
                <span>Tanda Bangunan Baru</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={loadBuildings}
            disabled={isLoading}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition cursor-pointer disabled:opacity-50"
            title="Muat semula senarai bangunan & peta"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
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

      {/* Map + side panel */}
      <div className="relative flex flex-col md:flex-row h-[560px] sm:h-[640px] w-full">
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

          <div className="absolute top-3 left-3 z-10 flex flex-col gap-2 max-w-[270px]">
            <div className="bg-slate-900/95 backdrop-blur-md text-white p-2.5 rounded-xl border border-slate-700/80 shadow-lg text-[11px] space-y-1.5">
              <span className="font-bold text-slate-300 block text-[10px] uppercase tracking-wider font-mono">
                Petunjuk
              </span>
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-slate-200">Pin bangunan (klik untuk edit)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-sm border-2 border-amber-400 bg-amber-400/20" />
                <span className="text-slate-200">Kotak bangunan</span>
              </div>
            </div>

            {canManage && (
              <div className="bg-amber-400 text-slate-950 px-2.5 py-1.5 rounded-lg text-[10px] font-bold shadow-md flex items-center gap-1.5">
                <MousePointerClick className="w-3.5 h-3.5" />
                <span>
                  {drawMode === 'box'
                    ? 'Seret pada imej untuk lukis kotak bangunan'
                    : 'Klik imej peta untuk letak pin'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Panel kanan: borang + senarai bangunan */}
        <div className="w-full md:w-80 lg:w-96 bg-slate-900 border-t md:border-t-0 md:border-l border-slate-800 flex flex-col h-80 md:h-full z-10 shrink-0">
          <div className="p-3 border-b border-slate-800 bg-slate-950">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Cari nama, kod atau zon bangunan…"
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-700 bg-slate-900 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {form && (
              <div className="p-3 border-b border-slate-800 bg-slate-950/70 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 font-mono">
                    {form.id ? 'Kemas Kini Bangunan' : 'Bangunan Baharu'}
                  </span>
                  <button
                    type="button"
                    onClick={cancelForm}
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                    title="Tutup borang"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5">
                  <span>
                    {form.mapX === null
                      ? 'Belum ditanda pada peta'
                      : form.mapW > 0
                      ? `Kotak ${form.mapW.toFixed(1)}% × ${form.mapH.toFixed(1)}%`
                      : 'Pin pada peta'}
                  </span>
                  {canManage && (
                    <button
                      type="button"
                      onClick={redrawShape}
                      className="text-amber-300 hover:text-amber-200 font-bold"
                      title="Tanda semula pada peta"
                    >
                      Tanda semula
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                      Nama Bangunan / Blok *
                    </label>
                    <input
                      type="text"
                      value={form.nama}
                      readOnly={!canManage}
                      onChange={(event) => setForm({ ...form, nama: event.target.value })}
                      placeholder="cth: Blok E (Teknologi Maklumat)"
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  {duplicateMatch && (
                    <div className="rounded-lg border border-amber-400/60 bg-amber-400/10 p-2 text-[10px] text-amber-200 space-y-1.5">
                      <p>
                        Bangunan <strong>{duplicateMatch.nama}</strong> sudah wujud
                        {duplicateMatch.totalLokasi > 0 ? ` (${duplicateMatch.totalLokasi} ruang)` : ''}
                        . Tanda pin/kotak pada rekod itu — jangan cipta pendua.
                      </p>
                      <button
                        type="button"
                        onClick={useExistingBuilding}
                        className="px-2 py-1 rounded-md bg-amber-400 text-slate-950 font-bold cursor-pointer"
                      >
                        Guna bangunan sedia ada
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                        Kod (auto jika kosong)
                      </label>
                      <input
                        type="text"
                        value={form.kod}
                        readOnly={!canManage}
                        onChange={(event) => setForm({ ...form, kod: event.target.value.toUpperCase() })}
                        placeholder="BLOK-E"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500 font-mono focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">
                        Zon Kampus
                      </label>
                      <input
                        type="text"
                        value={form.kampusZon}
                        readOnly={!canManage}
                        onChange={(event) => setForm({ ...form, kampusZon: event.target.value })}
                        placeholder="Zon Akademik"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5">
                    <span>
                      {form.mapX === null
                        ? 'Peta: —'
                        : `Peta: ${form.mapX.toFixed(1)}%, ${form.mapY?.toFixed(1)}%`}
                    </span>
                    {typeof form.totalLokasi === 'number' && (
                      <span className="text-amber-300">{form.totalLokasi} ruang</span>
                    )}
                  </div>

                  {canManage ? (
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={handleSave}
                        disabled={isSaving}
                        className="flex-1 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isSaving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>Simpan</span>
                      </button>
                      {form.id && (
                        <button
                          type="button"
                          onClick={handleDelete}
                          disabled={isSaving}
                          className="px-2.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          title="Padam bangunan (jika tiada ruang berdaftar)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="text-[10px] text-slate-500">
                      Log masuk sebagai Pentadbir Sistem untuk mengubah pin bangunan.
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="p-2.5">
              <div className="grid grid-cols-3 gap-1 text-[10px] font-bold text-center mb-2">
                <button
                  type="button"
                  onClick={() => setListFilter('marked')}
                  className={`py-1 rounded-md cursor-pointer transition ${
                    listFilter === 'marked'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                  title="Bangunan yang sudah ada pin/kotak pada peta"
                >
                  Ditanda ({markedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setListFilter('unmarked')}
                  className={`py-1 rounded-md cursor-pointer transition ${
                    listFilter === 'unmarked'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                  title="Bangunan daripada data KEW.PA-7 yang belum ditanda"
                >
                  Belum ({unmarkedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setListFilter('all')}
                  className={`py-1 rounded-md cursor-pointer transition ${
                    listFilter === 'all'
                      ? 'bg-slate-200 text-slate-900'
                      : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                  title="Semua bangunan berdaftar"
                >
                  Semua ({buildings.length})
                </button>
              </div>

              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono block px-1 pb-1.5">
                Bangunan Berdaftar ({filteredBuildings.length})
              </span>

              {filteredBuildings.length === 0 ? (
                <div className="text-center p-4 text-[11px] text-slate-400 space-y-1.5">
                  <Building2 className="w-7 h-7 mx-auto text-slate-600" />
                  <p>
                    {listFilter === 'marked'
                      ? 'Belum ada bangunan ditanda pada peta.'
                      : 'Tiada bangunan sepadan.'}
                  </p>
                  {canManage && buildings.length === 0 && (
                    <p className="text-slate-500">
                      Klik &ldquo;Tanda Bangunan Baru&rdquo;, kemudian tanda pada peta.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredBuildings.map((building) => {
                    const marked = hasMapPos(building);
                    const isSelected = selectedId === building.id;
                    return (
                      <button
                        key={building.id}
                        type="button"
                        onClick={() => selectBuilding(building)}
                        className={`w-full text-left p-2.5 rounded-xl border transition cursor-pointer ${
                          isSelected
                            ? 'bg-amber-400/10 border-amber-400/60'
                            : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold text-slate-100 truncate">{building.nama}</p>
                            <p className="text-[10px] text-slate-400 font-mono truncate">
                              {building.kod} &bull; {building.kampusZon}
                            </p>
                          </div>
                          {isSelected ? (
                            <Pencil className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                          ) : isBox(building) ? (
                            <Square className="w-3 h-3 text-slate-500 shrink-0 mt-0.5" />
                          ) : (
                            <MapPin className="w-3 h-3 text-slate-500 shrink-0 mt-0.5" />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px]">
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                            {building.totalLokasi} ruang
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                            {building.totalAset} aset
                          </span>
                          {marked ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-bold flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              {isBox(building) ? 'Kotak ditanda' : 'Pin ditanda'}
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-bold">
                              Belum ditanda
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
