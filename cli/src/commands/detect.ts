import { existsSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { Lang } from '../catalog/catalog';
import { detect, type Detection } from '../detect/detect';
import { diskRepo, readGit } from '../detect/repo';
import { detectLang, translate } from '../i18n/i18n';
import { toProjectName } from './init';

export async function detectProject(root: string, lang: Lang): Promise<Detection> {
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`${root} is not a directory`);
  return detect(diskRepo(root, await readGit(root)), { name: toProjectName(basename(root)), lang });
}

// File names come from the repository and may carry terminal escape sequences.
// eslint-disable-next-line no-control-regex
export const printable = (line: string): string => line.replace(/[\u0000-\u001f\u007f-\u009f]/g, '?');

export function formatDetection({ fields, apps, existingAgents, warnings }: Detection, lang: Lang): string {
  const t = translate(lang);
  const rows = [
    [t('detect.field'), t('detect.value'), t('detect.confidence'), t('detect.evidence')],
    ...Object.entries(fields).map(([field, { value, confidence, evidence }]) => [
      field,
      String(Array.isArray(value) ? value.join(', ') : value),
      confidence,
      evidence.slice(0, 2).join(' | ') + (evidence.length > 2 ? ` (+${evidence.length - 2})` : ''),
    ]),
  ];
  const widths = [0, 1, 2].map((i) => Math.max(...rows.map((row) => row[i]!.length)));
  const lines = rows.map((row) => row.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join('  ').trimEnd());
  const section = (title: string, items: string[]) => (items.length ? ['', `${title}:`, ...items.map((i) => `  - ${i}`)] : []);
  return [
    ...lines,
    ...section(t('detect.apps'), apps.map((a) => `${a.path}: ${[a.language, ...a.frameworks].join(', ')}`)),
    ...section(t('detect.agents'), existingAgents),
    ...section(t('detect.warnings'), warnings),
  ]
    .map(printable)
    .join('\n');
}

export async function detectCommand(options: { dir?: string; json?: boolean; lang?: string }): Promise<number> {
  const lang = detectLang(options.lang, process.env) ?? 'en';
  const result = await detectProject(resolve(options.dir ?? '.'), lang);
  console.log(options.json ? JSON.stringify(result, null, 2) : formatDetection(result, lang));
  return 0;
}
