export async function request(path, method = 'GET', data) {
  const response = await fetch(path, {
    method,
    cache: 'no-store',
    signal: method === 'GET' ? AbortSignal.timeout(15000) : undefined,
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: JSON.stringify(data),
  });
  if (response.status === 401 && method !== 'GET' && path !== '/api/auth/login') {
    document.dispatchEvent(new Event('session-expired'));
    throw Error('Sign in again to save changes.');
  }
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('The journal API is unavailable.');
  const body = await response.json();
  if (!response.ok) throw Error(body.error || `Request failed (${response.status})`);
  return body;
}

export const position = (id) => request('/api/positions/' + encodeURIComponent(id));
export const settings = (patch) => request('/api/settings', 'PUT', patch);
export async function snapshot() {
  const [positions, analytics, game, rules] = await Promise.all(
    ['positions', 'analytics', 'gamification', 'settings'].map((name) => request('/api/' + name)),
  );
  return { positions, analytics, game, rules };
}
