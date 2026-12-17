<div align="center">

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/banner-light.svg" />
  <img src="docs/assets/banner-dark.svg" alt="Stratus: cloud storage, in layers" width="100%" />
</picture>

<img src="docs/assets/tagline.svg" alt="Upload, preview and share without the clutter. Folders, trash and search that keep up with you. Public links that expire when you say so." />

<p>
  <img alt="Next.js 15" src="https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white" />
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white" />
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white" />
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?logo=tailwindcss&logoColor=white" />
  <img alt="Appwrite" src="https://img.shields.io/badge/Appwrite-TablesDB-fd366e?logo=appwrite&logoColor=white" />
  <img alt="Tested with Vitest and Playwright" src="https://img.shields.io/badge/tests-Vitest_%2B_Playwright-6e9f18?logo=vitest&logoColor=white" />
</p>

</div>

<p align="center">
  <img src="docs/assets/demo.gif" alt="Walkthrough: the demo account's dashboard, opening a folder, searching with Ctrl K, sharing a file by link and switching to light mode" width="100%" />
  <br />
  <sub>The seeded demo account, recorded with <code>npm run record:demo</code>. <a href="docs/assets/demo.webm">Full-resolution video</a>.</sub>
</p>

## Overview

Stratus is cloud storage for your own files: upload them, sort them into
folders, preview them in the browser, and share them with people or with a
link that expires. It runs on Next.js 15 with Appwrite for accounts, data and
storage, and it ships with a **demo mode** that needs no backend at all, so
you can try everything in a minute.

Every change goes through a Server Action that validates input with Zod and
checks ownership. Business rules live in a service layer that talks to the
backend through ports, so Appwrite can be swapped for something else without
touching the UI.

## Features

- **Passwordless sign-in.** Email a 6-digit code, get an httpOnly session
  cookie. Middleware guards every app route.
- **Uploads.** File picker or drag-and-drop anywhere, several at once, each
  with progress, cancel and retry. Type, size and quota are checked before any
  bytes move and again after.
- **Previews.** Images, PDF, video (with seeking), audio and text, in a dialog
  you can page through.
- **Folders.** Nested folders with breadcrumbs. Move files and folders by
  dragging or with **Move to…**.
- **Trash.** Undo from the toast, restore later, and items are purged
  automatically 30 days after they were trashed.
- **Search and sort.** Ctrl K (⌘ K) from anywhere, filters by type and date,
  sort by date, name or size.
- **Sharing.** Share with an email address, or create a public link for an
  hour, a day, a week or a month. Extend or revoke it at any time.
- **Dashboard.** An animated storage meter, space used by type, recent
  uploads and an activity feed.
- **Built for everyone.** Dark and light themes, keyboard navigation, screen
  reader labels, reduced-motion support, and layouts down to 360 px wide.

<details>
<summary><b>Authentication in detail</b></summary>

1. The user enters their email (and name, when signing up).
2. Appwrite emails a 6-digit code (`account.createEmailToken`).
3. The server exchanges the code for a session (`account.createSession`) with
   the API key and stores the session secret in an **httpOnly, SameSite=Lax**
   cookie (`Secure` in production). The browser never sees the session secret
   or the API key.
4. `middleware.ts` sends requests without a session cookie to `/sign-in`
   (keeping `?next=`); the protected layout and every Server Action validate
   the session on the server.

Profiles are created only after the code is verified, so abandoned sign-ups
never lock an address. Code requests and verifications are rate-limited per
IP, per email and per token. Redirect targets are restricted to same-origin
paths.

</details>

<details>
<summary><b>Files and uploads in detail</b></summary>

- **Checks before any bytes move:** extension allow-list, size limit
  (`MAX_UPLOAD_BYTES`), sanitized names and the per-user quota
  (`STORAGE_QUOTA_BYTES`, trash included). After the upload the server checks
  size, ownership and quota again and discards anything that doesn't match.
- **Where bytes go:** with Appwrite, the browser uploads straight to the
  bucket with a 15-minute JWT for that user, so large files skip the
  serverless function. In demo mode they go to `PUT /api/upload`.
- **Actions:** open, download, rename, move, details and trash from a card's
  menu, by right-clicking, or from the keyboard (arrow keys move between
  cards, Enter opens, F2 renames, Delete moves to trash). Changes show at once
  and roll back if the server refuses.
- **Serving files:** `GET /api/files/:id/content` checks access, honours
  `Range` (so video seeks), sets the Content-Type from the extension, and adds
  `nosniff` and a sandboxing CSP so a stored file can never run script on the
  app's origin.

