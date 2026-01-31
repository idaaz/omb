// Initialize cached orders for quick access
window.cachedOrders = {};

import { auth, menu, orders, outlets, wallet, DEFAULT_OUTLET_ID, storage } from '../api.js';
import { showError, formatCurrency as formatPrice, vibrate } from '../utils.js';

// DOM Elements
const liveOrdersList = document.getElementById('admin-live-orders-list');
const historyOrdersList = document.getElementById('admin-history-list');
const foodGrid = document.getElementById('food-grid');
const searchInput = document.getElementById('admin-search-input');
const errorMessage = document.getElementById('error-message');
const tabButtons = document.querySelectorAll('.nav-item[data-tab]');
const sections = document.querySelectorAll('.admin-section');
const tabTitle = document.getElementById('current-tab-title');

// Stats Elements
const statTotalOrders = document.getElementById('stats-total-orders');
const statPendingOrders = document.getElementById('stats-pending-orders');
const statConfirmedOrders = document.getElementById('stats-confirmed-orders');
const statPreparingOrders = document.getElementById('stats-preparing-orders');
const statReadyOrders = document.getElementById('stats-ready-orders');
const statRevenue = document.getElementById('stats-revenue');
const outletSelect = document.getElementById('admin-outlet-select');

const CATEGORIES = [
    'Beverages', 'Breakfast', 'Snacks', 'Wai-Wai', 'Fried Rice & Noodles',
    'Momo', 'Sandwich & Burger', 'Soup & Thukpa', 'Rice Thali', 'Day Special Menu'
];

let currentTab = 'live-orders';

// --- Tab Navigation ---

function initTabs() {
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const tab = btn.getAttribute('data-tab');
            switchTab(tab);
            vibrate(5);
        });
    });
}

// Helper function to check if user is a super admin
function isSuperAdmin() {
    const userEmail = storage.get('username'); // In this app, username is the email
    const superAdmins = ['admin@np.edu', 'admin2@np.edu'];
    return superAdmins.includes(userEmail);
}

// Helper function to check if user is a chef
function isChef() {
    return storage.get('userRole') === 'chef';
}

export function updateAdminUI() {
    // Hidden tabs for Chef
    const restrictedTabsForChef = ['overview', 'history', 'menu', 'wallet'];

    tabButtons.forEach(btn => {
        const tab = btn.getAttribute('data-tab');
        if (isChef() && restrictedTabsForChef.includes(tab)) {
            btn.style.display = 'none';
        } else if (tab === 'wallet') {
            btn.style.display = isSuperAdmin() ? 'flex' : 'none';
        } else {
            btn.style.display = 'flex';
        }
    });

    // If chef, force to live-orders if they are on a restricted tab
    if (isChef() && restrictedTabsForChef.includes(currentTab)) {
        switchTab('live-orders');
    }
}

export async function switchTab(tabId) {
    // Access Control
    if (isChef() && tabId !== 'live-orders') {
        showError('Restricted: Chefs can only access Live Orders.');
        return;
    }

    if (tabId === 'wallet' && !isSuperAdmin()) {
        showError('Restricted: Only Super-Admins can access Wallet Management.');
        return;
    }

    currentTab = tabId;

    // Update UI active state
    tabButtons.forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
    });

    // Show/Hide sections
    sections.forEach(sec => {
        const isTarget = sec.id === `admin-section-${tabId}`;
        sec.style.display = isTarget ? 'block' : 'none';
    });

    // Update title
    const activeBtn = document.querySelector(`.nav-item[data-tab="${tabId}"]`);
    if (activeBtn) tabTitle.textContent = activeBtn.textContent.trim().replace(/^[^a-zA-Z]+/, '');

    // Clear search inputs when switching tabs
    const liveSearchInput = document.getElementById('admin-live-search');
    const historySearchInput = document.getElementById('admin-history-search');
    if (liveSearchInput) liveSearchInput.value = '';
    if (historySearchInput) historySearchInput.value = '';

    // Load data based on tab
    if (tabId === 'overview') await loadDashboardStats();
    if (tabId === 'live-orders') await loadLiveOrders();
    if (tabId === 'history') await loadOrderHistory();
    if (tabId === 'menu') await loadFoodItemsAdmin();
    if (tabId === 'wallet') {
        initWalletManagement();
        initAssignCard(); // Added
    }
}

