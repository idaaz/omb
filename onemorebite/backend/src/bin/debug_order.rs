use sqlx::postgres::PgPoolOptions;
use uuid::Uuid;
use std::env;
use dotenv::dotenv;
use chrono::{DateTime, Utc};
use serde::{Serialize, Deserialize};

#[derive(Debug, Serialize, Deserialize, sqlx::FromRow)]
pub struct Order {
    pub id: Uuid,
    pub user_id: Option<Uuid>,
    pub outlet_id: Uuid,
    pub outlet_name: Option<String>,
    pub total_price: i32,
    pub status: String,
    pub created_at: Option<DateTime<Utc>>,
    pub updated_at: Option<DateTime<Utc>>,
    pub pickup_time: Option<String>,
}

#[tokio::main]
async fn main() {
    dotenv().ok();
    let database_url = env::var("DATABASE_URL").expect("DATABASE_URL must be set");
    let pool = PgPoolOptions::new()
        .max_connections(5)
        .connect(&database_url)
        .await
        .expect("Failed to create pool");

    let order_id = Uuid::parse_str("bec96d2a-949e-42db-97ef-4769847fa5bd").expect("Invalid UUID");
    println!("Fetching order: {}", order_id);

    let result = sqlx::query_as::<_, Order>(
        "SELECT * FROM orders WHERE id = $1"
    )
    .bind(order_id)
    .fetch_one(&pool)
    .await;

    match result {
        Ok(order) => println!("Success: {:?}", order),
        Err(e) => eprintln!("Error: {:?}", e),
    }

    // Also test Update query
    println!("Testing Update...");
    let update_result = sqlx::query_as::<_, Order>(
        "UPDATE orders SET status = 'confirmed', updated_at = NOW() WHERE id = $1 RETURNING *"
    )
    .bind(order_id)
    .fetch_one(&pool)
    .await;

    match update_result {
        Ok(order) => println!("Update Success: {:?}", order),
        Err(e) => eprintln!("Update Error: {:?}", e),
    }
}
