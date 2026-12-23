import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { AlertTriangle, Backpack, Loader2, MapPin, Plus, Search, Trash2, Wallet, X } from 'lucide-react';
import { toast } from 'sonner';
import TripMap from '../components/trips/TripMap';
import Checklist from '../components/ui/Checklist';
import { DraftTextarea } from '../components/ui/DraftField';
import { AnimatedCheck, EmptyState, PageHeader, ProgressBar } from '../components/ui/motion';
import { Modal } from '../components/ui/overlays';
import { Button, Card, CardHeader, Chip, Field, Input } from '../components/ui/primitives';
import { deleteWithUndo, logActivity } from '../lib/actions';
import { GEAR_PRESET, SPOT_TYPES, SPOT_TYPE_MAP } from '../lib/constants';
import { db, patchRow } from '../lib/db';
import { useSettings, useTrips } from '../lib/hooks';
import type { SpotType, Trip } from '../lib/types';
import { cn, formatMoney, nowISO, sumBy, uid } from '../lib/utils';

const TRIP_EMOJIS = ['🏝️', '⛰️', '🏯', '🛶', '🚂', '🌆', '🏜️', '🗺️', '🍜', '🕌'];

interface GeoResult {
  display_name: string;
  lat: string;
  lon: string;
}

async function geocode(q: string): Promise<GeoResult[]> {
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`, {
    headers: { 'Accept-Language': 'en' },
  });
  if (!res.ok) throw new Error('Search failed');
  return res.json();
}

function tripStatus(t: Trip): { label: string; tone: string } {
  if (!t.startDate) return { label: 'Dreaming', tone: 'bg-violet-500/10 text-violet-700 dark:text-violet-300' };
  const today = new Date();
  const toStart = differenceInCalendarDays(parseISO(t.startDate), today);
  const toEnd = t.endDate ? differenceInCalendarDays(parseISO(t.endDate), today) : toStart;
  if (toStart > 0) return { label: `In ${toStart} day${toStart === 1 ? '' : 's'}`, tone: 'bg-sky-500/10 text-sky-700 dark:text-sky-300' };
  if (toEnd >= 0) return { label: 'Happening now ✈️', tone: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' };
  return { label: 'Completed', tone: 'bg-stone-500/10 text-stone-600 dark:text-stone-300' };
}

function NewTripModal({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [emoji, setEmoji] = useState('🏝️');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [budget, setBudget] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !destination.trim()) {
      toast.error('Add a trip name and destination');
      return;
    }
    setBusy(true);
    let center: [number, number] = [20.5937, 78.9629];
    try {
      const [hit] = await geocode(destination);
      if (hit) center = [Number(hit.lat), Number(hit.lon)];
    } catch {
      toast.message('Could not look up the destination — the map starts on India. Search inside the map to move it.');
    }
    const trip: Trip = {
      id: uid(),
      name: name.trim(),
      destination: destination.trim(),
      emoji,
      startDate: start || undefined,
      endDate: end || undefined,
      budget: Number(budget) || 0,
      center,
      spots: [],
      packing: [],
      expenses: [],
      createdAt: nowISO(),
    };
    await db.trips.add(trip);
    await logActivity(emoji, `Planned a new trip: ${trip.name}`, 'create');
    setBusy(false);
    onOpenChange(false);
    onCreated(trip.id);
    setName('');
    setDestination('');
    setStart('');
    setEnd('');
    setBudget('');
    toast.success('Trip created — click the map to drop your first pin 📍');
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Plan a trip"
      description="Map your food stops and shoot spots, pack your gear, and track the budget."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="trip-form" loading={busy}>
            Create trip
          </Button>
        </>
      }
    >
      <form id="trip-form" onSubmit={save} className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {TRIP_EMOJIS.map((e) => (
            <button key={e} type="button" onClick={() => setEmoji(e)} className={cn('grid h-10 w-10 place-items-center rounded-xl text-xl transition hover:scale-110', emoji === e ? 'bg-brand/15 ring-2 ring-brand' : 'bg-stone-900/[0.04] dark:bg-white/5')}>
              {e}
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Trip name">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Rajasthan royal food trail" autoFocus />
          </Field>
          <Field label="Destination">
            <Input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Jaipur, India" />
          </Field>
          <Field label="Start date">
            <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="End date">
            <Input type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
          </Field>
          <Field label="Budget" className="sm:col-span-2">
            <Input type="number" min={0} value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="30000" />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

export default function Trips() {
  const trips = useTrips();
  const settings = useSettings();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [pending, setPending] = useState<{ lat: number; lng: number } | null>(null);
  const [spotName, setSpotName] = useState('');
  const [spotType, setSpotType] = useState<SpotType>('food');
  const [flyTo, setFlyTo] = useState<[number, number] | null>(null);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<GeoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [expLabel, setExpLabel] = useState('');
  const [expAmount, setExpAmount] = useState('');

  const trip = trips.find((t) => t.id === selectedId) ?? trips[0];
  useEffect(() => {
    setPending(null);
    setResults([]);
  }, [trip?.id]);

  const update = (changes: Partial<Trip>) => trip && patchRow(db.trips, trip.id, changes);

  const addSpot = async (e: FormEvent) => {
    e.preventDefault();
    if (!trip || !pending || !spotName.trim()) return;
    await update({ spots: [...trip.spots, { id: uid(), name: spotName.trim(), lat: pending.lat, lng: pending.lng, type: spotType, visited: false }] });
    setPending(null);
    setSpotName('');
    toast.success(`${SPOT_TYPE_MAP[spotType].emoji} Pin dropped`);
  };

  const runSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!search.trim()) return;
    setSearching(true);
    try {
      setResults(await geocode(search));
    } catch {
      toast.error('Place search is unavailable right now — you can still click the map to add pins.');
    } finally {
      setSearching(false);
    }
  };

  const addExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!trip || !expLabel.trim() || !Number(expAmount)) return;
    await update({ expenses: [...trip.expenses, { id: uid(), label: expLabel.trim(), amount: Number(expAmount) }] });
    setExpLabel('');
    setExpAmount('');
  };

  const spent = trip ? sumBy(trip.expenses, (x) => x.amount) : 0;
  const over = trip ? trip.budget > 0 && spent > trip.budget : false;

  return (
    <div>
      <PageHeader
        title="Trips & locations"
        emoji="🗺️"
        subtitle="Pin food stops and shoot spots, pack your creator kit, and keep the budget honest."
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setNewOpen(true)}>
            New trip
          </Button>
        }
      />

      {trips.length === 0 || !trip ? (
        <EmptyState
          emoji="🧳"
          title="No trips planned yet"
          description="Create a trip to map your food stops and shoot spots — with packing list and budget built in."
          action={
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setNewOpen(true)}>
              Plan a trip
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Trip selector */}
          <div className="scrollbar-thin -mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
            {trips.map((t) => {
              const st = tripStatus(t);
              const active = t.id === trip.id;
              return (
                <motion.button
                  key={t.id}
                  type="button"
                  whileHover={{ y: -3 }}
                  onClick={() => setSelectedId(t.id)}
                  className={cn('glass relative w-64 shrink-0 rounded-3xl p-4 text-left transition', active && 'ring-2 ring-brand')}
                >
                  <div className="flex items-center gap-3">
                    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-sky-300 to-teal-300 text-2xl dark:from-sky-500/40 dark:to-teal-500/40">{t.emoji}</span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{t.name}</p>
                      <p className="muted truncate text-xs">{t.destination}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', st.tone)}>{st.label}</span>
                    <span className="muted text-[11px]">{t.spots.length} pins</span>
                  </div>
                </motion.button>
              );
            })}
          </div>

          {/* Header */}
          <Card className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-4">
              <span className="grid h-16 w-16 place-items-center rounded-3xl bg-gradient-to-br from-sky-300 via-cyan-200 to-teal-300 text-4xl shadow-soft dark:from-sky-500/40 dark:to-teal-500/40">{trip.emoji}</span>
              <div>
                <h2 className="font-display text-2xl font-semibold tracking-tight">{trip.name}</h2>
                <p className="muted text-sm">
                  <MapPin className="mr-1 inline h-3.5 w-3.5" />
                  {trip.destination}
                  {trip.startDate && ` · ${format(parseISO(trip.startDate), 'd MMM')}${trip.endDate ? ` – ${format(parseISO(trip.endDate), 'd MMM yyyy')}` : ''}`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className={cn('rounded-full px-3 py-1 text-xs font-semibold', tripStatus(trip).tone)}>{tripStatus(trip).label}</span>
              <Button variant="ghost" size="icon" aria-label="Delete trip" onClick={() => void deleteWithUndo(db.trips, trip, `“${trip.name}”`)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </Card>

          <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
            {/* Map */}
            <Card className="relative p-2">
              <div className="absolute left-4 right-4 top-4 z-[5] sm:right-auto sm:w-80">
                <form onSubmit={runSearch} className="glass-strong flex items-center gap-2 rounded-2xl px-3 py-1.5">
                  <Search className="h-4 w-4 shrink-0 text-stone-400" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search a place to jump there" className="w-full bg-transparent py-1.5 text-sm outline-none placeholder:text-stone-400" />
                  {searching && <Loader2 className="h-4 w-4 animate-spin text-brand" />}
                </form>
                <AnimatePresence>
                  {results.length > 0 && (
                    <motion.ul initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass-strong mt-2 overflow-hidden rounded-2xl p-1">
                      {results.map((r) => (
                        <li key={`${r.lat},${r.lon}`}>
                          <button
                            type="button"
                            onClick={() => {
                              const lat = Number(r.lat);
                              const lng = Number(r.lon);
                              setFlyTo([lat, lng]);
                              setPending({ lat, lng });
                              setSpotName(r.display_name.split(',')[0]);
                              setResults([]);
                            }}
                            className="w-full truncate rounded-xl px-3 py-2 text-left text-xs hover:bg-stone-900/5 dark:hover:bg-white/10"
                          >
                            📍 {r.display_name}
                          </button>
                        </li>
                      ))}
                    </motion.ul>
                  )}
                </AnimatePresence>
              </div>
              <div className="h-[460px] xl:h-[560px]">
                <TripMap
                  tripId={trip.id}
                  center={trip.center}
                  spots={trip.spots}
                  pending={pending}
                  flyTo={flyTo}
                  onPick={(lat, lng) => {
                    setPending({ lat, lng });
                    setSpotName('');
                  }}
                  onToggleVisited={(id) => void update({ spots: trip.spots.map((s) => (s.id === id ? { ...s, visited: !s.visited } : s)) })}
                />
              </div>
              <AnimatePresence>
                {pending && (
                  <motion.form
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 20 }}
                    onSubmit={addSpot}
                    className="glass-strong absolute bottom-5 left-1/2 z-[5] w-[min(440px,calc(100%-2rem))] -translate-x-1/2 rounded-3xl p-4"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-sm font-bold">📍 Drop a pin here</p>
                      <button type="button" aria-label="Cancel" onClick={() => setPending(null)} className="rounded-lg p-1 text-stone-400 hover:text-stone-700">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <Input value={spotName} onChange={(e) => setSpotName(e.target.value)} placeholder="Name — e.g. Sunset point, Kayees biryani" autoFocus className="py-2" />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {SPOT_TYPES.map((s) => (
                        <Chip key={s.id} active={spotType === s.id} onClick={() => setSpotType(s.id)}>
                          {s.emoji} {s.label}
                        </Chip>
                      ))}
                    </div>
                    <Button type="submit" variant="primary" className="mt-3 w-full" disabled={!spotName.trim()}>
                      Save pin
                    </Button>
                  </motion.form>
                )}
              </AnimatePresence>
              <p className="muted px-3 pb-1 pt-2 text-center text-[11px]">Click anywhere on the map to add a food stop, shoot spot or stay.</p>
            </Card>

            {/* Spots */}
            <Card className="pb-4">
              <CardHeader title="Pins" subtitle={`${trip.spots.filter((s) => s.visited).length}/${trip.spots.length} visited`} icon={<MapPin className="h-4 w-4" />} />
              <ul className="scrollbar-thin mt-3 max-h-[520px] space-y-1 overflow-y-auto px-4">
                <AnimatePresence initial={false}>
                  {trip.spots.map((s) => (
                    <motion.li key={s.id} layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, height: 0 }} className="group flex items-center gap-3 rounded-2xl px-2 py-2 hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04]">
                      <AnimatedCheck size={20} checked={s.visited} label={`Visited ${s.name}`} onToggle={() => void update({ spots: trip.spots.map((x) => (x.id === s.id ? { ...x, visited: !x.visited } : x)) })} />
                      <button type="button" onClick={() => setFlyTo([s.lat, s.lng])} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                        <span className="text-lg">{SPOT_TYPE_MAP[s.type].emoji}</span>
                        <span className="min-w-0">
                          <span className={cn('block truncate text-sm font-semibold', s.visited && 'text-stone-400 line-through')}>{s.name}</span>
                          <span className="muted block truncate text-[11px]">{s.notes ?? SPOT_TYPE_MAP[s.type].label}</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${s.name}`}
                        onClick={() => void update({ spots: trip.spots.filter((x) => x.id !== s.id) })}
                        className="rounded-lg p-1 text-stone-400 opacity-0 transition hover:text-rose-600 group-hover:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </motion.li>
                  ))}
                </AnimatePresence>
                {trip.spots.length === 0 && <p className="muted py-6 text-center text-sm">No pins yet — click the map.</p>}
              </ul>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <p className="flex items-center gap-2 text-[15px] font-bold">
                  <Backpack className="h-4 w-4 text-brand" /> Packing list
                </p>
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => {
                    const existing = new Set(trip.packing.map((p) => p.text));
                    const add = GEAR_PRESET.filter((g) => !existing.has(g)).map((text) => ({ id: uid(), text, done: false }));
                    void update({ packing: [...trip.packing, ...add] });
                    toast.success(add.length ? `Added ${add.length} gear items 🎒` : 'Gear preset already added');
                  }}
                >
                  + Creator kit
                </Button>
              </div>
              <Checklist items={trip.packing} onChange={(packing) => void update({ packing })} placeholder="Add something to pack…" emptyText="Nothing packed yet." />
            </Card>

            <Card className="p-5">
              <p className="mb-3 flex items-center gap-2 text-[15px] font-bold">
                <Wallet className="h-4 w-4 text-brand" /> Budget
              </p>
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-2xl font-bold">{formatMoney(spent, settings.currency)}</p>
                  <p className="muted text-xs">spent of {formatMoney(trip.budget, settings.currency)}</p>
                </div>
                {over && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="h-3.5 w-3.5" /> Over budget
                  </span>
                )}
              </div>
              <ProgressBar value={trip.budget ? (spent / trip.budget) * 100 : 0} className="mt-3" barClassName={over ? 'bg-rose-500' : undefined} label="Budget used" />
              <ul className="mt-4 space-y-1">
                {trip.expenses.map((x) => (
                  <li key={x.id} className="group flex items-center justify-between rounded-xl px-2 py-1.5 text-sm hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04]">
                    <span>{x.label}</span>
                    <span className="flex items-center gap-2">
                      <span className="tabular font-semibold">{formatMoney(x.amount, settings.currency)}</span>
                      <button type="button" aria-label="Remove expense" onClick={() => void update({ expenses: trip.expenses.filter((e) => e.id !== x.id) })} className="text-stone-400 opacity-0 transition hover:text-rose-600 group-hover:opacity-100">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
              <form onSubmit={addExpense} className="mt-3 flex gap-2">
                <input value={expLabel} onChange={(e) => setExpLabel(e.target.value)} placeholder="Expense" className="input-base py-2" />
                <input value={expAmount} onChange={(e) => setExpAmount(e.target.value)} placeholder="₹" type="number" min={0} className="input-base w-24 py-2" />
                <Button type="submit" size="icon" variant="primary" aria-label="Add expense">
                  <Plus className="h-4 w-4" />
                </Button>
              </form>
            </Card>

            <Card className="p-5">
              <p className="mb-3 text-[15px] font-bold">📝 Trip notes</p>
              <DraftTextarea key={trip.id} rows={10} value={trip.notes ?? ''} onCommit={(v) => void update({ notes: v || undefined })} placeholder="Local contacts, permits, dishes to try, story angles…" />
            </Card>
          </div>
        </div>
      )}

      <NewTripModal open={newOpen} onOpenChange={setNewOpen} onCreated={setSelectedId} />
    </div>
  );
}
