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

const stepRow = (label: string, text: string, mark = ' ') => `${mark} ${`${label}:`.padEnd(10)}${text}`;

const stepBlock = (lang: Lang, rows: string[]): string =>
  [
    `── ${translate(lang)('next.title')} ──────────────────────────────────`,
    ...rows,
    '───────────────────────────────────────────────',
  ].join('\n');

const cd = (dir?: string): string => (dir && dir !== '.' ? `cd ${dir} && ` : '');

export function nextStep(lang: Lang, options: { dir?: string; usesClaude: boolean }): string {
  const t = translate(lang);
  return stepBlock(lang, [
    stepRow(t('next.done'), `${t('next.initialized')} → .claude-stack/project.yaml`, '✔'),
    ...(options.usesClaude
      ? [
          stepRow(t('next.next'), t('next.kickoff'), '→'),
          stepRow('Model', '/model opus'),
          stepRow(t('next.command'), `${cd(options.dir)}claude  →  /cc:kickoff`),
          stepRow(t('next.note'), t('next.trust')),
        ]
      : [stepRow(t('next.next'), t('next.other'), '→')]),
  ]);
}

export function adoptNextStep(lang: Lang, options: { dir?: string; level: number; branch?: string }): string {
  const t = translate(lang);
  const onboard = options.level === 2;
  return stepBlock(lang, [
    stepRow(t('next.done'), t('next.adopted'), '✔'),
    stepRow(t('next.next'), t(onboard ? 'next.onboard' : 'next.profile'), '→'),
    stepRow('Model', onboard ? '/model opus' : '/model sonnet'),
    stepRow(t('next.command'), `${cd(options.dir)}claude  →  ${onboard ? '/cc:onboard' : '/cc:dev-project-setup'}`),
    ...(options.branch ? [stepRow('PR', `git push -u origin ${options.branch} && gh pr create`)] : []),
    stepRow(t('next.note'), t('next.trust')),
  ]);
}

export function updateNextStep(lang: Lang, options: { dir?: string; branch?: string; conflicts: boolean }): string {
  const t = translate(lang);
  return stepBlock(lang, [
    stepRow(t('next.done'), t('next.updated'), '✔'),
    stepRow(t('next.next'), t(options.conflicts ? 'next.resolve' : 'next.verify'), '→'),
    stepRow('Model', '/model sonnet'),
    stepRow(t('next.command'), `${cd(options.dir)}git status && git diff`),
    ...(options.branch ? [stepRow('PR', `git add -A && git commit && git push -u origin ${options.branch} && gh pr create`)] : []),
  ]);
}

export function addNextStep(lang: Lang, options: { dir?: string; branch?: string; conflicts: boolean; commands: string[] }): string {
  const t = translate(lang);
  return stepBlock(lang, [
    stepRow(t('next.done'), t('next.added'), '✔'),
    stepRow(t('next.next'), t(options.conflicts ? 'next.resolve' : 'next.verify'), '→'),
    stepRow('Model', '/model sonnet'),
    stepRow(t('next.command'), `${cd(options.dir)}${[...options.commands, 'git status && git diff'].join(' && ')}`),
    ...(options.branch ? [stepRow('PR', `git add -A && git commit && git push -u origin ${options.branch} && gh pr create`)] : []),
  ]);
}
