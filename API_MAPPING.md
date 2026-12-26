# API Mapping — TheNearByShop Vendor Portal

This document maps every portal feature to the **actual** Django REST endpoints
found by inspecting the backend source, and lists every gap where the backend
does not (yet) support a feature. Nothing in the portal calls an endpoint that
is not listed here.

## Required api-services version

Re-inspected against `api-services` `a33a7cc` (Oct 2026), which added its own POS endpoints, a rebuilt chat app
(REST + Django Channels), and vendor-facing rider-search state. The portal additionally uses endpoints from the
**`claude/vendor-portal-api`** branch of api-services (commits `3f3586e`, `2d57972`, `537ea54`; 32 new tests):

| Change | Endpoint |
|---|---|
| Order detail returns items, address, totals **incl. delivery charge (`shipping_amount`)**, source, payments, `invoice_url`, `platform_order_id`, `delivery` | `GET /vendor/dashboard/api/orders/<id>/` |
| Order list returns `source` and `delivery` | `GET /vendor/dashboard/api/orders/` |
| Master import with per-item selling price and opening stock | `POST /vendor/dashboard/api/products/bulk-add/` `{items: [{master_product_id, price?, stock?}]}` |
| Shop QR stickers (list / mint) | `GET|POST /vendor/dashboard/api/store/qr/` |
| Self-registration: starter products, optional bank details, `selection_token` on submit | `POST /api/vendor-onboarding/applications/` |
| Public catalogue for starter products | `GET /api/vendor-onboarding/master-products/` |
| Application status by phone + OTP | `POST /api/vendor-onboarding/applications/status/` |
| Replace starter products before review | `PUT /api/vendor-onboarding/applications/<id>/products/` |
| Approval blocked until a product seller has 5 starter products; activation lists them on the shop | admin approve / activate |
| send-otp no longer returns the code outside `DEBUG` (S-1, first half) | `POST /api/vendor-onboarding/send-otp/` |

Until that branch is deployed the portal degrades gracefully: invoices fall back to the old detail endpoint and show
the delivery charge as "included in total", catalogue imports warn that the server ignored the price/stock, the QR
page explains that the endpoint is missing, and registration finishes without the starter-product step (with a notice).

## Sources inspected

| Repository | What it is | Commit inspected |
|---|---|---|
| `vams-mechatronica/api-services` (`src/`) | Main Django 4.2 + DRF monolith. Owns the DB schema. | `4424589` |
| `vams-mechatronica/tnbs-vendor-service` | Standalone vendor-dashboard service sharing the same DB and `SECRET_KEY` (JWTs valid on both). Adds POS endpoints. | `e05d299` |
| `anandshekhr/vendor-app-reactjs` (previous React Native app, now in `legacy-react-native/`) | Its `src/api/*` targets paths such as `/vendor/dashboard/stats` and `/vendor/notifications` **that do not exist in either backend**, so it was not used as a contract source. | `23a1860` |

## Base URLs and clients

| Env var | Purpose | Default |
|---|---|---|
| `VITE_API_BASE_URL` | Main API (`api-services`) origin, e.g. `https://api.thenearbyshop.com` | — (required) |
| `VITE_VENDOR_API_BASE_URL` | Optional. POS is served by api-services (`/api/v2/vendors/pos/*`); set this only to send POS calls to a separate deployment (e.g. the standalone tnbs-vendor-service). | `VITE_API_BASE_URL` |
| `VITE_WS_BASE_URL` | Optional WebSocket origin for live chat (Django Channels). | `VITE_API_BASE_URL` with `ws(s)://` |
| `VITE_USE_MOCK_API` | `true` enables the in-browser mock adapter (development only). | `false` |
| `VITE_GOOGLE_MAPS_API_KEY` | Not used: the rider map on the order page uses OpenStreetMap tiles (G-6 resolved). | empty |

Two prefixes are used on the main API:

* `/api/v2/...` — public/customer/vendor v2 tree (`src/api/v2/urls.py`).
* `/vendor/dashboard/api/...` — **shop-scoped vendor API** (`src/vendor_dashboard/api/`). Every view uses `IsVendorWithShop`, which resolves `request.shop` from the JWT user, so a vendor can only ever see its own data. **The portal prefers this tree wherever it exists.**

Pagination: DRF `PageNumberPagination`, `PAGE_SIZE = 10`, responses `{count, next, previous, results}`; `page_size` is **not** honoured on the default paginator. Lists that are not paginated return a bare array — the client normalises both shapes (`src/services/api/pagination.ts`).

Authentication: `Authorization: Bearer <access>`; refresh via `POST /api/v2/token/refresh/ {refresh}` → `{access}` (`ROTATE_REFRESH_TOKENS` is off on the vendor service). Access lifetime 1 day, refresh 30 days.

---

## 1. Authentication

| Feature | Method & path | Request | Response | Notes |
|---|---|---|---|---|
| Request login OTP | `POST /api/v1/login/request-otp` | `{phone_number: "+91XXXXXXXXXX"}` | `{message}` | The same login/signup API as the customer apps. OTP sent via WhatsApp. No trailing slash. |
| Verify OTP / login | `POST /api/v1/login/verify-otp` | `{phone_number: "+91XXXXXXXXXX", otp, role: "vendor"}` | `{token: {access, refresh}, user_id, vendorUserId, bdaUserId, shopId, shopSlug}` | Users are stored and matched as `+91` + 10 digits (`api.v1.authenticator`). **404** when the number has no vendor profile — the portal points those users to onboarding / application status. 5 wrong codes lock the number for 15 minutes (429). The older `/api/v2/login/*` stored numbers as sent (no `+91`) and is no longer used. |
| Refresh | `POST /api/v2/token/refresh/` | `{refresh}` | `{access}` | |
| Logout | `POST /api/v2/logout` | — | `{message}` | Server only clears the Django session; JWTs are not blacklisted (gap G-1). The portal clears tokens locally regardless. |

