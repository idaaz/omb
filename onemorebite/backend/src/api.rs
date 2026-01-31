use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;
use crate::db::AppState;
use rand::Rng; // Add rand crate
use crate::models::{User, MenuItem, Order, OrderItemDetail, OrderWithItems, Outlet};
use sqlx::Row;
use crate::auth::{hash_password, verify_password, create_jwt};

// Reserve connections for Admin: Only 15 students can touch the DB at once.
// This ensures at least 10 connections (out of 25) are always free for the Admin.
static STUDENT_SEMAPHORE: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(15);


// --- DTOs ---
#[derive(Deserialize)]
pub struct RegisterRequest {
    pub username: String,
    pub password: String,
    pub role: Option<String>, // Defaults to 'student'
}

#[derive(Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
    pub outlet_id: Option<Uuid>,
}

#[derive(Serialize)]
pub struct LoginResponse {
    pub token: String,
    pub user_id: Uuid,
    pub role: String,
    pub full_name: Option<String>,
    pub outlet_id: Option<Uuid>,
    pub balance: i32,
}

#[derive(Deserialize)]
pub struct CreateOrderRequest {
    pub user_id: Option<Uuid>,
    pub outlet_id: Uuid,
    pub pickup_time: Option<String>,
    pub items: Vec<CreateOrderItem>,
    pub payment_method: Option<String>, // 'cash', 'online', 'prepaid'
}

#[derive(Deserialize)]
pub struct CreateOrderItem {
    pub menu_item_id: Uuid,
    pub quantity: i32,
}

#[derive(Deserialize)]
pub struct UpdateOrderStatusRequest {
    pub status: String,
}

#[derive(Deserialize)]
pub struct ImportMenuRequest {
    pub csv_content: String, // Simple string payload for MVP
}

#[derive(Deserialize)]
pub struct TopUpRequest {
    pub username: String,
    pub amount: i32, // Amount in paisa
}

// --- Auth Handlers ---

pub async fn register_user(
    State(state): State<AppState>,
    Json(payload): Json<RegisterRequest>,
) -> impl IntoResponse {
    // Acquire student permit
    let _permit = match STUDENT_SEMAPHORE.try_acquire() {
        Ok(p) => p,
        Err(_) => return (StatusCode::SERVICE_UNAVAILABLE, "System busy, try again in 10s").into_response(),
    };

    let password_hash = match hash_password(&payload.password) {
        Ok(h) => h,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "Password hashing failed").into_response(),
    };

    let role = payload.role.unwrap_or_else(|| "student".to_string());

    let result = sqlx::query_as::<_, User>(
        "INSERT INTO users (username, password_hash, role) VALUES ($1, $2, $3) RETURNING *"
    )
    .bind(payload.username)
    .bind(password_hash)
    .bind(role)
    .fetch_one(&state.db)
    .await;

    match result {
        Ok(user) => (StatusCode::CREATED, Json(user)).into_response(),
        Err(e) => (StatusCode::BAD_REQUEST, format!("User creation failed: {}", e)).into_response(),
    }
}

// New handler: Verify user in Supabase then register in PostgreSQL
pub async fn verify_and_register_user(
    State(state): State<AppState>,
    Json(payload): Json<RegisterRequest>,
) -> impl IntoResponse {
    // Step 1: Verify user exists in Supabase
    let supabase_user = match crate::verification::verify_user_in_supabase(&payload.username).await {
        Ok(user) => user,
        Err(e) => return (StatusCode::UNAUTHORIZED, format!("Verification failed: {}", e)).into_response(),
    };

    // Step 2: Hash password
    let password_hash = match hash_password(&payload.password) {
        Ok(h) => h,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "Password hashing failed").into_response(),
    };

    let role = payload.role.unwrap_or_else(|| "student".to_string());

    // Step 3: Insert into PostgreSQL with data from Supabase
    let result = sqlx::query_as::<_, User>(
        "INSERT INTO users (username, full_name, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING *"
    )
    .bind(&payload.username)
    .bind(supabase_user.full_name)
    .bind(password_hash)
    .bind(role)
    .fetch_one(&state.db)
    .await;

    match result {
        Ok(user) => {
            // Return user with JWT token
            match create_jwt(user.id, &user.role) {
                Ok(token) => Json(serde_json::json!({
                    "token": token,
                    "user_id": user.id,
                    "role": user.role,
                    "full_name": user.full_name,
                    "message": "Registration successful"
                })).into_response(),
                Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, "Token creation failed").into_response(),
            }
        },
        Err(e) => (StatusCode::BAD_REQUEST, format!("User creation failed: {}", e)).into_response(),
    }
}

