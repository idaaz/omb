import { auth, menu, orders, DEFAULT_OUTLET_ID, storage } from '../api.js';
import { state, addToCart, clearCart, saveCartToStorage } from '../state.js';
import { showError, formatCurrency as formatPrice, vibrate } from '../utils.js';

// DOM Elements
const foodGrid = document.getElementById('food-grid');
const cartItems = document.getElementById('cart-items');
const cartCount = document.getElementById('cart-count');
const checkoutSection = document.getElementById('checkout-section');
const myOrdersList = document.getElementById('my-orders-list');
const errorMessage = document.getElementById('error-message');
const searchInput = document.getElementById('search-input');

let countdownInterval;
let searchTimeout;

// Search Event Listener
if (searchInput) {
  searchInput.addEventListener('input', (e) => {
    const searchTerm = e.target.value.trim();
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      loadFoodItems(searchTerm);
    }, 300);
  });
}

// --- Menu Functions ---
export async function loadFoodItems(searchTerm = '') {
  if (!foodGrid) return;
  foodGrid.innerHTML = '';

  const outletId = storage.get('selectedOutletId') || DEFAULT_OUTLET_ID;

  try {
    // Always fetch items for the current outlet
    state.menuItems = await menu.getAll(outletId);

    // Update balance in UI if student
    if (state.currentUser && state.currentUser.role === 'student') {
      const userBadge = document.getElementById('user-badge');
      if (userBadge) {
        // Toggle Balance Logic
        window.toggleBalance = () => {
          const balVal = document.getElementById('balance-val');
          const balBtn = document.getElementById('balance-btn');
          if (balVal.style.display === 'none') {
            balVal.style.display = 'inline';
            balVal.previousElementSibling.style.display = 'none'; // hide mask
            balBtn.textContent = '🙈';
          } else {
            balVal.style.display = 'none';
            balVal.previousElementSibling.style.display = 'inline'; // show mask
            balBtn.textContent = '👁️';
          }
        };

        userBadge.innerHTML = `
            <div class="user-badge" style="display:flex; align-items:center; gap:6px;">
                <span>💰 Rs.</span>
                <span class="balance-mask">****</span>
                <span id="balance-val" style="display:none; font-weight:bold;">${state.currentUser.balance || 0}</span>
                <button id="balance-btn" onclick="toggleBalance()" style="background:none; border:none; cursor:pointer; font-size:1.1em; padding:0;">👁️</button>
                <span style="opacity:0.5;">|</span>
                <span>${state.currentUser.username}</span>
            </div>
        `;
      }
    }

    if (searchTerm) {
      await searchFoodItems(searchTerm);
      return;
    }

    // Derive categories dynamically from items
    const categories = [...new Set(state.menuItems.map(item => item.category || 'Other'))];

    if (categories.length === 0) {
      foodGrid.innerHTML = '<div class="loading"><h3>No items available for this outlet</h3></div>';
      return;
    }

    // Load items for each category
    for (const category of categories) {
      const catItems = state.menuItems.filter(item => (item.category || 'Other') === category);
      // For initial load, we show first 4 items per category
      appendCategoryItems(category, catItems.slice(0, 4), true);

      // Manage Load More button visibility
      const catId = category.replace(/\s+/g, '-').replace(/[&]/g, '').toLowerCase();
      const btnContainer = document.getElementById(`btn-container-${catId}`);
      if (btnContainer) {
        btnContainer.style.display = (catItems.length > 4) ? 'block' : 'none';
      }
    }
  } catch (error) {
    showError(`Failed to load menu: ${error.message}`);
  }
}

async function searchFoodItems(searchTerm) {
  foodGrid.innerHTML = '<div class="loading">Searching...</div>';
  try {
    const filtered = state.menuItems.filter(item =>
      item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.category && item.category.toLowerCase().includes(searchTerm.toLowerCase()))
    );

    if (filtered.length === 0) {
      foodGrid.innerHTML = `<div class="loading"><h3>No items found</h3></div>`;
      return;
    }
    renderSearchResults(filtered);
  } catch (error) {
    showError(`Search failed: ${error.message}`);
  }
}