## 2. Vendor identity & business type

| Feature | Method & path | Notes |
|---|---|---|
| Vendor profile | `GET /api/v2/vendors/me/` | `{id, business_name, slug, is_verified, user, bda, bank_details, shop: {id, name, category, category_name, address, location, documents, is_accepting_orders, ...}, wallet_balance}` |
| Shop profile (+ business type) | `GET /vendor/dashboard/api/store/profile/` | `{id, name, tagline, description, shop_image, cover_image, delivery_time_min, delivery_time_max, minimum_order, free_delivery_threshold, is_accepting_orders, is_service_provider}` |
| Update shop profile | `PATCH /vendor/dashboard/api/store/profile/` | Partial update of the fields above (multipart for images). |
| Store hours | `GET` / `PUT /vendor/dashboard/api/store/hours/` | Rows `{day_of_week: 0=Mon..6=Sun, opening_time, closing_time, is_open}`. `PUT` body is the array. |
| Tax/registration documents | `GET` / `PATCH /vendor/dashboard/api/store/documents/` | `{id, registration_number, gstin, pan_card}` or `null`. |

**Business type** is derived from `shop.is_service_provider` (single boolean):
`false` → product vendor, `true` → service provider. There is no "hybrid" flag in the schema (gap G-2), so the portal's capability model (`src/features/auth/capabilities.ts`) supports `hybrid` but never infers it.

## 3. Onboarding (new vendors)

The self-service application flow from `apps/vendor_onboarding` (reviewed by admins before a `Vendor`/`Shop` is created):

| Step | Method & path | Notes |
|---|---|---|
| Category tree | `GET /api/vendor-onboarding/categories/` | `[{id, name, parent_category, category_type: product|service, children: [...]}]` |
| Send phone OTP | `POST /api/vendor-onboarding/send-otp/` `{phone}` | Older servers return the OTP in the response (**Security S-1**). The portal **never reads or displays** it; the update only returns it under `DEBUG`. |
| Verify phone OTP | `POST /api/vendor-onboarding/verify-otp/` `{phone, otp}` | `{verified: true}` |
| Submit application | `POST /api/vendor-onboarding/applications/` (multipart) | Fields: `vendor_name, email, phone, business_name, gst_tax_id, address, city, state, zip_code, latitude, longitude, category_ids[]`, `shop_hours_payload` (JSON string of `{day_of_week, start_time "HH:MM", end_time}`), `employees_payload` (JSON string of `{client_id, full_name, phone, role, specialties, availability[]}`; **required for service categories**), optional `bank_account_holder_name, bank_name, account_number, ifsc_code, upi_id`, optional `product_selections_payload`, files `business_license_files`, `id_proof_files`, `bank_detail_files`, `supporting_files`. Returns the application with `application_number`, `status`, `vendor_type`, `requires_starter_products`, `min_starter_products` and, for product sellers, a `selection_token` (2 h). `phone_verified` is still sent for older servers; the update derives it from the server's OTP records. |
| Starter-product catalogue | `GET /api/vendor-onboarding/master-products/?search=&category=1,2&page=` | Public. Active physical catalogue products: `{id, name, image, brand_name, category, category_name, unit_name, selling_price, max_retail_price}`. A top-level category also matches its subcategories. |
| Save starter products | `PUT /api/vendor-onboarding/applications/<id>/products/` `{token, items: [{master_product_id, price?, stock?}]}` | ≥ 5 distinct active products, price ≤ MRP, stock 0–100000. Replaces the selection. `403` bad/expired token, `409` once reviewed (approved/rejected/active…). |
| Application status | `POST /api/vendor-onboarding/applications/status/` `{phone, otp}` | OTP from send-otp. Returns `{applications: [{application_number, business_name, status, status_display, admin_review_note, requested_documents_note, product_selections, can_edit_products, can_sign_in, selection_token, …}]}`. 5 wrong codes lock the number out for 15 minutes (`429`). |

**Selling starts on approval.** A product (or hybrid) seller registers, then picks at least 5 starter products with their
own price and opening stock. Admins can't approve the application until the 5 are chosen. Activation creates the
vendor account and shop and lists the starter products on it (prices clamped to the current MRP). The vendor can then
sign in with OTP. Before that, `/api/v1/login/verify-otp` returns 404 and the portal points them to **Check application status**.

Not supported by the application API: delivery/service radius.

## 4. Dashboard

| Widget | Source | Field |
|---|---|---|
| Revenue today / this month | `GET /vendor/dashboard/api/dashboard/` | `stats.revenue_today`, `stats.revenue_month` (delivered orders) |
| Total / pending / completed / cancelled orders | same | `stats.total_orders`, `pending_orders` (all active statuses), `completed_orders`, `cancelled_orders` |
| Products / low stock | same | `stats.total_products`, `stats.low_stock_products` (stock ≤ `low_stock_threshold`) |
| Wallet balance / pending payout | same | `stats.wallet_balance`, `stats.pending_payout` |
| Revenue trend | same | `daily_sales: [{date, total}]` — last 14 days |
| Sales by category | same | `orders_by_category: [{name, count}]` — top 8 |
| Service KPIs | `GET /api/v2/vendors/service-dashboard/` | `active_shop_services, total/active_service_providers, total/scheduled/completed_service_bookings, wallet_balance, is_verified` |
| Upcoming appointments | `GET /vendor/dashboard/api/bookings/?status=SCHEDULED` | |
| Recent orders | `GET /vendor/dashboard/api/orders/` | first page |

