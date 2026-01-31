use argon2::{
    password_hash::{PasswordHasher, SaltString},
    Argon2,
};

fn main() {
    let password = "asdf jkl;";
    // Using a simpler salt "salt1234" -> "c2FsdDEyMzQ="
    let salt = SaltString::from_b64("c2FsdDEyMzQ=").expect("valid salt");
    let argon2 = Argon2::default();
    let hash_result = argon2.hash_password(password.as_bytes(), &salt);
    
    match hash_result {
        Ok(hash) => {
            let hash_str = hash.to_string();
            println!("---CLEAN_HASH_START---");
            println!("{}", hash_str);
            println!("---CLEAN_HASH_END---");
        },
        Err(e) => println!("Error hashing: {}", e),
    }
}
