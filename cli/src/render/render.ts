// Minimal templating: {{a.b}} and {{#if a.b}}...{{/if}}.
const lookup = (data: object, path: string): unknown =>
  path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], data);

const isEmpty = (value: unknown): boolean =>
  value === undefined || value === '' || value === 'none' || value === false ||
  (Array.isArray(value) && value.length === 0);

// Matches an if block that contains no other if block, so nesting resolves inside out.
const BLOCK = /\{\{#if ([\w.]+)\}\}((?:(?!\{\{#if )[\s\S])*?)\{\{\/if\}\}/;

export function render(template: string, data: object): string {
  let text = template;
  while (BLOCK.test(text)) {
    text = text.replace(BLOCK, (_, path: string, body: string) => (isEmpty(lookup(data, path)) ? '' : body));
  }
  if (/\{\{[#/]/.test(text)) throw new Error('Unbalanced {{#if}} block in template');
  // A single pass: braces inside values are left untouched.
  return text.replace(/\{\{([\w.]+)\}\}/g, (_, path: string) => {
    const value = lookup(data, path);
    if (value === undefined) throw new Error(`Unknown template variable: ${path}`);
    return Array.isArray(value) ? value.join(', ') : String(value);
  });
}