Date filters: the backend computes fixed windows only. The portal's range filter (Today / 7 / 14 days) slices the server-provided `daily_sales` series; "Yesterday", "Last 30 days" and "Custom range" need a `from`/`to` parameter (gap G-4) and are shown disabled with an explanation. Payment-method distribution and best-sellers have no aggregate endpoint (gap G-4).

## 5. Orders

| Feature | Method & path | Notes |
|---|---|---|
| List | `GET /vendor/dashboard/api/orders/?status=<status|all>&q=<search>&page=` | Items `{id, customer_name, customer_phone, items_count, total_amount, status, status_display, is_paid, created_at}`. Search covers customer name/phone, external id, numeric id. |
| New-order polling | `GET /vendor/dashboard/api/orders/poll/?since=<last id>` | `{orders, latest_id}` |
| Detail (scoped) | `GET /vendor/dashboard/api/orders/<id>/` | `{id, external_id, customer_name, customer_phone, customer_address, item_total, discount_amount, tax_amount, shipping_amount, total_amount, status, status_display, source, is_paid, rejection_reason, created_at, accepted_at, ready_at, out_for_delivery_at, delivered_at, cancelled_at, items[], payments[], history[], invoice_url, platform_order_id, delivery}` (vendor-portal branch). `shipping_amount` is the delivery charge for this shop's part of the order and is already included in `total_amount`. |
| Fallback for older servers | `GET /api/v2/vendors/orders/<id>/` | Only used when the scoped detail has no `items` (server without the vendor-portal branch), and only **after** the scoped call succeeded (see S-3). Does not include `shipping_amount`. |
| Printable invoice | Portal page `/orders/<id>/invoice` | A4 tax-invoice layout from the scoped detail: seller (name, address, phone, GSTIN), bill-to, items, subtotal, discount, **delivery charges**, tax, grand total, amount in words. The server-hosted `invoice_url` is also linked. |
| Status action | `POST /vendor/dashboard/api/orders/<id>/action/` `{action, note}` | Actions → statuses: `accept→accepted`, `reject→rejected`, `mark_preparing→preparing`, `mark_processing→processing`, `mark_ready→ready-for-pickup`, `cancel→cancelled`. Runs `orders.services.order_service.change_vendor_order_status` (syncs customer order + delivery). |

Permitted transitions (mirrored from `VENDOR_ORDER_TRANSITIONS`; the server remains authoritative):

```
created          → accepted | rejected | cancelled
accepted         → preparing | cancelled
preparing        → processing | ready-for-pickup | cancelled
processing       → ready-for-pickup | cancelled
ready-for-pickup → cancelled
rejected, cancelled, out-for-delivery, delivered → (none — driven by the delivery system)
```

`mark_out_for_delivery` / `mark_delivered` exist as action names but the transition table rejects them for vendors; the portal does not offer them. Returns are not modelled (gap G-5).

## 6. Delivery

| Feature | Method & path | Notes |
|---|---|---|
| Orders awaiting pickup / in transit | Orders list with `status=ready-for-pickup` / `out-for-delivery` / `delivered` | Real order status. |
| Rider-search state | `delivery` block on the order list/detail | `{state: not_requested|starting|searching|not_found|rider_found|assigned|picked_up|delivered|stopped|cancelled|failed|error, platform_status, rider: {name, phone, vehicle_type} | null, can_retry, can_stop, updated_at}` from `delivery_platform.vendor_delivery.delivery_summary`. Rider is only included once assigned. |
| Retry rider search | `POST /api/v2/vendors/orders/<id>/delivery/retry/` | Allowed when `can_retry`. 409 if not allowed, 503 if the delivery platform is unreachable. Owner-scoped. |
| Stop rider search | `POST /api/v2/vendors/orders/<id>/delivery/stop/` | Allowed when `can_stop`; the order stays ready for pickup. |
| Legacy manual assignment | `GET /api/v2/delivery/nearby-partners/`, `POST /api/v2/o/vendor-orders/<id>/assign-delivery/` | Only offered on servers that don't return the `delivery` block (assignment is automatic via delivery-platform otherwise). Portal shows only name and vehicle type (see S-4). |

Gap G-6 (resolved): while a rider heads to the shop or the customer, the `delivery` block has `location` (`heading_to`, `destination`, `freshness` live/recent/stale/expired, coordinates withheld when too old) and, on the order detail only, `eta` (`minutes`, `distance_km`, `arrives_at`; road route, cached a minute, null when routing fails). The order page shows it with a small map and refreshes every 30 s while the rider is moving.

## 7. Products & catalogue

