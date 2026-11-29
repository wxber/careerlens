import { api } from '../shared/api.js';

export const state = { user: null, ready: false };
const listeners = new Set();

export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export function setUser(user) { state.user = user; listeners.forEach((fn) => fn(state)); }

// Restore the session from the HTTP-only cookie (the browser never sees the token)
export async function loadSession() {
  try { state.user = (await api.get('/api/auth/me')).data.user; } catch { state.user = null; }
  state.ready = true;
  listeners.forEach((fn) => fn(state));
  return state.user;
}

export async function logout() {
  try { await api.post('/api/auth/logout'); } finally { setUser(null); }
}
