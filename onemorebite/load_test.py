import concurrent.futures
import urllib.request
import urllib.error
import json
import time
import sys

# --- CONFIGURATION (EDIT THESE) ---
BASE_URL = "https://alsonstha.com.np"  # Base API URL
# Login Credentials (Leave empty to skip auth)
USERNAME = "np01ai4a250027"  
PASSWORD = "asdf jkl;" 

# Default endpoint if NO auth is used (Public DB hit)
DEFAULT_PUBLIC_ENDPOINT = "/api/menu" 

# Target Settings
CONCURRENT_REQUESTS = 150
TOTAL_REQUESTS = 300

def login(base_url, username, password):
    """Logs in and returns (token, user_id)."""
    print(f"🔑 Attempting to login as '{username}'...")
    url = f"{base_url}/api/auth/login"
    data = json.dumps({"username": username, "password": password, "outlet_id": None}).encode('utf-8')
    
    try:
        req = urllib.request.Request(
            url, 
            data=data,
            headers={'Content-Type': 'application/json'}
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            if response.getcode() == 200:
                body = json.loads(response.read().decode())
                print("✅ Login Successful!")
                return body.get("token"), body.get("user_id")
    except Exception as e:
        print(f"❌ Login Failed: {e}")
        return None, None
    return None, None

def fetch_url(url, token=None):
    """Fetches the URL and returns (status_code, duration)."""
    start_time = time.time()
    headers = {
        'User-Agent': 'LoadTestScript/2.0',
        'Content-Type': 'application/json'
    }
    if token:
        headers['Authorization'] = f"Bearer {token}"

    try:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=10) as response:
            # Read response to force full request completion
            response.read()
            code = response.getcode()
            duration = time.time() - start_time
            return code, duration
    except urllib.error.HTTPError as e:
        return e.code, time.time() - start_time
    except Exception as e:
        return str(e), time.time() - start_time

def run_test(target_url, concurrency, total_requests, token=None):
    print(f"\n🚀 Starting Load Test")
    print(f"🎯 Target:      {target_url}")
    print(f"🧵 Concurrency: {concurrency} threads")
    print(f"🔢 Total Reqs:  {total_requests}")
    if token:
        print(f"🔒 Auth:        Token Present")
    else:
        print(f"🔓 Auth:        None (Public Request)")
    print("-" * 50)

    start_time = time.time()
    results = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as executor:
        futures = [executor.submit(fetch_url, target_url, token) for _ in range(total_requests)]
        
        completed = 0
        for future in concurrent.futures.as_completed(futures):
            results.append(future.result())
            completed += 1
            if completed % 50 == 0:
                print(f"Progress: {completed}/{total_requests}...")

    total_duration = time.time() - start_time
    
    # Analysis
    successes = sum(1 for code, _ in results if isinstance(code, int) and 200 <= code < 300)
    failures = len(results) - successes
    avg_req_time = sum(t for _, t in results) / len(results) if results else 0
    req_per_sec = len(results) / total_duration if total_duration > 0 else 0

    print("-" * 50)
    print(f"⏱️  Duration:      {total_duration:.2f}s")
    print(f"✅ Successful:    {successes}")
    print(f"❌ Failed:        {failures}")
    print(f"⚡ RPS:           {req_per_sec:.2f} req/s")
    print(f"🐢 Avg Latency:   {avg_req_time:.4f}s")

    if failures > 0:
        print("\n⚠️  Error Distribution:")
        error_counts = {}
        for code, _ in results:
            if not (isinstance(code, int) and 200 <= code < 300):
                error_counts[code] = error_counts.get(code, 0) + 1
        for code, count in error_counts.items():
            print(f"   {code}: {count}")