| Feature | Method & path | Notes |
|---|---|---|
| List | `GET /vendor/dashboard/api/products/?search=&status=active|inactive|low_stock&page=` | `{id, name, sku, category_name, price, mrp, stock, low_stock_threshold, is_active, image, created_at}` |
| Detail / create / update / delete | `GET|POST /vendor/dashboard/api/products/`, `GET|PATCH|DELETE /vendor/dashboard/api/products/<id>/` | Writable: `name, category, description, price, mrp, unit, stock, low_stock_threshold, image, product_type, discount_type (percentage|fixed), discount_value, discount_start, discount_end, is_active`. `sku` is **generated by the server** (read-only). |
| Barcode lookup (own catalogue) | `GET /api/v2/vendors/barcode/scan/?barcode=` | Full `ProductSerializer` (includes `barcode`, `final_price`) or 404. |
| Register barcode on a product | `POST /api/v2/vendors/barcode/register/vendor-product/` `{product_id, barcode, barcode_type}` | Rejects duplicates within the shop. Used after create because `barcode` is not writable on the scoped product serializer. |
| Bulk activate/deactivate | `POST /api/v2/products/bulk-update/` `{product_ids, updates: {is_active}}` | Scoped to `shop__vendor__user`. |
| Bulk delete | `POST /api/v2/products/bulk-delete/` `{product_ids}` | Scoped. |
| Categories | `GET /api/v2/categories/?all=1` | |
| Units | `GET /api/v2/units/` | |
| Master catalogue browse | `GET /vendor/dashboard/api/products/master-catalog/?search=&category=&page=` | `{id, name, sku, barcode, image, category_name, unit_name, brand_name, selling_price, max_retail_price, already_added}` |
| Master catalogue import | `POST /vendor/dashboard/api/products/bulk-add/` `{product_ids, items: [{master_product_id, price, stock}]}` | Portal page `/products/catalog`. Price must not exceed MRP (400). Products already in the shop are skipped and never have stock overwritten. Returns `{created_count, skipped_count, created[]}`; the portal compares `created[]` with what it asked for and warns if an older server ignored price/stock. (The v2 `products/quick-add/` and `products/bulk-add-from-master/` views are not used: the first references non-existent fields and the second overwrites stock on name matches.) |

The form has the same details as the admin's master-catalogue form: product type, short/full description, brand (linked to the admin's brands when the name matches, else kept as typed; suggestions from `GET /vendor/dashboard/api/brands/`), manufacturer, marketed by, country of origin, FSSAI licence, expiry date, pack size (`pack_count`, `net_quantity`, `net_unit`), GST % (`tax_percentage`, stored only: no tax is computed yet), shipping weight and dimensions, service duration and location, returnable/refundable, SEO title/description/keywords/image. Products added from the master catalogue take these over. Still not in the schema: variants, batches, reserved stock (gap G-7). **Stock is not editable on the edit form** — it is changed only through stock operations.

## 8. Inventory & stock

| Feature | Method & path | Notes |
|---|---|---|
| Summary | `GET /api/v2/vendors/stock/summary/` | `{summary: {total_products, total_stock_value, out_of_stock_count, low_stock_count, in_stock_count}, low_stock_products[]}` (server uses a fixed threshold of 10) |
| Stock list | `GET /api/v2/vendors/stock/?search=&low_stock=10&out_of_stock=true&page=&page_size=` | |
| Single adjustment | `POST /api/v2/vendors/stock/update/` `{product_id | barcode, quantity ≥ 0, operation: add|subtract|set}` | `{previous_stock, new_stock, change}` — the portal displays these **server** values. Subtract below zero is rejected server-side. |
| Bulk adjustment | `POST /api/v2/vendors/stock/bulk-update/` `{updates: [...]}` | |

Gap G-8 (high priority): there is **no stock-movement ledger** (no model, no endpoint), no reason/reference/actor recorded, and `StockUpdateAPIView` does not lock the row (`select_for_update`). The portal sends the operation type mapped to `add|subtract|set`, shows the reason field as "not stored by the server yet", and keeps a **device-local, clearly-labelled** journal of adjustments this browser made (never used as authoritative stock). See `BACKEND_GAPS` below for the required contract.

## 9. POS

| Feature | Method & path | Notes |
|---|---|---|
| Lookup by barcode | `GET /api/v2/vendors/pos/lookup/?barcode=` | `{id, name, sku, barcode, category_name, price, mrp, final_price, stock, image}` or 404 |
| Search / catalogue cache | `GET /api/v2/vendors/pos/lookup/?q=` | Max 20 rows. Full cache built from the paginated products list. |
| Checkout | `POST /api/v2/vendors/pos/checkout/` | `{items: [{product_id, quantity}], payment_method: cash|card|upi, customer_name, customer_phone}`. Atomic with `select_for_update`; prices from `final_price`; creates `VendorOrder(source='pos', status='delivered', is_paid=True)`. Returns order detail incl. `invoice_url`. |
| Sales history | `GET /api/v2/vendors/orders/` (filter `source === 'pos'` client-side) | No server-side `source` filter (gap G-9). |

Gap G-9 (resolved): checkout is idempotent, takes a checked `discount_amount` (the till offers ₹ or %, sent as ₹), and adds GST on top per line for products whose price excludes it (`tax_percentage`/`price_includes_gst`, shown in the cart as "GST added"). `POST /api/v2/vendors/pos/orders/<id>/refund/` (`{reason, items?, restock, refund_method?}` + `Idempotency-Key`, owner/manager only) refunds items or, with no items, cancels the sale; the sale detail shows `refunds`, `refunded_amount` and `can_refund`. UPI/card are still marked paid without payment-provider confirmation. See the offline policy below.

