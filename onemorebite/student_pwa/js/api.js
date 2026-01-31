// API Configuration for PostgreSQL Backend
import { API_BASE_URL, FALLBACK_OUTLET_ID } from './config.js';

// Helper to isolate Admin and Student storage
const isAdminPage = !!document.getElementById('admin-app') || window.location.pathname.includes('admin.html');
export const storage = {
    get: (key) => localStorage.getItem(isAdminPage ? `adm_${key}` : key),
    set: (key, val) => localStorage.setItem(isAdminPage ? `adm_${key}` : key, val),
    remove: (key) => localStorage.removeItem(isAdminPage ? `adm_${key}` : key)
};

export const DEFAULT_OUTLET_ID = storage.get('selectedOutletId') || FALLBACK_OUTLET_ID;

// Helper function for API calls
async function apiCall(endpoint, options = {}) {
    const token = storage.get('authToken');

    const headers = {
        'Content-Type': 'application/json',
        ...(token && { 'Authorization': `Bearer ${token}` }),
        ...options.headers
    };

    try {
        const response = await fetch(`${API_BASE_URL}${endpoint}`, {
            ...options,
            headers,
            credentials: 'include'
        });

        if (!response.ok) {
            const error = await response.text();
            throw new Error(error || `HTTP ${response.status}`);
        }

        // Check if response has content
        const contentType = response.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
            return await response.json();
        }

        return null;
    } catch (error) {
        console.error('API Error:', error);
        throw error;
    }
}

// Auth API
export const auth = {
    async login(username, password, outletId = null) {
        // Convert empty string to null for proper UUID handling
        const outlet = outletId && outletId.trim() !== '' ? outletId : null;

        const data = await apiCall('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ username, password, outlet_id: outlet })
        });

        if (data.token) {
            storage.set('authToken', data.token);
            storage.set('userId', data.user_id);
            storage.set('userRole', data.role);
            storage.set('username', username);
            storage.set('fullName', data.full_name || '');
            storage.set('balance', data.balance || 0);
        }

        return data;
    },

    async register(username, password, role = 'student') {
        // Use verify-and-register endpoint (checks Supabase first)
        const data = await apiCall('/auth/verify-and-register', {
            method: 'POST',
            body: JSON.stringify({ username, password, role })
        });

        if (data.token) {
            storage.set('authToken', data.token);
            storage.set('userId', data.user_id);
            storage.set('userRole', data.role);
            storage.set('username', username);
            storage.set('fullName', data.full_name || '');
            storage.set('balance', data.balance || 0);
        }

        return data;
    },

    logout() {
        storage.remove('authToken');
        storage.remove('userId');
        storage.remove('userRole');
        storage.remove('username');
        storage.remove('fullName');
        storage.remove('balance');
        storage.remove('selectedOutletId');
        storage.remove('selectedOutletName');
    },

    getUser() {
        const token = storage.get('authToken');
        const userId = storage.get('userId');
        const role = storage.get('userRole');
        const username = storage.get('username');
        const full_name = storage.get('fullName');
        const balance = parseFloat(storage.get('balance')) || 0;

        if (!token) return null;

        return { id: userId, role, username, full_name, balance };
    }
};

// Menu API
export const menu = {
    async getAll(outletId = null) {
        const query = outletId ? `?outlet_id=${outletId}` : '';
        return await apiCall(`/menu${query}`);
    },

    async toggleAvailability(itemId, isAvailable) {
        // This would need a new endpoint in the backend
        return await apiCall(`/menu/${itemId}`, {
            method: 'PUT',
            body: JSON.stringify({ is_available: isAvailable })
        });
    }
};

// Outlets API
export const outlets = {
    async getAll() {
        return await apiCall('/outlets');
    }
};

// Orders API
export const orders = {
    async create(outletId, items, pickupTime, paymentMethod = 'cash') {
        const userId = storage.get('userId');
        return await apiCall('/orders', {
            method: 'POST',
            body: JSON.stringify({
                user_id: userId,
                outlet_id: outletId,
                pickup_time: pickupTime,
                payment_method: paymentMethod,
                items: items.map(item => ({
                    menu_item_id: item.id,
                    quantity: item.quantity
                }))
            })
        });
    },

    async getByOutlet(outletId) {
        return await apiCall(`/orders/outlet/${outletId}`);
    },

    async updateStatus(orderId, newStatus) {
        return apiCall(`/orders/${orderId}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: newStatus })
        });
    },

    // For fetching user's orders - this would need a new endpoint
    async getMyOrders() {
        const userId = storage.get('userId');
        // You'll need to add this endpoint to your backend
        return await apiCall(`/orders/user/${userId}`);
    },

    async payWithCard(orderId, cardId) {
        return await apiCall('/orders/pay-with-card', {
            method: 'POST',
            body: JSON.stringify({ order_id: orderId, card_id: cardId })
        });
    },

    async toggleItemAvailability(orderId, menuItemId, isAvailable) {
        return await apiCall(`/orders/${orderId}/item-availability`, {
            method: 'PATCH',
            body: JSON.stringify({ menu_item_id: menuItemId, is_available: isAvailable })
        });
    }
};

// Wallet API
export const wallet = {
    async topup(username, amount) {
        return await apiCall('/admin/topup', {
            method: 'POST',
            body: JSON.stringify({ username, amount: parseInt(amount) })
        });
    },

    async assignCard(username, cardId) {
        return await apiCall('/admin/assign-card', {
            method: 'POST',
            body: JSON.stringify({ username, card_id: cardId })
        });
    }
};
