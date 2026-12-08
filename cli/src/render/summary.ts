// Plain-text blocks shown by "init".
import { QUESTIONS, type Lang } from '../catalog/catalog';
import { translate } from '../i18n/i18n';
import type { Manifest } from '../manifest/schema';

const valueAt = (data: object, path: string): unknown =>
  path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown>)?.[key], data);

export function summary(
  manifest: Manifest,
  lang: Lang,
  files: { dir: string; create: string[]; keep: string[] },
): string {
  const t = translate(lang);
  const rows: [string, string][] = [];
  const guided: string[] = [];
  const auto: string[] = [];

  for (const question of QUESTIONS) {
    const value = valueAt(manifest, question.field);
    const ids = [value ?? []].flat().map(String).filter((id) => id !== '' && id !== 'none');
    if (!ids.length) continue;
    const labels = ids.map((id) => {
      const option = question.options?.find((o) => o.id === id);
      if (id === 'auto') auto.push(question.label[lang]);
      if (option?.tier === 'T3' || id === 'other') guided.push(option?.label[lang] ?? manifest.notes[question.field]!);
      if (id === 'other') return manifest.notes[question.field]!;
      return option?.label[lang] ?? (id === 'auto' ? t('choice.auto') : id);
    });
    rows.push([question.label[lang], labels.join(', ')]);
  }

  const width = Math.max(...rows.map(([name]) => name.length));
  return [
    ...rows.map(([name, value]) => `${name.padEnd(width)}  ${value}`),
    ...(guided.length ? ['', `! ${t('summary.t3', { list: guided.join(', ') })}`] : []),
    ...(auto.length ? ['', `! ${t('summary.auto', { list: auto.join(', ') })}`] : []),
    '',
    `${t('summary.files', { dir: files.dir })}:`,
    ...files.create.map((path) => `  + ${path}`),
    ...(files.keep.length ? [`${t('summary.kept')}:`, ...files.keep.map((path) => `  = ${path}`)] : []),
  ].join('\n');
}

export function nextStep(lang: Lang, options: { dir?: string; usesClaude: boolean }): string {
  const t = translate(lang);
  const cd = options.dir && options.dir !== '.' ? `cd ${options.dir} && ` : '';
  const row = (label: string, text: string, mark = ' ') => `${mark} ${`${label}:`.padEnd(10)}${text}`;
  return [
    `── ${t('next.title')} ──────────────────────────────────`,
    row(t('next.done'), `${t('next.initialized')} → .claude-stack/project.yaml`, '✔'),
    ...(options.usesClaude
      ? [
          row(t('next.next'), t('next.kickoff'), '→'),
          row('Model', '/model opus'),
          row(t('next.command'), `${cd}claude  →  /cc:kickoff`),
          row(t('next.note'), t('next.trust')),
        ]
      : [row(t('next.next'), t('next.other'), '→')]),
    '───────────────────────────────────────────────',
  ].join('\n');
}
