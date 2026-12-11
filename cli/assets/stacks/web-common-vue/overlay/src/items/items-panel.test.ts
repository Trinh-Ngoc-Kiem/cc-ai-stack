import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import ItemsPanel from './ItemsPanel.vue';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

type Item = { id: number; title: string };
type Options = { items?: Item[]; listFails?: boolean; createStatus?: number; offline?: boolean };

// A tiny in-memory API behind fetch.
function stubApi({ items = [], listFails, createStatus, offline }: Options = {}) {
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      if (offline) throw new TypeError('fetch failed');
      if (createStatus) return json({}, createStatus);
      items.push({ id: items.length + 1, ...JSON.parse(String(init.body)) });
      return json(items.at(-1), 201);
    }
    return listFails ? json({}, 502) : json(items);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

let wrapper: VueWrapper;
// The controls are enabled one render after mounting.
const render = async () => {
  wrapper = mount(ItemsPanel, { attachTo: document.body });
  await nextTick();
};
const posts = (fetch: ReturnType<typeof stubApi>) => fetch.mock.calls.filter(([, init]) => init?.method === 'POST');
const shows = (text: string) => vi.waitFor(() => expect(wrapper.text()).toContain(text), { timeout: 5000 });
const submit = async (title: string) => {
  await wrapper.get('input').setValue(title);
  await wrapper.get('form').trigger('submit');
};

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
});

describe('ItemsPanel', () => {
  it('says when there are no items', async () => {
    stubApi();
    await render();
    await shows('No items yet.');
  });

  it('shows the items of the API', async () => {
    stubApi({ items: [{ id: 1, title: 'Buy milk' }] });
    await render();
    await shows('Buy milk');
    expect(wrapper.text()).not.toContain('No items yet.');
  });

  it('sends the trimmed title, clears the input and shows the item', async () => {
    const fetch = stubApi();
    await render();
    await submit('  first  ');
    await shows('first');
    expect(posts(fetch).map(([, init]) => init?.body)).toEqual(['{"title":"first"}']);
    expect(wrapper.get('input').element.value).toBe('');
  });

  // Both submits happen before Vue re-renders, so a disabled button cannot stop the second one.
  it('sends one request when submitted twice in a row', async () => {
    const fetch = stubApi();
    await render();
    await wrapper.get('input').setValue('once');
    void wrapper.get('form').trigger('submit');
    await wrapper.get('form').trigger('submit');
    await shows('once');
    expect(posts(fetch)).toHaveLength(1);
  });

  it('does not send a blank title and limits its length', async () => {
    const fetch = stubApi();
    await render();
    await submit('   ');
    await flushPromises();
    expect(posts(fetch)).toEqual([]);
    expect(wrapper.get('input').attributes('maxlength')).toBe('200');
  });

  it.each([
    ['a rejected title', { createStatus: 400 }],
    ['a lost connection', { offline: true }],
  ])('reports %s and lets the user try again', async (_, options) => {
    stubApi(options);
    await render();
    await submit('x');
    await vi.waitFor(() => expect(wrapper.get('[role="alert"]').text()).toBe('Could not add the item.'));
    expect(wrapper.get('button').element.disabled).toBe(false);
  });

  it('reports an unreachable API', async () => {
    stubApi({ listFails: true });
    await render();
    await shows('Could not reach the API.');
  });

  it('shows a title with HTML as text', async () => {
    stubApi({ items: [{ id: 1, title: '<img src=x onerror=alert(1)>' }] });
    await render();
    await shows('<img src=x onerror=alert(1)>');
    expect(wrapper.find('img').exists()).toBe(false);
  });
});