function getSelectedOutletId() {
    // Priority: 1. Login-time outlet (persisted) 2. Filter dropdown 3. Default
    const loginOutlet = storage.get('selectedOutletId');
    if (loginOutlet && loginOutlet !== '00000000-0000-0000-0000-000000000000') {
        return loginOutlet;
    }
    return outletSelect ? outletSelect.value || DEFAULT_OUTLET_ID : DEFAULT_OUTLET_ID;
}

async function initOutletSelector() {
    const outletNameDisp = document.getElementById('admin-outlet-name');
    const loginOutletId = storage.get('selectedOutletId');
    const loginOutletName = storage.get('selectedOutletName');

    if (outletNameDisp && loginOutletName) {
        outletNameDisp.textContent = loginOutletName;
        return;
    }

    try {
        const list = await outlets.getAll();
        const myOutlet = list.find(o => o.id === loginOutletId);
        if (outletNameDisp) {
            outletNameDisp.textContent = myOutlet ? myOutlet.name : 'All Outlets';
        }
    } catch (err) {
        if (outletNameDisp) outletNameDisp.textContent = 'One More Bite';
    }
}

// --- Dashboard Stats ---

export async function loadDashboardStats() {
    const outletId = getSelectedOutletId();
    try {
        const allOrders = await orders.getByOutlet(outletId);

        const total = allOrders.length;
        const pending = allOrders.filter(o => o.status === 'pending').length;
        const confirmed = allOrders.filter(o => o.status === 'confirmed').length;
        const preparing = allOrders.filter(o => o.status === 'preparing').length;
        const ready = allOrders.filter(o => o.status === 'ready').length;

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const todayRevenue = allOrders
            .filter(o => new Date(o.created_at) >= today && o.status === 'completed')
            .reduce((sum, o) => sum + parseFloat(o.total_price), 0);

        if (statTotalOrders) statTotalOrders.textContent = total;
        if (statPendingOrders) statPendingOrders.textContent = pending;
        if (statConfirmedOrders) statConfirmedOrders.textContent = confirmed;
        if (statPreparingOrders) statPreparingOrders.textContent = preparing;
        if (statReadyOrders) statReadyOrders.textContent = ready;
        if (statRevenue) statRevenue.textContent = formatPrice(todayRevenue);
    } catch (err) {
        console.error('Stats error:', err);
    }
}

// --- Orders Management ---

async function loadLiveOrders(searchTerm = '') {
    if (!liveOrdersList) return;
    liveOrdersList.innerHTML = '<div class="loading-spinner"></div>';

    try {
        const outletId = getSelectedOutletId();
        const allOrders = await orders.getByOutlet(outletId);

        // Populate Cache
        window.cachedOrders = {};
        allOrders.forEach(o => window.cachedOrders[o.id] = o);

        // Refresh stats if on overview
        if (currentTab === 'overview') await loadDashboardStats();

        let liveOrders = allOrders.filter(o => ['pending', 'confirmed', 'accepted', 'preparing', 'ready'].includes(o.status));

        if (searchTerm) {
            const term = searchTerm.toLowerCase();
            liveOrders = liveOrders.filter(o =>
                (o.id && o.id.toLowerCase().includes(term)) ||
                (o.username && o.username.toLowerCase().includes(term))
            );
        }

        if (!liveOrders.length) {
            liveOrdersList.innerHTML = `<div class="empty-state">${searchTerm ? 'No orders matching your search.' : 'No active orders right now.'}</div>`;
            return;
        }

        liveOrdersList.innerHTML = liveOrders.map(renderOrderCard).join('');
    } catch (err) {
        liveOrdersList.innerHTML = `Error: ${err.message}`;
    }
}

