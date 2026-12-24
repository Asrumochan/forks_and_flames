# 🍳 Forks and Flames — Creator Studio

A warm, mobile-first to-do app for **cooking video creators**. Each video gets its own checklist page: to-dos, inspiration reels, ingredients, recipe steps, title ideas, caption, audio choices, shot list, where to upload, script and notes, so you can track every video from idea to upload and reuse what worked next time.

Everything you add is saved to **your account in MongoDB**, and uploaded photos, videos and audio go to **Cloudinary**. Each device also keeps a copy and syncs it with MongoDB (the same way as Swad by Sagarika), so the studio opens straight away, works offline, and is the same on your phone and your computer. The small Node server in `server/` handles sign-in, the data and uploads.

---

## ✨ Features

| Area | What you get |
|---|---|
| 🍳 **My videos** (home) | Your videos as a to-do list: progress bar and next to-do for each, filter by in progress / uploaded, plus everything due today |
| 🎬 **Pipeline** | Your stages as a vertical list (💡 Ideas → ✍️ Scripting → 🎬 Shooting → ✂️ Editing → 📦 Ready → 🚀 Published) showing each stage's name and video count; tap a stage to see its videos. Drag a video onto another stage (press and hold on a phone) or use its ⋯ menu to move it, with confetti on publish. **Edit stages** to rename, recolour, reorder or add your own. Also an **Editing desk** (rough cut → colour → sound → review → exported) and an **Upload tracker** per platform (not started / scheduled / uploading / live / failed) |
| 📄 **Video page** | One scrollable page of collapsible sections: shoot / upload dates, **to-do checklist** (new videos start with a cooking checklist: buy ingredients → shoot → edit → caption → upload), **inspiration reels**, **ingredients** you tick off as you buy or prep them, recipe steps (turn into a caption in one click), **title ideas**, caption with character limits and hashtag sets, **audio choices** (song name + link), shot list, where to upload with post links, script and notes |
| 🗓️ **Planner** | Month calendar: drag shoots, publishes and tasks to reschedule them · agenda view |
| ✅ **Tasks** | Smart input (`Edit biryani reel !high #edit @fri`), grouped sections, animated checkboxes with confetti, per-type progress |
| ✍️ **Script studio** | Rich-text editor (TipTap) with templates for cooking reels, recipe videos, travel reels and vlogs, and street-food tours · autosave · length meter · hook generator · outline · **teleprompter** (auto-scroll, speed, mirror mode, 3-2-1 countdown) |
| 💡 **Idea kitchen** | Sticky-note board with an excitement rating, hook & title generator, "Surprise me" picker, hashtag sets, one-click send to your videos |
| 🎧 **Audio library** | Store audio choices with source, mood, BPM, licence and trending flags · upload files and preview them with waveforms (wavesurfer.js) · see where each track is used |
| 📸 **Media vault** | Drag-and-drop images and videos (uploaded to Cloudinary), save links (YouTube previews), lightbox, video player, attach media to a video |
| 🗺️ **Trips** | Interactive map (Leaflet): pin food stops, shoot spots and stays · place search · packing list with a creator-gear preset · budget and expenses |
| ⚙️ **Settings** | Profile, change PIN, light/dark/system theme, 4 accent palettes, **backup / restore**, reset with demo data |
| ⌨️ Extras | `Ctrl/⌘ + K` command palette, onboarding with demo data, installable (web manifest), responsive down to phones |

---

## 🚀 Getting started

Requires **Node.js 18.17+** (Node 20/22 recommended), a **MongoDB** database (a free Atlas cluster is enough) and, for uploads, a **Cloudinary** account (the free plan is enough).

```bash
# 1. install the frontend and the server packages
npm run setup          # = npm install && npm --prefix server install

# 2. create server/.env (see below)

# 3. run the studio and the server together
npm run dev:all
```

