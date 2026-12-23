import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import { latestSnapshots, sumTotals } from '../../../lib/analytics';
import { PLATFORM_MAP } from '../../../lib/constants';
import { db } from '../../../lib/db';
import type { MetricSnapshot, Platform } from '../../../lib/types';
import { formatCount, pct, todayStr, uid } from '../../../lib/utils';
import { PlatformIcon } from '../../ui/domain';
import { Button, Field, Input, Select } from '../../ui/primitives';
import { SectionTitle, type TabProps } from '../shared';

const FIELDS = [
  { key: 'views', label: 'Views', emoji: '👀' },
  { key: 'likes', label: 'Likes', emoji: '❤️' },
  { key: 'comments', label: 'Comments', emoji: '💬' },
  { key: 'shares', label: 'Shares', emoji: '🔁' },
  { key: 'saves', label: 'Saves', emoji: '💾' },
] as const;

type FieldKey = (typeof FIELDS)[number]['key'];

export default function StatsTab({ item }: TabProps) {
  const metrics = useLiveQuery(() => db.metrics.where('contentId').equals(item.id).toArray(), [item.id], [] as MetricSnapshot[]);
  const latest = latestSnapshots(metrics);
  const totals = sumTotals(latest);
  const [platform, setPlatform] = useState<Platform>(item.platforms[0] ?? 'instagram');
  const [date, setDate] = useState(todayStr());
  const [values, setValues] = useState<Record<FieldKey, string>>({ views: '', likes: '', comments: '', shares: '', saves: '' });

  const log = async (e: FormEvent) => {
    e.preventDefault();
    const n = (k: FieldKey) => Math.max(0, Number(values[k]) || 0);
    if (!n('views')) {
      toast.error('Add at least the view count');
      return;
    }
    // one snapshot per platform per day — re-logging the same day overwrites it
    const existing = metrics.find((m) => m.platform === platform && m.date === date);
    await db.metrics.put({
      id: existing?.id ?? uid(),
      contentId: item.id,
      platform,
      date,
      views: n('views'),
      likes: n('likes'),
      comments: n('comments'),
      shares: n('shares'),
      saves: n('saves'),
    });
    setValues({ views: '', likes: '', comments: '', shares: '', saves: '' });
    toast.success('Stats logged 📈');
  };

  const history = [...metrics].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);

  return (
    <div className="space-y-8">
      <section>
        <SectionTitle
          emoji="📈"
          title="Views & interactions"
          subtitle="Lifetime totals across platforms"
          action={
            <Link to="/analytics" className="text-xs font-semibold text-brand hover:underline">
              Full analytics →
            </Link>
          }
        />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {FIELDS.map((f) => (
            <div key={f.key} className="rounded-2xl bg-white/70 px-4 py-3 ring-1 ring-stone-200/70 dark:bg-white/[0.04] dark:ring-white/10">
              <p className="muted text-xs font-semibold">
                {f.emoji} {f.label}
              </p>
              <p className="mt-0.5 text-xl font-bold">{formatCount(totals[f.key])}</p>
            </div>
          ))}
          <div className="rounded-2xl bg-brand/10 px-4 py-3 ring-1 ring-brand/20">
            <p className="muted text-xs font-semibold">⚡ Engagement rate</p>
            <p className="mt-0.5 text-xl font-bold">{pct(totals.rate)}</p>
          </div>
        </div>
        {latest.length > 0 && (
          <div className="mt-4 overflow-x-auto rounded-2xl ring-1 ring-stone-200/70 dark:ring-white/10">
            <table className="w-full text-sm">
              <thead>
                <tr className="muted text-left text-xs">
                  <th className="px-3 py-2 font-semibold">Platform</th>
                  {FIELDS.map((f) => (
                    <th key={f.key} className="px-3 py-2 text-right font-semibold">
                      {f.label}
                    </th>
                  ))}
                  <th className="px-3 py-2 text-right font-semibold">ER</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {latest.map((s) => {
                  const t = sumTotals([s]);
                  return (
                    <tr key={s.id} className="border-t border-stone-200/60 dark:border-white/5">
                      <td className="px-3 py-2">
                        <span className="inline-flex items-center gap-2 font-semibold">
                          <PlatformIcon platform={s.platform} /> {PLATFORM_MAP[s.platform].label}
                        </span>
                      </td>
                      {FIELDS.map((f) => (
                        <td key={f.key} className="px-3 py-2 text-right">
                          {formatCount(s[f.key])}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-right">{pct(t.rate)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <SectionTitle emoji="📝" title="Log latest numbers" subtitle="Enter the current totals from each app's insights screen" />
        <form onSubmit={log} className="space-y-3 rounded-3xl bg-stone-900/[0.03] p-4 dark:bg-white/[0.03]">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Platform">
              <Select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
                {(item.platforms.length ? item.platforms : (Object.keys(PLATFORM_MAP) as Platform[])).map((p) => (
                  <option key={p} value={p}>
                    {PLATFORM_MAP[p].label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="As of">
              <Input type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {FIELDS.map((f) => (
              <Field key={f.key} label={`${f.emoji} ${f.label}`}>
                <Input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={values[f.key]}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  placeholder="0"
                />
              </Field>
            ))}
          </div>
          <Button type="submit" variant="primary" icon={<Plus className="h-4 w-4" />}>
            Save snapshot
          </Button>
        </form>
      </section>

      {history.length > 0 && (
        <section>
          <SectionTitle emoji="🕰️" title="History" />
          <ul className="space-y-1">
            {history.map((m) => (
              <li key={m.id} className="group flex items-center gap-3 rounded-xl px-2 py-1.5 text-sm hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04]">
                <PlatformIcon platform={m.platform} />
                <span className="tabular muted w-24 shrink-0 text-xs">{m.date}</span>
                <span className="tabular flex-1 truncate">
                  {formatCount(m.views)} views · {formatCount(m.likes)} likes · {formatCount(m.saves)} saves
                </span>
                <button
                  type="button"
                  aria-label="Delete snapshot"
                  onClick={() => void db.metrics.delete(m.id)}
                  className="rounded-lg p-1 text-stone-400 opacity-0 transition hover:text-rose-600 group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
