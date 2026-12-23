import { useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { format, parseISO, startOfMonth, subMonths } from 'date-fns';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, Banknote, Briefcase, Clock, Mail, MoreHorizontal, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ChartCard, ChartTooltip, useChartTheme } from '../components/charts/ChartKit';
import { StatTile } from '../components/charts/StatTile';
import { DateChip } from '../components/ui/domain';
import { EmptyState, PageHeader } from '../components/ui/motion';
import { Menu, MenuItem, MenuLabel, MenuSeparator, Modal } from '../components/ui/overlays';
import { Button, Field, Input, Select, Textarea } from '../components/ui/primitives';
import { celebrate, deleteWithUndo, logActivity } from '../lib/actions';
import { COLLAB_STATUSES, COLLAB_STATUS_MAP } from '../lib/constants';
import { db, patchRow } from '../lib/db';
import { useCollabs, useContents, useSettings } from '../lib/hooks';
import type { Collab, CollabStatus } from '../lib/types';
import { cn, formatMoney, initials, nowISO, uid } from '../lib/utils';
import { useUI } from '../store/ui';

const AVATAR_GRADIENTS = ['from-orange-400 to-rose-500', 'from-sky-400 to-indigo-500', 'from-emerald-400 to-teal-500', 'from-violet-400 to-fuchsia-500', 'from-amber-400 to-orange-500'];
const gradientFor = (s: string) => AVATAR_GRADIENTS[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_GRADIENTS.length];

async function setStatus(c: Collab, status: CollabStatus) {
  await patchRow(db.collabs, c.id, { status, paidAt: status === 'paid' ? c.paidAt ?? nowISO() : c.paidAt });
  if (status === 'paid' && c.status !== 'paid') {
    celebrate(undefined, true);
    toast.success(`💰 ${c.brand} paid!`, { description: 'Cha-ching. Treat yourself to something delicious.' });
    await logActivity('💰', `${c.brand} marked as paid`, 'collab');
  } else {
    await logActivity(COLLAB_STATUS_MAP[status].emoji, `${c.brand} moved to ${COLLAB_STATUS_MAP[status].label}`, 'collab');
  }
}

function DealForm({ open, onOpenChange, deal }: { open: boolean; onOpenChange: (o: boolean) => void; deal: Collab | null }) {
  const contents = useContents();
  const empty = { brand: '', contact: '', email: '', deliverables: '', amount: '', status: 'pitched' as CollabStatus, dueDate: '', contentId: '', notes: '' };
  const [f, setF] = useState(empty);
  const [loadedFor, setLoadedFor] = useState<string | undefined>(undefined);
  const key = open ? deal?.id ?? 'new' : undefined;
  if (key !== loadedFor) {
    setLoadedFor(key);
    if (open)
      setF(
        deal
          ? {
              brand: deal.brand,
              contact: deal.contact ?? '',
              email: deal.email ?? '',
              deliverables: deal.deliverables,
              amount: String(deal.amount || ''),
              status: deal.status,
              dueDate: deal.dueDate ?? '',
              contentId: deal.contentId ?? '',
              notes: deal.notes ?? '',
            }
          : empty,
      );
  }

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.brand.trim()) return void toast.error('Brand name is required');
    const row: Collab = {
      id: deal?.id ?? uid(),
      brand: f.brand.trim(),
      contact: f.contact.trim() || undefined,
      email: f.email.trim() || undefined,
      deliverables: f.deliverables.trim(),
      amount: Number(f.amount) || 0,
      status: f.status,
      dueDate: f.dueDate || undefined,
      contentId: f.contentId || undefined,
      notes: f.notes.trim() || undefined,
      paidAt: f.status === 'paid' ? deal?.paidAt ?? nowISO() : deal?.paidAt,
      createdAt: deal?.createdAt ?? nowISO(),
    };
    await db.collabs.put(row);
    if (!deal) await logActivity('🤝', `New brand deal: ${row.brand}`, 'collab');
    onOpenChange(false);
    toast.success(deal ? 'Deal updated' : 'Deal added 🤝');
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={deal ? 'Edit brand deal' : 'New brand deal'}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="deal-form">
            Save deal
          </Button>
        </>
      }
    >
      <form id="deal-form" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label="Brand">
          <Input value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} placeholder="Masala Mantra Spices" autoFocus />
        </Field>
        <Field label="Amount">
          <Input type="number" min={0} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="25000" />
        </Field>
        <Field label="Contact person">
          <Input value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} placeholder="Name / role" />
        </Field>
        <Field label="Contact email">
          <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="partnerships@brand.com" />
        </Field>
        <Field label="Deliverables" className="sm:col-span-2">
          <Textarea value={f.deliverables} onChange={(e) => setF({ ...f, deliverables: e.target.value })} placeholder="1 reel + 3 stories, link in bio for 7 days" className="min-h-[70px]" />
        </Field>
        <Field label="Status">
          <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as CollabStatus })}>
            {COLLAB_STATUSES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.emoji} {s.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Deadline">
          <Input type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
        </Field>
        <Field label="Linked content" className="sm:col-span-2">
          <Select value={f.contentId} onChange={(e) => setF({ ...f, contentId: e.target.value })}>
            <option value="">— None —</option>
            {contents.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Usage rights, exclusivity, payment terms…" className="min-h-[70px]" />
        </Field>
      </form>
    </Modal>
  );
}

