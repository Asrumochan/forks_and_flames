import type { Category, ContentItem, Recipe } from './types';
import { shuffle } from './utils';

// ───────────────────────── Script templates ─────────────────────────
export interface ScriptTemplate {
  id: string;
  label: string;
  emoji: string;
  description: string;
  html: string;
}

export const SCRIPT_TEMPLATES: ScriptTemplate[] = [
  {
    id: 'cooking-reel',
    label: 'Cooking reel (30–60s)',
    emoji: '🍳',
    description: 'Hook → hero shot → 3 fast steps → bite → CTA',
    html: `<h2>🎣 Hook (0–3s)</h2><p>Say the payoff first: “Crispiest ___ you'll ever make — in 15 minutes.”</p>
<h2>✨ Hero shot</h2><p>Show the finished dish. Steam, sizzle, slow-mo pour.</p>
<h2>👩‍🍳 Steps (fast cuts)</h2><ol><li>Step one — on-screen text with quantity</li><li>Step two — <mark>key technique close-up</mark></li><li>Step three — the transformation moment</li></ol>
<h2>😋 Taste test</h2><p>First-bite reaction. Keep it honest.</p>
<h2>📣 CTA</h2><p>“Save this for later & follow for more 15-minute recipes.”</p>`,
  },
  {
    id: 'cooking-long',
    label: 'Recipe video (long-form)',
    emoji: '🥘',
    description: 'Story intro, ingredients, detailed method, plating',
    html: `<h2>🎣 Cold open (0–15s)</h2><p>Best-looking shot + a promise. Why should they watch till the end?</p>
<h2>📖 Story</h2><p>Where does this dish come from? A memory, a place, a person.</p>
<h2>🧂 Ingredients</h2><ul><li>Main ingredients with quantities</li><li>Swaps & substitutes</li></ul>
<h2>👩‍🍳 Method</h2><ol><li>Prep</li><li>Cook — explain the <mark>why</mark>, not just the how</li><li>Finish</li></ol>
<h2>🍽️ Plating & taste</h2><p>Garnish, texture shots, honest review.</p>
<h2>📣 Outro</h2><p>Recap, pinned comment with recipe, next video tease.</p>`,
  },
  {
    id: 'travel-reel',
    label: 'Travel reel (30–60s)',
    emoji: '🏝️',
    description: 'Wow shot → 3 tips → budget → save CTA',
    html: `<h2>🎣 Hook (0–3s)</h2><p>“You won't believe this is in India…” over the most jaw-dropping shot.</p>
<h2>📍 Where</h2><p>Location name + how to reach (on-screen text).</p>
<h2>💡 3 things to know</h2><ol><li>Best time to visit</li><li>Hidden spot most people miss</li><li>One local food you must try</li></ol>
<h2>💸 Budget</h2><p>Stay ₹___ · Food ₹___ · Travel ₹___</p>
<h2>📣 CTA</h2><p>“Save this for your next trip & send it to your travel buddy.”</p>`,
  },
  {
    id: 'travel-vlog',
    label: 'Travel vlog (long-form)',
    emoji: '✈️',
    description: 'Arrival, itinerary beats, food, reflection',
    html: `<h2>🎣 Cold open</h2><p>Montage of the best 10 seconds of the trip.</p>
<h2>🛬 Arrival</h2><p>First impressions, weather, vibe.</p>
<h2>🗺️ Itinerary beats</h2><ul><li>Morning — sunrise / market</li><li>Afternoon — the main attraction</li><li>Evening — local food & night walk</li></ul>
<h2>🍜 Food moments</h2><p>Two or three dishes with prices and honest reactions.</p>
<h2>🧭 Tips & costs</h2><p>Transport, stay, budget breakdown.</p>
<h2>🌅 Reflection & outro</h2><p>One feeling to leave them with. Subscribe CTA.</p>`,
  },
  {
    id: 'foodtour',
    label: 'Street-food tour',
    emoji: '🍜',
    description: 'Ranking format — 5 stops, ratings, prices',
    html: `<h2>🎣 Hook</h2><p>“I tried every famous stall on ___ street so you don't have to.”</p>
<h2>🏁 The rules</h2><p>Budget ₹___, 5 stops, rate out of 10.</p>
<h2>🍢 Stops</h2><ol><li>Stop 1 — dish, price, rating</li><li>Stop 2 — dish, price, rating</li><li>Stop 3 — <mark>the surprise winner</mark></li><li>Stop 4 — dish, price, rating</li><li>Stop 5 — dessert finale</li></ol>
<h2>🏆 Final ranking</h2><p>Countdown from 5 to 1.</p>
<h2>📣 CTA</h2><p>“Which city's street food should I rank next?”</p>`,
  },
  {
    id: 'blank',
    label: 'Blank page',
    emoji: '📝',
    description: 'Start from scratch',
    html: '<p></p>',
  },
];

