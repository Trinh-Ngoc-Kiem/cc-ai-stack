// "tracked" files are infrastructure this tool keeps up to date; "seed" files are created once and
// belong to the user afterwards. The list lives in assets/stacks/ownership.json.
import { readAsset } from '../assets-dir';

export type Ownership = 'tracked' | 'seed';

// "**" crosses folders, "*" stays inside one. path.matchesGlob needs a newer Node than this CLI supports.
const toRegExp = (glob: string): RegExp =>
  new RegExp(`^${glob.split('**').map((part) => part.split('*').map((text) => text.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*')}$`);

let tracked: RegExp[] | undefined;

export function ownershipOf(path: string): Ownership {
  tracked ??= (JSON.parse(readAsset('stacks/ownership.json')) as { tracked: string[] }).tracked.map(toRegExp);
  return tracked.some((pattern) => pattern.test(path)) ? 'tracked' : 'seed';
}
