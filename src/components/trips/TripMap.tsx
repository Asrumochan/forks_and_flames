import { useEffect, useMemo } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { SPOT_TYPE_MAP } from '../../lib/constants';
import type { Spot } from '../../lib/types';
import { useUI } from '../../store/ui';

const pin = (emoji: string, visited = false, pending = false) =>
  L.divIcon({
    html: `<div class="map-pin ${visited ? 'visited' : ''}" style="${pending ? 'opacity:.75;border-style:dashed' : ''}"><span>${emoji}</span></div>`,
    className: '',
    iconSize: [38, 38],
    iconAnchor: [19, 44],
    popupAnchor: [0, -40],
  });

function ClickToAdd({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

function Controller({ tripId, center, spots, flyTo }: { tripId: string; center: [number, number]; spots: Spot[]; flyTo: [number, number] | null }) {
  const map = useMap();
  // Re-frame whenever the selected trip changes
  useEffect(() => {
    if (spots.length >= 2) map.fitBounds(L.latLngBounds(spots.map((s) => [s.lat, s.lng] as [number, number])), { padding: [48, 48] });
    else map.setView(spots[0] ? [spots[0].lat, spots[0].lng] : center, spots[0] ? 13 : 10);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId]);
  useEffect(() => {
    if (flyTo) map.flyTo(flyTo, Math.max(map.getZoom(), 13), { duration: 1.1 });
  }, [flyTo, map]);
  return null;
}

export default function TripMap({
  tripId,
  center,
  spots,
  pending,
  flyTo,
  onPick,
  onToggleVisited,
}: {
  tripId: string;
  center: [number, number];
  spots: Spot[];
  pending: { lat: number; lng: number } | null;
  flyTo: [number, number] | null;
  onPick: (lat: number, lng: number) => void;
  onToggleVisited: (id: string) => void;
}) {
  const isDark = useUI((s) => s.isDark);
  const tiles = isDark
    ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
    : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
  const pendingIcon = useMemo(() => pin('📍', false, true), []);

  return (
    // `isolate` keeps Leaflet's internal z-indexes from floating above dialogs
    <div className="isolate h-full w-full overflow-hidden rounded-3xl">
      <MapContainer center={center} zoom={10} scrollWheelZoom className="h-full w-full" style={{ minHeight: 380 }}>
        <TileLayer
          key={tiles}
          url={tiles}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
        />
        <Controller tripId={tripId} center={center} spots={spots} flyTo={flyTo} />
        <ClickToAdd onPick={onPick} />
        {spots.map((s) => (
          <Marker key={s.id} position={[s.lat, s.lng]} icon={pin(SPOT_TYPE_MAP[s.type].emoji, s.visited)}>
            <Popup>
              <div className="min-w-[160px]">
                <p className="text-sm font-bold">{s.name}</p>
                <p className="text-xs opacity-70">{SPOT_TYPE_MAP[s.type].label}</p>
                {s.notes && <p className="mt-1 text-xs">{s.notes}</p>}
                <button
                  type="button"
                  onClick={() => onToggleVisited(s.id)}
                  className="mt-2 rounded-full bg-stone-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-white dark:text-stone-900"
                >
                  {s.visited ? '↩︎ Mark not visited' : '✓ Mark visited'}
                </button>
              </div>
            </Popup>
          </Marker>
        ))}
        {pending && <Marker position={[pending.lat, pending.lng]} icon={pendingIcon} />}
      </MapContainer>
    </div>
  );
}
