# TheNearByShop Vendor Portal

The business portal for vendors on TheNearByShop, for both **product vendors** (grocery, dairy, bakery, pharmacy, retail) and **service providers** (salons, electricians, plumbers, cleaning, repairs). It is a React + TypeScript single-page app that talks to the existing Django REST backends.

> The previous React Native app now lives in [`legacy-react-native/`](legacy-react-native/), unchanged. Its API layer pointed at endpoints the backend doesn't have, so this portal does not reuse it.

## Backend

All endpoints are served by **api-services**. A few features (full order detail with delivery charges, master-catalogue
import with price/stock, shop QR codes, delivery state on the scoped order endpoints, starter products and status
lookup for self-registration) need the
`claude/vendor-portal-api` branch of api-services; the portal degrades gracefully without it. See
[API_MAPPING.md → Required api-services version](API_MAPPING.md#required-api-services-version). Printing orders need the
`claude/printing-orders` branch. Live chat needs the api-services `websocket` (Daphne) service reachable at `/ws/`.

## Documentation

| Document | Contents |
|---|---|
| [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) | Repository analysis, architecture, offline POS design, phase status |
| [`API_MAPPING.md`](API_MAPPING.md) | Every feature mapped to the real Django endpoint, plus **backend gaps (G-1…G-14)** and **security findings (S-1…S-4)** |

## Features

| Area | What works | Limited by the backend (see API_MAPPING) |
|---|---|---|
| Auth | Mobile OTP login, JWT with single-flight refresh, session expiry, protected routes, capability-based navigation | Server-side token revocation (G-1) |
| Onboarding | Self-registration: phone OTP, business, categories, location, hours and staff (services), GSTIN, documents, optional payout account. Product sellers then **pick at least 5 starter products** with their own price and stock. Selling starts once an admin approves. **Application status** page (`/onboarding/status`): phone + OTP, team notes, change starter products until review | — |
| Dashboard | Product and service dashboards with live KPIs, a 14-day revenue trend, categories, quick actions, upcoming appointments | Custom date ranges, best sellers, payment mix (G-4) |
| Orders | List, search, status tabs, detail with items, address and **delivery charges**, timeline, permitted actions with confirmation, new-order polling, **printable A4 invoice** (`/orders/:id/invoice`) | Returns (G-5) |
| Delivery | Delivery board with live rider-search state, assigned rider name/phone/vehicle, rider position and ETA with a map on the order page, **search again / stop searching**, needs-attention list | — |
| Products | CRUD with server-generated SKU, barcode registration, bulk activate/deactivate/delete, **add from master catalogue** with your own selling price and opening stock (`/products/catalog`) | Variants, tax, batch/expiry (G-7) |
| Inventory | Stock summary, stock levels, typed adjustments showing the server's before/after values, low-stock reorder list, a local adjustment log | Server stock ledger and row locking (G-8) |
| Scanner | Camera (ZXing) with continuous scanning, USB/Bluetooth wedge scanners, manual entry, unknown barcode → create product | — |
| POS | Product grid, scan-to-add, quantity controls, walk-in or named customer, cash/UPI/card, ₹/% discount, GST added on top, printable receipt, sales history, cancel/refund a sale | — |
| Offline POS | IndexedDB catalogue, offline cash sales, provisional receipts, idempotency keys, safe sync, conflict and unknown-outcome reconciliation | Server-side idempotency (G-9) |
| Services | Shop services from the catalogue with the shop's own name, description and photos, bookings with lifecycle actions, rescheduling, balance collection, staff list, weekly availability, server-computed slots | — |
| Customers | Directory built from your own orders | Customer API (G-12) |
| Chat | Inbox with unread counts, order-linked threads, **real-time over WebSocket** (typing, read receipts) with polling fallback, image/PDF attachments, failed-message retry, close conversation | Vendors can't start a thread (customers do) |
| Finance | Wallet balances, transactions, bank accounts (masked, with verification status), withdrawal flow with review and reference ID | Idempotency and balance reservation (G-11) |
| Profile | Storefront, logo/banner, opening hours, accepting-orders toggle, GSTIN/PAN/registration, KYC status, **shop QR codes** (per counter/table) with A4 poster, 4-card and sticker print layouts | Address and map editing (S-3), holidays and coverage (G-2) |
| Printing orders | For print shops: queue by stage with **home delivery / self pickup** shown on every order, accept/reject, quotations, secure document preview/download, per-file print jobs and reprints, **pickup OTP and QR verification** (per order or at the counter, camera or handheld scanner), cash handover, **delivery partner request and live rider status**, prices & settings | Automatic printing to a printer, Office-file previews |
| Reports | Sales, stock, bookings and payouts, with CSV export | Date-range reports (G-4) |
| Notifications | Server notification centre, push, per-type push settings and English/Hindi notifications per person | — |

Each limitation shows up in the UI as a labelled notice (`BackendGap`). The portal never shows placeholder numbers, live locations or success messages it can't back up.

## Getting started

```bash
cp .env.example .env          # set VITE_API_BASE_URL
npm install
npm run dev                   # http://localhost:5173
```

To work without a backend, set `VITE_USE_MOCK_API=true` in `.env`. Then sign in with any valid mobile number and OTP **1234**. To see the service-provider portal, run `localStorage.setItem('tnbs.mock.type','service')` in the browser console and reload.

### Environment variables

| Variable | Description |
|---|---|
| `VITE_API_BASE_URL` | Main API origin (`api-services`), e.g. `https://api.thenearbyshop.com` (**required**) |
| `VITE_VENDOR_API_BASE_URL` | Optional. POS is served by api-services; set only to send POS calls to a separate deployment |
| `VITE_WS_BASE_URL` | Optional WebSocket origin for live chat. Defaults to `VITE_API_BASE_URL` with `ws(s)://` |
| `VITE_USE_MOCK_API` | `true` turns on the in-browser mock (development only) |
| `VITE_GOOGLE_MAPS_API_KEY` | Not used (the rider map uses OpenStreetMap) |
| `VITE_OFFLINE_PAYMENT_METHODS` | Payment methods allowed offline (default `cash`) |
| `VITE_POS_STALE_CATALOGUE_MINUTES` | Age after which the offline catalogue is flagged stale (default 60) |
| `VITE_POS_SERVER_IDEMPOTENCY` | Default `true`: api-services dedupes POS checkouts by `Idempotency-Key`, so sales whose outcome is unknown are retried automatically. Set `false` only against an older API |
| `VITE_POLL_INTERVAL_MS` | Polling interval for new orders, bookings and deliveries (default 20000) |

The backend must allow your portal origin in CORS (`DJANGO_CORS_EXTRA_ORIGINS`).

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Type-check and production build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | TypeScript only |
| `npm test` | Unit and integration tests (Vitest + React Testing Library, fake IndexedDB) |
| `npm run test:e2e` | Playwright end-to-end tests against the mock API, at desktop and mobile sizes |

In environments with a pre-installed Chromium, point Playwright at it:

```bash
PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e
```

## Offline POS: how it stays safe

* Each offline sale gets a UUID idempotency key and is stored in IndexedDB as `pending`, along with the shop it belongs to. A shared device never syncs one vendor's sales into another vendor's account.
* A sale is marked `syncing` *before* its request is sent, and `synced` only after the server returns the created order.
* A request that may have reached the server without an answer (timeout, connection reset, 5xx) becomes **Needs review** and is not resent automatically, because checkout isn't idempotent server-side yet. The cashier matches it to a server sale or explicitly re-queues it.
* If the server rejects a sale (for example, not enough stock), it becomes a **conflict**. Server stock is never overwritten. The cashier can reduce quantities and retry, or void the sale and settle with the customer.
* Only one sync runs at a time, even across browser tabs (Web Locks). After a sync, the catalogue is refreshed from the server.
* Only the methods in `VITE_OFFLINE_PAYMENT_METHODS` are allowed offline. Online UPI/card sales need the cashier to confirm the payment arrived, because the backend records POS sales as paid without checking with the payment provider.

## Push notifications (FCM)

Vendors can turn on **push notifications for this device** in **Settings → Notifications**. The browser's Firebase
Cloud Messaging token is registered with api-services (`POST /api/v2/notifications/device/register/`, `app_type: web`,
`role: vendor`), which already pushes to every active token of a vendor when a **new order** or **new booking** is
created; clicking the notification opens that order/booking in the portal. The token is re-registered on each app start
(tokens rotate) and deactivated on sign-out. While the portal is open, a push shows a toast and refreshes the lists.

Setup (once): in the Firebase project api-services already uses (`FIREBASE_SERVICE_ACCOUNT`), add a **Web app** and a
**Web Push certificate** (Cloud Messaging → Web configuration). In Jenkins, add a **Secret file** credential with the
id **`vendor-portal-firebase-web`** holding these lines (public values, not secrets; they're kept in Jenkins so no commit
is needed to set or change them):

```
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_VAPID_KEY=...
```

The Jenkinsfile's "Push notification config" stage reads it and the compose files pass the values into the build
(values in Jenkins' global environment still work when the credential is absent). A build without all five still
deploys, but Jenkins marks it **UNSTABLE** and names what is missing; the portal then shows push as "Not set up" in
Settings. Every build's `/version.json` has `"push": true|false`, so you can check what's live. On the API, `VENDOR_PORTAL_URL` (default
`https://vendor.thenearbyshop.com`) is where the notification links point. Code: `src/services/push/`,
`public/firebase-messaging-sw.js`.

### Help & FAQ page

`/help` (menu: Business → Help & FAQ) answers common vendor questions, searchable, showing only the topics for the
shop's business type. Answers live in `src/features/help/content.ts`; edit that file to add or change one (link a
single answer as `/help#<question-id>`). The "Still need help?" card shows the vendor support contact from Jenkins'
global environment: `VITE_SUPPORT_PHONE`, `VITE_SUPPORT_WHATSAPP`, `VITE_SUPPORT_EMAIL`, `VITE_SUPPORT_HOURS`
(each optional and hidden when unset; the compose files pass them into the build).

### Print shop printers (TNBS Print Agent)

**Printing orders → Prices & settings → Printers** adds shop printers that the TNBS Print Agent (a Windows
program, `tools/print-agent` in api-services) drives. **Pair agent** shows a one-time code (15 minutes) and
the on-PC steps: download `TNBSPrintAgent.exe`, double-click it, choose the printer, type the code, *Pair and
start*. The download button links to the newest build the API publishes (`GET /api/v1/print-shop/agent/latest/`; staff
upload builds in Django admin → *Print agent releases*, see api-services `tools/print-agent/README.md`). Setting
`VITE_PRINT_AGENT_URL` (Jenkins global environment, passed into the build by the compose files) overrides that link.
With neither, the portal tells vendors to ask the TheNearByShop team.

## Printer setup and auto-print

**Settings → Printer** (`/settings/printer`) sets up the printer for *this device* — each counter keeps its own setup in
the browser, nothing is stored on the server.

| Connection | Prints without a dialog | Works in |
|---|---|---|
| Any printer (print dialog) | Only if Chrome/Edge is started with `--kiosk-printing` (prints to the default printer) | Every browser |
| USB thermal printer (ESC/POS) | Yes | Chrome/Edge on a computer; Chrome on Android with USB-OTG |
| Serial / Bluetooth thermal printer (ESC/POS) | Yes | Chrome/Edge on a computer (Bluetooth printers paired as a COM port) |

Pick the printer once with **Connect printer** (a browser permission prompt); the browser remembers it. Paper: 58 mm
(32 columns), 80 mm (48 columns) or A4 (dialog only); 1–3 copies; optional paper cut.

**Automatic printing** (off by default) can print: an order slip when a **new online order** arrives, an order slip when
you **accept** an order, the **receipt** when a POS sale completes, and a slip for each **new booking**. It runs while
the portal is open on the device — also in a background tab (browsers then check about once a minute). Each job prints
once per device even with several tabs open, and every print (manual or automatic) is in the **print log** with
**Reprint**. Order slips leave out the customer's phone once it is masked (see contact privacy). Code:
`src/services/autoprint/` (layout, ESC/POS encoder, HTML renderer, transports, dedupe) and
`src/features/printer/PrinterSettingsPage.tsx`.

## Deployment

Production and staging are served at **vendor.thenearbyshop.com** (replacing tnbs-vendor-service), deployed by
Jenkins with [`deploy/jenkins/Jenkinsfile.vendor-portal`](deploy/jenkins/Jenkinsfile.vendor-portal).

| Piece | What it does |
|---|---|
| [`Dockerfile`](Dockerfile) | Static build served by nginx on 8080, with `/healthz` and `/version.json` (deployed version and API). No tests inside: deploys never run them |
| [`Dockerfile.test`](Dockerfile.test) | Typecheck + unit tests: `docker build -f Dockerfile.test .` (Jenkins' Test stage, only when RUN_TESTS is ticked) |
| [`deploy/nginx.conf`](deploy/nginx.conf) | SPA fallback, caching, security headers, and 301s from the old tnbs-vendor-service URLs (`/vendors/login/`, `/vendors/dashboard/`, `/onboarding/store-setup/`, …) |
| [`deploy/compose/vendor-portal-stack.yml`](deploy/compose/vendor-portal-stack.yml) | Staging: built against `https://staging-api.thenearbyshop.com`, container `vendor_portal`, alias `vendor-portal` on the shared `webnet` network, no published port |
| [`deploy/compose/vendor-portal-stack.prod.yml`](deploy/compose/vendor-portal-stack.prod.yml) | Production: built against `https://api.thenearbyshop.com`, alias `vendor-portal-prod` |

TLS and the domain belong to api-services' shared edge nginx (`deploy/nginx/api-stage.conf`) on the Jenkins server,
which proxies vendor.thenearbyshop.com to the **production** build, `vendor-portal-prod:8080` (it calls
https://api.thenearbyshop.com). The staging build has no public hostname.

### Jenkins setup (once)

Create a **Multibranch Pipeline** (or Pipeline) job for this repository with script path
`deploy/jenkins/Jenkinsfile.vendor-portal`, on the same Jenkins/Docker host as the api-services jobs. Like
api-services, the branch decides the environment: **`main` deploys to production, `develop` to staging**, and any other
branch is refused. There is no confirmation prompt; merging into `main` is the approval for production. The agent needs
the Docker CLI with Compose v2 and access to the host's Docker daemon (like the other deploy jobs).

**Build with Parameters**: `ACTION` (release/rollback), optional `DEPLOY_VERSION` and `RELEASE_NOTES`, `RUN_TESTS`
(off by default), `RUN_SMOKE_TEST`. A release runs the tests in Docker if `RUN_TESTS` is ticked, then builds and starts
the container, waits for its healthcheck, checks
`/version.json` inside the container (version and API origin). Production runs also check that
https://vendor.thenearbyshop.com serves the same build; if the edge points elsewhere, the build is marked **unstable**,
not failed.

### Versioning and rollback

Releases follow [SemVer](https://semver.org), the same scheme as api-services' `Jenkinsfile.api` and the admin and BDE
portals:

- **Generated by default.** Leave `DEPLOY_VERSION` blank and the build is `MAJOR.MINOR.<Jenkins build number>` from the
  `VERSION` file, e.g. `1.0.27` — for production too, so a release needs no typing. Bump `MAJOR`/`MINOR` in `VERSION`
  (in a normal commit) for bigger releases.
- **Or chosen.** Type `DEPLOY_VERSION` (`v1.4.2`, or `v1.4.2-rc.1` for staging). Production only takes a clean
  `MAJOR.MINOR.PATCH`.
- **One version, one build.** A version already deployed to an environment can't be released there again; pick a new
  one or roll back to it.
- **Where you see it:** the Jenkins build name and description (with `RELEASE_NOTES`), the image
  (`tnbs-vendor-portal:staging-<v>` / `:prod-<v>`, with OCI version and revision labels), `/version.json`
  (`{"version","api","commit","built"}`), and the bottom of the sidebar.
- **Rollback:** the server keeps the five newest versions of each environment. Run the job with `ACTION=rollback` and
  `DEPLOY_VERSION=<version>` (leave it blank to have the build list what is available). It skips building and testing
  and starts the earlier image in seconds. Run it from `main` to roll back production, from `develop` for staging.

### Cut-over from tnbs-vendor-service

1. Run this job from `main` (production). The portal starts next to the old dashboard; nothing public
   changes yet.
2. Deploy api-services' edge change (the vendor.thenearbyshop.com upstream becomes `vendor-portal-prod:8080`) with its
   `Jenkinsfile.edge` job.
3. Open https://vendor.thenearbyshop.com/version.json (or re-run this job) to confirm the new build is live.
4. After a few days, disable tnbs-vendor-service's Jenkins job and stop its container
   (`docker compose -f deploy/compose/vendor-stack.yml down` in its checkout). Until then, rolling back is a one-line edge
   change: set the upstream back to `http://vendor-web:8040`.

The production API already allows this origin (`https://vendor.thenearbyshop.com` is in its CORS list). If you deploy
only staging, nothing serves the domain: the edge answers **502**.

### Local

```bash
docker build --build-arg VITE_API_BASE_URL=https://staging-api.thenearbyshop.com -t tnbs-vendor-portal .
docker run -p 8080:8080 tnbs-vendor-portal
```

Because `VITE_*` values are baked in at build time, build one image per environment.

### Monitoring recommendations

* Send errors from `ErrorBoundary.componentDidCatch` (`src/components/feedback/ErrorBoundary.tsx`) to an error tracker such as Sentry, with source maps (already produced by `vite build`) uploaded privately rather than served.
* Alert on API 5xx rates and on POS sales stuck in **Needs review**. Adding a server-side reconciliation report once G-9 is fixed is recommended.
* Uptime-check `/healthz` and the API's own health endpoint.

## Project structure

```
src/
├── app/            router, store, providers, UI slice
├── components/     ui (design system), layout, tables, charts, forms, feedback
├── features/       auth, onboarding, dashboard, orders, delivery, products, inventory, scanner,
│                   pos, offline-sync, customers, chat, services, bookings, employees, wallet,
│                   bank-accounts, withdrawals, profile, notifications, reports
├── services/       api (axios clients, RTK Query, errors, mock), auth (tokens), offline (Dexie, sync engine),
│                   scanner (camera, wedge, dedupe), printing (receipt)
├── hooks/  types/  utils/  constants/  styles/  test/
e2e/                Playwright specs
deploy/             nginx config
```

## Security notes

* The access token lives in memory only. The refresh token is in `localStorage` so offline POS and page reloads keep working (the backend has no httpOnly-cookie flow). Signing out clears tokens and cached data on the device. Unsynced sales are kept, scoped to their shop.
* Bank account numbers are sent straight to the server and never stored in the browser. Lists show only the server-masked number.
* Frontend permission checks are for UX only. The portal uses the shop-scoped `/vendor/dashboard/api/` endpoints wherever they exist. See **S-1…S-4** in API_MAPPING.md for backend issues that need fixing, including a **critical OTP disclosure** in the onboarding API (fixed on the `claude/vendor-portal-api` branch).