window.loadMore = async (category) => {
  const catId = category.replace(/\s+/g, '-').replace(/[&]/g, '').toLowerCase();
  const currentCount = document.querySelectorAll(`#grid-${catId} .food-card`).length;

  const catItems = state.menuItems.filter(item => (item.category || 'Other') === category);
  const nextBatch = catItems.slice(currentCount, currentCount + 6);

  if (nextBatch.length > 0) {
    document.getElementById(`grid-${catId}`).insertAdjacentHTML('beforeend', renderItemsHTML(nextBatch));
  }

  const btnContainer = document.getElementById(`btn-container-${catId}`);
  if (btnContainer) {
    btnContainer.style.display = (currentCount + nextBatch.length < catItems.length) ? 'block' : 'none';
  }
};

function appendCategoryItems(category, items, isNewSection) {
  const catId = category.replace(/\s+/g, '-').replace(/[&]/g, '').toLowerCase();
  let section = document.getElementById(`cat-section-${catId}`);

  if (!section || isNewSection) {
    if (isNewSection && section) section.remove();
    const sectionHTML = `
      <div class="category-section" id="cat-section-${catId}">
        <h2 class="category-title">${category}</h2>
        <div class="items-grid" id="grid-${catId}">
          ${renderItemsHTML(items)}
        </div>
        <div class="load-more-container" id="btn-container-${catId}">
           <button class="btn btn-sm btn-secondary" onclick="window.loadMore('${category}')">Show More ⬇️</button>
        </div>
      </div>
    `;
    foodGrid.insertAdjacentHTML('beforeend', sectionHTML);
  } else {
    document.getElementById(`grid-${catId}`).insertAdjacentHTML('beforeend', renderItemsHTML(items));
  }
}