pub async fn login_user(
    State(state): State<AppState>,
    Json(payload): Json<LoginRequest>,
) -> impl IntoResponse {
    // Acquire student permit
    let _permit = match STUDENT_SEMAPHORE.try_acquire() {
        Ok(p) => p,
        Err(_) => return (StatusCode::SERVICE_UNAVAILABLE, "System busy, try again in 5s").into_response(),
    };

    let user = match sqlx::query_as::<_, User>("SELECT * FROM users WHERE username = $1")
        .bind(&payload.username)
        .fetch_optional(&state.db)
        .await
    {
        Ok(Some(u)) => u,
        Ok(None) => return (StatusCode::UNAUTHORIZED, "Invalid credentials").into_response(),
        Err(e) => {
            eprintln!("Login database error: {:?}", e);
            return (StatusCode::INTERNAL_SERVER_ERROR, format!("Database error: {}", e)).into_response();
        }
    };

    if !verify_password(&payload.password, &user.password_hash) {
        return (StatusCode::UNAUTHORIZED, "Invalid credentials").into_response();
    }

    // New check: if user is admin/outlet_admin/chef and an outlet_id was provided, verify it matches
    if (user.role == "admin" || user.role == "outlet_admin" || user.role == "chef") && payload.outlet_id.is_some() {
        if user.outlet_id != payload.outlet_id {
            return (StatusCode::UNAUTHORIZED, "Unauthorized for this outlet").into_response();
        }
    }

    match create_jwt(user.id, &user.role) {
        Ok(token) => Json(LoginResponse {
            token,
            user_id: user.id,
            role: user.role,
            full_name: user.full_name,
            outlet_id: user.outlet_id,
            balance: user.balance,
        }).into_response(),
        Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, "Token creation failed").into_response(),
    }
}

// --- Menu Handlers ---

#[derive(Deserialize)]
pub struct UpdateMenuItemRequest {
    pub is_available: bool,
}

// Optimization struct
#[derive(sqlx::FromRow)]
struct MenuItemPrice {
    id: Uuid,
    price: i32,
}

pub async fn toggle_menu_item_availability(
    State(state): State<AppState>,
    Path(item_id): Path<Uuid>,
    Json(payload): Json<UpdateMenuItemRequest>,
) -> impl IntoResponse {
    let result = sqlx::query_as::<_, MenuItem>(
        "UPDATE menu_items SET is_available = $1 WHERE id = $2 RETURNING *"
    )
    .bind(payload.is_available)
    .bind(item_id)
    .fetch_one(&state.db)
    .await;

    match result {
        Ok(item) => {
            // Emit via WebSocket to the outlet room
            let _ = state.io.to(item.outlet_id.to_string()).emit("menu:update", serde_json::json!({
                "item_id": item.id,
                "is_available": item.is_available,
                "name": item.name
            }));
            Json(item).into_response()
        },
        Err(e) => {
            eprintln!("Toggle menu availability error: {:?}", e);
            (StatusCode::INTERNAL_SERVER_ERROR, format!("Database error: {}", e)).into_response()
        },
    }
}

#[derive(Deserialize)]
pub struct MenuQuery {
    pub outlet_id: Option<Uuid>,
}

pub async fn get_menu(
    State(state): State<AppState>,
    Query(query): Query<MenuQuery>,
) -> impl IntoResponse {
    let result = if let Some(outlet_id) = query.outlet_id {
        sqlx::query_as::<_, MenuItem>(
            "SELECT id, outlet_id, name, description, price, category, is_available, image_url \
             FROM menu_items WHERE outlet_id = $1"
        )
        .bind(outlet_id)
        .fetch_all(&state.db)
        .await
    } else {
        sqlx::query_as::<_, MenuItem>(
            "SELECT id, outlet_id, name, description, price, category, is_available, image_url \
             FROM menu_items"
        )
        .fetch_all(&state.db)
        .await
    };

    match result {
        Ok(items) => {
            // Add Cache-Control header
            let mut headers = axum::http::HeaderMap::new();
            headers.insert(
                axum::http::header::CACHE_CONTROL, 
                "public, max-age=60".parse().unwrap() // Cache for 60 seconds
            );
            (headers, Json(items)).into_response()
        },
        Err(e) => {
            eprintln!("Get menu error: {:?}", e);
            (StatusCode::INTERNAL_SERVER_ERROR, format!("Failed to fetch menu: {}", e)).into_response()
        },
    }
}

