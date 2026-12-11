# =============================================================================
# TEIA Frontend - Multi-stage Dockerfile (Enxuto + Cache Máximo)
# =============================================================================

FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci --prefer-offline --no-audit

COPY .env.production .env
COPY . .

RUN npm run build

FROM nginx:alpine AS runtime

RUN apk add --no-cache curl \
    && addgroup -g 1000 -S appgroup \
    && adduser -u 1000 -S -G appgroup -h /app appuser \
    && mkdir -p /var/cache/nginx /var/run /var/log/nginx \
    && touch /var/run/nginx.pid \
    && chown -R appuser:appgroup /var/cache/nginx /var/run /var/log/nginx /etc/nginx/conf.d /var/run/nginx.pid

COPY --chown=appuser:appgroup nginx.conf /etc/nginx/nginx.conf
COPY --chown=appuser:appgroup default.conf /etc/nginx/conf.d/default.conf

# Única camada alterada em rebuilds de código React!
COPY --from=builder --chown=appuser:appgroup /app/dist /usr/share/nginx/html

USER appuser

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=8s --retries=3 \
    CMD curl -fsS http://localhost:8080/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
