// Publishes the tarballs that were tested, never a rebuild.
//   node scripts/release-publish.mjs <tarball dir> [--dry-run [--strict]]
// --strict makes a dry run fail on what would stop the real publish.
// A package npm already has is skipped when it is identical, so a half finished release can be rerun.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { distTag, npmIntegrity } from './release-check.mjs';

// The alias depends on the CLI, so the CLI goes first.
const PACKAGES = ['cc-ai-stack', 'create-cc-ai-stack'];

export function publishPackages({
  dir,
  version,
  dryRun = false,
  strict = !dryRun,
  lookup = npmIntegrity,
  run = (args) => execFileSync('npm', args, { stdio: 'inherit' }),
  warn = console.warn,
}) {
  // Look at every package before publishing any of them.
  const pending = PACKAGES.filter((name) => {
    const file = join(dir, `${name}-${version}.tgz`);
    const local = `sha512-${createHash('sha512').update(readFileSync(file)).digest('base64')}`;
    const published = lookup(name, version);
    if (!published) return true;
    if (published !== local) {
      const message = `${name}@${version} is on npm and differs from this build; bump the version`;
      if (strict) throw new Error(message);
      warn(message);
    }
    return false;
  });
  for (const name of pending) {
    const args = ['publish', join(dir, `${name}-${version}.tgz`), '--access', 'public', '--tag', distTag(version)];
    run(dryRun ? [...args, '--dry-run'] : args);
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, ...flags] = process.argv.slice(2);
  try {
    if (!dir || flags.some((f) => !['--dry-run', '--strict'].includes(f))) {
      throw new Error('usage: release-publish.mjs <tarball dir> [--dry-run [--strict]]');
    }
    const version = process.env.VERSION;
    if (!version) throw new Error('VERSION is not set');
    // An absolute path, so npm does not read the argument as a registry package name.
    publishPackages({ dir: resolve(dir), version, dryRun: flags.includes('--dry-run'), strict: !flags.includes('--dry-run') || flags.includes('--strict') });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
