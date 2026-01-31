use sqlx::postgres::PgPoolOptions;
use argon2::{
    password_hash::{rand_core::OsRng, PasswordHasher, SaltString},
    Argon2,
};
use std::env;
use uuid::Uuid;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenv::dotenv().ok();
    let database_url = env::var("DATABASE_URL").expect("DATABASE_URL must be set");
    let pool = PgPoolOptions::new()
        .max_connections(5)
        .connect(&database_url)
        .await?;

    let admins = [
        ("o1@np.edu", "asdf jkl;", Some("00000000-0000-0000-0000-000000000000")),
        ("o2@np.edu", "asdf jkl;", Some("11111111-1111-1111-1111-111111111111")),
        ("o3@np.edu", "asdf jkl;", Some("22222222-2222-2222-2222-222222222222")),
        ("o4@np.edu", "asdf jkl;", Some("33333333-3333-3333-3333-333333333333")),
        ("o5@np.edu", "asdf jkl;", Some("44444444-4444-4444-4444-444444444444")),
    ];

    let argon2 = Argon2::default();

    for (email, password, outlet_id) in admins {
        let salt = SaltString::generate(&mut OsRng);
        let password_hash = argon2
            .hash_password(password.as_bytes(), &salt)
            .map_err(|e| e.to_string())?
            .to_string();

        let outlet_uuid = outlet_id.map(|s| Uuid::parse_str(s).unwrap());

        let result = sqlx::query(
            "INSERT INTO users (id, username, full_name, password_hash, role, outlet_id) VALUES ($1, $2, $3, $4, 'admin', $5) ON CONFLICT (username) DO UPDATE SET password_hash = $4, outlet_id = $5"
        )
        .bind(Uuid::new_v4())
        .bind(email)
        .bind("Admin User")
        .bind(password_hash)
        .bind(outlet_uuid)
        .execute(&pool)
        .await;

        match result {
            Ok(_) => println!("Created/Updated admin: {} (Outlet: {:?})", email, outlet_id),
            Err(e) => println!("Failed to create admin {}: {}", email, e),
        }
    }

    Ok(())
}