</details>

<details>
<summary><b>Folders, trash and search in detail</b></summary>

- **Folders** nest up to 20 deep, with unique names per folder. Uploads land
  in the folder you're viewing. **Move to…** won't let a folder move into
  itself.
- **Trash:** trashing a folder takes everything inside with it, stamped with
  one time, so restoring it brings back exactly that set. Items whose folder
  is gone restore to My files; a restored folder whose name was reused becomes
  "Name (2)". Trash counts toward storage until it's emptied.
- **Auto-purge:** Vercel Cron calls `GET /api/cron/purge` daily
  ([vercel.json](vercel.json)) with `CRON_SECRET` as a Bearer token; without
  it the route answers 401. It deletes trash older than 30 days and activity
  older than 90. The Trash page also purges the viewer's expired items on
  load.
- **Search:** debounced name search for files and folders in the command menu,
  or the **Search** page with type and date filters. The sort order lives in
  the URL (`?sort=`).

</details>

<details>
<summary><b>Sharing in detail</b></summary>

- **People:** the recipient sees the file under **Shared** once they sign in
  with that address, even if they sign up later. They can open and download
  it, nothing else. Either side can remove access, and a file in the owner's
  trash is hidden from everyone it was shared with.
- **Public links:** anyone with the link can view and download the file at
  `/s/<token>` without signing in. Extending a link keeps its URL; revoking
  stops it at once. A file has at most one link.
- **How links stay safe:** the token is the share id plus an HMAC-SHA256
  signature under `STRATUS_SIGNING_SECRET`, checked in constant time (and in
  canonical encoding only) before any lookup, so ids can't be guessed into
  working links and no secret is stored. Expiry is enforced on every request
  (410 once past). Link pages and bytes are sent with `no-store`,
  `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`, and requests are
  rate-limited per IP.

</details>

<details>
<summary><b>Dashboard in detail</b></summary>

- **Storage meter:** space used against your quota. It sweeps in and counts
  up on load, turns amber at 80% ("Running low") and red at 95% ("Almost
  full"), always with a label, never color alone.
- **What's using space:** a segmented bar and a row per type (documents,
  images, other, media, trash) with counts, sizes and shares; each row opens
  that type's page. Anything under 1% reads "<1%", never "0%".
- **Activity feed:** your uploads, renames, moves, trash, shares and links,
  plus files people shared with you, each linking to where the item lives
  now. History is written after a change succeeds (a failed write is logged
  and never fails the change) and is readable only by you.

</details>

## Tech stack

| Layer        | Choice                                                                            |
| ------------ | --------------------------------------------------------------------------------- |
| Framework    | Next.js 15 (App Router, Server Components, Server Actions), React 19              |
| Language     | TypeScript, strict, with `noUncheckedIndexedAccess`                               |
| UI           | Tailwind CSS 4, shadcn/ui on Radix, Framer Motion, cmdk, Sonner, Lucide           |
| Forms & data | React Hook Form, Zod 4, TanStack Query                                            |
| Backend      | Appwrite: accounts (email OTP), TablesDB, Storage (`node-appwrite` on the server) |
| Config       | `@t3-oss/env-nextjs`: environment validated with Zod at startup                   |
| Quality      | ESLint, Prettier, Vitest, Playwright, GitHub Actions                              |
| Hosting      | Vercel, with Vercel Cron for daily cleanup                                        |

## Architecture

```mermaid
flowchart TB
  subgraph Browser
    UI["React Client Components<br/>forms, dialogs, optimistic UI"]
  end
  subgraph Next["Next.js on Vercel"]
    MW["middleware.ts<br/>session gate"]
    RSC["Server Components<br/>pages and layouts"]
    SA["Server Actions<br/>Zod validation, rate limits"]
    RH["Route handlers<br/>file bytes, public links, cron"]
    SVC["Services<br/>ownership, quota, trash, sharing, activity"]
    PORT["Ports<br/>AuthPort, FileRepository, BlobStore, …"]
    AW["Appwrite adapter"]
    DEMO["Demo adapter<br/>in-memory, seeded"]
  end
  APPWRITE[("Appwrite<br/>Auth · TablesDB · Storage")]

  UI -- "navigate" --> MW --> RSC
  UI -- "mutations" --> SA
  UI -- "GET bytes" --> RH
  UI -. "direct upload with a short-lived JWT" .-> APPWRITE
  RSC --> SVC
  SA --> SVC
  RH --> SVC
  SVC --> PORT
  PORT --> AW --> APPWRITE
  PORT --> DEMO
```

