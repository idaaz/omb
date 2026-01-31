import { checkSession, login, verifyAndSignup, logout } from './auth.js';
import { loadCart, loadFoodItems, loadUserOrders } from './ui/student.js';
import { switchTab, loadFoodItemsAdmin, updateAdminUI } from './ui/admin.js';
import { showError } from './utils.js';
import { initMobileFeatures } from './mobile.js';
import { state, loadCartFromStorage } from './state.js';
import { showOutletSelection } from './outlet-selection.js';
import './pwa-install.js';

import { DEFAULT_OUTLET_ID, storage } from './api.js';
import { WS_URL } from './config.js';

// DOM Elements
const loginScreen = document.getElementById('login-screen');
const mainScreen = document.getElementById('main-screen');
const dashboard = document.getElementById('dashboard');
const loginForm = document.getElementById('login-form');

const isAdminPage = !!document.getElementById('admin-app');

// WebSocket setup
let socket;

function initSocket() {
    if (socket) return;

    socket = io(WS_URL);

    socket.on('connect', () => {
        const outletId = storage.get('selectedOutletId') || DEFAULT_OUTLET_ID;
        console.log(`Connected to WebSocket server (Outlet: ${outletId})`);
        socket.emit('join_outlet', outletId);
    });

    socket.on('order:new', (data) => {
        console.log('New order received:', data);
        if (isAdminPage) {
            loadFoodItemsAdmin(); // Refresh if menu changed (unlikely here but for parity)
            const event = new CustomEvent('refresh-admin-orders');
            document.dispatchEvent(event);
        }
    });

    socket.on('order:update', (data) => {
        console.log('Order status updated:', data);

        // Show notification for item availability changes on student page
        if (!isAdminPage && data.type === 'item_availability' && !data.is_available) {
            alert(`⚠️ NOTICE: One or more items in your order #${data.order_id.slice(0, 6)} ("${data.item_name}") are currently unavailable. Your order total has been adjusted.`);
        }

        // Refresh student orders if on student page
        if (!isAdminPage) {
            const event = new CustomEvent('refresh-orders', { detail: data });
            document.dispatchEvent(event);
        } else {
            const event = new CustomEvent('refresh-admin-orders', { detail: data });
            document.dispatchEvent(event);
        }
    });

    socket.on('menu:update', (data) => {
        console.log('Menu updated:', data);
        if (isAdminPage) {
            loadFoodItemsAdmin();
        } else {
            loadFoodItems();
        }
    });
}

// Init
async function init() {
    // Initialize mobile features (sheets, bottom nav)
    initMobileFeatures();

    // Load local cart
    loadCartFromStorage();

    const user = await checkSession();

    if (user) {
        initSocket();

        // On student page, ensure outlet is selected
        if (!isAdminPage && !storage.get('selectedOutletId')) {
            showOutletSelection(() => {
                handleUserRedirect(user);
            });
        } else {
            handleUserRedirect(user);
        }
    } else {
        if (loginScreen) loginScreen.style.display = 'flex';
    }
}

function handleUserRedirect(user, isManualLogin = false) {
    const isAdmin = ['admin', 'outlet_admin', 'chef'].includes(user.role);

    if (isAdminPage) {
        if (!isAdmin) {
            alert('Access Denied. Admins only.');
            logout();
            window.location.href = 'index.html';
            return;
        }
        showAdminDashboard(user);
    } else {
        // On student page: if user is admin, we allow them to stay.
        // Only ask to redirect if they just manually logged in.
        if (isAdmin && isManualLogin) {
            if (confirm('You are an admin. Go to Admin Dashboard?')) {
                window.location.href = 'admin.html';
                return;
            }
        }
        showStudentApp(user);
    }
}

