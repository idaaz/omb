use argon2::{
    password_hash::{PasswordHasher, SaltString},
    Argon2,
};

fn main() {
    let password = "asdf jkl;";
    let salt = SaltString::from_b64("c29tZXNhbHQ").unwrap();
    let argon2 = Argon2::default();
    let password_hash = argon2
        .hash_password(password.as_bytes(), &salt)
        .unwrap()
        .to_string();
    
    println!("HASH_FULL:{}", password_hash);
    
    // Print in chunks to be safe
    let bytes = password_hash.as_bytes();
    for i in (0..bytes.len()).step_by(20) {
        let end = std::cmp::min(i + 20, bytes.len());
        println!("CHUNK:{}:{}", i, &password_hash[i..end]);
    }
}