export const TEMPLATE_MAP = Object.fromEntries(SCRIPT_TEMPLATES.map((t) => [t.id, t])) as Record<string, ScriptTemplate>;

export function htmlToText(html: string): string {
  return html
    .replace(/<\/(p|h[1-6]|li|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim();
}

// ───────────────────────── Hook & title generator ─────────────────────────
const HOOKS: Record<Category, string[]> = {
  cooking: [
    'I made {x} 3 ways — the last one shocked me',
    'Stop ordering {x}. Make this instead.',
    "The {x} trick restaurants don't want you to know",
    '{x} in 15 minutes? Watch this.',
    "My grandmother's {x} recipe — finally on camera",
    'You have been making {x} wrong all along',
    'Restaurant-style {x} with just 5 ingredients',
    'I cooked {x} for 7 days straight. Here is what I learned.',
    'The crispiest {x} you will ever make',
    '₹100 vs ₹1,000 {x} — can you taste the difference?',
  ],
  travel: [
    "You won't believe {x} is real",
    '3 mistakes everyone makes in {x}',
    'I spent 48 hours in {x} on a budget — here is how',
    '{x} like a local: the places tourists never find',
    'Is {x} overrated? An honest review',
    'Everything I spent in {x} (full breakdown)',
    'Save this before your trip to {x}',
    'The sunrise spot in {x} nobody talks about',
    'POV: your first morning in {x}',
    '{x} in 60 seconds',
  ],
  foodtour: [
    'Every famous dish in {x}, ranked',
    'I ate only street food in {x} for 24 hours',
    'The best {x} food under ₹200',
    '{x} street food tour — the last stop is legendary',
    'Locals sent me to these 5 spots in {x}',
    'Rating viral food spots in {x} — honest review',
    'The breakfast in {x} that changed my life',
  ],
  vlog: [
    'A day in my life as a food & travel creator',
    'How I plan, shoot & edit a reel about {x}',
    'Behind the scenes: what really goes into {x}',
    'My creator setup for {x} (budget edition)',
    'What 1 year of posting about {x} taught me',
    'I tried to film {x} in one take',
  ],
};

export function generateHooks(category: Category, subject: string, count = 6): string[] {
  const x = subject.trim() || (category === 'travel' || category === 'foodtour' ? 'Goa' : 'butter chicken');
  return shuffle(HOOKS[category])
    .slice(0, count)
    .map((h) => h.split('{x}').join(x));
}

// ───────────────────────── Captions ─────────────────────────
export function recipeCaption(item: Pick<ContentItem, 'title' | 'emoji'>, recipe: Recipe, hashtags: string[] = []): string {
  const lines: string[] = [];
  lines.push(`${item.emoji} ${item.title}`);
  const meta: string[] = [];
  if (recipe.servings) meta.push(`Serves ${recipe.servings}`);
  if (recipe.prepMins) meta.push(`Prep ${recipe.prepMins}m`);
  if (recipe.cookMins) meta.push(`Cook ${recipe.cookMins}m`);
  if (recipe.cuisine) meta.push(recipe.cuisine);
  if (meta.length) lines.push(meta.join(' · '));
  if (recipe.ingredients.length) {
    lines.push('', '🧂 Ingredients');
    recipe.ingredients.filter(Boolean).forEach((i) => lines.push(`• ${i}`));
  }
  if (recipe.steps.length) {
    lines.push('', '👩‍🍳 Method');
    recipe.steps.filter(Boolean).forEach((s, idx) => lines.push(`${idx + 1}. ${s}`));
  }
  lines.push('', '💾 Save this for later & share it with someone who needs to cook this!');
  if (hashtags.length) lines.push('', hashtags.join(' '));
  return lines.join('\n');
}

export const CAPTION_LIMITS: Record<string, number> = {
  instagram: 2200,
  youtube: 5000,
  tiktok: 2200,
  facebook: 63206,
  pinterest: 500,
  threads: 500,
};