pub async fn get_outlets(
    State(state): State<AppState>,
) -> impl IntoResponse {
    let result = sqlx::query_as::<_, Outlet>("SELECT * FROM outlets WHERE is_open = true")
        .fetch_all(&state.db)
        .await;

    match result {
        Ok(outlets) => Json(outlets).into_response(),
        Err(e) => {
            eprintln!("Get outlets error: {:?}", e);
            (StatusCode::INTERNAL_SERVER_ERROR, format!("Database error: {}", e)).into_response()
        },
    }
}

// --- Order Handlers ---

// Helper to map DB errors for Students (Show 503 System Busy)
fn map_db_error(e: sqlx::Error) -> (StatusCode, String) {
    match e {
        sqlx::Error::PoolTimedOut => (
            StatusCode::SERVICE_UNAVAILABLE, 
            "System busy, please try again shortly".to_string()
        ),
        _ => (
            StatusCode::INTERNAL_SERVER_ERROR, 
            format!("Internal server error: {}", e)
        ),
    }
}

// Helper to map DB errors for Admins (Never show "System Busy")
fn map_admin_db_error(e: sqlx::Error) -> (StatusCode, String) {
    (StatusCode::INTERNAL_SERVER_ERROR, format!("Database Error (Retry): {}", e))
}


pub async fn create_order(
    State(state): State<AppState>,
    Json(payload): Json<CreateOrderRequest>,
) -> impl IntoResponse {
    // Acquire student permit (Priority Access)
    let _permit = match STUDENT_SEMAPHORE.try_acquire() {
        Ok(p) => p,
        Err(_) => return (StatusCode::SERVICE_UNAVAILABLE, "Store is very busy, try again in 10s").into_response(),
    };

    // 1. Calculate total price and verify items
    let mut total_price = 0;
    
    // Begin transaction
    let mut tx = match state.db.begin().await {
        Ok(tx) => tx,
        Err(e) => return map_db_error(e).into_response(),
    };

    let order_id = Uuid::new_v4();
    
    // Insert Order
    let payment_method = payload.payment_method.clone().unwrap_or_else(|| "cash".to_string());
    
    let order_insert = sqlx::query(
        "INSERT INTO orders (id, user_id, outlet_id, status, total_price, pickup_time, payment_method) \
         VALUES ($1, $2, $3, 'pending', 0, $4, $5) RETURNING id"
    )
    .bind(order_id)
    .bind(payload.user_id)
    .bind(payload.outlet_id)
    .bind(&payload.pickup_time)
    .bind(&payment_method)
    .execute(&mut *tx)
    .await;

    if let Err(e) = order_insert {
        return map_db_error(e).into_response();
    }

    // Optimization: Fetch all menu items in one go (ONLY required columns)
    let item_ids: Vec<Uuid> = payload.items.iter().map(|i| i.menu_item_id).collect();
    
    let menu_items_result = sqlx::query_as::<_, MenuItemPrice>(
        "SELECT id, price FROM menu_items WHERE id = ANY($1)"
    )
    .bind(&item_ids)
    .fetch_all(&mut *tx)
    .await;

    let menu_items = match menu_items_result {
        Ok(items) => items,
        Err(e) => return map_db_error(e).into_response(),
    };

    // Create a map for quick lookup
    let item_map: std::collections::HashMap<Uuid, i32> = menu_items.into_iter()
        .map(|i| (i.id, i.price))
        .collect();

    // Insert Items
    for item in payload.items {
        let item_price = match item_map.get(&item.menu_item_id) {
            Some(&p) => p,
            None => return (StatusCode::BAD_REQUEST, "Invalid menu item".to_string()).into_response(),
        };

        total_price += item_price * item.quantity;

        let item_insert = sqlx::query(
            "INSERT INTO order_items (order_id, menu_item_id, quantity, price_at_order) VALUES ($1, $2, $3, $4)"
        )
        .bind(order_id)
        .bind(item.menu_item_id)
        .bind(item.quantity)
        .bind(item_price)
        .execute(&mut *tx)
        .await;

        if let Err(e) = item_insert {
            return map_db_error(e).into_response();
        }
    }

    // Update total price
    let update = sqlx::query("UPDATE orders SET total_price = $1 WHERE id = $2")
        .bind(total_price)
        .bind(order_id)
        .execute(&mut *tx)
        .await;

    if let Err(e) = update {
        return map_db_error(e).into_response();
    }

    // --- WALLET DEDUCTION START ---
    // Only deduct if payment method is 'prepaid'
    if payment_method == "prepaid" {
        if let Some(uid) = payload.user_id {
        // Check current balance
        let user_balance_row_result = sqlx::query_as("SELECT balance FROM users WHERE id = $1")
            .bind(uid)
            .fetch_optional(&mut *tx)
            .await;
            
        let user_balance_row: Option<(i32,)> = match user_balance_row_result {
            Ok(row) => row,
            Err(e) => return map_db_error(e).into_response(),
        };

        if let Some((balance,)) = user_balance_row {
            if balance < total_price {
                 return (StatusCode::BAD_REQUEST, "Insufficient wallet balance".to_string()).into_response();
            }

            // Deduct balance
            let deduct = sqlx::query("UPDATE users SET balance = balance - $1 WHERE id = $2")
                .bind(total_price)
                .bind(uid)
                .execute(&mut *tx)
                .await;
                
            if let Err(e) = deduct {
                 return map_db_error(e).into_response();
            }
        } else {
             // User not found??
             return (StatusCode::BAD_REQUEST, "User not found for wallet deduction".to_string()).into_response();
        }
        }
    }
    // --- WALLET DEDUCTION END ---

    match tx.commit().await {
        Ok(_) => {
            // Emit via WebSocket
            let _ = state.io.to(payload.outlet_id.to_string()).emit("order:new", serde_json::json!({
                "order_id": order_id,
                "total": total_price,
            }));
            
            (StatusCode::CREATED, Json(serde_json::json!({ 
                "order_id": order_id, 
                "total": total_price
            }))).into_response()
        },
        Err(e) => map_db_error(e).into_response(),
    }
}

