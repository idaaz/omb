import subprocess
import os
import re

def update_sql():
    # Run the rust verification script
    result = subprocess.run(['cargo', 'run', '--bin', 'verify_hash'], 
                           cwd='e:/one more bite/backend', 
                           capture_output=True, text=True)
    
    output = result.stdout
    match = re.search(r'VERIFIED_HASH:(.*)', output)
    if not match:
        print("Could not find hash in output:", output)
        return

    full_hash = match.group(1).strip()
    print(f"Captured Hash Length: {len(full_hash)}")

    sql_path = 'C:/Users/alsth/.gemini/antigravity/brain/64aab836-aba4-4f50-a5f8-9fc357772aff/admin_users_migration.sql'
    
    with open(sql_path, 'r') as f:
        content = f.read()

    # Replace the password parts
    new_content = re.sub(r"'\$argon2id\$[^']+'", f"'{full_hash}'", content)
    
    with open(sql_path, 'w') as f:
        f.write(new_content)
    
    print("Successfully updated SQL file with hash.")

if __name__ == "__main__":
    update_sql()