// Student View
async function showStudentApp(user) {
    if (loginScreen) loginScreen.style.display = 'none';
    if (mainScreen) mainScreen.style.display = 'block';

    // Set personalized greeting
    const greeting = document.getElementById('user-greeting');
    const installPromptText = document.getElementById('install-prompt-text');

    if (greeting) {
        greeting.textContent = `Hello, ${user.full_name || 'Student'}`;
    }

    if (installPromptText) {
        const isInstalled = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
        if (!isInstalled) {
            installPromptText.innerHTML = `install the app for a better experience <a href="#" id="install-link" style="color: var(--primary-color); font-weight: 600; text-decoration: underline;">Install Now</a>`;
            const installLink = document.getElementById('install-link');
            if (installLink) {
                installLink.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.PWA && window.PWA.showInstallPrompt) {
                        window.PWA.showInstallPrompt();
                    }
                });
            }
        } else {
            installPromptText.textContent = "Discover and order delicious food items.";
        }
    }

    await loadCart();
    await loadFoodItems();
    await loadUserOrders();

    // Update outlet name in header
    const outletNameDisp = document.getElementById('current-outlet-name');
    if (outletNameDisp) {
        outletNameDisp.textContent = storage.get('selectedOutletName') || 'Canteen';
    }

    // Change Outlet Button
    const changeOutletBtn = document.getElementById('change-outlet-btn');
    if (changeOutletBtn) {
        changeOutletBtn.onclick = () => {
            showOutletSelection((newOutletId) => {
                // Fully reload to clear states and re-fetch for new outlet
                window.location.reload();
            });
        };
    }
}

// Admin View
async function showAdminDashboard(user) {
    if (loginScreen) loginScreen.style.display = 'none';
    if (dashboard) dashboard.style.display = 'block';

    // Default tab
    switchTab('live-orders');
    updateAdminUI();
}

// Login Handler
if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const idInput = document.getElementById('student-id') || document.getElementById('admin-email');
        const passInput = document.getElementById('password') || document.getElementById('admin-password');

        try {
            const outletSelect = document.getElementById('login-outlet-select');
            const outletId = outletSelect ? outletSelect.value : null;
            const userEmail = idInput.value.trim();

            // Check if user is a super admin
            const superAdmins = ['admin@np.edu', 'admin2@np.edu'];
            const isSuperAdmin = superAdmins.includes(userEmail);

            // Super admins don't need to select an outlet
            if (!isSuperAdmin && outletSelect && !outletId) {
                showError('Please select an outlet to continue');
                return;
            }

            const user = await login(idInput.value, passInput.value, outletId);

            // If logging in as admin/outlet-admin, store the outlet they logged into
            if (user.role === 'admin' && outletId) {
                storage.set('selectedOutletId', outletId);
                // Also try to find and store the name for UI
                if (outletSelect) {
                    const outletName = outletSelect.options[outletSelect.selectedIndex].text;
                    storage.set('selectedOutletName', outletName);
                }
            } else if (user.role === 'admin' && user.outlet_id) {
                // Backup: use the outlet assigned by backend
                storage.set('selectedOutletId', user.outlet_id);
            }

            handleUserRedirect(user, true);
        } catch (err) {
            showError(`Login failed: ${err.message}`);
        }
    });

    // Dynamic validation: Remove required attribute for super admins
    const adminEmailInput = document.getElementById('admin-email');
    const outletSelect = document.getElementById('login-outlet-select');

    if (adminEmailInput && outletSelect) {
        adminEmailInput.addEventListener('input', (e) => {
            const email = e.target.value.trim();
            const superAdmins = ['admin@np.edu', 'admin2@np.edu'];

            if (superAdmins.includes(email)) {
                outletSelect.removeAttribute('required');
            } else {
                outletSelect.setAttribute('required', 'required');
            }
        });
    }
}


// Logout Handler
const logoutBtn = document.getElementById('logout-btn');
if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
        await logout();
        window.location.reload();
    });
}

// Signup Handler (Student Only)
const signupBtn = document.getElementById('signup-btn');
if (signupBtn) {
    signupBtn.addEventListener('click', async () => {
        const studentId = document.getElementById('student-id').value;
        const password = document.getElementById('password').value;

        if (!studentId || !password) {
            showError('Please enter Student ID and password.');
            return;
        }

        try {
            showError('Verifying and registering...', true);
            const user = await verifyAndSignup(studentId, password);
            if (user && user.token) {
                handleUserRedirect(user, true);
            } else {
                showError('Signup successful! You can now sign in.', true);
            }
        } catch (err) {
            showError(err.message);
        }
    });
}

// Start
init();