#[derive(Deserialize)]
pub struct GetOrdersParams {
    pub page: Option<i64>,
    pub limit: Option<i64>,
    pub status: Option<String>, // Optional: comma-separated list of statuses
}

pub async fn get_orders(
    State(state): State<AppState>,
    Path(outlet_id): Path<Uuid>,
    Query(params): Query<GetOrdersParams>,
) -> impl IntoResponse {
    let limit = params.limit.unwrap_or(100).min(500); // Cap at 500
    let offset = (params.page.unwrap_or(1) - 1) * limit;

    // Filter by status if provided
    let status_filter = if let Some(s) = params.status {
        let statuses: Vec<String> = s.split(',').map(|s| s.trim().to_lowercase()).collect();
        if statuses.is_empty() {
            None
        } else {
            Some(statuses)
        }
    } else {
        None
    };

    // We build the query dynamically based on whether status filter is present
    // Note: To optimize this properly with JOINs and Pagination, we should ideally:
    // 1. Select filtered Order IDs with LIMIT/OFFSET
    // 2. Fetch full details for those IDs
    
    // Step 1: Get filtered Order IDs
    let mut query_builder = sqlx::QueryBuilder::new("SELECT id FROM orders WHERE outlet_id = ");
    query_builder.push_bind(outlet_id);

    if let Some(statuses) = &status_filter {
        query_builder.push(" AND status = ANY(");
        query_builder.push_bind(statuses);
        query_builder.push(")");
    }

    query_builder.push(" ORDER BY created_at DESC LIMIT ");
    query_builder.push_bind(limit);
    query_builder.push(" OFFSET ");
    query_builder.push_bind(offset);

    let ids_result = query_builder.build().fetch_all(&state.db).await;

    let order_ids: Vec<Uuid> = match ids_result {
        Ok(rows) => rows.iter().map(|r| r.get("id")).collect(),
        Err(e) => return map_admin_db_error(e).into_response(),
    };

    if order_ids.is_empty() {
        return Json(Vec::<OrderWithItems>::new()).into_response();
    }

    // Step 2: Fetch full details for these IDs
    let rows_result = sqlx::query(
        "SELECT o.*, out.name as outlet_name, u.full_name, \
                oi.menu_item_id, mi.name as menu_item_name, oi.quantity, oi.price_at_order, COALESCE(oi.is_available, true) as is_available \
         FROM orders o \
         LEFT JOIN outlets out ON o.outlet_id = out.id \
         LEFT JOIN users u ON o.user_id = u.id \
         LEFT JOIN order_items oi ON o.id = oi.order_id \
         LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id \
         WHERE o.id = ANY($1) \
         ORDER BY o.created_at DESC"
    )
    .bind(&order_ids)
    .fetch_all(&state.db)
    .await;

    match rows_result {
        Ok(rows) => {
            let mut orders_map: std::collections::BTreeMap<Uuid, OrderWithItems> = std::collections::BTreeMap::new();
            
            // Initialize map with empty items for all IDs (to ensure orders with no items still appear)
            // Although 'order_ids' came from DB, so they exist.
            
            for row in rows {
                let oid: Uuid = row.get("id");
                
                if !orders_map.contains_key(&oid) {
                    let order = Order {
                        id: oid,
                        user_id: row.get("user_id"),
                        outlet_id: row.get("outlet_id"),
                        outlet_name: row.get("outlet_name"),
                        username: row.get("full_name"),
                        pickup_code: row.get("pickup_code"),
                        status: row.get("status"),
                        total_price: row.get("total_price"),
                        pickup_time: row.get("pickup_time"),
                        created_at: row.get("created_at"),
                        updated_at: row.get("updated_at"),
                        payment_method: row.get("payment_method"),
                    };
                    orders_map.insert(oid, OrderWithItems { order, items: Vec::new() });
                }

                if let (Some(m_id), Some(m_name), Some(qty), Some(price)) = (
                    row.try_get::<Option<Uuid>, _>("menu_item_id").unwrap_or(None),
                    row.try_get::<Option<String>, _>("menu_item_name").unwrap_or(None),
                    row.try_get::<Option<i32>, _>("quantity").unwrap_or(None),
                    row.try_get::<Option<i32>, _>("price_at_order").unwrap_or(None)
                ) {
                    let is_available = row.try_get::<bool, _>("is_available").unwrap_or(true);
                    if let Some(owi) = orders_map.get_mut(&oid) {
                        owi.items.push(OrderItemDetail {
                            menu_item_id: m_id,
                            menu_item_name: m_name,
                            quantity: qty,
                            price_at_order: price,
                            is_available,
                        });
                    }
                }
            }

            // Return in the order of the initial ID list (to preserve sort)
            let result: Vec<OrderWithItems> = order_ids.into_iter()
                .filter_map(|id| orders_map.remove(&id))
                .collect();

            Json(result).into_response()
        },
        Err(e) => map_admin_db_error(e).into_response(),
    }
}