- **UI → Server Actions / route handlers → services → adapter.** Components
  never import the backend; Server Actions are the only way to change data.
- **Ports and adapters.** `src/server/adapters/types.ts` defines the backend
  as interfaces. `STRATUS_DEMO_MODE` picks the in-memory adapter; otherwise
  the Appwrite one. Another backend means writing one adapter.
- **Typed results.** Expected failures travel as `Result<T>` values
  (`src/lib/result.ts`) and surface as toasts; they are never thrown across
  the network boundary.
- **Server-only secrets.** Server modules import `server-only`, and nothing
  Appwrite-related is prefixed `NEXT_PUBLIC_`, so the API key can't reach a
  client bundle.

<details>
<summary><b>Auth flow (email one-time code)</b></summary>

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant B as Browser
  participant A as Server Action
  participant S as Auth service
  participant W as Appwrite
  U->>B: Enter email
  B->>A: requestCode(email)
  A->>A: Zod + rate limit (IP, email)
  A->>S: requestCode
  S->>W: account.createEmailToken
  W-->>U: Email with 6-digit code
  A-->>B: tokenId
  U->>B: Enter code
  B->>A: verifyCode(tokenId, code)
  A->>A: rate limit (IP, token)
  A->>S: verify
  S->>W: account.createSession
  W-->>S: session secret
  S->>W: create profile row (first sign-in only)
  A->>B: Set-Cookie httpOnly, SameSite=Lax, Secure
  B->>B: redirect to ?next= (same-origin only)
```

</details>

<details>
<summary><b>Upload sequence</b></summary>

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant A as Server Action
  participant F as File service
  participant W as Appwrite Storage
  B->>B: Check type and size locally
  B->>A: createUpload(name, size, folderId)
  A->>F: sanitize name, allow-list, size limit, quota
  F-->>B: upload target + signed 30-minute intent
  alt Appwrite
    B->>W: upload bytes with a 15-minute JWT (progress events)
  else Demo mode
    B->>A: PUT /api/upload
  end
  B->>A: completeUpload(intent)
  A->>F: verify intent signature
  F->>W: object exists, owned by user, size matches?
  F->>F: re-check quota
  alt all checks pass
    F->>F: create files row, record activity
    F-->>B: file (grid updates)
  else any check fails
    F->>W: delete object
    F-->>B: typed error (toast)
  end
```

</details>

## Data model

```mermaid
erDiagram
  users ||--o{ files : owns
  users ||--o{ folders : owns
  users ||--o{ shares : creates
  users ||--o{ activity : records
  folders |o--o{ folders : contains
  folders |o--o{ files : contains
  files ||--o{ shares : "shared via"

  users {
    string accountId UK
    string email UK
    string fullName
    string avatarUrl
  }
  files {
    string ownerId FK
    string ownerName
    string name
    string extension
    enum category "document | image | media | other"
    bigint size
    string storageId
    string folderId FK "null at root"
    datetime trashedAt "null unless trashed"
  }
  folders {
    string ownerId FK
    string name
    string parentId FK "null at root"
    datetime trashedAt
  }
  shares {
    string fileId FK
    string ownerId FK
    enum kind "user | link"
    string recipientEmail "user shares"
    datetime expiresAt "links: 1 hour to 30 days"
  }
  activity {
    string ownerId FK
    enum action
    enum subjectType "file | folder | trash"
    string subjectId
    string subjectName
    bigint count
    string detail
  }
```

Every table has row security on and no table-level permissions. The server
queries with the API key, scoped by owner in the service layer, and each row
also carries owner-only permissions, so data stays private even if a client
ever talked to Appwrite directly.
[docs/SCHEMA.md](docs/SCHEMA.md) documents each table, index and permission,
and `npm run setup:appwrite` creates them.

## Screenshots

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: light)" srcset="docs/assets/screenshots/dashboard-light.png" />
        <img src="docs/assets/screenshots/dashboard-dark.png" alt="Dashboard with the storage meter at 61% and space used by type" />
      </picture>
      <p align="center"><sub>Dashboard</sub></p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: light)" srcset="docs/assets/screenshots/files-light.png" />
        <img src="docs/assets/screenshots/files-dark.png" alt="My files with folders and file cards" />
      </picture>
      <p align="center"><sub>My files</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: light)" srcset="docs/assets/screenshots/preview-light.png" />
        <img src="docs/assets/screenshots/preview-dark.png" alt="Image preview dialog with Details and Download" />
      </picture>
      <p align="center"><sub>Preview</sub></p>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: light)" srcset="docs/assets/screenshots/shared-light.png" />
        <img src="docs/assets/screenshots/shared-dark.png" alt="Shared with you, showing two files from a teammate" />
      </picture>
      <p align="center"><sub>Shared</sub></p>
    </td>
  </tr>
