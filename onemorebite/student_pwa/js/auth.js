import { auth as apiAuth } from './api.js';
import { setCurrentUser } from './state.js';

export async function login(identifier, password, outletId = null) {
    const result = await apiAuth.login(identifier, password, outletId);
    const user = {
        id: result.user_id,
        role: result.role,
        username: identifier,
        full_name: result.full_name,
        balance: result.balance
    };
    setCurrentUser(user);
    return user;
}

export async function checkSession() {
    const user = apiAuth.getUser();
    if (user) {
        setCurrentUser(user);
        return user;
    }
    return null;
}

export async function logout() {
    apiAuth.logout();
    setCurrentUser(null);
}

export async function verifyAndSignup(studentId, password) {
    return await apiAuth.register(studentId, password);
}
