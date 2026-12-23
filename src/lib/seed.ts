import { db, defaultSettings } from './db';
import { GEAR_PRESET } from './constants';
import { TEMPLATE_MAP, htmlToText } from './templates';
import type {
  Activity,
  AppSettings,
  AudioTrack,
  CheckItem,
  Collab,
  ContentItem,
  FollowerLog,
  HashtagSet,
  Idea,
  MediaAsset,
  MetricSnapshot,
  NotificationLog,
  Platform,
  Script,
  Task,
  Trip,
} from './types';
import { addDaysStr, mulberry32, uid, wordCount } from './utils';
import { newContent } from './actions';

const rand = mulberry32(20261223);
const between = (min: number, max: number) => Math.round(min + rand() * (max - min));

function isoDaysAgo(days: number, hour = 11): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, between(0, 59), 0, 0);
  return d.toISOString();
}

const checks = (items: string[], doneCount = 0): CheckItem[] =>
  items.map((text, i) => ({ id: uid(), text, done: i < doneCount }));

function xml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Offline-friendly demo "thumbnails": gradient SVG posters stored as real Blobs. */
function poster(title: string, emoji: string, from: string, to: string): Blob {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>
<rect width="1080" height="1350" fill="url(#g)"/>
<circle cx="900" cy="200" r="280" fill="#fff" opacity=".13"/><circle cx="150" cy="1200" r="340" fill="#fff" opacity=".1"/>
<text x="540" y="620" font-size="330" text-anchor="middle" dominant-baseline="middle">${emoji}</text>
<text x="540" y="1010" font-family="Georgia, serif" font-size="76" font-weight="700" fill="#fff" text-anchor="middle">${xml(title)}</text>
<text x="540" y="1095" font-family="Segoe UI, sans-serif" font-size="32" fill="#fff" opacity=".85" text-anchor="middle" letter-spacing="10">THUMBNAIL DRAFT</text>
</svg>`;
  return new Blob([svg], { type: 'image/svg+xml' });
}

interface Profile {
  like: number;
  comment: number;
  share: number;
  save: number;
}

const PROFILES: Record<string, Profile> = {
  cooking: { like: 0.072, comment: 0.006, share: 0.011, save: 0.038 },
  travel: { like: 0.064, comment: 0.005, share: 0.019, save: 0.046 },
  foodtour: { like: 0.081, comment: 0.009, share: 0.016, save: 0.024 },
};

/** Cumulative snapshots that grow like real posts: fast early, long tail. */
function snapshots(contentId: string, platform: Platform, publishedDaysAgo: number, peak: number, profile: Profile): MetricSnapshot[] {
  const marks = [1, 2, 3, 5, 7, 10, 14, 21, 30, 45, 60];
  const out: MetricSnapshot[] = [];
  let prevViews = 0;
  for (const m of marks) {
    if (m > publishedDaysAgo) break;
    const growth = 1 - Math.exp(-m / 6);
    const views = Math.max(prevViews, Math.round(peak * growth * (0.96 + rand() * 0.08)));
    prevViews = views;
    const jitter = () => 0.9 + rand() * 0.2;
    out.push({
      id: uid(),
      contentId,
      platform,
      date: addDaysStr(-(publishedDaysAgo - m)),
      views,
      likes: Math.round(views * profile.like * jitter()),
      comments: Math.round(views * profile.comment * jitter()),
      shares: Math.round(views * profile.share * jitter()),
      saves: Math.round(views * profile.save * jitter()),
    });
  }
  return out;
}

export async function seedDemo(settingsOverrides: Partial<AppSettings> = {}) {
  const ids = Object.fromEntries(
    ['butter', 'maggi', 'delhi', 'goa', 'kerala', 'biryani', 'ladakh', 'cheesecake', 'bangkok', 'gear', 'panipuri', 'chai'].map((k) => [k, uid()]),
  ) as Record<string, string>;
  const audioIds = Object.fromEntries(['kesariya', 'lofi', 'shore', 'monsoon', 'funk'].map((k) => [k, uid()])) as Record<string, string>;

  // ───────── Content ─────────
  const contents: ContentItem[] = [
    newContent({
      id: ids.butter,
      title: 'Butter Chicken from scratch (restaurant style)',
      emoji: '🍛',
      category: 'cooking',
      format: 'long',
      stage: 'edit',
      priority: 'high',
      platforms: ['youtube', 'instagram'],
      shootDate: addDaysStr(-2),
      publishDate: addDaysStr(3),
      location: 'Home studio',
      tags: ['north-indian', 'weekend'],
      editing: { step: 'color', progress: 55, editor: 'Me', notes: 'Warm up the shadows. Trim the intro to 8 seconds.' },
      shots: checks(['Marinade colour change (macro)', 'Charring on high flame', 'Makhani gravy blend', 'Butter melt slow-mo', 'Naan tear + first bite'], 5),
      audioIds: [audioIds.lofi],
      recipe: {
        servings: 4,
        prepMins: 20,
        cookMins: 40,
        cuisine: 'North Indian',
        ingredients: ['500 g boneless chicken thighs', '1 cup thick curd', '1 tbsp Kashmiri chilli powder', '4 ripe tomatoes + 12 cashews', '3 tbsp butter + ½ cup cream', '1 tsp kasuri methi'],
        steps: ['Marinate chicken in curd & spices (overnight is best).', 'Char on high heat until edges blacken.', 'Simmer tomatoes & cashews, then blend silky smooth.', 'Combine, finish with butter, cream & crushed kasuri methi.'],
      },
    }),
    newContent({
      id: ids.maggi,
      title: '15-minute Masala Maggi hack',
      emoji: '🍜',
      category: 'cooking',
      format: 'reel',
      stage: 'published',
      platforms: ['instagram', 'youtube'],
      publishDate: addDaysStr(-12),
      publishedAt: isoDaysAgo(12, 19),
      editing: { step: 'done', progress: 100 },
      uploads: [
        { platform: 'instagram', state: 'live', url: 'https://www.instagram.com/', publishedAt: isoDaysAgo(12, 19) },
        { platform: 'youtube', state: 'live', publishedAt: isoDaysAgo(12, 19) },
      ],
      audioIds: [audioIds.funk],
    }),
    newContent({
      id: ids.delhi,
      title: 'Old Delhi street-food crawl — 8 legendary stops',
      emoji: '🥘',
      category: 'foodtour',
      format: 'long',
      stage: 'published',
      platforms: ['youtube', 'instagram', 'facebook'],
      publishDate: addDaysStr(-26),
      publishedAt: isoDaysAgo(26, 18),
      location: 'Chandni Chowk, Delhi',
      editing: { step: 'done', progress: 100 },
      uploads: [
        { platform: 'youtube', state: 'live', publishedAt: isoDaysAgo(26, 18) },
        { platform: 'instagram', state: 'live', publishedAt: isoDaysAgo(26, 18) },
        { platform: 'facebook', state: 'live', publishedAt: isoDaysAgo(25, 12) },
      ],
    }),
    newContent({
      id: ids.goa,
      title: 'Goa beach shacks — 5 hidden gems',
      emoji: '🏝️',
      category: 'travel',
      format: 'reel',
      stage: 'ready',
      priority: 'high',
      platforms: ['instagram', 'youtube'],
      publishDate: addDaysStr(4),
      location: 'North Goa',
      editing: { step: 'done', progress: 100 },
      uploads: [
        { platform: 'instagram', state: 'scheduled', scheduledAt: `${addDaysStr(4)}T19:00` },
        { platform: 'youtube', state: 'none' },
      ],
      audioIds: [audioIds.shore],
    }),
    newContent({
      id: ids.kerala,
      title: 'Kerala backwaters houseboat vlog',
      emoji: '🛶',
      category: 'travel',
      format: 'long',
      stage: 'shoot',
      priority: 'high',
      platforms: ['youtube', 'instagram'],
      shootDate: addDaysStr(3),
      publishDate: addDaysStr(12),
      location: 'Alleppey, Kerala',
      shots: checks(['Drone reveal of the houseboat', 'Sunrise over the canal', 'Karimeen fry being cooked onboard', 'Village life B-roll', 'Talking-head reflection at dusk']),
      audioIds: [audioIds.monsoon],
    }),
    newContent({
      id: ids.biryani,
      title: 'Hyderabadi Dum Biryani (1 kg, step-by-step)',
      emoji: '🍚',
      category: 'cooking',
      format: 'long',
      stage: 'script',
      platforms: ['youtube', 'instagram'],
      shootDate: addDaysStr(6),
      publishDate: addDaysStr(10),
      tags: ['sponsored', 'festive'],
      shots: checks(['Saffron milk bloom', 'Layering the handi', 'Dough seal for dum', 'Grand reveal — steam!']),
    }),
    newContent({
      id: ids.ladakh,
      title: 'Ladakh road trip — Day 1 in Leh',
      emoji: '⛰️',
      category: 'travel',
      format: 'long',
      stage: 'idea',
      priority: 'low',
      platforms: ['youtube'],
      location: 'Leh, Ladakh',
    }),
    newContent({
      id: ids.cheesecake,
      title: 'No-bake mango cheesecake',
      emoji: '🥭',
      category: 'cooking',
      format: 'reel',
      stage: 'published',
      platforms: ['instagram', 'facebook', 'pinterest'],
      publishDate: addDaysStr(-6),
      publishedAt: isoDaysAgo(6, 20),
      editing: { step: 'done', progress: 100 },
      uploads: [
        { platform: 'instagram', state: 'live', publishedAt: isoDaysAgo(6, 20) },
        { platform: 'facebook', state: 'live', publishedAt: isoDaysAgo(6, 20) },
        { platform: 'pinterest', state: 'live', publishedAt: isoDaysAgo(5, 9) },
      ],
      audioIds: [audioIds.kesariya],
    }),
    newContent({
      id: ids.bangkok,
      title: 'Bangkok night markets: 10 dishes under ₹500',
      emoji: '🍢',
      category: 'foodtour',
      format: 'reel',
      stage: 'published',
      platforms: ['instagram', 'youtube'],
      publishDate: addDaysStr(-44),
      publishedAt: isoDaysAgo(44, 19),
      location: 'Bangkok, Thailand',
      editing: { step: 'done', progress: 100 },
      uploads: [
        { platform: 'instagram', state: 'live', publishedAt: isoDaysAgo(44, 19) },
        { platform: 'youtube', state: 'live', publishedAt: isoDaysAgo(44, 19) },
      ],
      audioIds: [audioIds.funk],
    }),
    newContent({
      id: ids.gear,
      title: 'My kitchen studio tour + gear I use',
      emoji: '🎥',
      category: 'vlog',
      format: 'long',
      stage: 'script',
      priority: 'low',
      platforms: ['youtube'],
    }),
    newContent({
      id: ids.panipuri,
      title: 'Pani puri at home — crispy every time',
      emoji: '🫓',
      category: 'cooking',
      format: 'short',
      stage: 'published',
      platforms: ['youtube', 'instagram'],
      publishDate: addDaysStr(-3),
      publishedAt: isoDaysAgo(3, 18),
      editing: { step: 'done', progress: 100 },
      uploads: [
        { platform: 'youtube', state: 'live', publishedAt: isoDaysAgo(3, 18) },
        { platform: 'instagram', state: 'live', publishedAt: isoDaysAgo(3, 18) },
      ],
    }),
    newContent({
      id: ids.chai,
      title: 'Monsoon chai & onion pakoda',
      emoji: '☕',
      category: 'cooking',
      format: 'reel',
      stage: 'idea',
      platforms: ['instagram'],
    }),
  ].map((c, i) => ({ ...c, order: i, createdAt: isoDaysAgo(40 - i * 3), updatedAt: isoDaysAgo(Math.max(0, 10 - i)) }));

  // ───────── Metrics ─────────
  const metrics: MetricSnapshot[] = [
    ...snapshots(ids.maggi, 'instagram', 12, 86000, PROFILES.cooking),
    ...snapshots(ids.maggi, 'youtube', 12, 42000, PROFILES.cooking),
    ...snapshots(ids.delhi, 'youtube', 26, 38500, PROFILES.foodtour),
    ...snapshots(ids.delhi, 'instagram', 26, 22000, PROFILES.foodtour),
    ...snapshots(ids.delhi, 'facebook', 25, 9200, PROFILES.foodtour),
    ...snapshots(ids.cheesecake, 'instagram', 6, 54000, PROFILES.cooking),
    ...snapshots(ids.cheesecake, 'facebook', 6, 12500, PROFILES.cooking),
    ...snapshots(ids.cheesecake, 'pinterest', 5, 6100, PROFILES.cooking),
    ...snapshots(ids.bangkok, 'instagram', 44, 128000, PROFILES.travel),
    ...snapshots(ids.bangkok, 'youtube', 44, 61000, PROFILES.travel),
    ...snapshots(ids.panipuri, 'youtube', 3, 21000, PROFILES.cooking),
    ...snapshots(ids.panipuri, 'instagram', 3, 33000, PROFILES.cooking),
  ];

  // ───────── Followers (weekly, 12 weeks) ─────────
  const followers: FollowerLog[] = [];
  const growth: [Platform, number, number][] = [
    ['instagram', 15400, 24800],
    ['youtube', 8200, 11900],
    ['facebook', 3100, 3900],
  ];
  for (const [platform, start, end] of growth) {
    for (let w = 12; w >= 0; w--) {
      const t = (12 - w) / 12;
      const eased = t * t * (3 - 2 * t);
      followers.push({ id: uid(), platform, date: addDaysStr(-w * 7), count: Math.round(start + (end - start) * eased + between(-60, 60)) });
    }
  }

  // ───────── Tasks ─────────
  const t = (title: string, extra: Partial<Task>): Task => ({
    id: uid(),
    title,
    done: false,
    priority: 'medium',
    order: between(1, 9999),
    createdAt: isoDaysAgo(between(1, 9)),
    ...extra,
  });
  const tasks: Task[] = [
    t('Colour grade butter chicken B-roll', { tag: 'edit', priority: 'high', dueDate: addDaysStr(0), contentId: ids.butter }),
    t('Write 3 hook options for the biryani video', { tag: 'script', dueDate: addDaysStr(1), contentId: ids.biryani }),
    t('Buy saffron, kewra water & fresh mint', { tag: 'shopping', dueDate: addDaysStr(5), contentId: ids.biryani }),
    t('Confirm houseboat booking + drone permission', { tag: 'travel', priority: 'high', dueDate: addDaysStr(1), contentId: ids.kerala }),
    t('Schedule Goa reel for 7 pm on Instagram', { tag: 'upload', dueDate: addDaysStr(4), contentId: ids.goa }),
    t('Reply to Masala Mantra campaign brief', { tag: 'admin', dueDate: addDaysStr(-1) }),
    t('Clean lenses & charge all batteries', { tag: 'shoot', priority: 'low', dueDate: addDaysStr(2) }),
    t('Plan Ladakh route & rough budget', { tag: 'travel', priority: 'low', contentId: ids.ladakh }),
    t('A/B test thumbnails for the Delhi video', { tag: 'upload', done: true, completedAt: isoDaysAgo(1, 16), dueDate: addDaysStr(-1), contentId: ids.delhi }),
    t('Export cheesecake vertical cut', { tag: 'edit', done: true, completedAt: isoDaysAgo(6, 15), contentId: ids.cheesecake }),
    t('Draft caption for pani puri short', { tag: 'script', done: true, completedAt: isoDaysAgo(3, 12), contentId: ids.panipuri }),
    t('Sound mix butter chicken voiceover', { tag: 'edit', done: true, completedAt: isoDaysAgo(0, 9), contentId: ids.butter }),
  ];

  // ───────── Scripts ─────────
  const butterHtml = `<h2>🎣 Hook (0–5s)</h2><p>“This butter chicken tastes like a highway dhaba — and it takes 40 minutes at home.”</p>
<h2>📖 Story</h2><p>Sunday lunches at my nani's place always ended with this. Today I'm recreating it, restaurant style.</p>
<h2>🧂 Ingredients</h2><ul><li>500 g chicken thighs, thick curd, Kashmiri chilli</li><li>Tomatoes, cashews, butter, cream, kasuri methi</li></ul>
<h2>👩‍🍳 Method</h2><ol><li>Marinate overnight — <mark>show the colour change close-up</mark></li><li>Char on high heat (let the sizzle breathe in the edit)</li><li>Blend the makhani gravy silky smooth</li><li>Finish with butter and crushed kasuri methi</li></ol>
<h2>🍽️ Plating & taste test</h2><p>Slow-mo butter melt, naan tear, honest first-bite reaction.</p>
<h2>📣 Call to action</h2><p>“Save this for the weekend and tell me — garlic naan or jeera rice?”</p>`;
  const goaHtml = `<h2>🎣 Hook (0–3s)</h2><p>“Skip Baga. These 5 shacks are where Goans actually eat.”</p>
<h2>📍 Where</h2><p>North Goa — all within 20 minutes on a scooter.</p>
<h2>💡 The list</h2><ol><li>Sunset shack with <mark>the best prawn curry rice</mark></li><li>Breakfast spot for poi & chorizo</li><li>A hammock café nobody talks about</li><li>Fish thali under ₹250</li><li>Late-night bebinca</li></ol>
<h2>📣 CTA</h2><p>“Save this & send it to the friend who keeps saying ‘Goa plan pakka’.”</p>`;
  const script =(title: string, template: string, html: string, contentId?: string, daysAgo = 1): Script => {
    const text = htmlToText(html);
    return { id: uid(), title, template, html, text, words: wordCount(text), contentId, createdAt: isoDaysAgo(daysAgo + 3), updatedAt: isoDaysAgo(daysAgo) };
  };
  const scripts: Script[] = [
    script('Butter Chicken — restaurant style', 'cooking-long', butterHtml, ids.butter, 2),
    script('Goa shacks reel — 45s', 'travel-reel', goaHtml, ids.goa, 6),
    script('Hyderabadi biryani — draft', 'cooking-long', TEMPLATE_MAP['cooking-long'].html, ids.biryani, 0),
  ];

  // ───────── Audio ─────────
  const audio: AudioTrack[] = [
    { id: audioIds.kesariya, title: 'Kesariya (instrumental cover)', artist: 'Trending on Reels', source: 'instagram', moods: ['romantic', 'chill'], license: 'platform', trending: true, favorite: true, notes: 'Use the 0:12–0:27 section for transitions.', createdAt: isoDaysAgo(20) },
    { id: audioIds.lofi, title: 'Lo-fi Kitchen Beats', artist: 'Mellow Spoon', source: 'epidemic', url: 'https://www.epidemicsound.com/', moods: ['lofi', 'chill'], bpm: 84, license: 'licensed', trending: false, favorite: true, createdAt: isoDaysAgo(18) },
    { id: audioIds.shore, title: 'Sunny Shoreline', artist: 'Coastal Kids', source: 'artlist', url: 'https://artlist.io/', moods: ['upbeat', 'happy'], bpm: 118, license: 'licensed', trending: false, favorite: false, createdAt: isoDaysAgo(15) },
    { id: audioIds.monsoon, title: 'Monsoon Strings', artist: 'YouTube Audio Library', source: 'youtube', url: 'https://studio.youtube.com/', moods: ['cinematic', 'traditional'], bpm: 72, license: 'free', trending: false, favorite: false, createdAt: isoDaysAgo(9) },
    { id: audioIds.funk, title: 'Night Market Funk', artist: 'Tuk Tuk Collective', source: 'epidemic', url: 'https://www.epidemicsound.com/', moods: ['energetic', 'upbeat'], bpm: 124, license: 'licensed', trending: true, favorite: false, createdAt: isoDaysAgo(5) },
  ];

  // ───────── Media ─────────
  const mk = (name: string, blob: Blob, contentId?: string, tags: string[] = []): MediaAsset => ({
    id: uid(), name, kind: 'image', source: 'upload', blob, mime: blob.type, size: blob.size, contentId, tags, favorite: false, createdAt: isoDaysAgo(between(1, 12)),
  });
  const media: MediaAsset[] = [
    mk('Butter chicken — thumbnail A', poster('Butter Chicken', '🍛', '#f59e3b', '#e8506c'), ids.butter, ['thumbnail']),
    mk('Goa shacks — cover', poster('Goa Shacks', '🏝️', '#06b6d4', '#3b82f6'), ids.goa, ['cover']),
    mk('Biryani — moodboard', poster('Dum Biryani', '🍚', '#d97706', '#7c2d12'), ids.biryani, ['moodboard']),
    mk('Kerala — shot reference', poster('Backwaters', '🛶', '#10b981', '#0f766e'), ids.kerala, ['reference']),
    { id: uid(), name: 'Plating inspiration board', kind: 'link', source: 'link', url: 'https://www.pinterest.com/search/pins/?q=indian%20food%20plating', tags: ['inspiration'], favorite: true, createdAt: isoDaysAgo(7) },
  ];

  // ───────── Ideas ─────────
  const idea = (text: string, category: Idea['category'], heat: number, color: string, tags: string[] = []): Idea => ({
    id: uid(), text, category, heat, color, tags, createdAt: isoDaysAgo(between(0, 20)),
  });
  const ideas: Idea[] = [
    idea("Recreate grandma's fish curry side-by-side with a chef's version", 'cooking', 5, 'amber', ['series']),
    idea('Ranking 10 street momo stalls in Darjeeling', 'foodtour', 4, 'rose'),
    idea('What ₹1,000 gets you in Pondicherry', 'travel', 5, 'sky', ['budget']),
    idea('Airport food hacks — eat well while travelling', 'travel', 3, 'lime'),
    idea('One-pot meals for hostel travellers', 'cooking', 4, 'violet'),
    idea('Sunrise timelapse at Tiger Hill + roadside chai', 'travel', 3, 'amber'),
    idea('Day in the life of a food creator (BTS)', 'vlog', 2, 'rose'),
    idea('Regional thali series — one state every week', 'cooking', 5, 'sky', ['series']),
  ];

  const hashtags: HashtagSet[] = [
    { id: uid(), name: 'Cooking reels', category: 'cooking', tags: ['#recipe', '#homecooking', '#indianfood', '#foodreels', '#easyrecipes', '#cookingathome', '#desifood', '#instafood', '#reelsindia', '#foodie'], createdAt: isoDaysAgo(30) },
    { id: uid(), name: 'Travel India', category: 'travel', tags: ['#incredibleindia', '#travelindia', '#wanderlust', '#travelreels', '#indiatravelgram', '#backpacking', '#roadtrip', '#weekendgetaway', '#travelgram', '#explore'], createdAt: isoDaysAgo(30) },
    { id: uid(), name: 'Street food', category: 'foodtour', tags: ['#streetfood', '#streetfoodindia', '#foodtour', '#foodblogger', '#chaat', '#foodwalk', '#eatlocal', '#localfood', '#foodiesofinstagram'], createdAt: isoDaysAgo(30) },
  ];

  // ───────── Collabs ─────────
  const collabs: Collab[] = [
    { id: uid(), brand: 'Masala Mantra Spices', contact: 'Priya (brand manager)', deliverables: '1 reel + 3 stories featuring their garam masala', amount: 25000, status: 'confirmed', dueDate: addDaysStr(9), contentId: ids.biryani, createdAt: isoDaysAgo(14) },
    { id: uid(), brand: 'Wanderpack Luggage', deliverables: '60s integration in a long-form vlog + IG carousel', amount: 40000, status: 'negotiating', dueDate: addDaysStr(20), createdAt: isoDaysAgo(6) },
    { id: uid(), brand: 'CookEase Appliances', deliverables: 'Air-fryer recipe reel', amount: 15000, status: 'paid', paidAt: isoDaysAgo(18), createdAt: isoDaysAgo(45) },
    { id: uid(), brand: 'Brewtiful Coffee Co.', deliverables: 'Story set × 5 with swipe-up link', amount: 6000, status: 'delivered', dueDate: addDaysStr(-2), createdAt: isoDaysAgo(20) },
    { id: uid(), brand: 'Casa Azul Homestay, Goa', deliverables: '2-night stay (barter) + 1 reel', amount: 8000, status: 'pitched', createdAt: isoDaysAgo(2) },
    { id: uid(), brand: 'Spoon & Stories Cookware', deliverables: 'Dedicated YouTube video', amount: 32000, status: 'paid', paidAt: isoDaysAgo(52), createdAt: isoDaysAgo(80) },
  ];

  // ───────── Trips ─────────
  const trips: Trip[] = [
    {
      id: uid(),
      name: 'Kerala backwaters & spice trail',
      destination: 'Kerala, India',
      emoji: '🛶',
      startDate: addDaysStr(3),
      endDate: addDaysStr(8),
      budget: 35000,
      center: [9.72, 76.33],
      spots: [
        { id: uid(), name: 'Alleppey houseboat jetty', lat: 9.4981, lng: 76.3388, type: 'stay', visited: false, notes: 'Check-in 12 pm' },
        { id: uid(), name: 'Kumarakom bird sanctuary', lat: 9.6175, lng: 76.4301, type: 'view', visited: false, notes: 'Sunrise drone shot' },
        { id: uid(), name: 'Fort Kochi fishing nets', lat: 9.9677, lng: 76.2423, type: 'shoot', visited: false, notes: 'Golden hour' },
        { id: uid(), name: 'Mattancherry spice market', lat: 9.958, lng: 76.2591, type: 'food', visited: false },
        { id: uid(), name: 'Toddy-shop lunch, Kuttanad', lat: 9.429, lng: 76.41, type: 'food', visited: false, notes: 'Karimeen pollichathu!' },
      ],
      packing: checks([...GEAR_PRESET.slice(0, 7), 'Mosquito repellent', 'Light cotton clothes', 'Umbrella (monsoon!)'], 4),
      expenses: [
        { id: uid(), label: 'Flights', amount: 7800 },
        { id: uid(), label: 'Houseboat (1 night)', amount: 9500 },
      ],
      notes: 'Shoot karimeen fry onboard. Ask the chef for a 2-minute interview.',
      createdAt: isoDaysAgo(10),
    },
    {
      id: uid(),
      name: 'Goa coastal food trail',
      destination: 'Goa, India',
      emoji: '🏝️',
      startDate: addDaysStr(-30),
      endDate: addDaysStr(-26),
      budget: 25000,
      center: [15.53, 73.79],
      spots: [
        { id: uid(), name: 'Fontainhas Latin Quarter', lat: 15.4989, lng: 73.8317, type: 'shoot', visited: true },
        { id: uid(), name: 'Fort Aguada', lat: 15.492, lng: 73.7737, type: 'view', visited: true },
        { id: uid(), name: 'Anjuna flea market', lat: 15.5736, lng: 73.7407, type: 'activity', visited: true },
        { id: uid(), name: 'Beach-shack lunch, Baga', lat: 15.5553, lng: 73.7517, type: 'food', visited: true },
        { id: uid(), name: 'Mapusa Friday market', lat: 15.5937, lng: 73.809, type: 'food', visited: false },
      ],
      packing: checks(GEAR_PRESET.slice(0, 6), 6),
      expenses: [
        { id: uid(), label: 'Flights', amount: 6400 },
        { id: uid(), label: 'Stay (4 nights)', amount: 8000 },
        { id: uid(), label: 'Food & drinks', amount: 4200 },
        { id: uid(), label: 'Scooter rental', amount: 1500 },
      ],
      createdAt: isoDaysAgo(40),
    },
  ];

  const activity: Activity[] = [
    { id: uid(), emoji: '✅', text: 'Completed “Sound mix butter chicken voiceover”', kind: 'task', createdAt: isoDaysAgo(0, 9) },
    { id: uid(), emoji: '🚀', text: '“Pani puri at home — crispy every time” moved to Published', kind: 'publish', createdAt: isoDaysAgo(3, 18) },
    { id: uid(), emoji: '✂️', text: '“Butter Chicken from scratch” moved to Editing', kind: 'stage', createdAt: isoDaysAgo(2, 21) },
    { id: uid(), emoji: '💰', text: 'CookEase Appliances marked as paid', kind: 'collab', createdAt: isoDaysAgo(18, 14) },
    { id: uid(), emoji: '🚀', text: '“No-bake mango cheesecake” moved to Published', kind: 'publish', createdAt: isoDaysAgo(6, 20) },
    { id: uid(), emoji: '✅', text: 'Completed “A/B test thumbnails for the Delhi video”', kind: 'task', createdAt: isoDaysAgo(1, 16) },
  ];

  const notifications: NotificationLog[] = [
    { id: uid(), channel: 'whatsapp', to: 'me', subject: 'Daily digest', message: 'Digest sent via WhatsApp (demo entry).', status: 'fallback', createdAt: isoDaysAgo(1, 8) },
    { id: uid(), channel: 'email', to: 'me', subject: 'Weekly creator report', message: 'Weekly report (demo entry).', status: 'sent', createdAt: isoDaysAgo(4, 9) },
  ];

  const settings = defaultSettings(settingsOverrides);

  await db.transaction('rw', db.tables, async () => {
    await db.contents.bulkPut(contents);
    await db.metrics.bulkPut(metrics);
    await db.followers.bulkPut(followers);
    await db.tasks.bulkPut(tasks);
    await db.scripts.bulkPut(scripts);
    await db.audio.bulkPut(audio);
    await db.media.bulkPut(media);
    await db.ideas.bulkPut(ideas);
    await db.hashtags.bulkPut(hashtags);
    await db.collabs.bulkPut(collabs);
    await db.trips.bulkPut(trips);
    await db.activity.bulkPut(activity);
    await db.notifications.bulkPut(notifications);
    await db.settings.put(settings);
  });
}
