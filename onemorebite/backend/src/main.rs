mod db;
mod models;
mod auth;
mod api;
mod ws;
mod verification;

use axum::{
    routing::{get, post, patch, put},
    Router,
    response::IntoResponse,
    Json,
};
use tower_http::{
    cors::{CorsLayer, AllowOrigin},
};
use axum::http::{Method, HeaderName, HeaderValue, HeaderMap};
use std::str::FromStr;
use dotenv::dotenv;
use std::net::SocketAddr;
use tracing_subscriber;
use crate::db::{init_db, AppState};

#[tokio::main]
async fn main() {
    dotenv().ok();
    tracing_subscriber::fmt::init();

    let pool = init_db().await;
    let (socket_layer, io) = ws::create_ws_layer();

    let app_state = AppState { 
        db: pool,
        io: io, 
    };

    // Store io in state if needed, or just use layer
    // For now we might need to share `io` with handlers to emit events. 
    // Ideally update AppState to include `io`.
    
    // Configure CORS explicitly to allow requests from the frontend domain
    // Using explicit configuration to ensure CORS headers are properly set
    // Note: When allow_credentials is true, we cannot use wildcard (*) for origin
    // We need to specify exact origins
    let allowed_origins: Vec<HeaderValue> = vec![
        "https://alsonstha.com.np",
        "https://www.alsonstha.com.np",
        "https://admin.alsonstha.com.np",
        "https://ad.alsonstha.com.np",
        "https://onemorebite.onrender.com",
        "http://localhost:5173", // Vite default dev server
        "http://localhost:3000",
        "http://localhost:8080", // Python http.server
        "http://127.0.0.1:5173",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:8080", // Python http.server
    ]
    .into_iter()
    .map(|s| HeaderValue::from_str(s).unwrap())
    .collect();
    
    println!("CORS configured for origins:");
    for origin in &allowed_origins {
        println!("  - {}", origin.to_str().unwrap_or("(invalid)"));
    }
    
    let cors_layer = CorsLayer::new()
        .allow_origin(AllowOrigin::list(allowed_origins.clone()))
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::DELETE,
            Method::OPTIONS,
            Method::PATCH,
        ])
        .allow_headers([
            HeaderName::from_str("content-type").unwrap(),
            HeaderName::from_str("authorization").unwrap(),
            HeaderName::from_str("accept").unwrap(),
            HeaderName::from_str("accept-language").unwrap(),
            HeaderName::from_str("cache-control").unwrap(),
        ])
        .allow_credentials(true)
        .expose_headers([
            HeaderName::from_str("content-type").unwrap(),
            HeaderName::from_str("authorization").unwrap(),
        ])
        .max_age(std::time::Duration::from_secs(3600)); // Cache preflight for 1 hour


    let app = Router::new()
        .route("/health", get(health_check))
        .route("/api/cors-test", get(cors_test))
        .route("/api/auth/register", post(api::register_user))
        .route("/api/auth/verify-and-register", post(api::verify_and_register_user))
        .route("/api/auth/login", post(api::login_user))
        .route("/api/menu", get(api::get_menu))
        .route("/api/menu/:item_id", put(api::toggle_menu_item_availability))
        .route("/api/outlets", get(api::get_outlets))
        .route("/api/orders", post(api::create_order))
        .route("/api/orders/:order_id", patch(api::update_order_status))
        .route("/api/orders/:order_id/item-availability", patch(api::toggle_order_item_availability))
        .route("/api/orders/outlet/:outlet_id", get(api::get_orders))
        .route("/api/orders/user/:user_id", get(api::get_user_orders))
        .route("/api/admin/topup", post(api::admin_topup_balance))
        .route("/api/admin/assign-card", post(api::assign_card))
        .route("/api/admin/import-menu", post(api::import_menu_csv))
        .route("/api/orders/pay-with-card", post(api::pay_with_card))
        .layer(socket_layer)
        .layer(cors_layer) // Apply CORS layer last (outermost) to wrap all responses
        .layer(tower_http::trace::TraceLayer::new_for_http())
        .layer(tower_http::request_id::SetRequestIdLayer::x_request_id(
            tower_http::request_id::MakeRequestUuid,
        ))
        .with_state(app_state);

    let host = std::env::var("SERVER_HOST").unwrap_or_else(|_| "0.0.0.0".to_string());
    let port = std::env::var("SERVER_PORT").unwrap_or_else(|_| "3000".to_string());
    let addr_str = format!("{}:{}", host, port);
    let addr: SocketAddr = addr_str.parse().expect("Invalid address");

    tracing::info!("listening on {}", addr);
    let listener = tokio::net::TcpListener::bind(&addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}



async fn health_check() -> &'static str {
    "OK"
}

async fn cors_test(headers: HeaderMap) -> impl IntoResponse {
    use serde_json::json;
    
    let origin = headers
        .get("origin")
        .and_then(|h| h.to_str().ok())
        .unwrap_or("(no origin header)");
    
    tracing::info!("CORS test endpoint called with origin: {}", origin);
    
    Json(json!({
        "status": "ok",
        "message": "CORS test endpoint",
        "received_origin": origin,
        "timestamp": chrono::Utc::now().to_rfc3339()
    }))
}

