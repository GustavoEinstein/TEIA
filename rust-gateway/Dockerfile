# ==============================================================================
# T.E.I.A Rust Gateway — Multi-stage Build (Axum + Tokio + SQLx + Brotli/Gzip)
# ==============================================================================
FROM rust:1-slim-bookworm AS builder

WORKDIR /build

RUN apt-get update && apt-get install -y --no-install-recommends \
    pkg-config \
    && rm -rf /var/lib/apt/lists/*

# Cache de dependencias Cargo
COPY Cargo.toml ./
RUN mkdir -p src && echo "fn main() {}" > src/main.rs && \
    cargo build --release && \
    rm -rf src target/release/deps/teia_rust_gateway* target/release/.fingerprint/teia-rust-gateway* target/release/teia-rust-gateway*

# Compila o binario final otimizado
COPY src ./src
RUN touch src/main.rs && cargo build --release

FROM debian:bookworm-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 1000 appgroup \
    && useradd --uid 1000 --gid appgroup --shell /bin/bash --create-home appuser

WORKDIR /app

COPY --from=builder /build/target/release/teia-rust-gateway /usr/local/bin/teia-rust-gateway

RUN mkdir -p /app/database /app/bncc_fatiada /app/media && \
    chown -R appuser:appgroup /app

USER appuser

ENV RUST_LOG=info \
    TZ=America/Sao_Paulo \
    PORT=8000

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --retries=3 --start-period=10s \
    CMD curl -fsS http://127.0.0.1:8000/api/health/ || exit 1

CMD ["teia-rust-gateway"]
