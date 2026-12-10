import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { apiUrl } from '../config';
import { ItemsScreen } from './items-screen';

const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });

// A tiny in-memory API behind fetch.
function stubApi(options: { listFails?: boolean; createFails?: boolean; offline?: boolean; seed?: string[] } = {}) {
  const items = (options.seed ?? []).map((title, index) => ({ id: index + 1, title }));
  const fetch = jest.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      if (options.offline) throw new TypeError('Network request failed');
      if (options.createFails) return json({}, 400);
      items.push({ id: items.length + 1, ...JSON.parse(String(init.body)) });
      return json(items.at(-1), 201);
    }
    return options.listFails ? json({}, 502) : json([...items]);
  });
  globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
  return fetch;
}

const posts = (fetch: ReturnType<typeof stubApi>) => fetch.mock.calls.filter(([, init]) => init?.method === 'POST');

const submit = async (text: string) => {
  await fireEvent.changeText(screen.getByLabelText('New item'), text);
  await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
};

const realFetch = globalThis.fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

describe('ItemsScreen', () => {
  it('lists the items the API already has', async () => {
    stubApi({ seed: ['bread', 'milk'] });
    await render(<ItemsScreen />);
    expect(await screen.findByText('bread')).toBeTruthy();
    expect(screen.getByText('milk')).toBeTruthy();
    expect(screen.queryByText('No items yet.')).toBeNull();
  });

  it('shows the items of the API after adding one', async () => {
    const fetch = stubApi();
    await render(<ItemsScreen />);
    await screen.findByText('No items yet.');
    await submit('  first  ');
    expect(await screen.findByText('first')).toBeTruthy();
    expect(fetch.mock.calls[0]![0]).toBe('http://localhost:3001/api/items');
    expect(posts(fetch)).toHaveLength(1);
    expect(posts(fetch)[0]![1]!.body).toBe('{"title":"first"}');
    expect(screen.getByLabelText('New item').props.value).toBe('');
  });

  it('does not send a blank title', async () => {
    const fetch = stubApi();
    await render(<ItemsScreen />);
    await submit('   ');
    expect(posts(fetch)).toEqual([]);
  });

  // Both presses happen before React re-renders, so a disabled button cannot stop the second one.
  it('sends one request when pressed twice in a row', async () => {
    const fetch = stubApi();
    await render(<ItemsScreen />);
    await fireEvent.changeText(screen.getByLabelText('New item'), 'once');
    const button = screen.getByRole('button', { name: 'Add' });
    await act(async () => {
      button.props.onClick?.({ persist() {}, stopPropagation() {} });
      button.props.onClick?.({ persist() {}, stopPropagation() {} });
    });
    expect(await screen.findByText('once')).toBeTruthy();
    expect(posts(fetch)).toHaveLength(1);
  });

  it.each([
    ['a rejected item', { createFails: true }],
    ['a network error', { offline: true }],
  ])('reports %s and accepts another try', async (_, options) => {
    const fetch = stubApi(options);
    await render(<ItemsScreen />);
    await submit('x');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not add the item.');
    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    expect(posts(fetch)).toHaveLength(2);
  });

  it('reports an unreachable API', async () => {
    stubApi({ listFails: true });
    await render(<ItemsScreen />);
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent('Could not reach the API.');
  });
});

describe('apiUrl', () => {
  it.each([
    [undefined, 'http://localhost:3001'],
    ['', 'http://localhost:3001'],
    ['https://example.com/', 'https://example.com'],
    ['http://10.0.2.2:3001', 'http://10.0.2.2:3001'],
  ])('%s -> %s', (value, expected) => expect(apiUrl(value)).toBe(expected));
});
