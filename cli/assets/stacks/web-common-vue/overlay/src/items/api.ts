export type Item = { id: number; title: string };

// Same origin: the dev server and the production server both proxy /api to the API.
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, init);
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
