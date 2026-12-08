import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ItemsPanel } from './items-panel';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

// A tiny in-memory API behind fetch.
function stubApi(options: { listFails?: boolean; createFails?: boolean } = {}) {
  const items: { id: number; title: string }[] = [];
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      if (options.createFails) return json({}, 500);
      items.push({ id: items.length + 1, ...JSON.parse(String(init.body)) });
      return json(items.at(-1), 201);
    }
    return options.listFails ? json({}, 502) : json(items);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ItemsPanel', () => {
  it('adds an item and shows it', async () => {
    stubApi();
    render(<ItemsPanel />);
    await screen.findByText('No items yet.');
    await userEvent.type(screen.getByLabelText('New item'), 'Buy milk');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Buy milk')).toBeTruthy();
  });

  it('does not send a blank title', async () => {
    const fetch = stubApi();
    render(<ItemsPanel />);
    await userEvent.type(screen.getByLabelText('New item'), '   {Enter}');
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toEqual([]);
  });

  it('reports a failed create', async () => {
    stubApi({ createFails: true });
    render(<ItemsPanel />);
    await userEvent.type(screen.getByLabelText('New item'), 'x{Enter}');
    expect((await screen.findByRole('alert')).textContent).toBe('Could not add the item.');
  });

  it('reports an unreachable API', async () => {
    stubApi({ listFails: true });
    render(<ItemsPanel />);
    const alert = await screen.findByRole('alert', undefined, { timeout: 5000 });
    expect(alert.textContent).toBe('Could not reach the API.');
  });
});