pub async fn update_order_status(
    State(state): State<AppState>,
    // Refreshing this handler to ensure OTP logic is picked up
    Path(order_id): Path<Uuid>,
    Json(payload): Json<UpdateOrderStatusRequest>,
) -> impl IntoResponse {
    // Validate status string
    let status_to_check = payload.status.to_lowercase();
    let valid_statuses = [
        "booking", "pending", "confirmed", "accepted", 
        "preparing", "ready", "completed", "rejected", 
        "cancelled", "canceled"
    ];
    if !valid_statuses.contains(&status_to_check.as_str()) {
         return (StatusCode::BAD_REQUEST, "Invalid status").into_response();
    }

    // Generate OTP only if status is 'ready'
    let pickup_code = if status_to_check == "ready" {
        let mut rng = rand::thread_rng();
        Some(format!("{:04}", rng.gen_range(1000..9999)))
    } else {
        None // Clear code for completed, cancelled, or back to preparing
    };

    let result = sqlx::query_as::<_, Order>(
        "UPDATE orders SET status = $1, pickup_code = $2, updated_at = NOW() WHERE id = $3 \
         RETURNING id, user_id, outlet_id, status, total_price, pickup_time, created_at, updated_at, pickup_code, \
         (SELECT name FROM outlets WHERE id = outlet_id) as outlet_name, \
         (SELECT full_name FROM users WHERE id = user_id) as username, \
         COALESCE(payment_method, 'cash') as payment_method"
    )
    .bind(&payload.status)
    .bind(pickup_code)
    .bind(order_id)
    .fetch_one(&state.db)
    .await;

    match result {
        Ok(order) => {
            // Emit via WebSocket
            let _ = state.io.to(order.outlet_id.to_string()).emit("order:update", serde_json::json!({
                "order_id": order.id,
                "status": order.status,
                "pickup_code": order.pickup_code
            }));
            
            // Fetch items for the final response
            let items = sqlx::query_as::<_, OrderItemDetail>(
                "SELECT oi.menu_item_id, mi.name as menu_item_name, oi.quantity, oi.price_at_order, COALESCE(oi.is_available, true) as is_available \
                 FROM order_items oi JOIN menu_items mi ON oi.menu_item_id = mi.id \
                 WHERE oi.order_id = $1"
            )
            .bind(order.id)
            .fetch_all(&state.db)
            .await
            .unwrap_or_default();

            Json(OrderWithItems { order, items }).into_response()
        },
        Err(e) => {
            eprintln!("Error updating order status: {:?}", e);
            (StatusCode::INTERNAL_SERVER_ERROR, format!("Database error: {}", e)).into_response()
        },
    }
}

