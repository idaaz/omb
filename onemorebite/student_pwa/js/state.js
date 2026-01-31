import { storage } from './api.js';

export const state = {
    currentUser: null,
    cart: [],
    menuItems: [],
    categories: []
};

export function setCurrentUser(user) {
    state.currentUser = user;
}

export function addToCart(item, quantity = 1) {
    const existing = state.cart.find(i => i.id === item.id);
    if (existing) {
        existing.quantity += quantity;
    } else {
        state.cart.push({ ...item, quantity });
    }
    saveCartToStorage();
}

export function clearCart() {
    state.cart = [];
    storage.remove('food_app_cart');
}

export function saveCartToStorage() {
    storage.set('food_app_cart', JSON.stringify(state.cart));
}

export function loadCartFromStorage() {
    const saved = storage.get('food_app_cart');
    if (saved) {
        state.cart = JSON.parse(saved);
    }
}
