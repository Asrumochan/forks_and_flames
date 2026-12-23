# 🍳✈️ Whisk & Wander — Creator Studio

A warm, animated workspace for **cooking & travel content creators**: plan ideas, write scripts, track shooting, editing and uploads, store your audio picks and media, log views and interactions, get insights — and receive updates on **WhatsApp, SMS or email**.

Everything is stored privately in your browser (IndexedDB), so it works offline. An **optional** small Node server sends WhatsApp / SMS / email messages and scheduled digests, and can keep its own data in MongoDB Atlas.

---

## ✨ Features

| Area | What you get |
|---|---|
| 🏠 **Dashboard** | Greeting, weekly-goal ring, creating streak, KPI tiles with sparklines, pipeline at a glance, up-next timeline, today's tasks |
| 🎬 **Pipeline** | Drag-and-drop kanban (Idea → Scripting → Shooting → Editing → Ready → Published, confetti on publish) · **Editing desk** (rough cut → colour → sound → review → exported) · **Upload tracker** per platform (not started / scheduled / uploading / live / failed) |
| 📄 **Content details** | Drawer with overview, shot list, editing status, script, attached audio and media, **recipe card** (turns into a caption in one click), per-platform upload status and links, caption with character limits and hashtag sets, stats |
| 🗓️ **Planner** | Month calendar: drag shoots, publishes, tasks and brand deadlines to reschedule them · agenda view |
| ✅ **Tasks** | Smart input (`Edit biryani reel !high #edit @fri`), grouped sections, animated checkboxes with confetti, per-type progress, **Pomodoro focus timer** |
| ✍️ **Script studio** | Rich-text editor (TipTap) with templates for cooking reels, recipe videos, travel vlogs and street-food tours · autosave · length meter · hook generator · outline · **teleprompter** (auto-scroll, speed, mirror mode, 3-2-1 countdown) |
| 💡 **Idea kitchen** | Sticky-note board with an excitement rating, hook & title generator, "Surprise me" picker, hashtag sets, one-click send to the pipeline |
| 🎧 **Audio library** | Store audio choices with source, mood, BPM, licence and trending flags · upload files and preview them with waveforms (wavesurfer.js) · see where each track is used |
| 📸 **Media vault** | Drag-and-drop images and videos (stored as real files in the browser), save links (YouTube previews), lightbox, video player, storage meter, attach media to content |
| 🗺️ **Trips** | Interactive map (Leaflet) — click to pin food stops, shoot spots and stays · place search · packing list with a creator-gear preset · budget and expenses |
| 📈 **Analytics** | Views and interactions over time, platform ranking, engagement mix, best day to post, cooking vs travel comparison, follower growth, top-content table, auto-generated insights · every chart has a **table view** · optional **YouTube auto-sync** |
| 🤝 **Collabs** | Brand-deal pipeline (pitched → paid), earnings tiles, monthly earnings chart, confetti when a deal is paid |
| 🔔 **Updates** | Send a daily digest, weekly report, deadline alert or custom message by **WhatsApp / SMS / email** · scheduled morning digest and deadline alerts (server) · browser reminders · **quick-send links that work without any server** |
| ⚙️ **Settings** | Profile, light/dark/system theme, 4 accent palettes, integrations, **backup / restore**, reset with demo data |
| ⌨️ Extras | `Ctrl/⌘ + K` command palette, onboarding with demo data, installable (web manifest), responsive down to phones |

---

## 🚀 Getting started

Requires **Node.js 18.17+** (Node 20/22 recommended).

```bash
# 1. install the frontend and the server packages
npm run setup          # = npm install && npm --prefix server install

# 2a. studio only (no WhatsApp/SMS/email sending)
npm run dev

# 2b. studio + notification server together
npm run dev:all
```

Open **http://localhost:5173**. On first launch, pick **"Explore with demo data"** to see everything populated, or **"Start fresh"**. You can reset either way later in Settings.

> **Behind a company proxy / private registry?** Point npm at your approved registry first, e.g.
> `npm config set registry https://<your-internal-registry>/` — then run `npm run setup`.

Other scripts:

| Script | Does |
|---|---|
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | Full TypeScript check (`tsc --noEmit`) |
| `npm run server` | Start only the notification server |

---

## 🔔 WhatsApp, SMS & email setup (optional)

Even without a server, the **Updates** page has quick-send buttons that open WhatsApp, your SMS app or your email client with the message ready to go.

To let the studio **send by itself** (and send scheduled digests when the tab is closed), create **`server/.env`** with these settings:

```ini
PORT=4000
# 127.0.0.1 = only this computer can reach the server (safe default).
# Use 0.0.0.0 only when deploying — then ALSO set API_KEY and NOTIFY_* below.
HOST=127.0.0.1
CORS_ORIGIN=http://localhost:5173

# Required: the server keeps all its data in MongoDB.
# Can be the same Atlas cluster another app uses; this server only touches DB_NAME.
MONGODB_URI=
DB_NAME=forks_and_flames

# Optional shared secret; paste the same value in Settings → Integrations → Server key
API_KEY=

# Recipients — when set they ALWAYS win over what the browser sends,
# so even a public server can only ever message you.
NOTIFY_EMAIL=
NOTIFY_PHONE=
NOTIFY_WHATSAPP=

# Email via any SMTP provider
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=you@gmail.com
SMTP_PASS=your-16-char-app-password
MAIL_FROM="Whisk & Wander <you@gmail.com>"

# SMS & WhatsApp via Twilio
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=xxxxxxxxxxxxxxxx
TWILIO_SMS_FROM=+1XXXXXXXXXX
TWILIO_WHATSAPP_FROM=whatsapp:+14155238886
```

**Email (Gmail example):** turn on 2-step verification → Google Account → Security → **App passwords** → create one → use it as `SMTP_PASS`. Outlook: `smtp.office365.com`, port `587`, `SMTP_SECURE=false`.

**WhatsApp (Twilio sandbox, free to try):**
1. Create a Twilio account → Console → *Messaging → Try it out → Send a WhatsApp message*.
2. From your phone, send the `join <your-code>` message it shows to **+1 415 523 8886**.
3. Put your Account SID / Auth Token in `.env` and keep `TWILIO_WHATSAPP_FROM=whatsapp:+14155238886`.

**SMS:** buy or verify a Twilio number and set `TWILIO_SMS_FROM`. (Trial accounts can only text verified numbers.)

Then run `npm run dev:all`, open **Updates**, check the server shows **Online**, add your contacts, and press **Send via server**. Turn on **Morning digest** / **Deadline alerts** to get them automatically. The studio syncs a small snapshot (titles and dates only) to the server for this.

---

## 🍃 MongoDB storage (required)

The server keeps all its data in MongoDB and won't start without `MONGODB_URI`. A free MongoDB Atlas cluster is enough.

- **What's stored:** everything in the `forks_and_flames` database (change it with `DB_NAME`). You don't need to create the database yourself: MongoDB creates it when the server first starts.
  - `users`: studio accounts.
  - One collection per kind of studio data, every document tagged with its account's `userId`: `contents`, `tasks`, `scripts`, `ideas`, `hashtags`, `collabs`, `trips`, `metrics`, `followers`, `audio`, `media`, `notifications`, `activity` and `settings`.
  - `state`: one document (`_id: "studio"`) the notification scheduler uses: the synced snapshot, contacts, channel and automation settings, and the log of sent digests and alerts.
  - Uploaded image, video and audio files stay on the device that added them; their titles, tags and links sync.
- **Sharing a cluster:** you can reuse another app's Atlas connection string. This server only reads and writes its own database, and Atlas creates it on the first save.
- **Checking it works:** the server log shows `data → MongoDB (database "forks_and_flames"), 14 collections` at startup, and `/api/health` returns `"storage": "mongodb"`.

### Data API

Every data endpoint needs a signed-in account (`Authorization: Bearer <token>` from `/api/auth/login`) and only ever sees that account's rows. `:collection` is one of the collection names above, for example `/api/tasks`.

| Method & path | What it does |
|---|---|
| `GET /api/data` | Every collection at once: `{ "tasks": [...], "contents": [...], ... }` |
| `PUT /api/data` | Replaces the listed collections with the rows sent |
| `GET /api/:collection` | All rows in a collection |
| `GET /api/:collection/:id` | One row (`404` if missing) |
| `POST /api/:collection` | Adds a row; the body needs an `id` (`409` if it exists) |
| `PUT /api/:collection/:id` | Creates or replaces a row |
| `PATCH /api/:collection/:id` | Changes some fields of a row |
| `DELETE /api/:collection/:id` | Deletes a row (`204`) |
| `POST /api/:collection/bulk` | Batch: `{ "put": [rows], "delete": [ids] }` |

