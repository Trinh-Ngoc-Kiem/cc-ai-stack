// "tracked" files are infrastructure this tool keeps up to date; "seed" files are created once and
// belong to the user afterwards. The list lives in assets/stacks/ownership.json.
import { readAsset } from '../assets-dir';

export type Ownership = 'tracked' | 'seed';

// "**" crosses folders, "*" stays inside one. path.matchesGlob needs a newer Node than this CLI supports.
const toRegExp = (glob: string): RegExp =>
  new RegExp(`^${glob.split('**').map((part) => part.split('*').map((text) => text.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*')}$`);

const data = () => JSON.parse(readAsset('stacks/ownership.json')) as { tracked: string[]; retired: string[] };

let tracked: RegExp[] | undefined;

/**
 * Paths an earlier version rendered and this one no longer does. Listed by hand: managed.json also holds
 * what generators created, so "not rendered" alone must never delete a file.
 */
export const retiredPaths = (): string[] => data().retired;

export function ownershipOf(path: string): Ownership {
  tracked ??= data().tracked.map(toRegExp);
  return tracked.some((pattern) => pattern.test(path)) ? 'tracked' : 'seed';
}
