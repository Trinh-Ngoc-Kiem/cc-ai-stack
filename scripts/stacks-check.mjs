// Lists pinned versions in the stack packs that have a newer release. Upgrades stay a deliberate edit.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const stacks = new URL('../cli/assets/stacks/', import.meta.url).pathname;
const pins = new Map(Object.entries(JSON.parse(readFileSync(join(stacks, 'versions.json'), 'utf8'))));
const collect = (json) => {
  for (const section of [json.dependencies, json.devDependencies]) {
    for (const [name, version] of Object.entries(section ?? {})) if (version) pins.set(name, version);
  }
};
for (const entry of readdirSync(stacks, { withFileTypes: true }).filter((e) => e.isDirectory())) {
  collect(JSON.parse(readFileSync(join(stacks, entry.name, 'pack.json'), 'utf8')).package ?? {});
}
collect(JSON.parse(readFileSync(join(stacks, 'monorepo-turbo/overlay/package.json'), 'utf8').replace(/__[A-Z_]+__/g, 'x')));

for (const [name, pinned] of [...pins].sort()) {
  // Tools that are not npm packages (uv, terraform, java...) have to be checked by hand.
  let latest;
  try {
    latest = execFileSync('npm', ['view', name, 'version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (error) {
    if (String(error.stderr ?? '').includes('E404')) continue;
    throw error;
  }
  if (latest !== pinned) console.log(`${name.padEnd(32)} ${pinned.padEnd(12)} latest ${latest}`);
}
