// API Configuration - Auto-detects environment
// For local development: uses localhost
// For production: uses Cloudflare domain

export const IS_LOCAL = window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

export const API_BASE_URL = IS_LOCAL
    ? 'http://localhost:3000/api'
    : 'https://api.alsonstha.com.np/api';

export const WS_URL = IS_LOCAL
    ? 'ws://localhost:3000'
    : 'wss://api.alsonstha.com.np';

// Fallback Outlet ID if none is selected
export const FALLBACK_OUTLET_ID = '00000000-0000-0000-0000-000000000000';

console.log(`[Config] Environment: ${IS_LOCAL ? 'LOCAL' : 'PRODUCTION'}`);
console.log(`[Config] Version: 1.3 (Fixed API Prefix)`);
console.log(`[Config] API Base: ${API_BASE_URL}`);
console.log(`[Config] WebSocket: ${WS_URL}`);
