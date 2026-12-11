// Undoes what "init" or "adopt" recorded in managed.json.
import { readdirSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import * as clack from '@clack/prompts';
import { blockHash } from '../adopt/plan';
import type { Lang } from '../catalog/catalog';
import { hashOf, MANAGED_PATH, readManaged, readText, resolveTarget, saveManaged, statOrNull, type Managed } from '../fs/writer';
import { detectLang, translate } from '../i18n/i18n';
import { keyName, parseObject, unmergeJson } from '../merge/json';
import { findBlock, removeBlock } from '../merge/markdown-block';
import { drop } from '../update/apply';
import { BASE_DIR, PENDING_DIR } from '../update/plan';
import { printable } from './detect';

export type RemoveOptions = { dir?: string; lang?: string; yes?: boolean; dryRun?: boolean };

type Action = {
  path: string;
  label: string;
  edited: boolean;
  /** null deletes the file. */
  content: () => string | null;
  forget: (managed: Managed) => void;
};

// Every file is read and checked here, so a broken one stops the command before anything changes.
function planRemoval(root: string, managed: Managed, lang: Lang): { actions: Action[]; gone: Action['forget'][] } {
  const t = translate(lang);
  const actions: Action[] = [];
  const gone: Action['forget'][] = [];

  for (const [path, hash] of Object.entries(managed.files)) {
    const forget = (m: Managed) => delete m.files[path];
    const text = readText(root, path);
    if (text === undefined) gone.push(forget);
    else actions.push({ path, label: t('remove.delete', { path }), edited: hashOf(text) !== hash, content: () => null, forget });
  }

  for (const [path, record] of Object.entries(managed.blocks ?? {})) {
    const forget = (m: Managed) => delete m.blocks![path];
    const text = readText(root, path);
    const block = text === undefined ? undefined : findBlock(text, record.style);
    if (block === undefined) {
      gone.push(forget);
      continue;
    }
    actions.push({
      path,
      label: t('remove.block', { path }),
      edited: blockHash(block) !== record.hash,
      content: () => {
        const rest = removeBlock(text!, record.style);
        return record.createdFile && !rest.trim() ? null : rest;
      },
      forget,
    });
  }

  for (const [path, record] of Object.entries(managed.json ?? {})) {
    const forget = (m: Managed) => delete m.json![path];
    const text = readText(root, path);
    if (text === undefined) {
      gone.push(forget);
      continue;
    }
    const emptied = (result: string) => (record.createdFile && !Object.keys(parseObject(result)).length ? null : result);
    const { removed, kept } = unmergeJson(text, record.keys, record.parents, undefined, record.blanks);
    const names = (list: string[]) => t('remove.keys', { path, keys: list.join(', ') });
    if (!removed.length && !kept.length) gone.push(forget);
    if (removed.length) {
      actions.push({
        path,
        label: names(removed.map((e) => keyName(e.path)).reverse()),
        edited: false,
        content: () => emptied(unmergeJson(readText(root, path)!, removed, record.parents, undefined, record.blanks).text),
        forget: (m) => {
          const left = m.json![path]!.keys.filter((e) => kept.includes(keyName(e.path)));
          if (left.length) m.json![path] = { ...record, keys: left };
          else forget(m);
        },
      });
    }
    for (const name of kept) {
      const entry = record.keys.find((e) => keyName(e.path) === name)!;
      actions.push({
        path,
        label: names([name]),
        edited: true,
        content: () => emptied(unmergeJson(readText(root, path)!, [entry], record.parents, new Set([name]), record.blanks).text),
        forget: (m) => {
          const left = m.json![path]?.keys.filter((e) => keyName(e.path) !== name) ?? [];
          if (left.length) m.json![path]!.keys = left;
          else forget(m);
        },
      });
    }
  }
  return { actions, gone };
}

// Removes directories that the deletion left empty.
function prune(root: string, path: string): void {
  for (let dir = dirname(path); dir !== '.'; dir = dirname(dir)) {
    const target = resolveTarget(root, dir);
    if (!statOrNull(target) || readdirSync(target).length) return;
    rmdirSync(target);
  }
}

export async function remove(options: RemoveOptions): Promise<number> {
  const root = resolve(options.dir ?? '.');
  const lang = detectLang(options.lang, process.env) ?? 'en';
  const t = translate(lang);
  const interactive = !options.yes && !options.dryRun;
  const managed = readManaged(root);
  const { actions, gone } = planRemoval(root, managed, lang);

  if (!actions.length && !gone.length) {
    console.log(t('remove.nothing', { path: MANAGED_PATH }));
    return 0;
  }
  if (interactive && !(process.stdin.isTTY && process.stdout.isTTY)) throw new Error(t('remove.noTty'));
  console.log(`${t('remove.plan', { dir: root })}:`);
  for (const action of actions) console.log(printable(`  - ${action.label}${action.edited ? ' (*)' : ''}`));
  if (options.dryRun) {
    console.log(t('adopt.dryRun'));
    return 0;
  }

  const buttons = { active: t('yes'), inactive: t('no') };
  const selected: Action[] = [];
  const kept: string[] = [];
  const cancelled = () => {
    console.log(t('cancelled'));
    return 1;
  };
  for (const action of actions) {
    if (!action.edited) {
      selected.push(action);
      continue;
    }
    const answer = interactive
      ? await clack.confirm({ message: t('remove.modified', { what: action.label }), initialValue: false, ...buttons })
      : false;
    if (clack.isCancel(answer)) return cancelled();
    if (answer) selected.push(action);
    else kept.push(action.label);
  }
  if (interactive) {
    const answer = await clack.confirm({ message: t('remove.confirm'), ...buttons });
    if (clack.isCancel(answer) || !answer) return cancelled();
  }

  const before = { ...managed.files };
  for (const action of selected) {
    const target = resolveTarget(root, action.path);
    const content = action.content();
    if (content === null) {
      rmSync(target);
      prune(root, action.path);
    } else writeFileSync(target, content);
    action.forget(managed);
  }
  for (const forget of gone) forget(managed);
  rmSync(resolveTarget(root, PENDING_DIR), { recursive: true, force: true });
  // The stored base of a file that stays is still needed to merge it later.
  const forgotten = [...selected.map((action) => action.path), ...Object.keys(before)].filter((path) => !managed.files[path]);
  for (const path of new Set(forgotten)) drop(root, `${BASE_DIR}/${path}`);

  const left = [managed.files, managed.blocks, managed.json].some((record) => Object.keys(record ?? {}).length);
  if (left) saveManaged(root, managed);
  else {
    rmSync(resolveTarget(root, MANAGED_PATH), { force: true });
    prune(root, MANAGED_PATH);
  }
  if (kept.length) console.log(printable(t('remove.kept', { list: kept.join('; ') })));
  console.log(t('remove.done'));
  return 0;
}
