let sessionToken = '';
let csrfToken = '';

function readCookie(name: string) {
  const item = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

export function setDashboardSession(token: string, csrf: string) {
  sessionToken = String(token || '');
  csrfToken = String(csrf || '');
}

export function clearDashboardSession() {
  sessionToken = '';
  csrfToken = '';
}

export function getDashboardSessionHeaders(method = 'GET'): Record<string, string> {
  const headers: Record<string, string> = {};
  if (sessionToken) headers.Authorization = 'Bearer ' + sessionToken;
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) {
    const csrf = readCookie('eclipse_dashboard_csrf') || csrfToken;
    if (csrf) headers['X-ECLIPSE-CSRF-TOKEN'] = csrf;
  }
  return headers;
}