The studio uses these automatically. It saves every change on the device first, sends it to the server straight away (changes made offline are sent once you're back online), and loads changes from your other devices whenever you open or return to the app.

---

## 📦 Libraries used (for your verification)

| Package | Why |
|---|---|
| `react`, `react-dom`, `react-router-dom` | UI and routing |
| `vite`, `@vitejs/plugin-react`, `typescript` | Dev server and build |
| `tailwindcss`, `postcss`, `autoprefixer`, `tailwindcss-animate`, `@tailwindcss/typography` | Styling, enter/exit animations, script typography |
| `framer-motion` | Page transitions, layout and micro-animations |
| `dexie`, `dexie-react-hooks` | IndexedDB storage (incl. image/video/audio files) with live queries |
| `zustand` | UI state (theme, drawers, palette) |
| `@radix-ui/react-dialog`, `@radix-ui/react-dropdown-menu` | Accessible modals, drawers, menus |
| `cmdk` | Command palette |
| `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` | Drag and drop (pipeline, planner) |
| `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-placeholder`, `@tiptap/extension-highlight`, `@tiptap/extension-underline` | Script editor |
| `recharts` | Analytics charts |
| `wavesurfer.js` | Audio waveforms |
| `react-dropzone` | File uploads |
| `yet-another-react-lightbox` | Image and video lightbox |
| `react-player` | YouTube / Vimeo / video-link playback |
| `leaflet`, `react-leaflet` | Trip map |
| `canvas-confetti` | Celebrations 🎉 |
| `sonner` | Toast notifications |
| `lucide-react`, `react-icons` | UI icons and platform logos |
| `date-fns` | Dates |
| `clsx`, `tailwind-merge` | Class name helpers |
| `@fontsource-variable/plus-jakarta-sans`, `…/fraunces`, `…/caveat` | Self-hosted fonts (no Google Fonts call) |
| `concurrently` | Run web and server together |
| **server:** `express`, `cors`, `dotenv`, `nodemailer`, `twilio`, `node-cron`, `mongodb` | Notification API, email, SMS/WhatsApp, scheduling, MongoDB storage |

External services, used only when you trigger them: OpenStreetMap / CARTO map tiles and Nominatim place search (Trips), `img.youtube.com` thumbnails for saved YouTube links, the YouTube Data API (if you add a key), and Twilio / your SMTP provider (server).

---

## 🗂️ Project structure

```
├─ index.html, vite.config.ts, tailwind.config.js, tsconfig.json, render.yaml
├─ src/
│  ├─ main.tsx, App.tsx, index.css
│  ├─ lib/            types, db (Dexie), constants, actions, analytics, notify,
│  │                  templates (scripts, hooks, captions), seed (demo data), backup, youtube
│  ├─ store/ui.ts     Zustand UI store
│  ├─ components/
│  │  ├─ ui/          buttons, cards, inputs, modal/drawer/menu, animated pieces
│  │  ├─ layout/      app shell, sidebar, topbar, command palette, quick add, onboarding
│  │  ├─ content/     content card + detail drawer (and its tabs)
│  │  ├─ charts/      stat tiles, chart kit (validated colour palette, table views)
│  │  ├─ scripts/     TipTap editor, teleprompter
│  │  ├─ audio/ media/ trips/
│  └─ pages/          Dashboard, Pipeline, Planner, Tasks, Scripts, Ideas, AudioLibrary,
│                     MediaVault, Trips, Analytics, Collabs, Updates, Settings
└─ server/            index.js + lib/ (channels, scheduler, store: MongoDB) — optional
```

---

## 💾 Your data

- Your studio is saved on this device (IndexedDB) and in your account on the server, so it follows you between your phone and computer once you sign in. The first device you sign in on uploads its data; other devices download it.
- Uploaded image, video and audio files stay on the device that added them. Use **Settings → Export backup** (with files) to move them, and to keep a copy of everything.
- In Media vault, click **"Protect my files from auto-cleanup"** to request persistent storage.
- The YouTube API key and server key are stored only in your browser.

## 🌍 Deploying (optional)

- **Studio on GitHub Pages (set up):** live at **https://asrumochan.github.io/forks_and_flames/**. Every push to `main` runs [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml), which installs, builds with `--base=/<repo>/` and publishes `dist/`. It also copies `index.html` to `404.html` so deep links such as `/forks_and_flames/tasks` still load. You can follow each deploy in the repo's **Actions** tab, or re-run it from there (**Run workflow**). In a fork or renamed repo, set **Settings → Pages → Source** to **GitHub Actions** once.
  - Sign in on the live site with the same account you use locally (pointed at the same server) and your studio syncs. Uploaded files don't sync; move them with **Settings → Export backup** and restore that backup on the live site.
- **Studio elsewhere:** `npm run build` → host `dist/` on Netlify, Vercel or Cloudflare Pages. Add an SPA rewrite (all routes → `/index.html`).
- **Server:** deploy `server/` to Render, Railway or a VPS with `HOST=0.0.0.0`, `API_KEY`, `NOTIFY_*`, `MONGODB_URI` and `CORS_ORIGIN=https://your-studio-domain` (for GitHub Pages: `https://asrumochan.github.io`, with no path). Then set the URL and key in **Settings → Integrations**.
- **Render:** push this project to GitHub and create a **Blueprint** from it. `render.yaml` sets up the `cook-api` service, generates `API_KEY`, uses the `forks_and_flames` database, allows requests from the GitHub Pages studio (`CORS_ORIGIN`) and asks for `MONGODB_URI`. Add the `NOTIFY_*`, `SMTP_*` and `TWILIO_*` variables under the service's **Environment** tab. The free tier sleeps after 15 minutes without requests, and scheduled digests can't go out while it's asleep.

## 🧯 Troubleshooting

- **Map tiles or place search not loading:** your network may block OpenStreetMap/CARTO. Pins still save, and the map comes back on another network.
- **"Server offline" on Updates:** run `npm run dev:all` (or `npm run server`) and check the terminal for which channels show ✅.
- **Server exits with "Could not load the saved state":** check `MONGODB_URI`, that Atlas **Network Access** allows the server's IP address, and that the database user can read and write the `forks_and_flames` database.
- **WhatsApp not arriving:** re-send the sandbox `join <code>` message (it expires after 72h of inactivity) and include the country code in your number.
- **Audio link won't preview:** streaming-site links (Instagram, Spotify) can't be played inside the browser. Upload the file to get a waveform.
