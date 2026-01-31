// Add this after the pay_with_card handler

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
        "SELECT COALESCE(SUM(price_at_order * quantity), 0) \
         FROM order_items \
         WHERE order_id = $1 AND COALESCE(is_available, true) = true"
    )
    .bind(order_id)
    .fetch_one(&mut *tx)
    .await
    {
        Ok(total) => total,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "Failed to calculate total").into_response(),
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
                "SELECT o.*, NULL as outlet_name, NULL as username FROM orders o WHERE id = $1"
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
                    // Emit via WebSocket
                    let _ = state.io.to(o.outlet_id.to_string()).emit("order:update", serde_json::json!({
                        "order_id": o.id,
                        "total_price": o.total_price,
                    }));

                    Json(OrderWithItems { order: o, items }).into_response()
                },
                Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch updated order").into_response(),
            }
        },
        Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, "Transaction commit failed").into_response(),
    }
}