function renderSearchResults(items) {
  const grouped = items.reduce((acc, item) => {
    const cat = item.category || 'Other';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {});

  foodGrid.innerHTML = Object.entries(grouped).map(([category, items]) => `
    <div class="category-section">
      <h2 class="category-title">${category} (Search Results)</h2>
      <div class="items-grid">
        ${renderItemsHTML(items)}
      </div>
    </div>
  `).join('');
}

function renderItemsHTML(items) {
  return items.map(item => {
    const isAvailable = item.is_available;
    const clickHandler = isAvailable
      ? `window.selectItem('${item.id}', '${item.name}', ${item.price}, true)`
      : `window.showErrorMsg('${item.name} is currently not available')`;

    return `
        <div class="food-card ${!isAvailable ? 'unavailable' : ''}"
             onclick="${clickHandler}"
             style="${isAvailable ? 'cursor: pointer;' : 'cursor: not-allowed;'}">
             
          <div class="food-card-content">
            <div class="food-info">
              <h3>${item.name}</h3>
              <p class="food-price">${formatPrice(item.price)}</p>
            </div>
          </div>
        </div>
    `}).join('');
}

// --- Cart Functions ---
export async function loadCart() {
  // We already have loadCartFromStorage in app.js
  renderCart();
}

export function renderCart() {
  const { cart } = state;
  const totalQty = cart.reduce((sum, item) => sum + item.quantity, 0);
  const totalPrice = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

  if (cartCount) cartCount.textContent = `${totalQty} items (${formatPrice(totalPrice)})`;

  // Update mobile bottom nav badge
  const navCartBadge = document.getElementById('nav-cart-badge');
  if (navCartBadge) {
    navCartBadge.textContent = totalQty;
    navCartBadge.style.display = totalQty > 0 ? 'block' : 'none';
  }

  if (!cartItems) return;

  if (cart.length === 0) {
    cartItems.innerHTML = `<div class="empty-cart"><p>Your cart is empty.</p></div>`;
    if (checkoutSection) checkoutSection.style.display = 'none';
    return;
  }

  cartItems.innerHTML = cart.map(item => `
        <div class="cart-item draft">
          <div class="cart-item-info">
            <strong>${item.name}</strong>
            <div class="quantity-controls">
              <button onclick="window.updateQuantity('${item.id}', ${item.quantity - 1})">−</button>
              <span>${item.quantity}</span>
              <button onclick="window.updateQuantity('${item.id}', ${item.quantity + 1})">＋</button>
            </div>
          </div>
          <div style="text-align: right;">
            <div>${formatPrice(item.price * item.quantity)}</div>
            <button class="remove-btn" onclick="window.removeFromCart('${item.id}')">🗑️</button>
          </div>
        </div>
    `).join('');

  if (checkoutSection) {
    checkoutSection.innerHTML = `
        <div class="form-group" style="padding: 0.75rem;">
          <label style="font-size: 0.9rem; margin-bottom: 4px;">🕒 Arrival Time</label>
          <input type="time" id="pickup-time-input" style="width: 100%; border: 1px solid #ddd; padding: 8px; border-radius: 6px; font-size: 0.9rem;" required />
        </div>

        <div style="padding: 0.75rem; padding-top: 0;">
          <button id="checkout-btn" class="btn btn-success" style="width: 100%; border-radius: 8px; font-weight: 700; height: 44px; font-size: 1rem;">Place Order</button>
        </div>
    `;
    checkoutSection.style.display = 'block';
    document.getElementById('checkout-btn').addEventListener('click', showPaymentModal);
  }
}

// Show payment selection modal
function showPaymentModal() {
  const pickupTimeInput = document.getElementById('pickup-time-input');
  const pickupTime = pickupTimeInput ? pickupTimeInput.value : null;

  if (!pickupTime) {
    alert('Please select your arrival time');
    return;
  }

  // Create modal
  const modal = document.createElement('div');
  modal.id = 'payment-modal';
  modal.style.cssText = 'position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 20px;';

  modal.innerHTML = `
    <div style="background: white; border-radius: 16px; padding: 24px; max-width: 400px; width: 100%; box-shadow: 0 20px 60px rgba(0,0,0,0.3); max-height: 90vh; overflow-y: auto;">
      <h3 style="margin: 0 0 16px 0; font-size: 1.25rem; color: #1e293b;">💳 Select Payment Method</h3>
      
      <div style="display: flex; flex-direction: column; gap: 10px; margin-bottom: 20px;">
        <label style="display: flex; align-items: center; gap: 12px; background: #f8fafc; padding: 12px; border-radius: 10px; cursor: pointer; border: 2px solid #e2e8f0; transition: all 0.2s;">
          <input type="radio" name="payment-method-modal" value="cash" checked style="width: 20px; height: 20px;">
          <div>
            <div style="font-weight: 700; color: #1e293b;">💵 Cash on Delivery</div>
            <div style="font-size: 0.8rem; color: #64748b;">Pay at counter</div>
          </div>
        </label>
        
        <label style="display: flex; align-items: center; gap: 12px; background: #f8fafc; padding: 12px; border-radius: 10px; cursor: pointer; border: 2px solid #e2e8f0; transition: all 0.2s;">
          <input type="radio" name="payment-method-modal" value="online" style="width: 20px; height: 20px;">
          <div>
            <div style="font-weight: 700; color: #1e293b;">📲 Online Payment</div>
            <div style="font-size: 0.8rem; color: #64748b;">eSewa, Khalti, Bank</div>
          </div>
        </label>
        
        <label style="display: flex; align-items: center; gap: 12px; background: #eff6ff; padding: 12px; border-radius: 10px; cursor: pointer; border: 2px solid #3b82f6; transition: all 0.2s;">
          <input type="radio" name="payment-method-modal" value="prepaid" style="width: 20px; height: 20px;">
          <div>
            <div style="font-weight: 700; color: #1e293b;">💳 Prepaid Wallet</div>
            <div style="font-size: 0.8rem; color: #2563eb;">Auto-deduct from balance</div>
          </div>
        </label>
      </div>
      
      <div id="qr-code-section" style="display: none; margin-bottom: 20px; text-align: center; padding: 16px; background: #f8fafc; border-radius: 12px;">
        <img src="assets/esewa_qr.jpg" alt="eSewa QR Code" style="width: 100%; max-width: 300px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1);">
        <p style="margin-top: 12px; font-size: 0.9rem; color: #64748b;">Scan QR code to pay via eSewa</p>
        <p style="margin: 4px 0 0 0; font-size: 0.85rem; font-weight: 600; color: #1e293b;">After payment, click "Confirm Order" below</p>
      </div>

      <div style="margin-bottom: 20px;">
          <label style="display: flex; align-items: center; gap: 12px; background: #fff0f5; padding: 12px; border-radius: 10px; cursor: pointer; border: 2px solid #fbcfe8; transition: all 0.2s;">
            <input type="radio" name="payment-method-modal" value="postpaid_card" style="width: 20px; height: 20px;">
            <div>
              <div style="font-weight: 700; color: #831843;">💳 Post Paid Card</div>
              <div style="font-size: 0.8rem; color: #db2777;">Tap card at counter to pay</div>
            </div>
          </label>
      </div>
      
      <div style="display: flex; gap: 10px;">
        <button id="cancel-payment" style="flex: 1; padding: 12px; border: 2px solid #e2e8f0; background: white; border-radius: 8px; font-weight: 700; color: #64748b; cursor: pointer;">Cancel</button>
        <button id="confirm-payment" style="flex: 2; padding: 12px; border: none; background: #4f46e5; color: white; border-radius: 8px; font-weight: 700; cursor: pointer;">Confirm Order</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  // Add radio button change listeners to show/hide QR code
  const radioButtons = modal.querySelectorAll('input[name="payment-method-modal"]');
  const qrSection = modal.querySelector('#qr-code-section');

  radioButtons.forEach(radio => {
    radio.addEventListener('change', (e) => {
      if (e.target.value === 'online') {
        qrSection.style.display = 'block';
      } else {
        qrSection.style.display = 'none';
      }
    });
  });

  // Add click handlers
  document.getElementById('cancel-payment').addEventListener('click', () => {
    modal.remove();
  });

  document.getElementById('confirm-payment').addEventListener('click', () => {
    const selectedMethod = document.querySelector('input[name="payment-method-modal"]:checked')?.value || 'cash';
    modal.remove();
    processCheckout(pickupTime, selectedMethod);
  });

  // Close on background click
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      modal.remove();
    }
  });
}

// --- Order Functions ---
async function processCheckout(pickupTime, paymentMethod) {
  if (state.cart.length === 0) return;

  const checkoutBtn = document.getElementById('checkout-btn');
  const totalQty = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  const totalAmount = state.cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

  // Only enforce balance check if using PREPAID
  if (paymentMethod === 'prepaid' && state.currentUser && state.currentUser.balance < totalAmount) {
    alert(`Insufficient Balance! You need Rs. ${totalAmount}, but only have Rs. ${state.currentUser.balance}. Please visit the canteen for top-up.`);
    return;
  }

  if (checkoutBtn) {
    checkoutBtn.disabled = true;
    checkoutBtn.textContent = 'Processing...';
  }

  try {
    // 1. Group items by their specific outlet_id
    const ordersByOutlet = state.cart.reduce((acc, item) => {
      const oid = item.outlet_id;
      if (!acc[oid]) acc[oid] = [];
      acc[oid].push(item);
      return acc;
    }, {});

    const outletIds = Object.keys(ordersByOutlet);
    const results = [];

    // 2. Create a separate order for each outlet
    for (const oid of outletIds) {
      const outletItems = ordersByOutlet[oid];
      const result = await orders.create(oid, outletItems, pickupTime, paymentMethod);
      results.push(result);
    }

    alert(`Successfully placed ${results.length} order(s)!`);
    clearCart();
    renderCart();

    // Refresh orders and open the sheet
    await loadUserOrders();
    window.openOrders();
  } catch (error) {
    showError('Checkout failed: ' + error.message);
    checkoutBtn.disabled = false;
    checkoutBtn.textContent = 'Place Order';
  }
}

export async function loadUserOrders() {
  if (!myOrdersList) return;
  myOrdersList.innerHTML = '<div class="loading">Loading orders...</div>';

  try {
    const allOrders = await orders.getMyOrders();
    // Filter out completed and cancelled orders to keep the list clean
    const userOrders = allOrders.filter(o => o.status !== 'completed' && o.status !== 'cancelled');

    if (userOrders.length === 0) {
      myOrdersList.innerHTML = '<p>No active orders.</p>';
      return;
    }

    myOrdersList.innerHTML = userOrders.map(order => {
      const items = order.items || [];
      const itemsHtml = items.map(item => `
        <div style="display:flex; justify-content:space-between; font-size:0.85rem; color:${item.is_available === false ? '#ef4444' : '#64748b'}; margin-bottom:2px; ${item.is_available === false ? 'text-decoration:line-through; background:#fee2e2; padding:2px 4px; border-radius:4px;' : ''}" ${item.is_available === false ? 'title="This item is currently unavailable"' : ''}>
          <span>${item.menu_item_name} x ${item.quantity} ${item.is_available === false ? '⚠️' : ''}</span>
        </div>
      `).join('');

      return `
            <div class="order-card-client">
              <div class="order-header-client">
                <span class="order-id">#${order.id.slice(0, 6)}</span>
                <span class="order-status ${order.status}">${order.status}</span>
              </div>
              <div class="order-details">
                <p style="margin: 4px 0; color: #4f46e5; font-weight: 700; font-size: 0.85rem;">🏪 ${order.outlet_name || 'Outlet'}</p>
                
                <div class="order-items-minimal" style="background:#f8fafc; padding:8px; border-radius:6px; margin: 8px 0;">
                  ${itemsHtml || 'No items listed'}
                </div>

                ${order.pickup_code ? `
                  <div style="background:#e0e7ff; color:#3730a3; padding:4px 8px; border-radius:4px; display:inline-block; font-weight:bold; margin: 4px 0; width:100%; text-align:center; border: 1px dashed #3730a3;">
                      <span class="pickup-code-wrapper">
                          🎫 Code: 
                          <span class="pickup-code-mask">****</span>
                          <span class="pickup-code-val">${order.pickup_code}</span>
                          <button class="code-reveal-btn" onclick="toggleCode(this)">👁️</button>
                      </span>
                  </div>` : ''}
                <p style="margin-top: 8px;"><strong>Total:</strong> ${formatPrice(order.total_price)}</p>
                <p><small>${new Date(order.created_at).toLocaleString()}</small></p>
              </div>
              ${order.status === 'pending' || order.status === 'booking' ? `
                <button class="btn btn-sm btn-outline-error" onclick="window.cancelOrder('${order.id}')" style="width:100%; margin-top:5px; border: 1px solid #ef4444; color: #ef4444; background: transparent; padding: 4px; border-radius: 4px; cursor: pointer;">🚫 Cancel Order</button>
              ` : ''}
            </div>
        `;
    }).join('');
  } catch (error) {
    myOrdersList.innerHTML = `<p class="error">Failed to load orders: ${error.message}</p>`;
  }
}

window.cancelOrder = async (id) => {
  if (!confirm('Are you sure you want to cancel this order?')) return;
  try {
    await orders.updateStatus(id, 'cancelled');
    vibrate(15);
    await loadUserOrders();
  } catch (err) {
    alert('Failed to cancel order: ' + err.message);
  }
};

// --- Window Exposures ---
window.selectItem = (id, name, price, available) => {
  if (!available) return;
  const item = state.menuItems.find(i => i.id === id);
  if (item) {
    vibrate(10);
    addToCart(item);
    renderCart();
    if (window.autoOpenCartOnMobile) window.autoOpenCartOnMobile();
  }
};

window.showErrorMsg = (msg) => alert(msg);

window.updateQuantity = (id, qty) => {
  if (qty <= 0) {
    window.removeFromCart(id);
    return;
  }
  const item = state.cart.find(i => i.id === id);
  if (item) {
    item.quantity = qty;
    saveCartToStorage(); // Save changes!
    renderCart();
  }
};

window.removeFromCart = (id) => {
  state.cart = state.cart.filter(i => i.id !== id);
  saveCartToStorage(); // Save changes!
  renderCart();
};

document.addEventListener('refresh-orders', loadUserOrders);

// Shared toggle code function
window.toggleCode = (btn) => {
  const container = btn.parentElement;
  container.classList.toggle('revealed');
  btn.textContent = container.classList.contains('revealed') ? '🙈' : '👁️';
};
