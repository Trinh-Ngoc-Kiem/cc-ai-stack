import { mkdirSync, readdirSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { resolveTarget, saveManaged, stamped, statOrNull } from '../fs/writer';
import { BASE_DIR, PENDING_DIR, type UpdatePlan } from './plan';

/** True when the plan changes something that is committed with the project. */
export const changesProject = ({ items }: UpdatePlan): boolean =>
  items.some((item) => ['create', 'replace', 'merge', 'conflict', 'delete', 'record'].includes(item.status));

function put(root: string, path: string, content: Buffer | string): void {
  const target = resolveTarget(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

/** Removes a file and the directories that it leaves empty. */
export function drop(root: string, path: string): void {
  rmSync(resolveTarget(root, path), { force: true });
  for (let dir = dirname(path); dir !== '.'; dir = dirname(dir)) {
    const target = resolveTarget(root, dir);
    if (!statOrNull(target) || readdirSync(target).length) return;
    rmdirSync(target);
  }
}

/**
 * "stamp: false" keeps the recorded version: "add" does not bring the other files up to date, and "update"
 * still has to show the notes of the releases in between.
 */
export function applyUpdate(root: string, plan: UpdatePlan, { stamp = true } = {}): void {
  // Only holds what the last run could not apply.
  rmSync(resolveTarget(root, PENDING_DIR), { recursive: true, force: true });
  for (const { path, status, after, base } of plan.items) {
    if (status === 'pending') {
      // The folder ignores itself, so it neither dirties the tree nor gets committed.
      put(root, `${PENDING_DIR}/.gitignore`, '*\n');
      put(root, `${PENDING_DIR}/${path}`, after!);
      continue;
    }
    if (status === 'delete') drop(root, path);
    else if (after) put(root, path, after);
    if (base) put(root, `${BASE_DIR}/${path}`, base);
    else if (base === null) drop(root, `${BASE_DIR}/${path}`);
  }
  if (changesProject(plan)) saveManaged(root, stamp ? stamped(plan.managed) : plan.managed);
}
