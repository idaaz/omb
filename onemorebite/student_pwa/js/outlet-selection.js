import { outlets, storage } from './api.js';
import { showError } from './utils.js';

export async function showOutletSelection(onSelect) {
    const mainScreen = document.getElementById('main-screen');
    const loginScreen = document.getElementById('login-screen');

    // Create or get selection screen
    let selectionScreen = document.getElementById('outlet-selection-screen');
    if (!selectionScreen) {
        selectionScreen = document.createElement('div');
        selectionScreen.id = 'outlet-selection-screen';
        selectionScreen.className = 'screen';
        selectionScreen.style.display = 'flex';
        selectionScreen.innerHTML = `
            <div class="login-card" style="max-width: 400px; margin: 20px;">
                <div class="login-header">
                    <div class="icon">🏪</div>
                    <h1>Select Outlet</h1>
                    <p>Where are you ordering from?</p>
                </div>
                <div id="outlet-list" class="outlet-grid" style="display: grid; gap: 12px; margin-top: 20px;">
                    <div class="loading-spinner"></div>
                </div>
            </div>
        `;
        document.body.appendChild(selectionScreen);
    }

    // Hide other screens
    if (mainScreen) mainScreen.style.display = 'none';
    if (loginScreen) loginScreen.style.display = 'none';
    selectionScreen.style.display = 'flex';

    // Fetch and render outlets
    try {
        const outletList = await outlets.getAll();
        const container = selectionScreen.querySelector('#outlet-list');
        container.innerHTML = '';

        if (!outletList || outletList.length === 0) {
            container.innerHTML = '<p class="error">No outlets available.</p>';
            return;
        }

        outletList.forEach(outlet => {
            const btn = document.createElement('button');
            btn.className = 'btn btn-outline';
            btn.style.textAlign = 'left';
            btn.style.justifyContent = 'flex-start';
            btn.style.padding = '16px';
            btn.innerHTML = `
                <div>
                    <div style="font-weight: 700; font-size: 1.1em;">${outlet.name}</div>
                    <div style="font-size: 0.85em; opacity: 0.8;">📍 ${outlet.location || 'Campus'}</div>
                </div>
            `;

            btn.addEventListener('click', () => {
                storage.set('selectedOutletId', outlet.id);
                storage.set('selectedOutletName', outlet.name);
                selectionScreen.style.display = 'none';
                if (onSelect) onSelect(outlet.id);
            });

            container.appendChild(btn);
        });

    } catch (err) {
        showError('Failed to load outlets: ' + err.message);
    }
}