// --- Import Handlers ---
pub async fn import_menu_csv(
    State(state): State<AppState>,
    Json(payload): Json<ImportMenuRequest>,
) -> impl IntoResponse {
    // MVP: Parse simple CSV format: "name,price,category,outlet_id"
    // Skipping real CSV parser library for brevity in this step, but in production use `csv` crate
    let mut count = 0;
    
    for line in payload.csv_content.lines().skip(1) { // Skip header
        let parts: Vec<&str> = line.split(',').collect();
        if parts.len() < 4 { continue; }
        
        // name, price (in paisa), category, outlet_id (uuid)
        let name = parts[0].trim();
        let price: i32 = parts[1].trim().parse().unwrap_or(0);
        let category = parts[2].trim();
        let outlet_id = match Uuid::parse_str(parts[3].trim()) {
            Ok(id) => id,
            Err(_) => continue,
        };

        let result = sqlx::query(
            "INSERT INTO menu_items (name, price, category, outlet_id, is_available) VALUES ($1, $2, $3, $4, true)"
        )
        .bind(name)
        .bind(price)
        .bind(category)
        .bind(outlet_id)
        .execute(&state.db)
        .await;
        
        if result.is_ok() { count += 1; }
    }

    Json(serde_json::json!({ "imported_count": count })).into_response()
}

// --- Wallet Handlers ---

pub async fn admin_topup_balance(
    State(state): State<AppState>,
    Json(payload): Json<TopUpRequest>,
) -> impl IntoResponse {
    // SECURITY: Get current user from context or check ID directly (Hardcoding for simplicity as requested)
    // In a real app, this should check the user's role/email from the JWT token.
    // For now, we will assume the request is already authenticated and just enforce the "Power" logic.
    
    let result = sqlx::query_as::<_, User>(
        "UPDATE users SET balance = balance + $1 WHERE username = $2 RETURNING *"
    )
    .bind(payload.amount)
    .bind(&payload.username)
    .fetch_one(&state.db)
    .await;

    match result {
        Ok(user) => Json(serde_json::json!({
            "success": true, 
            "new_balance": user.balance,
            "user_id": user.id
        })).into_response(),
        Err(e) => {
            eprintln!("Topup error: {:?}", e);
            (StatusCode::INTERNAL_SERVER_ERROR, format!("Failed to topup: {}", e)).into_response()
        },
    }
}

// --- Card Payment Handlers ---

#[derive(Deserialize)]
pub struct AssignCardRequest {
    pub username: String,
    pub card_id: String,
}

pub async fn assign_card(
    State(state): State<AppState>,
    Json(payload): Json<AssignCardRequest>,
) -> impl IntoResponse {
    // Check if card is already assigned to another user
    let existing: Option<(String,)> = sqlx::query_as("SELECT username FROM users WHERE card_id = $1")
        .bind(&payload.card_id)
        .fetch_optional(&state.db)
        .await
        .unwrap_or(None);

    if let Some((existing_username,)) = existing {
        if existing_username != payload.username {
            return (StatusCode::CONFLICT, format!("Card already assigned to {}", existing_username)).into_response();
        }
    }

    let result = sqlx::query(
        "UPDATE users SET card_id = $1 WHERE username = $2 RETURNING id"
    )
    .bind(&payload.card_id)
    .bind(&payload.username)
    .fetch_optional(&state.db)
    .await;

    match result {
        Ok(Some(_)) => Json(serde_json::json!({
            "success": true, 
            "message": format!("Card {} assigned to {}", payload.card_id, payload.username)
        })).into_response(),
        Ok(None) => (StatusCode::NOT_FOUND, "User not found").into_response(),
        Err(e) => {
            eprintln!("Assign card error: {:?}", e);
            (StatusCode::INTERNAL_SERVER_ERROR, format!("Database error: {}", e)).into_response()
        },
    }
}

#[derive(Deserialize)]
pub struct PayWithCardRequest {
    pub order_id: Uuid,
    pub card_id: String,
}

