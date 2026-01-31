// --- State ---
const state = {
    cart: [], // { id, name, price, qty }
    menu: [],
    orders: [], // Local history
    currentOutletId: "00000000-0000-0000-0000-000000000000", // Demo
    socket: null,
    activeTab: 'home'
};

const API_URL = "http://localhost:3000/api";

// --- DOM Elements ---
const mainContent = document.getElementById('main-content');
const statusIndicator = document.getElementById('connection-status');

// --- Initialization ---
async function init() {
    setupSocket();
    await loadMenu();
    renderHome();
}

function setupSocket() {
    try {
        state.socket = io("http://localhost:3000"); // Assumes server on localhost:3000

        state.socket.on('connect', () => {
            statusIndicator.textContent = "Live";
            statusIndicator.classList.add('connected');
            // Join outlet room NOT needed for student, student listens to their own orders?
            // Actually, for MVP 'order:status' might be broadcasted or we listen to specific order rooms
            // For now, let's just ensure we are connected
        });

        state.socket.on('disconnect', () => {
            statusIndicator.textContent = "Offline";
            statusIndicator.classList.remove('connected');
        });

        // Listen for updates on orders we care about
        // In a real app, we'd join a room `user:{userId}`
    } catch (e) {
        console.error("Socket init failed", e);
    }
}

// --- Menu Logic ---
async function loadMenu() {
    try {
        const res = await fetch(`${API_URL}/menu?outlet_id=${state.currentOutletId}`);
        const data = await res.json();
        state.menu = data;
    } catch (e) {
        console.log("Offline or API connect fail", e);
        // Try load from cache or local storage if offline
    }
}

// --- Rendering ---
function renderHome() {
    state.activeTab = 'home';
    const listHtml = state.menu.map(item => `
        <div class="menu-item">
            <div class="item-info">
                <h3>${item.name}</h3>
                <div class="item-price">₹${(item.price / 100).toFixed(2)}</div>
            </div>
            <button class="add-btn" onclick="addToCart('${item.id}')">ADD</button>
        </div>
    `).join('');

    mainContent.innerHTML = `
        <div class="menu-grid">
            ${listHtml}
        </div>
        ${state.cart.length > 0 ? renderCartFab() : ''}
    `;
    updateNavState();
}

function renderCartFab() {
    const total = state.cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
    const count = state.cart.reduce((sum, item) => sum + item.qty, 0);
    return `
        <div class="cart-fab" onclick="placeOrder()">
            <span>🛒 ${count} items</span>
            <span>Place Order ₹${(total / 100).toFixed(2)}</span>
        </div>
    `;
}

function renderOrders() {
    state.activeTab = 'orders';
    const listHtml = state.orders.length ? state.orders.map(order => `
        <div class="menu-item" style="flex-direction: column; align-items: flex-start;">
            <div style="display:flex; justify-content:space-between; width:100%">
                <h3>Order #${order.order_id.slice(0, 5)}</h3>
                <span style="font-weight:bold; color:var(--primary)">${order.status || 'Pending'}</span>
            </div>
             <div class="item-price">Total: ₹${(order.total / 100).toFixed(2)}</div>
        </div>
    `).join('') : '<p style="text-align:center; padding:20px; color:#999">No active orders</p>';

    mainContent.innerHTML = `<div class="menu-grid">${listHtml}</div>`;
    updateNavState();
}

function updateNavState() {
    document.querySelectorAll('.bottom-nav button').forEach(btn => {
        if (btn.getAttribute('onclick').includes(state.activeTab)) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
}

// --- Actions ---
window.addToCart = (itemId) => {
    const item = state.menu.find(i => i.id === itemId);
    const existing = state.cart.find(i => i.id === itemId);
    if (existing) {
        existing.qty++;
    } else {
        state.cart.push({ ...item, qty: 1 });
    }
    renderHome();
};

window.placeOrder = async () => {
    if (!state.cart.length) return;

    const payload = {
        outlet_id: state.currentOutletId,
        items: state.cart.map(i => ({ menu_item_id: i.id, quantity: i.qty }))
    };

    try {
        const res = await fetch(`${API_URL}/orders`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (res.ok) {
            const data = await res.json();
            // Move to orders
            state.orders.unshift({ ...data, status: 'pending' });
            state.cart = []; // Clear cart
            renderOrders(); // Switch view
            alert("Order Placed! ID: " + data.order_id);
        } else {
            alert("Failed to place order");
        }
    } catch (e) {
        alert("Network error");
    }
};

window.router = {
    navigate: (page) => {
        if (page === 'home') renderHome();
        if (page === 'orders') renderOrders();
    }
};

// Start
init();
