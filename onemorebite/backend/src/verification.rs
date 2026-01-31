use serde::{Deserialize, Serialize};
use std::env;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SupabaseUser {
    pub student_id: Option<String>,
    pub email: Option<String>,
    pub full_name: Option<String>,
}

// Separate struct for deserializing from Supabase JSON
#[derive(Debug, Deserialize)]
struct SupabaseUserRow {
    email: Option<String>,
    name: Option<String>, // Supabase has 'name', not 'full_name'
}

// No wrapper needed, Supabase returns an array directly
pub async fn verify_user_in_supabase(student_id: &str) -> Result<SupabaseUser, String> {
    let supabase_url = env::var("SUPABASE_URL")
        .map_err(|_| "SUPABASE_URL not set".to_string())?;
    let supabase_key = env::var("SUPABASE_ANON_KEY")
        .map_err(|_| "SUPABASE_ANON_KEY not set".to_string())?;

    let client = reqwest::Client::new();
    
    // Query Supabase REST API - search in email field since it contains student ID
    // Format: np01cp44250150@...
    let url = format!("{}/rest/v1/user_details?email=ilike.{}*&select=*", supabase_url, student_id);
    
    let response = client
        .get(&url)
        .header("apikey", &supabase_key)
        .header("Authorization", format!("Bearer {}", &supabase_key))
        .send()
        .await
        .map_err(|e| format!("Supabase request failed: {}", e))?;

    if !response.status().is_success() {
        return Err(format!("Supabase returned status: {}", response.status()));
    }

    let supabase_users: Vec<SupabaseUserRow> = response
        .json()
        .await
        .map_err(|e| format!("Failed to parse Supabase response: {}", e))?;

    if supabase_users.is_empty() {
        return Err("User not found in verification database".to_string());
    }

    // Extract student ID from email and use name field
    let user_data = &supabase_users[0];
    let email = user_data.email.clone();
    let full_name = user_data.name.clone(); // 'name' field from Supabase
    
    Ok(SupabaseUser {
        student_id: Some(student_id.to_string()),
        email,
        full_name,
    })
}
