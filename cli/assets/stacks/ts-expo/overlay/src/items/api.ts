import { API_URL } from '../config';

export type Item = { id: number; title: string };

// A native app has no origin of its own, so the address is absolute.
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}/api${path}`, init);
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return (await response.json()) as T;
}

export const listItems = () => call<Item[]>('/items');

export const createItem = (title: string) =>
  call<Item>('/items', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title }),
  });
