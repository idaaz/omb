use sqlx::postgres::PgPoolOptions;
use sqlx::{Pool, Postgres};
use socketioxide::SocketIo;
use std::env;
use std::time::Duration;
use std::str::FromStr;

#[derive(Clone)]
pub struct AppState {
    pub db: Pool<Postgres>,
    pub io: SocketIo,
}

pub async fn init_db() -> Pool<Postgres> {
    let db_url = env::var("DATABASE_URL").expect("DATABASE_URL must be set");
    
    // Configurable Pool Settings via Environment Variables
    let max_connections = env::var("DATABASE_MAX_CONNECTIONS")
        .unwrap_or_else(|_| "40".to_string()) // Increased to 40 for Supabase Direct Connection (Limit ~60)
        .parse::<u32>()
        .unwrap_or(40);

    let acquire_timeout = env::var("DATABASE_ACQUIRE_TIMEOUT")
        .unwrap_or_else(|_| "5".to_string()) // Reduce timeout to 5s to fail fast
        .parse::<u64>()
        .unwrap_or(5);

    let idle_timeout = env::var("DATABASE_IDLE_TIMEOUT")
        .unwrap_or_else(|_| "600".to_string())
        .parse::<u64>()
        .unwrap_or(600);

    println!("Initializing Database Pool...");
    println!("  - Max Connections: {}", max_connections);
    println!("  - Acquire Timeout: {}s", acquire_timeout);
    
    let mut options = sqlx::postgres::PgConnectOptions::from_str(&db_url)
        .expect("Invalid DATABASE_URL");

    // Force SSL for Supabase and ensure Direct Connection (Port 5432)
    // sqlx crashes with "prepared statement already exists" on Transaction Pooler (Port 6543)
    if db_url.contains("supabase") {
        options = options.ssl_mode(sqlx::postgres::PgSslMode::Require);
        
        if db_url.contains(":6543") {
            println!("⚠️ Detected Supabase Transaction Pooler (Port 6543). Switching to Direct Connection (Port 5432) for sqlx stability.");
            options = options.port(5432);
        }
    }
    
    // Set cache capacity to 0 to be extra safe typically, 
    // but on Port 5432 (Session Mode) caching is actually fine.
    // However, to ensure we clear any "already exists" errors if we somehow still hit a bad node:
    options = options.statement_cache_capacity(0);

    let pool = PgPoolOptions::new()
        .max_connections(max_connections)
        .min_connections(0)
        .acquire_timeout(Duration::from_secs(acquire_timeout))
        .idle_timeout(Duration::from_secs(idle_timeout))
        .max_lifetime(Duration::from_secs(1800))
        .connect_lazy_with(options);
    
    // Non-blocking Warmup check
    let pool_clone = pool.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_secs(1)).await;
        match sqlx::query("SELECT 1").execute(&pool_clone).await {
            Ok(_) => println!("✅ Database Connection Established & Verified in background."),
            Err(e) => {
                eprintln!("⚠️ WARNING: Initial background ping failed (Normal during cold boot): {}", e);
            }
        }
    });
    
    pool
}
