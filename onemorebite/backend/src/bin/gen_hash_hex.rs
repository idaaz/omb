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
    
    for b in password_hash.as_bytes() {
        print!("{:02x}", b);
    }
    println!();
}
