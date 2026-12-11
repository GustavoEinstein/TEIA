# ==============================================================================
# T.E.I.A Rust Gateway — Multi-stage Build Otimizado (Axum + Tokio + SQLx)
# ==============================================================================
FROM rust:1-slim-bookworm AS builder

WORKDIR /build

RUN apt-get update && apt-get install -y --no-install-recommends \
    pkg-config \
    && rm -rf /var/lib/apt/lists/*

# Cache persistente das dependências Cargo (recompila só se Cargo.toml/Cargo.lock mudar)
COPY Cargo.toml Cargo.lock* ./
RUN mkdir -p src && echo "fn main() {}" > src/main.rs && \
    cargo build --release && \
    rm -rf src target/release/deps/teia_rust_gateway* target/release/.fingerprint/teia-rust-gateway* target/release/teia-rust-gateway*

# Compila apenas o código do projeto (multi-core via codegen-units=16)
COPY src ./src
RUN touch src/main.rs && cargo build --release

FROM debian:bookworm-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 1000 appgroup \
    && useradd --uid 1000 --gid appgroup --shell /bin/bash --create-home appuser \
    && mkdir -p /app/database /app/bncc_fatiada /app/media \
    && chown -R appuser:appgroup /app

WORKDIR /app

COPY --from=builder --chown=appuser:appgroup /build/target/release/teia-rust-gateway /usr/local/bin/teia-rust-gateway

USER appuser

ENV RUST_LOG=info \
    TZ=America/Sao_Paulo \
    PORT=8000

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --retries=3 --start-period=8s \
    CMD curl -fsS http://127.0.0.1:8000/api/health/ || exit 1

CMD ["teia-rust-gateway"]