def stress_login(base_url, username, password):
    """Performs a single login request and returns (status_code, duration)."""
    start_time = time.time()
    url = f"{base_url}/api/auth/login"
    data = json.dumps({"username": username, "password": password, "outlet_id": None}).encode('utf-8')
    
    try:
        req = urllib.request.Request(
            url, 
            data=data,
            headers={
                'Content-Type': 'application/json',
                'User-Agent': 'LoadTestScript/LoginStress'
            }
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            code = response.getcode()
            response.read() # Consume body
            duration = time.time() - start_time
            return code, duration
    except urllib.error.HTTPError as e:
        return e.code, time.time() - start_time
    except Exception as e:
        return str(e), time.time() - start_time

def run_login_stress_test(base_url, concurrency, total_requests, username, password):
    print(f"\n🔥 Starting LOGIN Stress Test (BCrypt Heavy)")
    print(f"🎯 Target:      {base_url}")
    print(f"👤 User:        {username}")
    print(f"🧵 Concurrency: {concurrency}")
    print(f"🔢 Total Reqs:  {total_requests}")
    print("-" * 50)

    start_time = time.time()
    results = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as executor:
        futures = [executor.submit(stress_login, base_url, username, password) for _ in range(total_requests)]
        
        completed = 0
        for future in concurrent.futures.as_completed(futures):
            results.append(future.result())
            completed += 1
            if completed % 25 == 0:
                print(f"Progress: {completed}/{total_requests}...")

    total_duration = time.time() - start_time
    
    # Analysis
    successes = sum(1 for code, _ in results if isinstance(code, int) and 200 <= code < 300)
    failures = len(results) - successes
    req_per_sec = len(results) / total_duration if total_duration > 0 else 0
    avg_req_time = sum(t for _, t in results) / len(results) if results else 0

    print("-" * 50)
    print(f"⏱️  Duration:      {total_duration:.2f}s")
    print(f"✅ Login OK:      {successes}")
    print(f"❌ Login Fail:    {failures}")
    print(f"⚡ RPS:           {req_per_sec:.2f} req/s")
    print(f"🐢 Avg Latency:   {avg_req_time:.4f}s")

    if failures > 0:
        print("\n⚠️  Error Distribution:")
        error_counts = {}
        for code, _ in results:
            if not (isinstance(code, int) and 200 <= code < 300):
                error_counts[code] = error_counts.get(code, 0) + 1
        for code, count in error_counts.items():
            print(f"   {code}: {count}")

if __name__ == "__main__":
    # Args: [script] [url] [concurrency] [total] [--login]
    
    args = sys.argv[1:]
    is_login_test = "--login" in args
    if is_login_test:
        args.remove("--login")

    # Clean URL arg
    cli_url = args[0] if len(args) > 0 else BASE_URL
    if cli_url.endswith("/"):
        cli_url = cli_url[:-1]
        
    # If user provided a full path like https://site.com/, we should probably strip it down to base
    # But for flexibility, let's assume if it doesn't have /api, it's a base.
    
    concurrency = int(args[1]) if len(args) > 1 else CONCURRENT_REQUESTS
    total = int(args[2]) if len(args) > 2 else TOTAL_REQUESTS

    if is_login_test:
        if not USERNAME or not PASSWORD:
            print("❌ Error: You must set USERNAME and PASSWORD variables in the script to run a login stress test.")
            sys.exit(1)
        run_login_stress_test(cli_url, concurrency, total, USERNAME, PASSWORD)
    else:
        # Standard Mode (existing logic)
        token = None
        user_id = None
        
        # Try to login for token if creds exist
        if USERNAME and PASSWORD:
            token, user_id = login(cli_url, USERNAME, PASSWORD)
            if not token:
                print("⚠️  Proceeding without authentication...")

        # Determine Target URL
        # If the user passed a specific full URL (e.g. includes /api/...), use it.
        # Otherwise, constructs it.
        if "/api/" in cli_url:
            final_url = cli_url
        elif user_id:
            final_url = f"{cli_url}/api/orders/user/{user_id}"
        else:
            final_url = f"{cli_url}{DEFAULT_PUBLIC_ENDPOINT}"

        run_test(final_url, concurrency, total, token)