Open **http://localhost:5173** and sign in. On your first visit, pick **"Explore with demo data"** to see everything populated, or **"Start fresh"**. You can reset either way later in Settings.

> **Behind a company proxy / private registry?** Point npm at your approved registry first, e.g.
> `npm config set registry https://<your-internal-registry>/` — then run `npm run setup`.

Other scripts:

| Script | Does |
|---|---|
| `npm run dev` | Start only the studio (it still needs the server for your data) |
| `npm run server` | Start only the server |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | Full TypeScript check (`tsc --noEmit`) |

### `server/.env`

```ini
PORT=4000
# 127.0.0.1 = only this computer can reach the server (safe default). Use 0.0.0.0 when deploying.
HOST=127.0.0.1
CORS_ORIGIN=http://localhost:5173

# Required: your data lives in MongoDB. This server only touches the DB_NAME database.
MONGODB_URI=
DB_NAME=forks_and_flames

# Keeps you signed in across server restarts. Any long random string.
AUTH_SECRET=

# Photo, video and audio uploads (Cloudinary → Dashboard → API Keys).
# Or set CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name> instead.
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

# Optional: emails allowed to create an account (comma-separated).
ALLOWED_EMAILS=
# Optional extra lock for the API; signed-in accounts are always let through.
API_KEY=
```

`server/.env` is git-ignored. Never commit these values; on Render they go in the service's **Environment** tab.

---

## 🍃 MongoDB (your data)

The server won't start without `MONGODB_URI`. MongoDB creates the `forks_and_flames` database (change it with `DB_NAME`) the first time the server starts.

| Collection | Holds |
|---|---|
| `users` | Studio accounts (email, name, PIN hash) |
| `settings` | Your profile (name, channel, avatar, currency) |
| `videos` | Your videos: title, stage, dates, ingredients, recipe, caption, audio choices, shots, inspiration reels, platforms… |
| `tasks` | To-dos, linked to their video |
| `pipeline` | Your pipeline stages (name, emoji, colour, order) |
| `scripts`, `ideas`, `hashtags` | Script studio, idea board, hashtag sets |
| `audio`, `media` | Audio choices and media items (with the Cloudinary URL of an uploaded file) |
| `trips` | Trips, pins, packing lists and budgets |
| `files` | One document per uploaded file: its Cloudinary id, URL, type and size |

Every document is tagged with its account's `userId`, and each account only ever sees its own rows.
Rows are also stamped with `createdBy` / `updatedBy` so the app can show who made the latest change.

On startup the server also tidies up after earlier versions: it renames `contents` to `videos` (keeping the data) and drops collections nothing uses any more (`metrics`, `followers`, `collabs`, `notifications`, `activity`, `state`). The log shows something like:

```
🍳 Forks and Flames server → http://127.0.0.1:4000
   data → MongoDB (database "forks_and_flames"), 10 collections
   files → Cloudinary (your-cloud-name)
   accounts → 1 account(s), sign-up closed (add emails to ALLOWED_EMAILS to invite more)
```

## ☁️ Cloudinary (uploaded files)

Uploads go from the app to the server (`multer`) and on to Cloudinary, into the folder `forks-and-flames/<your account id>`. The media or audio item then keeps the file's Cloudinary URL. Deleting the item deletes the file.

