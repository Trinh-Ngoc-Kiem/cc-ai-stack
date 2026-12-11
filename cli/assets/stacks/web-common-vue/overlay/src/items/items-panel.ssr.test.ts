// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import ItemsPanel from './ItemsPanel.vue';

// A server-rendered page is visible before it runs in the browser.
describe('ItemsPanel rendered on the server', () => {
  it('cannot be used yet and calls no API', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const html = await renderToString(createSSRApp(ItemsPanel));
    expect(html).toMatch(/<input[^>]* disabled/);
    expect(html).toMatch(/<button[^>]* disabled/);
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