</table>

<details>
<summary><b>On a phone</b></summary>
<p align="center">
  <img src="docs/assets/screenshots/mobile-dark.png" alt="My files on a phone, with the bottom tab bar" width="320" />
</p>
</details>

The screenshots switch with your GitHub theme. The demo recording uses a
400 KB quota so the meter has something to show.

## Quickstart

You need Node.js 22 or later.

```bash
npm install
cp .env.example .env.local   # STRATUS_DEMO_MODE=true runs without Appwrite
npm run dev
```

Open http://localhost:3000 and choose **Explore the demo account**, or sign
up with any address: in demo mode the one-time code is shown on screen.

### Demo mode

With `STRATUS_DEMO_MODE=true` data lives in memory (per server instance, reset
on restart), no email is sent, and the demo account comes with real sample
files (a PDF, PNG, SVG, WAV, Markdown, CSV and ZIP, all generated in code), a
teammate who has shared two files with you, and a public link. Sessions are
HMAC-signed tokens, so they survive restarts.

To see the storage meter's warning colors, start with a small quota, for
example `STORAGE_QUOTA_BYTES=300000`.

### With Appwrite

1. Create a project on [Appwrite Cloud](https://cloud.appwrite.io) (or your
   own instance) and an API key with the scopes listed in
   [docs/SCHEMA.md](docs/SCHEMA.md).
2. Fill in the `APPWRITE_*` values in `.env.local`, set
   `STRATUS_DEMO_MODE=false`, and generate `STRATUS_SIGNING_SECRET` with
   `openssl rand -base64 48`.
3. Create the database, tables, indexes and bucket. The script is idempotent:
   it only adds what's missing.

   ```bash
   npm run setup:appwrite -- --dry-run   # show what would change
   npm run setup:appwrite
   ```

4. Add your app's domain as a Web platform in the Appwrite console so the
   browser can upload straight to the bucket.

### Scripts

| Script                   | What it does                                                         |
| ------------------------ | -------------------------------------------------------------------- |
| `npm run dev`            | Dev server (Turbopack)                                               |
| `npm run build`          | Production build                                                     |
| `npm run check`          | Typecheck, lint, format check and unit tests                         |
| `npm test`               | Vitest unit tests (`npm run test:coverage` for coverage)             |
| `npm run test:e2e`       | Playwright: builds and runs the full flow on desktop and phone sizes |
| `npm run setup:appwrite` | Create or update the Appwrite schema (`-- --dry-run` to preview)     |
| `npm run record:demo`    | Re-record the README GIF, video and screenshots (after a build)      |

### Tests and CI

- **Unit tests** (Vitest, 195 tests) cover services against the demo adapter,
  validation, signing, rate limiting, HTTP ranges, the schema definition and
  display helpers.
- **End-to-end** (Playwright, desktop and phone): sign up with a one-time
  code → upload → rename → share with a person and by link → open the link
  signed out → trash (the link stops working) → restore (it works again) →
  the activity feed shows each step. Run `npx playwright install chromium`
  once first. To run it against a deployed demo-mode site instead of a local
  build, set `E2E_BASE_URL`, e.g. `E2E_BASE_URL=https://your-app.vercel.app`.
- **GitHub Actions** ([ci.yml](.github/workflows/ci.yml)) runs typecheck,
  lint, format check and unit tests with coverage, the production build, and
  the Playwright suite on every push and pull request. No secrets are needed:
  CI runs in demo mode.

## Deploy to Vercel

1. Push the repository to GitHub, then **Add New → Project** on
   [vercel.com](https://vercel.com/new) and import it. The defaults (Next.js,
   `npm run build`) are right.
2. Add these environment variables (Production and Preview):

   | Variable                                                       | Value                                                  |
   | -------------------------------------------------------------- | ------------------------------------------------------ |
   | `NEXT_PUBLIC_APP_URL`                                          | Your deployment URL, e.g. `https://stratus.vercel.app` |
   | `STRATUS_SIGNING_SECRET`                                       | `openssl rand -base64 48`                              |
   | `CRON_SECRET`                                                  | Another random value; Vercel Cron sends it             |
   | `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY` | From your Appwrite project                             |
   | `STRATUS_DEMO_MODE`                                            | `false` (or `true` for a backend-free showcase)        |