POS receipts on WhatsApp: checkout takes `send_receipt` (default true). When the sale has both `customer_name` and `customer_phone` (and isn't a tab round), the API WhatsApps the customer a link to the public receipt page (`invoice_url`, `/vendors/orders/<token>/invoice/`, no login), using the approved `tnbs_order_invoice` template. The response's `receipt_whatsapp` says what happened: `queued`, `no_contact`, `invalid_phone`, `unavailable` (not set up: no `PUBLIC_BASE_URL` or template), or null when not asked. Offline sales keep the cashier's choice until they sync. `POST /api/v2/vendors/pos/orders/<id>/receipt/whatsapp/` (`{customer_name?, customer_phone?}`, at most once a minute per sale; staff allowed) sends it later or again from the sale page, filling in a missing name or number. The detail's `receipt_whatsapp_available` tells the portal whether to offer it. The sales list (`GET /api/v2/vendors/orders/`) is newest first, with offline sales placed at `sold_at`.

## 10. Services, bookings, employees (service providers)

| Feature | Method & path | Notes |
|---|---|---|
| Service catalogue (global) | `GET /api/v2/services/` | `Service` (uuid id, name, category, service_type, pricing_type, image) |
| Shop services | `GET|POST /vendor/dashboard/api/services/?status=&search=`, `GET|PATCH|DELETE .../services/<id>/` | `{service (uuid), base_price, minimum_price, estimated_duration_minutes, service_radius_km, is_available, cover_image}`; duplicates rejected. |
| Bookings | `GET /vendor/dashboard/api/bookings/?status=SCHEDULED|IN_PROGRESS|COMPLETED|CANCELLED|all&q=&page=` | |
| Booking detail | `GET /vendor/dashboard/api/bookings/<id>/` | incl. `payment_detail`, `service_detail`, `amount_paid`, `amount_due` |
| Booking actions | `POST /vendor/dashboard/api/bookings/<id>/action/` | `start`, `complete`, `cancel`, `reschedule {start_time, end_time}`, `collect_balance` |
| New booking polling | `GET /vendor/dashboard/api/bookings/poll/?since=` | |
| Employees (providers) | `GET /api/v2/shops/providers/list/?shop_id=` , `POST /api/v2/shops/providers/create/` | Create requires a `user` id (Provider is 1:1 with User) — see gap G-10. |
| Weekly availability | `GET|POST|PATCH /api/v2/shops/providers/<id>/availability/` | `GET ?date=` returns computed `slots`; `POST {provider_availability: [{day_of_week, start_time, end_time, is_available}]}` |

Gap G-10: booking accept/reject, assign employee, provider update/delete, and conflict-checked reschedule are not exposed to vendors. Booking actions perform **no transition validation** server-side (e.g. a completed booking can be "started" again); the portal restricts the offered actions by status, but the backend must enforce it.

## 11. Wallet, bank accounts, withdrawals

| Feature | Method & path | Notes |
|---|---|---|
| Wallet + recent transactions | `GET /vendor/dashboard/api/wallet/` | `{wallet: {id, balance}, pending_payout, transactions[100]}` |
| Balance breakdown | `GET /api/v2/vendors/wallet/balance/` | `{balance, available_balance, pending_withdrawals}` (strings) |
| Transactions (paginated) | `GET /api/v2/wallet/transactions/?page=` | `{transaction_type, amount, timestamp, description, reference_id, balance_after}` |
| Bank accounts — list | `GET /api/v2/vendors/bank-accounts/` | Vendor-scoped. `account_number` is write-only; returns `account_masked` and read-only `is_verified` (set by admins). The portal lists from here so full numbers never reach the browser. |
| Bank accounts — create / delete | `POST /vendor/dashboard/api/bank-accounts/`, `DELETE .../bank-accounts/<id>/` | `{account_holder_name, bank_name, account_number, ifsc_code, account_type: savings|current, upi_id, is_primary}`. Created through the scoped API because the main API's v2 create serializer looks up a non-existent `request.user.vendor` (noted in tnbs-vendor-service). No update endpoint is used: changes are made by removing and re-adding, which triggers re-verification. |
| Withdrawals | `GET|POST /api/v2/vendors/withdrawals/`, `GET .../withdrawals/<id>/` | Create `{amount ≥ 100, bank_account_id, notes}`; read `{id, amount, status, status_display, notes, bank_name, account_masked, transaction_id, created_at, processed_at}` |

Statuses: `pending | processing | completed | rejected` (no `failed`/`reversed` in the schema).
Gap G-11: withdrawal creation has **no idempotency key, no balance reservation, no row lock** (two concurrent requests can both pass the balance check), and does not require `bank_account.is_verified`. The portal disables double-submit and only offers verified accounts, but the backend must enforce both. Minimum (₹100) is from the serializer; there is no endpoint for max/fees/processing time.

## 12. Customers, chat, notifications, reports

| Feature | Status |
|---|---|
| Customers | No vendor customer endpoint. The portal derives a customer directory **from the vendor's own orders** (`customer_name`, `customer_phone`, order count, totals across fetched pages) and labels it as such (gap G-12). |
| Chat | `GET /api/v2/chat/conversations/` → threads `{id, customer{id,name,phone_number}, shop, order_id (platform order), service_booking_id, status, last_message, unread_count, last_message_at}`; `GET|POST /api/v2/chat/conversations/<uuid>/messages/` (newest first, `page_size`; POST `{text, message_type}` or multipart with `attachment`); `POST .../read/`; `POST .../close/`. Participant-checked server-side. Real-time over `wss://<api>/ws/chat/<uuid>/?token=<access JWT>`: receives `chat.message`, `chat.typing`, `chat.read`, `chat.presence`, `chat.closed`; sends `{type:'typing'|'read'}`. The portal falls back to polling while the socket is down, and opens the thread linked to an order via `platform_order_id`. Vendors cannot start a thread (customers do). |
| Shop QR | `GET /vendor/dashboard/api/store/qr/` → `{shop, shop_url, max_codes, codes: [{code, scan_url, qr_svg, table_number, scan_count, last_scanned_at, assigned_at}]}`; `POST` `{table_number?}` mints one more sticker mapped to the shop (max 20, 409 beyond). Codes come from `qrgenration`, so the printed `/qr/r/<code>/` URL is stable and scans are counted. Portal pages `/profile/qr` and `/profile/qr/print` (A4 poster, 4 cards, 8 stickers). |
| Coupons | `GET /vendor/dashboard/api/coupons/?status=active\|scheduled\|expired\|off&search=&page=` → paged `{id, code, description, discount_type (percentage\|fixed), discount_value, min_order_amount, max_discount, usage_limit (0 = no limit), per_customer_limit, new_customers_only, valid_from, valid_to, active, status, used_count, discount_given}`; `POST` the same fields (flat); `PATCH`/`DELETE …/coupons/<id>/` (a used coupon is kept, switched off, for past orders). Owners and managers only (area `coupons`). A shop's coupon works only on its own items: the minimum order counts them alone, and only that shop's part of the order carries the discount. Codes are unique across the marketplace (400 on `code`). Portal page `/coupons`. |
| Wholesale (B2B, phase 1) | Base `/vendor/dashboard/api/wholesale/`, **404 while `WHOLESALE_ENABLED` is off**, staff 403, documents owner-only. `GET status/` → `{enabled, seller: {status, status_label, kinds, review_note}\|null, can_sell, can_buy, capabilities}` (read at sign-in: menu shows Wholesale selling; Wholesale catalogue once `can_sell`). `GET/PATCH seller/` (application: kinds, legal_name, gstin, warehouse, serviceable_pincodes, delivery, dispatch_days, policies; `missing` lists what blocks submit; changing kinds/GSTIN/legal name after approval sends it back to review); `POST seller/submit/`; `GET/POST seller/documents/` (multipart `kind`, `file`: PDF/JPG/PNG ≤10 MB), `DELETE …/documents/<id>/`. `GET/POST offers/?search=&active=&page=`, `GET/PATCH/DELETE offers/<id>/` (offer on a master product: selling_unit, units_per_pack, price, min/max/step, tiers `[{min_quantity, price}]`, GST, batch/expiry, visibility…; tiers replaced as a whole). `GET offers/<id>/price/?quantity=` → server price `{unit_price, tier_min_quantity, subtotal, tax_amount, total, retail_units, retail_unit_cost, ok, problems}`. Pages `/wholesale/seller`, `/wholesale/offers`. Plan: api-services `docs/wholesale/PLAN.md`. |
| Wholesale (B2B, phases 2-4) | Same base and gating; buying needs a product or hybrid shop (`can_buy`), selling an approved seller. Prices are always the server's (`quote`); the portal never sends a price except a seller's own quote. **Buying:** `GET overview/`; `GET/PATCH buyer/`, `POST buyer/submit/` (GSTIN verification); `GET market/?q=&seller=&master=&unit=&sort=&serviceable=&saved=&negotiable=&page=` (only offers this shop may see), `GET market/<id>/?quantity=`, `GET market/compare/?master=&units=`, `GET market/suppliers/`, `POST suppliers/<seller_id>/` `{saved, request_approval}`; `GET/POST cart/`, `PATCH/DELETE cart/<id>/` (grouped by supplier with problems and delivery options); `POST checkout/` (header `Idempotency-Key`, `{delivery: {seller_id: seller\|platform\|pickup}, note}`) → one order per supplier + Razorpay order, `POST checkouts/<id>/pay\|verify\|cancel/` (stock held until paid or expired); `GET purchases/?status=&q=`, `GET purchases/<id>/`, `POST purchases/<id>/cancel\|complete\|dispute/`, `POST purchases/<id>/shipments/<sid>/receive/` `{items: {shipment_item_id: {damaged, missing, rejected}}, note}` (accepted packs × units added to stock; new products as hidden listings; issues → disputed); `GET/POST rfq/`, `GET rfq/<id>/`, `POST rfq/<id>/cancel/`, `POST rfq/<id>/quotations/<qid>/accept/` (Idempotency-Key, → checkout); `GET reports/purchases/?start=&end=&export=csv`; `GET replenishment/?cover_days=` (suggestions only). **Selling:** `GET sales/`, `GET sales/<id>/`, `POST sales/<id>/accept\|pack\|reject\|cancel/` (reason needed to reject or cancel; buyer refunded in full), `POST sales/<id>/shipments/` (partial dispatch; TheNearByShop delivery books a rider), `POST sales/<id>/shipments/<sid>/delivered/`; `GET/POST warehouses/`, `PATCH/DELETE warehouses/<id>/`; `GET buyers/?approval=`, `POST buyers/<shop_id>/approve\|reject/`; `GET/POST prices/`, `PATCH/DELETE prices/<id>/` (negotiated prices); `GET quotations/`, `GET quotations/<id>/`, `POST quotations/<id>/quote\|withdraw/`; `GET reports/sales/`. Seller is paid to the wallet once on completion, less refunds and commission. Pages `/wholesale/market`, `/cart`, `/purchases(/:id)`, `/rfq(/new\|/:id)`, `/suppliers`, `/restock`, `/sales(/:id)`, `/quotations(/:id)`, `/buyers`, `/warehouses`, `/reports`. |
| Notifications | No vendor notification feed/mark-read API (only device-token registration). The portal's notification centre is fed by **real** order/booking polling (`orders/poll`, `bookings/poll`) and low-stock data; read state is device-local (gap G-14). |
| Reports | Built from the endpoints above (dashboard series, orders, POS sales, stock, wallet, withdrawals, bookings). CSV export is generated client-side from fetched data. No server-side report/date-range endpoints (gap G-4). |

---

## 13. Printing & photocopy orders (print shops)

Shown when `GET /api/v1/print-shop/vendor/settings/` succeeds (the shop has a print-shop profile; 403 otherwise), for
any business type. Needs the **`claude/printing-orders`** branch of api-services (`b8f0df8`, 26 tests); the app's own
README is `src/apps/print_shop/README.md` there.

| Feature | Method & path (`/api/v1/print-shop/vendor/…`) | Notes |
|---|---|---|
| Queue | `GET orders/?bucket=new\|quotes\|in_progress\|ready\|out\|done\|closed&fulfilment_type=DELIVERY\|PICKUP&q=&page=` | Drafts and unpaid online orders are never listed |
| Counts / nav badge | `GET orders/summary/` | Badge = new + quotes waiting + deliveries needing a partner again |
| Detail | `GET orders/<uuid>/` | `fulfilment_type`, `delivery` (state, rider, `can_request`), `pickup` (attempts, lock, expiry — **never the code**), files, print jobs, quotations, history, **`allowed_actions`** (the portal only offers these) |
| Decide | `POST orders/<id>/accept/`, `reject/ {reason}`, `quote/ {quoted_amount, details, estimated_completion_minutes}`, `request-clarification/ {message}`, `cancel/ {reason}` | Paid orders cancelled/rejected are refunded in full |
| Work | `POST orders/<id>/status/ {status: PRINTING\|QUALITY_CHECK}`, `ready/`, `jobs/<id>/printed\|failed\|reprint/` | `ready` → ready for pickup (code issued) or ready for delivery (partner requested). Reprints need a reason and are audited |
| Pickup | `POST orders/<id>/verify-pickup/ {code \| qr_payload}`, `POST orders/verify-pickup/` (counter mode), `hand-over/ {cash_collected}` | 6-digit code or QR `TNBS-PRINT:<id>:<code>`; locked after 5 wrong tries; hand-over only after verification, and only with cash confirmed for cash orders |
| Delivery | `POST orders/<id>/request-delivery/` | Only after a cancelled/failed delivery; status after that comes from the delivery partner |
| Documents | `POST orders/<id>/files/<id>/link/ {disposition}` | Signed, 5-minute, user-bound URL; previews open in a sandboxed iframe; every open is logged |
| Settings & prices | `GET\|PATCH settings/`, `GET\|POST\|PATCH\|DELETE rate-cards/` | Pickup/delivery/cash/auto-accept, radius, turnaround, per-page prices |

Customer checkout (choosing delivery or pickup, pickup code/QR, tracking) is in the customer app, not this portal; the
API for it is listed in the api-services README.

## Customer contact privacy

Vendors see a customer's phone and email only while they need them: once an order or booking is delivered/completed,
cancelled or rejected, the API keeps them visible for `VENDOR_CUSTOMER_CONTACT_HOURS` (default 72) and then returns them
masked (`+91•••••••678`, `a•••@g•••.com`) on every vendor endpoint — orders, bookings, print orders, chat (when the
conversation is tied to that order/booking) and the invoice page. Responses carry `contact_masked` and
`contact_visible_until`; the portal shows masked values without call links and says why, and the Customers page groups
masked orders with the same customer's recent ones. Needs the api-services `claude/vendor-customer-contact-masking`
branch; older servers simply keep returning full numbers.

## BACKEND_GAPS — required changes

| ID | Gap | Required change (suggested contract) | Priority |
|---|---|---|---|
| G-1 | ~~JWT logout does not invalidate refresh tokens~~ **Resolved** in api-services `claude/vendor-modules`: `POST /api/v2/logout {refresh}` blacklists the caller's refresh token; the portal sends it. | — | Done |
| G-2 | ~~No hybrid vendor flag~~ **Resolved** in `claude/vendor-modules`: `Shop.business_type` (product / service / hybrid) follows the shop's categories; `store/categories/` lets a vendor pick several categories (product and service mixed) with their subscription costs. **Shop settings resolved** in api-services `claude/vendor-shop-settings`: `store/holidays/` (closed all day; the shop list, open status and checkout follow them), `delivery_radius_km` on `store/profile/` (shop list, delivery coverage and checkout keep to it), `store/location/` (address and map pin, owner only), `me/contact/` (own email; phone change confirmed by a code sent to the new number). | — | Done |
| G-3 | Onboarding: status lookup and starter products resolved earlier. **Document re-upload resolved** in `claude/vendor-modules`: `store/document-files/` (list + upload; new files join the onboarding application unverified for review). Still set after approval: description, logo, coverage. | — | Low |
| G-4 | ~~No date-range analytics~~ **Resolved** in api-services `claude/vendor-modules`: `GET /vendor/dashboard/api/reports/summary/?from=&to=` (revenue, POS vs online, payment methods, top products/services, staff, daily series, previous-period comparison). The dashboard's chart, best sellers and payment methods use it for every range. Wallet lifetime totals (added, earnings, withdrawn, subscription charges, refunds, adjustments) are on `GET /api/v2/vendors/wallet/balance/`. | — | Done |
| G-5 | No returns model | `VendorOrderReturn` + action `return` | Low |
| G-6 | ~~No vendor-readable delivery tracking~~ **Resolved**: rider-search state, contact, retry/stop (`a33a7cc`), and rider position + ETA in the `delivery` block (`claude/vendor-batch4`). | — | Done |
| G-7 | Product variants, batches, reserved stock (tax rate, expiry, weight/dimensions, brand and the other master-catalogue details **resolved** in `claude/vendor-product-fields`) | New fields/models + serializer exposure | Medium |
| G-8 | ~~No stock ledger, no locking~~ **Resolved** in api-services `claude/vendor-backend-hardening`: `products.StockMovement` (type, reason, reference, actor, before/after), row-locked `apply_stock_change` for stock/update, bulk-update and POS sales; `GET /api/v2/vendors/stock/movements/`. The portal's Stock history page reads it. | — | Done |
| G-9 | ~~POS checkout not idempotent~~ **Resolved** in `claude/vendor-backend-hardening`: `Idempotency-Key`/`client_reference` unique per shop (retries return the original sale, 409 for a reused key), `sold_at` for offline sales, server-checked `discount_amount`, `payment_status=pending` + `POST /api/v2/vendors/pos/orders/<id>/payment/`, `?source=pos`. Also resolved in `claude/pos-tax-refunds`: GST added on top per line, and POS cancel/refund (`POST /api/v2/vendors/pos/orders/<id>/refund/`). | — | — |
| G-10 | ~~Booking accept/reject/assign; provider CRUD; transition validation; custom service details~~ **Resolved**. `claude/vendor-batch4`: `custom_name`/`custom_description` on `/vendor/dashboard/api/services/<id>/` (shown to customers instead of the catalogue's), gallery `POST services/<id>/images/` (WebP, max 8) and `DELETE services/<id>/images/<image_id>/`. `claude/vendor-backend-hardening`: shared `apps.services.booking_flow` rules, actions `accept`, `reject {reason}`, `assign {provider_id}` (clash-checked), `cancel {reason}`, clash-checked reschedule, `allowed_actions` on detail; staff create by phone, `PATCH/DELETE /api/v2/shops/providers/<id>/`. | — | Done |
| G-11 | ~~Withdrawal race / no idempotency / unverified accounts allowed~~ **Resolved** in `claude/vendor-backend-hardening`: locked wallet, pending requests reserved, verified own accounts only, `Idempotency-Key`. (The v2 endpoint also skipped its checks entirely before.) Remaining: published limits/fees. | `GET /api/v2/vendors/withdrawals/config/` | Low |
| G-12 | ~~No vendor customer API~~ **Resolved** in api-services `claude/vendor-modules`: `GET /vendor/dashboard/api/customers/` (one row per customer from orders, POS sales and bookings; search, sort, paging, totals; masking-aware) and `customers/<key>/`. | — | Done |
| G-13 | ~~Chat endpoints broken & unscoped, no realtime~~ **Resolved** in api-services `a33a7cc` (conversations API, participant checks, read receipts, attachments, Channels WebSocket). Unread customer messages are counted on the dashboard (`stats.unread_messages`, `unread_conversations`). Remaining: vendors cannot start a conversation. | Allow vendor-initiated threads for their own orders/bookings | Low |
| G-14 | ~~No notification feed; no per-type preferences or language~~ **Resolved**. `claude/vendor-batch4`: `GET/PATCH /vendor/dashboard/api/notifications/settings/` per person (`language` en/hi, `push` per type; muted types still go to the notification centre), notification texts in English and Hindi. `claude/vendor-modules`: `GET /vendor/dashboard/api/notifications/` (unread filter, unread counts per type), `<id>/read/`, `read-all/`; written for new orders/bookings, billing notices and withdrawal payouts/rejections, each also pushed (FCM) with a link into the portal. | — | Done |

## Security findings (backend)

| ID | Finding | Location |
|---|---|---|
| **S-1 (critical)** | `POST /api/vendor-onboarding/send-otp/` is unauthenticated and **returns the OTP** for any phone. OTPs are stored in the shared `OTPRecord` table used by `/api/v2/login/verify-otp`, so anyone can obtain a login OTP for any registered phone and receive a JWT — full account takeover (vendors, customers, riders). `verify_otp` also never consumes the record, so a code is reusable for 5 minutes. | `apps/vendor_onboarding/api_views.py::SendOTPAPIView`, `accounts/services.py::OTPService.verify_otp` |

S-1 status: `claude/vendor-portal-api` stops returning the OTP outside `DEBUG`; `claude/vendor-backend-hardening` makes every code single-use (`verify_otp` spends it atomically).
| S-2 | ~~Chat message list/send have no participant check.~~ Fixed upstream in `a33a7cc`. | `apps/chat` |
| S-3 | Several `/api/v2/...` vendor views are not scoped to the requesting vendor (IDOR): `vendors/orders/<pk>/` (GET/PATCH/DELETE), `vendors/orders/<id>/action/`, `vendors/orders/items/`, `vendors/product/<pk>`, `vendors/shop/product/<pk>/`, `vendors/shop/<pk>/`, `vendors/shop/location/<pk>/`, `vendors/shop-documents/*`, `vendors/profile/<pk>/`, `delivery/track/<uuid>/`. The portal uses the scoped `/vendor/dashboard/api/` equivalents and only calls `vendors/orders/<pk>/` (read-only) after the scoped detail confirms ownership. | both backends **Resolved** in `claude/vendor-backend-hardening`: all listed views are scoped to the owning vendor (others get 404), plus `service-booking-payments/`, shop create endpoints and `delivery/track/`. |
| S-4 | `delivery/nearby-partners/` returns riders' licence numbers, government-ID images and live coordinates to any authenticated user. | `api/v2/views.py::NearbyDeliveryPartnersAPIView` **Resolved** in `claude/vendor-backend-hardening`: vendors get name, vehicle type, online state and rating only; customers are refused. |
| S-5 (critical) | `/api/v2/coupons/` let any logged-in customer create, change or delete any coupon (e.g. a 100%-off code), and listed every coupon, other customers' personal reward codes included. A shop's coupon also worked at every shop, ignored the shop's dates and on/off switch, and in a mixed cart was partly paid by the other shops. | `api/v2/views.py::CouponListCreateView`, `orders/models.py::Coupon.validation_error` **Resolved** in api-services `claude/coupon-security`: writes are staff-only, customers see only coupons they can use, and shop coupons are limited to their shop's items. |