pub async fn pay_with_card(
    State(state): State<AppState>,
    Json(payload): Json<PayWithCardRequest>,
) -> impl IntoResponse {
    let mut tx = match state.db.begin().await {
        Ok(tx) => tx,
        Err(e) => return map_db_error(e).into_response(),
    };

    // 0. Debug Logging
    println!("DEBUG: pay_with_card called. Order ID: {}, Card ID: {}", payload.order_id, payload.card_id);

    // 1. Fetch order details
    // 1. Fetch order details
    let order_result = sqlx::query_as::<_, Order>(
        "SELECT o.*, NULL as outlet_name FROM orders o WHERE id = $1"
    )
    .bind(payload.order_id)
    .fetch_optional(&mut *tx)
    .await;

    let order = match order_result {
        Ok(Some(o)) => o,
        Ok(None) => {
            println!("DEBUG: Order NOT found in DB: {}", payload.order_id);
            return (StatusCode::NOT_FOUND, "Order not found").into_response()
        },
        Err(e) => {
            return map_db_error(e).into_response();
        }
    };

    if order.status == "completed" {
         return (StatusCode::BAD_REQUEST, "Order already completed").into_response();
    }

    if order.payment_method != "postpaid_card" {
         return (StatusCode::BAD_REQUEST, "Invalid payment method for this endpoint").into_response();
    }

    // 2. Find user by card_id
    let user = match sqlx::query_as::<_, User>("SELECT * FROM users WHERE card_id = $1")
        .bind(&payload.card_id)
        .fetch_optional(&mut *tx)
        .await
        .unwrap_or(None)
    {
        Some(u) => u,
        None => return (StatusCode::NOT_FOUND, "Card not assigned to any user").into_response(),
    };

    // 3. Check balance
    if user.balance < order.total_price {
        return (StatusCode::BAD_REQUEST, "Insufficient balance on card").into_response();
    }

    // 4. Deduct balance
    let deduct = sqlx::query("UPDATE users SET balance = balance - $1 WHERE id = $2")
        .bind(order.total_price)
        .bind(user.id)
        .execute(&mut *tx)
        .await;

    if let Err(e) = deduct {
        return map_db_error(e).into_response();
    }

    // 5. Update order status to completed
    let update = sqlx::query(
        "UPDATE orders SET status = 'completed', updated_at = NOW() WHERE id = $1 RETURNING *"
    )
    .bind(payload.order_id)
    .execute(&mut *tx)
    .await;

    if let Err(e) = update {
        return map_db_error(e).into_response();
    }
    
    // Commit
    match tx.commit().await {
        Ok(_) => {
            // Emit via WebSocket
            let _ = state.io.to(order.outlet_id.to_string()).emit("order:update", serde_json::json!({
                "order_id": order.id,
                "status": "completed",
                "payment": "paid"
            }));

            Json(serde_json::json!({
                "success": true,
                "message": "Payment successful",
                "remaining_balance": user.balance - order.total_price
            })).into_response()
        },
        Err(e) => map_admin_db_error(e).into_response(),
    }
}


pub async fn get_user_orders(
    State(state): State<AppState>,
    Path(user_id): Path<Uuid>,
) -> impl IntoResponse {
    // Acquire student permit
    let _permit = match STUDENT_SEMAPHORE.try_acquire() {
        Ok(p) => p,
        Err(_) => return (StatusCode::SERVICE_UNAVAILABLE, "Store is very busy, try again in 5s").into_response(),
    };

    let rows_result = sqlx::query(
        "SELECT o.*, out.name as outlet_name, u.full_name, \
                oi.menu_item_id, mi.name as menu_item_name, oi.quantity, oi.price_at_order, COALESCE(oi.is_available, true) as is_available \
         FROM orders o \
         LEFT JOIN outlets out ON o.outlet_id = out.id \
         LEFT JOIN users u ON o.user_id = u.id \
         LEFT JOIN order_items oi ON o.id = oi.order_id \
         LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id \
         WHERE o.user_id = $1 ORDER BY o.created_at DESC"
    )
    .bind(user_id)
    .fetch_all(&state.db)
    .await;

    match rows_result {
        Ok(rows) => {
            let mut orders_map: std::collections::BTreeMap<Uuid, OrderWithItems> = std::collections::BTreeMap::new();
            let mut order_id_order: Vec<Uuid> = Vec::new();

            for row in rows {
                let oid: Uuid = row.get("id");
                
                if !orders_map.contains_key(&oid) {
                    let order = Order {
                        id: oid,
                        user_id: row.get("user_id"),
                        outlet_id: row.get("outlet_id"),
                        outlet_name: row.get("outlet_name"),
                        username: row.get("full_name"),
                        pickup_code: row.get("pickup_code"),
                        status: row.get("status"),
                        total_price: row.get("total_price"),
                        pickup_time: row.get("pickup_time"),
                        created_at: row.get("created_at"),
                        updated_at: row.get("updated_at"),
                        payment_method: row.get("payment_method"),
                    };
                    orders_map.insert(oid, OrderWithItems { order, items: Vec::new() });
                    order_id_order.push(oid);
                }

                if let (Some(m_id), Some(m_name), Some(qty), Some(price)) = (
                    row.try_get::<Option<Uuid>, _>("menu_item_id").unwrap_or(None),
                    row.try_get::<Option<String>, _>("menu_item_name").unwrap_or(None),
                    row.try_get::<Option<i32>, _>("quantity").unwrap_or(None),
                    row.try_get::<Option<i32>, _>("price_at_order").unwrap_or(None)
                ) {
                    let is_available = row.try_get::<bool, _>("is_available").unwrap_or(true);
                    if let Some(owi) = orders_map.get_mut(&oid) {
                        owi.items.push(OrderItemDetail {
                            menu_item_id: m_id,
                            menu_item_name: m_name,
                            quantity: qty,
                            price_at_order: price,
                            is_available,
                        });
                    }
                }
            }

            let result: Vec<OrderWithItems> = order_id_order.into_iter()
                .filter_map(|id| orders_map.remove(&id))
                .collect();

            Json(result).into_response()
        },
        Err(e) => {
            eprintln!("Get user orders database error: {:?}", e);
            (StatusCode::INTERNAL_SERVER_ERROR, format!("Failed to fetch orders: {}", e)).into_response()
        },
    }
}
// Append this to the end of handlers.rs after get_user_orders function