function DealCard({ deal, currency, onEdit }: { deal: Collab; currency: string; onEdit: () => void }) {
  const contents = useContents();
  const openContent = useUI((s) => s.openContent);
  const linked = deal.contentId ? contents.find((c) => c.id === deal.contentId) : undefined;
  const idx = COLLAB_STATUSES.findIndex((s) => s.id === deal.status);
  const next = COLLAB_STATUSES[idx + 1];
  return (
    <motion.div
      layout
      layoutId={`deal-${deal.id}`}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ type: 'spring', stiffness: 300, damping: 28 }}
      className="group rounded-2xl bg-white/90 p-4 shadow-soft ring-1 ring-stone-200/70 transition hover:shadow-lift dark:bg-espresso-800/90 dark:shadow-none dark:ring-white/[0.07]"
    >
      <div className="flex items-start gap-3">
        <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-sm font-bold text-white', gradientFor(deal.brand))}>{initials(deal.brand)}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{deal.brand}</p>
          <p className="text-lg font-bold leading-tight">{deal.amount ? formatMoney(deal.amount, currency) : 'Barter'}</p>
        </div>
        <Menu
          trigger={
            <button type="button" aria-label="Deal actions" className="rounded-lg p-1 text-stone-400 opacity-0 transition hover:bg-stone-900/5 group-hover:opacity-100 focus:opacity-100 dark:hover:bg-white/10">
              <MoreHorizontal className="h-4 w-4" />
            </button>
          }
        >
          <MenuItem icon={<Pencil />} onSelect={onEdit}>
            Edit
          </MenuItem>
          {deal.email && (
            <MenuItem icon={<Mail />} onSelect={() => window.open(`mailto:${deal.email}?subject=${encodeURIComponent(`Collaboration — ${deal.brand}`)}`)}>
              Email brand
            </MenuItem>
          )}
          <MenuSeparator />
          <MenuLabel>Move to</MenuLabel>
          {COLLAB_STATUSES.filter((s) => s.id !== deal.status).map((s) => (
            <MenuItem key={s.id} icon={<span>{s.emoji}</span>} onSelect={() => void setStatus(deal, s.id)}>
              {s.label}
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuItem icon={<Trash2 />} danger onSelect={() => void deleteWithUndo(db.collabs, deal, deal.brand)}>
            Delete
          </MenuItem>
        </Menu>
      </div>
      {deal.deliverables && <p className="mt-2 line-clamp-2 text-xs text-stone-600 dark:text-stone-300">{deal.deliverables}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {deal.status !== 'paid' && <DateChip date={deal.dueDate} prefix="Due" />}
        {deal.status === 'paid' && deal.paidAt && <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">Paid {format(parseISO(deal.paidAt), 'd MMM')}</span>}
        {linked && (
          <button type="button" onClick={() => openContent(linked.id)} className="max-w-full truncate rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold hover:bg-brand/20">
            {linked.emoji} {linked.title}
          </button>
        )}
      </div>
      {next && (
        <button
          type="button"
          onClick={() => void setStatus(deal, next.id)}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-stone-900/[0.04] py-1.5 text-xs font-semibold text-stone-600 transition hover:bg-brand/15 hover:text-stone-900 dark:bg-white/[0.05] dark:text-stone-300 dark:hover:text-white"
        >
          {next.emoji} Move to {next.label} <ArrowRight className="h-3 w-3" />
        </button>
      )}
    </motion.div>
  );
}

export default function Collabs() {
  const deals = useCollabs();
  const settings = useSettings();
  const { series, ink } = useChartTheme();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Collab | null>(null);
  const cur = settings.currency;

  const sum = (statuses: CollabStatus[]) => deals.filter((d) => statuses.includes(d.status)).reduce((s, d) => s + d.amount, 0);
  const earned = sum(['paid']);
  const pending = sum(['confirmed', 'delivered']);
  const pipeline = sum(['pitched', 'negotiating']);

  const monthly = useMemo(() => {
    const months = Array.from({ length: 6 }, (_, i) => startOfMonth(subMonths(new Date(), 5 - i)));
    return months.map((m) => {
      const key = format(m, 'yyyy-MM');
      const total = deals.filter((d) => d.status === 'paid' && d.paidAt?.slice(0, 7) === key).reduce((s, d) => s + d.amount, 0);
      return { month: format(m, 'MMM'), key, total };
    });
  }, [deals]);

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Brand collabs"
        emoji="🤝"
        subtitle="Track pitches, deliverables and payments — from first email to money in the bank."
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openNew}>
            New deal
          </Button>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Earned · all time" value={earned} format={(n) => formatMoney(n, cur)} icon={<Banknote className="h-4 w-4" />} />
        <StatTile label="Awaiting payment" value={pending} format={(n) => formatMoney(n, cur)} icon={<Clock className="h-4 w-4" />} />
        <StatTile label="In negotiation" value={pipeline} format={(n) => formatMoney(n, cur)} icon={<Sparkles className="h-4 w-4" />} />
        <StatTile label="Active deals" value={deals.filter((d) => d.status !== 'paid').length} format={(n) => String(Math.round(n))} icon={<Briefcase className="h-4 w-4" />} />
      </div>

      {deals.length === 0 ? (
        <EmptyState
          emoji="🤝"
          title="No brand deals yet"
          description="Log pitches and partnerships here — every paid deal throws confetti."
          action={
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openNew}>
              Add your first deal
            </Button>
          }
        />
      ) : (
        <>
          <div className="scrollbar-thin -mx-3 flex gap-4 overflow-x-auto px-3 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
            {COLLAB_STATUSES.map((s, i) => {
              const list = deals.filter((d) => d.status === s.id).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
              const total = list.reduce((acc, d) => acc + d.amount, 0);
              return (
                <motion.div key={s.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="glass flex w-[272px] shrink-0 flex-col rounded-[1.75rem] p-3">
                  <div className="mb-3 flex items-center justify-between px-1.5 pt-1">
                    <span className="flex items-center gap-2 text-sm font-bold">
                      <span className={cn('h-2 w-2 rounded-full', s.dot)} />
                      {s.emoji} {s.label}
                      <span className="rounded-full bg-stone-900/[0.06] px-2 py-0.5 text-[11px] dark:bg-white/10">{list.length}</span>
                    </span>
                    <span className="text-xs font-semibold text-stone-500">{formatMoney(total, cur)}</span>
                  </div>
                  <div className="flex min-h-[120px] flex-col gap-2.5">
                    <AnimatePresence initial={false}>
                      {list.map((d) => (
                        <DealCard
                          key={d.id}
                          deal={d}
                          currency={cur}
                          onEdit={() => {
                            setEditing(d);
                            setFormOpen(true);
                          }}
                        />
                      ))}
                    </AnimatePresence>
                    {list.length === 0 && <p className="grid flex-1 place-items-center rounded-2xl border-2 border-dashed border-stone-300/70 p-4 text-center text-xs text-stone-400 dark:border-white/10">No deals here</p>}
                  </div>
                </motion.div>
              );
            })}
          </div>

          <ChartCard
            id="earnings"
            className="mt-4"
            title="Earnings by month"
            subtitle="Paid deals · last 6 months"
            table={{ columns: ['Month', 'Paid'], rows: monthly.map((m) => [m.key, formatMoney(m.total, cur)]), numeric: [1] }}
          >
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly} margin={{ top: 22, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={ink.grid} />
                  <XAxis dataKey="month" tick={{ fill: ink.text, fontSize: 11 }} tickLine={false} axisLine={{ stroke: ink.axis }} />
                  <YAxis tick={{ fill: ink.text, fontSize: 11 }} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => formatMoney(v, cur)} />
                  <Tooltip cursor={false} content={<ChartTooltip format={(v) => formatMoney(v, cur)} names={{ total: 'paid' }} />} />
                  <Bar dataKey="total" fill={series[0]} barSize={24} radius={[4, 4, 0, 0]} activeBar={{ fillOpacity: 0.85 }} animationDuration={800}>
                    <LabelList dataKey="total" position="top" formatter={(v: unknown) => (Number(v) ? formatMoney(Number(v), cur) : '')} style={{ fill: ink.strong, fontSize: 11, fontWeight: 600 }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </>
      )}

      <DealForm open={formOpen} onOpenChange={setFormOpen} deal={editing} />
    </div>
  );
}
