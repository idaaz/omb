use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};

fn main() {
    let password = "asdf jkl;";
    let salt = SaltString::generate(&mut OsRng);
    let argon2 = Argon2::default();
    
    let hash = argon2.hash_password(password.as_bytes(), &salt).expect("hashing failed").to_string();
    
    // Internal verification
    let parsed_hash = PasswordHash::new(&hash).expect("failed to parse hash back");
    let is_ok = argon2.verify_password(password.as_bytes(), &parsed_hash).is_ok();
    
    if is_ok {
        println!("VERIFIED_HASH:{}", hash);
    } else {
        println!("ERROR: Verification failed internally");
    }
}
