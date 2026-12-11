// Release rules shared by CI and .github/workflows/release.yml.
//   node scripts/release-check.mjs            may this commit be released? (asks npm and git)
//   node scripts/release-check.mjs --offline  only the files agree with each other (pull requests)
//   node scripts/release-check.mjs notes      CHANGELOG section of the current version
//   node scripts/release-check.mjs tags       tags the release has to create, as JSON
//   node scripts/release-check.mjs wait       wait until npm lists and serves the current version
//   node scripts/release-check.mjs environment  does the GitHub environment ask for approval, from main only?
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = 'cli/package.json';
const ALIAS = 'packages/create-cc-ai-stack/package.json';
const REPOSITORY = 'git+https://github.com/kiemtn-98/cc-ai-stack.git';
// Versions end up in tag names, file names and npm arguments, so nothing else may pass.
const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

const readJson = (root, path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const readChangelog = (root) => readFileSync(join(root, 'CHANGELOG.md'), 'utf8');

export const distTag = (version) => (version.includes('-') ? 'next' : 'latest');
export const cliTag = (version) => `cli--v${version}`;

export function changelogSection(text, version) {
  const lines = text.split(/\r?\n/);
  const start = lines.indexOf(`## ${version}`);
  if (start < 0) return null;
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  return lines.slice(start + 1, end < 0 ? lines.length : end).join('\n').trim();
}

/** Why the GitHub environment would not hold a publish back, if it would not. */
export function environmentProblems(environment, policies) {
  const problems = [];
  const approval = environment.protection_rules?.some((r) => r.type === 'required_reviewers' && r.reviewers?.length);
  if (!approval) problems.push("environment 'npm' has no required reviewer");
  if (environment.can_admins_bypass !== false) problems.push("environment 'npm' lets administrators bypass the approval");
  const mainOnly =
    environment.deployment_branch_policy?.custom_branch_policies === true &&
    policies.length === 1 && policies[0].name === 'main' && policies[0].type === 'branch';
  if (!mainOnly) problems.push("environment 'npm' must allow deployments from the branch main only");
  return problems;
}

export function checkConsistency(root) {
  const cli = readJson(root, CLI);
  const alias = readJson(root, ALIAS);
  const { version } = cli;
  const errors = [];
  if (!VERSION.test(version)) errors.push(`${CLI}: "${version}" is not a valid version`);
  if (alias.version !== version) errors.push(`${ALIAS}: version is ${alias.version}, ${CLI} has ${version}`);
  const dependency = alias.dependencies?.[cli.name];
  if (dependency !== version) {
    errors.push(`${ALIAS}: dependencies.${cli.name} is ${dependency}, it must be exactly ${version}`);
  }
  for (const [path, pkg] of [[CLI, cli], [ALIAS, alias]]) {
    if (pkg.repository?.url !== REPOSITORY) errors.push(`${path}: repository.url must be ${REPOSITORY}`);
  }
  if (!changelogSection(readChangelog(root), version)) {
    errors.push(`CHANGELOG.md: no section "## ${version}" with content`);
  }
  return errors;
}

/** dist.integrity of a published version, or null. Any other registry failure throws. */
export function npmIntegrity(name, version) {
  try {
    const out = execFileSync('npm', ['view', `${name}@${version}`, 'dist.integrity'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return out.trim() || null;
  } catch (error) {
    if (/\bE404\b/.test(`${error.stderr}`)) return null;
    throw error;
  }
}

export function planRelease({ root, lookup = npmIntegrity, tags, ref }) {
  if (ref && ref !== 'refs/heads/main') throw new Error(`releases run from main only, this run is on ${ref}`);
  const errors = checkConsistency(root);
  if (errors.length) throw new Error(errors.join('\n'));
  const { name, version } = readJson(root, CLI);
  if (tags.includes(cliTag(version))) throw new Error(`tag ${cliTag(version)} already exists`);
  const publish = {
    cli: !lookup(name, version),
    alias: !lookup(readJson(root, ALIAS).name, version),
  };
  if (!publish.cli && !publish.alias) throw new Error(`${version} is already published; bump the version`);
  return { version, distTag: distTag(version), publish };
}

export function tagsToCreate({ root, tags }) {
  const { name, version } = readJson(root, CLI);
  const wanted = [{ tag: cliTag(version), message: `${name} ${version}` }];
  // Plugin tags are created for stable releases only, in the format of `claude plugin tag`.
  const plugins = join(root, 'plugins');
  if (!version.includes('-') && existsSync(plugins)) {
    for (const dir of readdirSync(plugins).sort()) {
      const manifest = join('plugins', dir, '.claude-plugin', 'plugin.json');
      if (!existsSync(join(root, manifest))) continue;
      const plugin = readJson(root, manifest);
      if (!VERSION.test(plugin.version)) throw new Error(`${manifest}: "${plugin.version}" is not a valid version`);
      if (!plugin.version.includes('-')) {
        wanted.push({ tag: `${plugin.name}--v${plugin.version}`, message: `${plugin.name} ${plugin.version}` });
      }
    }
  }
  return wanted.filter(({ tag }) => !tags.includes(tag));
}

const served = async (url) => {
  const response = await fetch(url);
  await response.body?.cancel();
  return response.ok;
};

/**
 * Waits until npm can install both packages. The version list comes before the tarball, and the CDN
 * keeps a 404 for 300 seconds, so the tarball is only asked for once the version is listed, and the
 * wait is much longer than that.
 */
export async function waitForRelease({
  version,
  lookup = npmIntegrity,
  probe = served,
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  attempts = 60,
}) {
  let pending = ['cc-ai-stack', 'create-cc-ai-stack'];
  for (let attempt = 0; attempt < attempts && pending.length; attempt++) {
    if (attempt) await sleep(15_000);
    const missing = [];
    for (const name of pending) {
      let ready = false;
      try {
        const url = `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`;
        ready = Boolean(lookup(name, version)) && (await probe(url));
      } catch (error) {
        console.warn(error.message);
      }
      if (!ready) missing.push(name);
    }
    pending = missing;
  }
  if (pending.length) throw new Error(`npm does not serve ${pending.map((n) => `${n}@${version}`).join(', ')}`);
}

const gitTags = (root) => execFileSync('git', ['tag', '--list'], { cwd: root, encoding: 'utf8' }).split('\n');
const github = (path) => JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8' }));

async function main(args) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  if (args[0] === 'notes') {
    const { version } = readJson(root, CLI);
    const notes = changelogSection(readChangelog(root), version);
    if (!notes) throw new Error(`CHANGELOG.md: no section "## ${version}"`);
    console.log(notes);
  } else if (args[0] === 'tags') {
    console.log(JSON.stringify(tagsToCreate({ root, tags: gitTags(root) })));
  } else if (args[0] === 'wait') {
    await waitForRelease({ version: readJson(root, CLI).version });
    console.log('npm serves both packages');
  } else if (args[0] === 'environment') {
    const path = `repos/${process.env.GITHUB_REPOSITORY}/environments/npm`;
    const environment = github(path);
    // The policy list only exists for an environment with a custom branch rule.
    const policies = environment.deployment_branch_policy?.custom_branch_policies
      ? github(`${path}/deployment-branch-policies`).branch_policies
      : [];
    const problems = environmentProblems(environment, policies);
    if (problems.length) throw new Error(problems.join('\n'));
    console.log("environment 'npm' is protected");
  } else if (args[0] === '--offline') {
    const errors = checkConsistency(root);
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('release files are consistent');
  } else if (args.length === 0) {
    const plan = planRelease({ root, tags: gitTags(root), ref: process.env.GITHUB_REF });
    console.log(JSON.stringify(plan));
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `version=${plan.version}\n`);
  } else {
    throw new Error(`unknown argument: ${args[0]}`);
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