3. Deploy. [vercel.json](vercel.json) registers the daily purge at 03:00 UTC.
   Deploying from your machine with `npx vercel deploy --prod` also works;
   [.vercelignore](.vercelignore) keeps env files, build output and the README
   media out of the upload.
4. In Appwrite, add the Vercel domain as a Web platform.

A demo-mode deployment works too, but keeps data in each serverless
instance's memory, so uploads can vanish between requests. Use it to show the
seeded account, not to store files.

## Project structure

```
.github/workflows/ci.yml   Lint, typecheck, unit tests, build, Playwright
docs/
  SCHEMA.md                Tables, indexes, permissions, bucket, upload flow
  assets/                  README banner, tagline, demo GIF/video, screenshots
scripts/
  setup_appwrite.ts        Idempotent Appwrite setup (database, tables, bucket)
  appwrite-schema.ts       The schema as data, shared with the tests
  record_demo.ts           Records the README demo with Playwright
src/
  app/
    (auth)/                Sign in and sign up (email + one-time code)
    (app)/                 Signed-in app: dashboard, files, folders, type
                           views, search, shared, trash
    s/[token]/             Public link page (no sign-in)
    api/                   File bytes, link bytes, uploads (demo), cron
  components/
    auth/ dashboard/ files/ layout/ states/ brand/
    ui/                    shadcn/ui primitives (Radix)
  lib/                     Env, file types and palette, Result, signing,
                           routes, Zod schemas
  server/
    actions/               Server Actions (the only mutation entry points)
    services/              Business rules, backend-agnostic
    adapters/              Ports + Appwrite and demo implementations
    session.ts             Session cookie, getCurrentUser / requireUser
    rate-limit.ts          Fixed-window limiter
  middleware.ts            Sends signed-out visitors to /sign-in
tests/
  unit/                    Vitest
  e2e/                     Playwright
```

## Design system

- **Theme:** dark-first ("night above the cloud layer") with a cool light
  mode, toggled from the header or the command menu.
- **Type:** Familjen Grotesk for display, Inter for interface text, on an 8-pt
  spacing grid.
- **Glass:** translucent cards and bars that blur what scrolls beneath them.
- **File-type palette:** documents periwinkle, images coral, media amber,
  other teal, folders slate-sky, defined once as `--ft-*` CSS variables. Chart
  colors (`--viz-*`) are steps of the same hues, checked for color-blind
  separation and contrast in both themes, in a fixed order that never puts
  coral beside amber.
- **Motion:** one orchestrated moment on the dashboard (the meter sweeps and
  counts up), page transitions, cards that reflow together, and spring
  indicators in the navigation. All of it respects `prefers-reduced-motion`.

## Security notes

- **Secrets stay on the server.** The Appwrite API key and signing secret are
  server-only env vars, validated at startup; `.env*` files other than
  `.env.example` are git-ignored.
- **Every mutation** is a Server Action that validates input with Zod, reads
  the session from an httpOnly cookie and checks ownership in the service
  layer. There are no client-side writes to the database.
- **Uploads:** extension allow-list, size limit, sanitized names (path
  components, control characters and `<>:"|?*` stripped; a rename can't change
  the extension), quota checks before and after, signed upload intents, and a
  short-lived JWT scoped to the user for direct uploads.
- **Serving files:** Content-Type comes from the extension allow-list, never
  the upload, with `nosniff` and a sandboxing CSP (PDF excepted, which Chrome
  won't render sandboxed), so an uploaded SVG can't run script on the app's
  origin.
- **Links:** HMAC-signed, canonical, constant-time checked, expiring, and
  revocable; `no-store`, `no-referrer` and `noindex` on every link response.
- **Rate limits** on sign-in codes, verification, uploads, file changes,
  search, sharing and public links. The limiter's store is in memory per instance; for several instances,
  back it with a shared store (the interface is one class).
- **Cron** requires `CRON_SECRET` as a Bearer token, compared in constant
  time.

## Roadmap

- Shared rate-limit store (Redis or Upstash) for multi-instance deployments
- Scheduled cleanup of abandoned uploads (bucket objects with no `files` row)
- Folder sharing and edit permissions for recipients
- Resumable chunked uploads for very large files
- Thumbnails generated on upload instead of in the browser
- File versions and restore points

## Credits

Inspired by the [JavaScript Mastery](https://www.youtube.com/@javascriptmastery)
storage management course. Stratus is an original, extended implementation:
the architecture, demo mode, folders, trash, sharing, activity, tests and
design were written for this project.