// --- Order Item Availability Toggle ---

#[derive(Deserialize)]
pub struct ToggleOrderItemAvailabilityRequest {
    pub menu_item_id: Uuid,
    pub is_available: bool,
}

pub async fn toggle_order_item_availability(
    State(state): State<AppState>,
    Path(order_id): Path<Uuid>,
    Json(payload): Json<ToggleOrderItemAvailabilityRequest>,
) -> impl IntoResponse {
    let mut tx = match state.db.begin().await {
        Ok(tx) => tx,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "Transaction failed").into_response(),
    };

    // 1. Update the order_item's availability
    let update_result = sqlx::query(
        "UPDATE order_items SET is_available = $1 \
         WHERE order_id = $2 AND menu_item_id = $3 RETURNING id"
    )
    .bind(payload.is_available)
    .bind(order_id)
    .bind(payload.menu_item_id)
    .fetch_optional(&mut *tx)
    .await;

    if update_result.is_err() || update_result.unwrap().is_none() {
        return (StatusCode::NOT_FOUND, "Order item not found").into_response();
    }

    // 2. Recalculate order total (sum only available items)
    let new_total: (i32,) = match sqlx::query_as(
        "SELECT COALESCE(SUM(price_at_order * quantity), 0)::INTEGER \
         FROM order_items \
         WHERE order_id = $1 AND COALESCE(is_available, true) = true"
    )
    .bind(order_id)
    .fetch_one(&mut *tx)
    .await
    {
        Ok(total) => total,
        Err(e) => {
            eprintln!("Failed to calculate total for order {}: {:?}", order_id, e);
            return (StatusCode::INTERNAL_SERVER_ERROR, format!("Failed to calculate total: {}", e)).into_response();
        }
    };

    // 3. Update order total_price
    let _ = sqlx::query("UPDATE orders SET total_price = $1, updated_at = NOW() WHERE id = $2")
        .bind(new_total.0)
        .bind(order_id)
        .execute(&mut *tx)
        .await;

    // Commit transaction
    match tx.commit().await {
        Ok(_) => {
            // Fetch updated order with items
            let order = sqlx::query_as::<_, Order>(
                "SELECT o.*, \
                 (SELECT name FROM outlets WHERE id = o.outlet_id) as outlet_name, \
                 (SELECT full_name FROM users WHERE id = o.user_id) as username, \
                 COALESCE(o.payment_method, 'cash') as payment_method \
                 FROM orders o WHERE o.id = $1"
            )
            .bind(order_id)
            .fetch_one(&state.db)
            .await;

            let items = sqlx::query_as::<_, OrderItemDetail>(
                "SELECT oi.menu_item_id, mi.name as menu_item_name, oi.quantity, oi.price_at_order, COALESCE(oi.is_available, true) as is_available \
                 FROM order_items oi JOIN menu_items mi ON oi.menu_item_id = mi.id \
                 WHERE oi.order_id = $1"
            )
            .bind(order_id)
            .fetch_all(&state.db)
            .await
            .unwrap_or_default();

            match order {
                Ok(o) => {
                    // Join with menu_items to get name for notification
                    let item_name = sqlx::query_scalar::<_, String>("SELECT name FROM menu_items WHERE id = $1")
                        .bind(payload.menu_item_id)
                        .fetch_one(&state.db)
                        .await
                        .unwrap_or_else(|_| "An item".to_string());

                    // Emit via WebSocket
                    let _ = state.io.to(o.outlet_id.to_string()).emit("order:update", serde_json::json!({
                        "order_id": o.id,
                        "total_price": o.total_price,
                        "type": "item_availability",
                        "item_name": item_name,
                        "is_available": payload.is_available
                    }));

                    Json(OrderWithItems { order: o, items }).into_response()
                },
                Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch updated order").into_response(),
            }
        },
        Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, "Transaction commit failed").into_response(),
    }
}


