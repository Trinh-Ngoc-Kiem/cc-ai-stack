import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { detectLang, translate } from '../i18n/i18n';
import { atLeast, execRunner, GO_HINT, JDK_HINT, UV_HINT, versionOf } from './doctor';
import { loadManifest, MANIFEST_PATH } from '../manifest/io';
import { nodeSatisfies, planScaffold, versions } from '../scaffold/plan';
import { runScaffold } from '../scaffold/run';

export async function scaffold(options: { dir?: string; dryRun?: boolean; lang?: string }): Promise<number> {
  const root = resolve(options.dir ?? '.');
  const file = join(root, MANIFEST_PATH);
  const lang = detectLang(options.lang, process.env);
  if (!existsSync(file)) throw new Error(translate(lang ?? 'en')('scaffold.noManifest', { dir: root }));
  const manifest = loadManifest(file);
  const t = translate(lang ?? manifest.ai.lang);
  const plan = planScaffold(manifest);
  const later = () => {
    if (plan.later.length) console.log(`${t('scaffold.later')}:\n  ${plan.later.join('\n  ')}`);
  };

  if (options.dryRun) {
    if (plan.unsupported.length) console.log(`${t('scaffold.unsupported')}:\n  ${plan.unsupported.join('\n  ')}`);
    else {
      console.log(`${t('scaffold.steps')}:`);
      for (const step of [...plan.steps, ...plan.postSteps]) console.log(`  ${step.command} ${step.args.join(' ')}`);
      console.log(`${t('scaffold.packs')}: ${plan.packs.join(', ')}`);
    }
    later();
    return plan.unsupported.length ? 1 : 0;
  }

  if (!nodeSatisfies(process.versions.node)) {
    throw new Error(t('scaffold.node', { version: process.versions.node }));
  }
  // Checked before the generators run, which take minutes.
  // The lockfile is later read by the pinned uv in the Dockerfile and CI, so an older one is refused.
  if (plan.postSteps.some((step) => step.command === 'uv')) {
    const uv = await execRunner('uv', ['--version']);
    const minimum = versions().uv!;
    if (!uv.ok || !atLeast(versionOf(uv.output), minimum)) {
      throw new Error(t('scaffold.uv', { version: minimum, url: UV_HINT }));
    }
  }
  // The generated project is built with the JDK on this machine until it goes into an image.
  if (manifest.backend.framework === 'spring-boot') {
    const javac = await execRunner('javac', ['-version']);
    const minimum = versions().java!;
    if (!javac.ok || !atLeast(versionOf(javac.output), minimum)) {
      throw new Error(t('scaffold.java', { version: minimum, url: JDK_HINT }));
    }
  }
  // "go mod tidy" runs after the packs are written, and go.mod names this version.
  if (manifest.backend.framework === 'gin') {
    const go = await execRunner('go', ['version']);
    const minimum = versions().go!;
    if (!go.ok || !atLeast(versionOf(go.output), minimum)) {
      throw new Error(t('scaffold.go', { version: minimum, url: GO_HINT }));
    }
  }
  const result = await runScaffold(root, manifest);
  console.log(`\n${t('done', { count: String(result.written.length), dir: root })}`);
  if (result.kept.length) console.log(`${t('summary.kept')}: ${result.kept.join(', ')}`);
  if (!result.commandsRecorded) console.log(t('scaffold.noCommands'));
  later();
  console.log(t('scaffold.next'));
  return 0;
}