async function loadOrderHistory(searchTerm = '') {
    if (!historyOrdersList) return;
    historyOrdersList.innerHTML = '<div class="loading-spinner"></div>';

    try {
        const outletId = getSelectedOutletId();
        const allOrders = await orders.getByOutlet(outletId);
        let history = allOrders.filter(o => ['completed', 'cancelled', 'rejected'].includes(o.status));

        if (searchTerm) {
            const term = searchTerm.toLowerCase();
            history = history.filter(o =>
                (o.id && o.id.toLowerCase().includes(term)) ||
                (o.username && o.username.toLowerCase().includes(term))
            );
        }

        if (!history.length) {
            historyOrdersList.innerHTML = `<div class="empty-state">${searchTerm ? 'No orders matching your search.' : 'No order history found.'}</div>`;
            return;
        }

        historyOrdersList.innerHTML = history.map(renderOrderCard).join('');
    } catch (err) {
        historyOrdersList.innerHTML = `Error: ${err.message}`;
    }
}

// Shared toggle code function
window.toggleCode = (btn) => {
    const container = btn.parentElement;
    container.classList.toggle('revealed');
    btn.textContent = container.classList.contains('revealed') ? '🙈' : '👁️';
};

function renderOrderCard(order) {
    const items = order.items || [];
    const pickupInfo = getPickupCountdown(order.pickup_time);
    const isPending = order.status === 'pending';
    const isConfirmed = order.status === 'confirmed' || order.status === 'accepted';
    const isPreparing = order.status === 'preparing';
    const isReady = order.status === 'ready';

    const safeOrderId = order.id ? order.id.slice(0, 8) : 'unknown';
    const safeUserId = order.user_id ? order.user_id.slice(0, 8) : 'GUEST';
    const safeStatus = (order.status || 'unknown').toUpperCase();

    const hasUnavailable = items.some(oi => oi.is_available === false);

    return `
    <div class="order-card-v2 ${order.status || 'unknown'}" id="order-card-${order.id}">
      <div class="order-badge">${safeStatus}</div>
      <div class="order-header" style="text-align: center; align-items: center; border-bottom: 1px solid #f1f5f9; padding-bottom: 12px; margin-bottom: 12px;">
        <div class="order-id" style="font-size: 1.25rem; font-weight: 800; color: #1e293b;">#${safeOrderId}</div>
        <div class="order-time" style="font-size: 0.9rem; color: #94a3b8; font-weight: 500;">${order.created_at ? new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--'}</div>
      </div>
      
      <div class="order-body">
        <div class="customer-info" style="margin-bottom: 12px;">
          <div style="font-size: 1.1rem; margin-bottom: 8px;">
            <strong>User:</strong> <span class="customer-name-highlight" style="background: #e0e7ff; color: #4338ca; padding: 2px 6px; border-radius: 4px; font-weight: 600;">${order.username || safeUserId}</span>
          </div>
          <span style="display:block; font-size:0.8rem; color:#64748b;">Pickup: ${order.pickup_time || 'ASAP'} <small style="${pickupInfo.style}">${pickupInfo.text}</small></span>
          ${order.pickup_code ? `
            <div style="margin-top:4px; font-weight:bold; color:#be123c; background:#ffe4e6; padding:4px 8px; border-radius:4px; display:inline-block;">
                <span class="pickup-code-wrapper">
                    🎫 Code: 
                    <span class="pickup-code-mask">****</span>
                    <span class="pickup-code-val">${order.pickup_code}</span>
                    <button class="code-reveal-btn" onclick="toggleCode(this)">👁️</button>
                </span>
            </div>` : ''}
        </div>
        
        <div class="order-items-minimal" style="background:#f1f5f9; padding:10px; border-radius:8px; margin-bottom:12px; display:grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap:8px;">
          ${items.length > 0 ? items.map(oi => `<div onclick="window.toggleOrderItemAvailability('${order.id}', '${oi.menu_item_id}', ${oi.is_available !== false})" style="background:${oi.is_available === false ? '#fee2e2' : 'white'}; padding:6px 8px; border-radius:4px; display:flex; justify-content:space-between; align-items:center; font-size:0.85rem; cursor:pointer; transition:all 0.2s; ${oi.is_available === false ? 'text-decoration:line-through; opacity:0.6;' : ''}" title="${oi.is_available === false ? 'Click to mark as available' : 'Click to mark as unavailable'}"><span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; ${oi.is_available === false ? 'color:#991b1b;' : ''}">${oi.menu_item_name || 'Item'}</span> <b style="margin-left:4px; ${oi.is_available === false ? 'color:#991b1b;' : ''}">x${oi.quantity}</b></div>`).join('') : 'No items'}
        </div>
        
        <div class="order-footer" style="display:flex; justify-content:space-between; align-items:center;">
          <div style="display:flex; flex-direction:column; gap:4px;">
            <div class="total" style="font-size:1.2rem; font-weight:800; color:#4f46e5;">${formatPrice(order.total_price)}</div>
            <div class="payment-badge" style="font-size:0.75rem; font-weight:800; padding:4px 8px; border-radius:6px; text-transform:uppercase; display:inline-block; 
                 ${order.payment_method === 'prepaid' ? 'color:#059669; background:#ecfdf5;' : (order.payment_method === 'online' || order.payment_method === 'postpaid_card') ? 'color:#2563eb; background:#eff6ff;' : 'color:#64748b; background:#f8fafc;'}">
                 ${(order.payment_method || 'CASH').replace('_', ' ').toUpperCase()}
            </div>
          </div>
          <div class="actions" style="display:flex; gap:8px;">
            ${hasUnavailable ? `
              <button class="btn-action reject" onclick="window.updateOrderStatus('${order.id}', 'cancelled')" style="background:#fee2e2; color:#ef4444; border:none; padding:8px 16px; border-radius:6px; font-weight:700; cursor:pointer;">✕ Cancel Order</button>
            ` : `
              ${isPending ? `
                <button class="btn-action approve" onclick="window.updateOrderStatus('${order.id}', 'confirmed')" style="background:#4f46e5; color:white; border:none; padding:8px 16px; border-radius:6px; font-weight:700; cursor:pointer;">Accept</button>
                <button class="btn-icon reject" onclick="window.updateOrderStatus('${order.id}', 'cancelled')" style="background:#fee2e2; color:#ef4444; border:none; width:34px; height:34px; border-radius:6px; font-weight:900; cursor:pointer;">✕</button>
              ` : ''}
              
              ${isConfirmed ? `
                <button class="btn-action ready" onclick="window.updateOrderStatus('${order.id}', 'preparing')" style="background:#10b981; color:white; border:none; padding:8px 16px; border-radius:6px; font-weight:700; cursor:pointer;">Preparing</button>
                <button class="btn-icon" onclick="window.printOrder('${order.id}')" style="background:#3b82f6; color:white; border:none; width:34px; height:34px; border-radius:6px; font-weight:900; cursor:pointer;" title="Print KOT">🖨️</button>
              ` : ''}

              ${isPreparing ? `
                <button class="btn-action ready" onclick="window.updateOrderStatus('${order.id}', 'ready')" style="background:#10b981; color:white; border:none; padding:8px 16px; border-radius:6px; font-weight:700; cursor:pointer;">Ready</button>
                <button class="btn-icon" onclick="window.printOrder('${order.id}')" style="background:#3b82f6; color:white; border:none; width:34px; height:34px; border-radius:6px; font-weight:900; cursor:pointer;" title="Print KOT">🖨️</button>
              ` : ''}

              ${isReady ? `
                ${order.payment_method === 'postpaid_card' ? `
                   <button class="btn-action ready" onclick="window.processCardPayment('${order.id}')" style="background:#4f46e5; color:white; border:none; padding:8px 16px; border-radius:6px; font-weight:700; cursor:pointer;">💳 Scan Card & Pay</button>
                   <button class="btn-icon" onclick="window.printOrder('${order.id}')" style="background:#3b82f6; color:white; border:none; width:34px; height:34px; border-radius:6px; font-weight:900; cursor:pointer;" title="Print KOT">🖨️</button>
                ` : `
                   <button class="btn-action ready" onclick="window.updateOrderStatus('${order.id}', 'completed')" style="background:#10b981; color:white; border:none; padding:8px 16px; border-radius:6px; font-weight:700; cursor:pointer;">Complete</button>
                   <button class="btn-icon" onclick="window.printOrder('${order.id}')" style="background:#3b82f6; color:white; border:none; width:34px; height:34px; border-radius:6px; font-weight:900; cursor:pointer;" title="Print KOT">🖨️</button>
                `}
              ` : ''}
            `}
          </div>
        </div>
      </div>
    </div>
  `;
}

window.updateOrderStatus = async (orderId, newStatus) => {
    vibrate(15);
    try {
        await orders.updateStatus(orderId, newStatus);

        // Refresh views
        await loadDashboardStats();
        if (currentTab === 'live-orders') await loadLiveOrders();
        if (currentTab === 'history') await loadOrderHistory();
    } catch (err) {
        alert('Failed: ' + err.message);
    }
}

// Function to send order to local python bridge
window.printOrder = async (orderId) => {
    try {
        const order = window.cachedOrders[orderId];
        if (!order) {
            alert("Order data not found in cache. Please refresh.");
            return;
        }

        const btn = document.querySelector(`button[onclick="window.printOrder('${orderId}')"]`);
        const originalText = btn.innerHTML;
        btn.innerHTML = '⏳';
        btn.disabled = true;

        const response = await fetch('http://localhost:5000/print-order', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(order)
        });

        if (response.ok) {
            // Show brief success feedback
            btn.innerHTML = '✅';
            setTimeout(() => {
                btn.innerHTML = originalText;
                btn.disabled = false;
            }, 1000);
        } else {
            throw new Error('Bridge returned error');
        }
    } catch (err) {
        console.error('Print failed:', err);
        alert('❌ Print Failed: Is the Python Bridge running?\n\nRun "python bridge.py" on your computer.');
        const btn = document.querySelector(`button[onclick="window.printOrder('${orderId}')"]`);
        if (btn) {
            btn.innerHTML = '🖨️'; // Reset icon
            btn.disabled = false;
        }
    }
};

window.processCardPayment = async (orderId) => {
    const cardId = prompt("Please scan the user's card (or type Card ID):");
    if (!cardId) return;

    vibrate(15);
    console.log(`DEBUG: Processing payment for Order: ${orderId} with Card: ${cardId}`);
    try {
        const res = await orders.payWithCard(orderId, cardId);
        alert(res.message || "Payment successful!");

        // Refresh views
        await loadDashboardStats();
        if (currentTab === 'live-orders') await loadLiveOrders();
        if (currentTab === 'history') await loadOrderHistory();
    } catch (err) {

        if (err.message.includes('Insufficient balance')) {
            alert('❌ PAYMENT FAILED: Insufficient Balance!\n\nPlease ask the user to top-up their wallet.');
        } else if (err.message.includes('Order not found')) {
            alert('❌ ERROR: Order not found.\n\nThis order might have been deleted or the ID is mismatching. Please refresh the page.');
        } else if (err.message.includes('Card not assigned')) {
            alert('❌ CARD ERROR: This card is not linked to any user.\n\nPlease go to "Wallet" tab and assign it first.');
        } else {
            alert('Payment Failed: ' + err.message);
        }
    }
};

// Global function to toggle order item availability
window.toggleOrderItemAvailability = async function (orderId, menuItemId, currentlyAvailable) {
    const action = currentlyAvailable ? 'unavailable' : 'available';
    const confirmed = confirm(`Mark this item as ${action}?\n\n${currentlyAvailable ? 'This will reduce the order total.' : 'This will add the item back to the order.'}`);

    if (!confirmed) return;

    try {
        await orders.toggleItemAvailability(orderId, menuItemId, !currentlyAvailable);

        // Refresh the live orders to show updated state
        await loadLiveOrders();

        alert(`Item marked as ${action} successfully!`);
    } catch (err) {
        console.error('Failed to toggle item availability:', err);
        alert('Failed to update item: ' + err.message);
    }
};


// --- Menu Management ---


export async function loadFoodItemsAdmin() {
    if (!foodGrid) return;
    foodGrid.innerHTML = '<div class="loading-spinner"></div>';

    try {
        const outletId = getSelectedOutletId();
        if (!outletId) {
            foodGrid.innerHTML = '<p>Please select an outlet first.</p>';
            return;
        }

        const menuItems = await menu.getAll(outletId);

        if (!menuItems || menuItems.length === 0) {
            foodGrid.innerHTML = '<p>No menu items available.</p>';
            return;
        }

        // Display all items in a 3-column grid without category headers
        foodGrid.innerHTML = `
            <div style="display: grid !important; grid-template-columns: repeat(3, 1fr) !important; gap: 16px;">
                ${menuItems.map(item => `
                    <div class="admin-food-card" style="background: white; border-radius: 12px; padding: 16px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); display: block !important;">
                        <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px;">
                            <div style="font-size: 2rem;">🍕</div>
                            <div style="flex: 1;">
                                <div style="font-weight: 600; font-size:1rem; color: #1e293b;">${item.name}</div>
                                <div style="color: #10b981; font-weight: 600; margin-top: 2px;">Rs. ${item.price}</div>
                            </div>
                        </div>
                        <button 
                            onclick="window.toggleAvailability('${item.id}', ${item.is_available})"
                            style="width: 100%; padding: 10px; border-radius: 8px; border: none; font-weight: 600; cursor: pointer; transition: all 0.2s; background: ${item.is_available ? '#d1fae5' : '#fee2e2'}; color: ${item.is_available ? '#047857' : '#991b1b'};">
                            ${item.is_available ? 'Available' : 'Unavailable'}
                        </button>
                    </div>
                `).join('')}
            </div>
        `;
    } catch (err) {
        console.error('Failed to load menu items:', err);
        foodGrid.innerHTML = '<p>Error loading menu items.</p>';
    }
}

window.toggleAvailability = async (id, current) => {
    vibrate(10);
    try {
        await menu.toggleAvailability(id, !current);
        await loadFoodItemsAdmin();
    } catch (err) {
        alert('Failed: ' + err.message);
    }
};

if (searchInput) {
    searchInput.addEventListener('input', (e) => {
        const term = e.target.value.toLowerCase();
        const cards = foodGrid.querySelectorAll('.admin-food-card');
        cards.forEach(card => {
            const name = card.querySelector('h4').textContent.toLowerCase();
            card.style.display = name.includes(term) ? 'block' : 'none';
        });
    });
}

function getPickupCountdown(timeStr) {
    if (!timeStr) return { text: '', style: '' };
    const now = new Date();
    const [hours, minutes] = timeStr.split(':').map(Number);
    const pickupDate = new Date();
    pickupDate.setHours(hours, minutes, 0, 0);

    const diffMins = Math.ceil((pickupDate - now) / 60000);

    if (diffMins > 60) {
        const h = Math.floor(diffMins / 60);
        const m = diffMins % 60;
        return { text: `(${h}h ${m}m)`, style: 'color: #4f46e5;' };
    } else if (diffMins > 0) {
        return { text: `(${diffMins}m)`, style: diffMins < 10 ? 'color: #ef4444; font-weight: 700;' : 'color: #4f46e5;' };
    } else {
        return { text: `(OVERDUE)`, style: 'color: #ef4444; font-weight: 900;' };
    }
}

document.addEventListener('refresh-admin-orders', () => {
    loadDashboardStats();
    if (currentTab === 'live-orders') {
        const liveSearchInput = document.getElementById('admin-live-search');
        loadLiveOrders(liveSearchInput ? liveSearchInput.value.trim() : '');
    } else if (currentTab === 'history') {
        const historySearchInput = document.getElementById('admin-history-search');
        loadOrderHistory(historySearchInput ? historySearchInput.value.trim() : '');
    }
});

// Initialize Order Search
function initOrderSearch() {
    const liveSearchInput = document.getElementById('admin-live-search');
    const historySearchInput = document.getElementById('admin-history-search');

    if (liveSearchInput) {
        liveSearchInput.addEventListener('input', (e) => {
            loadLiveOrders(e.target.value.trim());
        });
    }

    if (historySearchInput) {
        historySearchInput.addEventListener('input', (e) => {
            loadOrderHistory(e.target.value.trim());
        });
    }
}

// Initialize Tabs
initTabs();
initOrderSearch();
// Initialize Outlet Selector
initOutletSelector().then(() => {
    // Initial load is now handled by switchTab in showAdminDashboard
    // loadDashboardStats(); // Removed to respect default tab setting

    updateAdminUI();
});
// --- Wallet Management ---

function initWalletManagement() {
    const form = document.getElementById('wallet-topup-form');
    if (!form || form.dataset.listenerAdded) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('topup-user-id').value.trim();
        const amount = document.getElementById('topup-amount').value.trim();
        const resultDiv = document.getElementById('topup-result');

        if (!username || !amount) return;

        try {
            resultDiv.style.display = 'block';
            resultDiv.style.background = '#f1f5f9';
            resultDiv.style.color = '#475569';
            resultDiv.textContent = 'Processing...';

            const response = await wallet.topup(username, amount);

            resultDiv.style.background = '#dcfce7';
            resultDiv.style.color = '#166534';
            resultDiv.innerHTML = `✅ <strong>Success!</strong><br/>New Balance: Rs.${response.new_balance} <br />Student: ${username} `;
            form.reset();
        } catch (err) {
            resultDiv.style.background = '#fee2e2';
            resultDiv.style.color = '#991b1b';
            resultDiv.textContent = `❌ Error: ${err.message} `;
        }
    });

    form.dataset.listenerAdded = 'true';
}

function initAssignCard() {
    const form = document.getElementById('assign-card-form');
    const scanBtn = document.getElementById('scan-assign-btn');

    if (!form || form.dataset.listenerAdded) return;

    scanBtn.addEventListener('click', () => {
        const cardId = prompt("Please scan the card now (or type ID):");
        if (cardId) {
            document.getElementById('assign-card-id').value = cardId;
        }
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('assign-user-id').value.trim();
        const cardId = document.getElementById('assign-card-id').value.trim();
        const resultDiv = document.getElementById('assign-result');

        if (!username || !cardId) return;

        try {
            resultDiv.style.display = 'block';
            resultDiv.style.background = '#f1f5f9';
            resultDiv.style.color = '#475569';
            resultDiv.textContent = 'Linking...';

            const response = await wallet.assignCard(username, cardId);

            resultDiv.style.background = '#dcfce7';
            resultDiv.style.color = '#166534';
            resultDiv.innerHTML = `✅ <strong>Success!</strong><br/>${response.message} `;
            form.reset();
        } catch (err) {
            resultDiv.style.background = '#fee2e2';
            resultDiv.style.color = '#991b1b';
            resultDiv.textContent = `❌ Error: ${err.message} `;
        }
    });

    form.dataset.listenerAdded = 'true';
}
