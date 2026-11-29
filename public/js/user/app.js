import { loadSession, setUser } from './state.js';
import { startRouter, navigate } from './router.js';
import { mountNavbar } from './components/navbar.js';
import { toast } from '../shared/toast.js';

// Session expired while using the app -> clear local state and ask the user to log in again
window.addEventListener('auth:expired', () => {
  setUser(null);
  toast('Your session expired. Please log in again.', 'error');
  navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
});

async function boot() {
  await loadSession();
  mountNavbar(document.getElementById('app-nav'));
  await startRouter();
}
boot();
