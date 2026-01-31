use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;
use chrono::{DateTime, Utc};

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct User {
    pub id: Uuid,
    pub username: String,
    pub full_name: Option<String>,
    #[serde(skip_serializing)]
    pub password_hash: String,
    pub role: String, // 'student', 'admin', 'outlet_admin', 'chef'
    pub outlet_id: Option<Uuid>,
    #[sqlx(default)]
    pub balance: i32,
    #[sqlx(default)]
    pub card_id: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct Outlet {
    pub id: Uuid,
    pub name: String,
    pub location: Option<String>,
    pub is_open: bool,
}

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct MenuItem {
    pub id: Uuid,
    pub outlet_id: Uuid,
    pub name: String,
    pub description: Option<String>,
    pub price: i32,
    pub category: String,
    pub is_available: bool,
    pub image_url: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct Order {
    pub id: Uuid,
    pub user_id: Option<Uuid>,
    pub outlet_id: Uuid,
    pub outlet_name: Option<String>,
    pub username: Option<String>,
    pub pickup_code: Option<String>,
    pub status: String, // 'pending', 'accepted', 'preparing', 'ready', 'completed', 'rejected'
    pub total_price: i32,
    pub pickup_time: Option<String>,
    pub created_at: Option<DateTime<Utc>>,
    pub updated_at: Option<DateTime<Utc>>,
    pub payment_method: String,
}

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct OrderItem {
    pub id: Uuid,
    pub order_id: Uuid,
    pub menu_item_id: Uuid,
    pub quantity: i32,
    pub price_at_order: i32,
}

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct OrderItemDetail {
    pub menu_item_id: Uuid,
    pub menu_item_name: String,
    pub quantity: i32,
    pub price_at_order: i32,
    #[sqlx(default)]
    pub is_available: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct OrderWithItems {
    #[serde(flatten)]
    pub order: Order,
    pub items: Vec<OrderItemDetail>,
}
