export const FOOD_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8080/api/food-posts')
  .replace(/\/$/, '');
export const API_BASE_URL = FOOD_URL.replace(/\/food-posts$/, '');

export async function request(url, { token, method = 'GET', body, signal, fallback, errors = {} } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(url, { method, headers, body: JSON.stringify(body), signal });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const message = errors[response.status] || data?.detail || data?.message || fallback;
    const error = new Error(message || 'Something went wrong. Please try again.');
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? undefined : response.json();
}
