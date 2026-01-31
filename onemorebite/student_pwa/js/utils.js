export function formatCurrency(amount) {
    return `Rs. ${amount}`;
}

export function showError(message, isSuccess = false) {
    const errEl = document.getElementById('error-message') || document.getElementById('login-error');
    if (!errEl) {
        alert(message);
        return;
    }
    errEl.textContent = message;
    errEl.className = isSuccess ? 'error-message success' : 'error-message';
    if (!isSuccess) {
        setTimeout(() => { if (errEl.textContent === message) errEl.textContent = ''; }, 5000);
    }
}

export function vibrate(pattern = 10) {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(pattern);
    }
}
