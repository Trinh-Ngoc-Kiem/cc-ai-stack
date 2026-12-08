import type { Lang } from '../catalog/catalog';
import en from './en.json';
import vi from './vi.json';

const MESSAGES: Record<Lang, Record<string, string>> = { en, vi };

export const translate =
  (lang: Lang) =>
  (key: string, values: Record<string, string> = {}): string =>
    (MESSAGES[lang][key] ?? key).replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);

/** --lang wins, then the locale; undefined means we have to ask. */
export function detectLang(flag: string | undefined, env: NodeJS.ProcessEnv): Lang | undefined {
  if (flag !== undefined) {
    if (flag !== 'en' && flag !== 'vi') throw new Error(`Unsupported --lang "${flag}". Use "en" or "vi".`);
    return flag;
  }
  const locale = env.LC_ALL || env.LC_MESSAGES || env.LANG || '';
  if (/^vi([_.-]|$)/i.test(locale)) return 'vi';
  if (/^en([_.-]|$)/i.test(locale)) return 'en';
  return undefined;
}
