# ---- dependencies ----
# Tests are NOT a stage here: they live in Dockerfile.test. Docker's classic builder (used on Jenkins) builds every
# stage before the target, so a test stage in this file ran on every deploy even with RUN_TESTS unticked (1.0.28).
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .

# ---- build ----
FROM deps AS build
# Build-time configuration (Vite inlines VITE_* variables into the bundle).
ARG VITE_API_BASE_URL
ARG VITE_VENDOR_API_BASE_URL=
ARG VITE_WS_BASE_URL=
ARG VITE_USE_MOCK_API=false
ARG VITE_GOOGLE_MAPS_API_KEY=
ARG VITE_OFFLINE_PAYMENT_METHODS=cash
ARG VITE_POS_STALE_CATALOGUE_MINUTES=60
ARG VITE_POS_SERVER_IDEMPOTENCY=true
ARG VITE_POLL_INTERVAL_MS=20000
# Push notifications (Firebase web config -- public values; push is off when unset).
ARG VITE_FIREBASE_API_KEY=
ARG VITE_FIREBASE_PROJECT_ID=
ARG VITE_FIREBASE_MESSAGING_SENDER_ID=
ARG VITE_FIREBASE_APP_ID=
ARG VITE_FIREBASE_VAPID_KEY=
ARG VITE_SUPPORT_PHONE=
ARG VITE_SUPPORT_WHATSAPP=
ARG VITE_SUPPORT_EMAIL=
ARG VITE_SUPPORT_HOURS=
ARG VITE_PRINT_AGENT_URL=
ARG APP_VERSION=dev
ARG GIT_COMMIT=unknown
# Shown at the bottom of the sidebar, so you can tell which release is on screen.
ENV VITE_APP_VERSION=$APP_VERSION
RUN test -n "$VITE_API_BASE_URL" || (echo "VITE_API_BASE_URL build arg is required" && exit 1)
RUN test "$VITE_USE_MOCK_API" != "true" || (echo "Refusing to build a deployable image with the mock API" && exit 1)
# "push" says whether this build has the Firebase web config (all five values), i.e. can offer push notifications.
RUN npm run build \
 && push=false \
 && if [ -n "$VITE_FIREBASE_API_KEY" ] && [ -n "$VITE_FIREBASE_PROJECT_ID" ] && [ -n "$VITE_FIREBASE_MESSAGING_SENDER_ID" ] && [ -n "$VITE_FIREBASE_APP_ID" ] && [ -n "$VITE_FIREBASE_VAPID_KEY" ]; then push=true; fi \
 && printf '{"version":"%s","api":"%s","commit":"%s","push":%s,"built":"%s"}\n' "$APP_VERSION" "$VITE_API_BASE_URL" "$GIT_COMMIT" "$push" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > dist/version.json

# ---- serve: the deployed image ----
FROM nginx:1.27-alpine AS serve
ARG APP_VERSION=dev
ARG GIT_COMMIT=unknown
LABEL org.opencontainers.image.title="tnbs-vendor-portal" org.opencontainers.image.version="$APP_VERSION" org.opencontainers.image.revision="$GIT_COMMIT"
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
# Source maps stay out of the public image (they'd publish the original source).
RUN find /usr/share/nginx/html -name '*.map' -delete
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=6 CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["nginx", "-g", "daemon off;"]
