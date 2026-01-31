# Build stage
FROM rust:1.85-slim-bookworm as builder

WORKDIR /app

# Increment this number to force a completely fresh build on Render if cache is stuck
ARG BUILD_ID=2

# Install build dependencies
RUN apt-get update && apt-get install -y pkg-config libssl-dev && rm -rf /var/lib/apt/lists/*

# Copy the backend manifest
COPY backend/Cargo.toml backend/Cargo.lock ./backend/

# Create a dummy main.rs to build dependencies and cache them
RUN mkdir -p backend/src && echo "fn main() {}" > backend/src/main.rs

# Build dependencies
WORKDIR /app/backend
RUN cargo build --release
RUN rm src/main.rs

# Copy the source code
COPY backend/src ./src

# Build the application
# We touch the main file to force a rebuild of the application code
RUN touch src/main.rs
RUN cargo build --release

# Runtime stage
FROM debian:bookworm-slim

# Install OpenSSL and ca-certificates (needed for HTTPS and Database connections)
RUN apt-get update && apt-get install -y libssl-dev ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy the compiled binary from the builder
COPY --from=builder /app/backend/target/release/backend ./backend-app

# Environment variables should be passed at runtime

# Environment variables should be passed at runtime
ENV SERVER_HOST=0.0.0.0
ENV SERVER_PORT=3000

# Expose the port
EXPOSE 3000

# Run the binary
CMD ["./backend-app"]