1. Sign up at [cloudinary.com](https://cloudinary.com) (free plan).
2. Open **Dashboard → API Keys** (or **Settings → API Keys**) and copy the **cloud name**, **API key** and **API secret**.
3. Put them in `server/.env` locally, and in the Render service's **Environment** tab for the live site, as `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET`.

Limits (Cloudinary's free plan): photos up to **10 MB**, video and audio up to **100 MB**. For bigger files, save a link instead. Without the keys, everything else still works and uploads say they aren't set up yet.

### API

All data and file routes need a signed-in account (`Authorization: Bearer <token>` from `/api/auth/login`).

| Method & path | What it does |
|---|---|
| `POST /api/auth/login` | `{ email, password }` (the 4-digit PIN) → `{ token, user }` |
| `GET /api/auth/me` | The signed-in account, with a renewed token |
| `POST /api/auth/password` | Change the PIN: `{ currentPassword, newPassword }` |
| `GET /api/health` | `{ ok, storage: "mongodb", time }` |
| `GET /api/data` | Every collection at once: `{ "videos": [...], "tasks": [...], ... }` |
| `PUT /api/data` | Replaces the listed collections with the rows sent |
| `GET /api/:collection` | All rows in a collection, e.g. `/api/videos`, `/api/pipeline` |
| `GET /api/:collection?withMeta=1` | Same rows, plus `_meta.serverTime` (used by the app when loading each collection endpoint directly) |
| `GET /api/:collection/:id` | One row (`404` if missing) |
| `POST /api/:collection` | Adds a row; the body needs an `id` (`409` if it exists) |
| `PUT /api/:collection/:id` | Creates or replaces a row |
| `PATCH /api/:collection/:id` | Changes some fields of a row |
| `DELETE /api/:collection/:id` | Deletes a row (`204`) |
| `POST /api/:collection/bulk` | Batch: `{ "put": [rows], "delete": [ids] }`, which is what the app sends for every change |
| `GET /api/files` | Your uploaded files: `[{ id, url, mime, name, size }]` |
| `PUT /api/files/:id` | Upload (multipart form, field `file`) → `{ id, url, mime, size }` |
| `DELETE /api/files/:id` | Delete a file from Cloudinary (`204`) |

---

## 📦 Libraries used (for your verification)

| Package | Why |
|---|---|
| `react`, `react-dom`, `react-router-dom` | UI and routing |
| `vite`, `@vitejs/plugin-react`, `typescript` | Dev server and build |
| `tailwindcss`, `postcss`, `autoprefixer`, `tailwindcss-animate`, `@tailwindcss/typography` | Styling, enter/exit animations, script typography |
| `framer-motion` | Page transitions, layout and micro-animations |
| `zustand` | UI state (theme, drawers, palette) |
| `@radix-ui/react-dialog`, `@radix-ui/react-dropdown-menu` | Accessible modals, drawers, menus |
| `cmdk` | Command palette |
| `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` | Drag and drop (pipeline, planner) |
| `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-placeholder`, `@tiptap/extension-highlight`, `@tiptap/extension-underline` | Script editor |
| `wavesurfer.js` | Audio waveforms |
| `react-dropzone` | Picking files to upload |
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
| **server:** `express`, `cors`, `dotenv`, `mongodb`, `multer`, `cloudinary` | API, MongoDB storage, file uploads to Cloudinary |

External services: your MongoDB database and Cloudinary account (server), plus, only when you use them, OpenStreetMap / CARTO map tiles and Nominatim place search (Trips) and `img.youtube.com` thumbnails for saved YouTube links.

---

## 🗂️ Project structure

```
├─ index.html, vite.config.ts, tailwind.config.js, tsconfig.json, render.yaml
├─ src/
│  ├─ main.tsx, App.tsx, index.css
│  ├─ lib/            db (tables and the sync with MongoDB), localCopy (the copy on the device),
│  │                  studio (opening, when to sync, live updates), live (live queries), api, config, auth,
│  │                  legacy (one-time move of data from the oldest versions),
│  │                  types, constants, actions, hooks, templates, seed (demo data), backup
│  ├─ store/ui.ts     Zustand UI store
│  ├─ components/
│  │  ├─ ui/          buttons, cards, inputs, modal/drawer/menu, animated pieces
│  │  ├─ layout/      app shell, sidebar, topbar, command palette, quick add, onboarding
│  │  ├─ content/     video card, video page drawer and its sections
│  │  ├─ scripts/     TipTap editor, teleprompter
│  │  ├─ audio/ media/ trips/
│  └─ pages/          Dashboard (My videos), Login, Pipeline, Planner, Tasks, Scripts, Ideas,
│                     AudioLibrary, MediaVault, Trips, Settings
└─ server/            index.js + lib/ (auth, data, files: multer → Cloudinary, store: MongoDB)
```

---

## 💾 Your data

- **How syncing works (like Swad by Sagarika):** every change is saved on the device first, then sent to MongoDB straight away. Each sync sends the device's waiting changes, then fetches the latest data. MongoDB is the source of truth: its data replaces the device's, except changes that haven't reached it yet. Those stay and go out next, so if two devices edit the same item, the last one to reach the server wins.
- **When it syncs:** on opening the app, after every change, once a minute, when the app comes back on screen or back online, the moment another device saves something (live updates), and when you tap the sync button (which fetches everything again).
- **The copy on the device** (IndexedDB) lets the studio open instantly and keep working offline or while the server wakes up. Signing out deletes it; the next sign-in on that device loads from the server again.
- If a change can't reach the server, the button shows **Not saved**. The change stays on the device, even if the app is closed, and goes out once the server is reachable (or tap **Retry**). Files still uploading are only in memory, so the app warns you before you close the tab during an upload.
- Data saved on a device by older versions of the studio moves to your account automatically the first time you sign in there.
- **Settings → Export backup** downloads a copy of everything (optionally with the files). **Restore from file** puts a backup back.

## 🌍 Going live

- **Studio on GitHub Pages (set up):** live at **https://asrumochan.github.io/forks_and_flames/**. Every push to `main` runs [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml), which installs, type-checks, builds with `--base=/<repo>/` and publishes `dist/` (with `index.html` copied to `404.html` so deep links such as `/forks_and_flames/tasks` still load). Follow each deploy in the repo's **Actions** tab. In a fork or renamed repo, set **Settings → Pages → Source** to **GitHub Actions** once.
  - The live studio talks to `https://cook-api-atci.onrender.com`. To use another server, set the `VITE_API_URL` environment variable for the build.
- **Server on Render:** create a **Blueprint** from this repo. `render.yaml` sets up the `cook-api` service, generates `API_KEY` and `AUTH_SECRET`, uses the `forks_and_flames` database and allows requests from the GitHub Pages studio (`CORS_ORIGIN`). In the service's **Environment** tab, fill in `MONGODB_URI`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET`. In MongoDB Atlas → **Network Access**, make sure the server is allowed to connect (for example `0.0.0.0/0`).
  - The free plan sleeps after 15 minutes without requests. The studio still opens straight away from the device's copy; the sync just finishes once the server has woken up (up to a minute).
- **Studio elsewhere:** `npm run build` → host `dist/` on Netlify, Vercel or Cloudflare Pages with an SPA rewrite (all routes → `/index.html`), and add that site's address to the server's `CORS_ORIGIN` (comma-separated).

## 🧯 Troubleshooting

- **The studio keeps loading or says it can't reach the server:** this only happens the first time on a device (there's no copy yet). The Render server is probably waking up; wait a minute and tap **Try again**. Locally, check that `npm run dev:all` shows the server running.
- **"Couldn't save your changes":** the server was unreachable. Your changes are kept on the device and go out automatically once it's back (or tap **Retry**).
- **"File uploads aren't set up on the server yet":** add the three `CLOUDINARY_*` variables to `server/.env` or Render's **Environment** tab and restart the server.
- **Server exits with "Could not connect to MongoDB":** check `MONGODB_URI`, that Atlas **Network Access** allows the server's IP address, and that the database user can read and write the `forks_and_flames` database.
- **Map tiles or place search not loading:** your network may block OpenStreetMap/CARTO. Pins still save, and the map comes back on another network.
- **Audio link won't preview:** streaming-site links (Instagram, Spotify) can't be played inside the browser. Upload the file to get a waveform.
