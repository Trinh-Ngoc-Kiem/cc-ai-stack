// Turns rule matches into a manifest, keeping the evidence and a confidence level for every field.
import type { Lang } from '../catalog/catalog';
import { translate } from '../i18n/i18n';
import { parseManifest, type Manifest } from '../manifest/schema';
import { findPackages, type Package } from './packages';
import type { RepoView } from './repo';
import { AGENT_FILES, OTHER_STACKS, RULES, SUPERSEDES, type Confidence } from './rules';

export type Finding = { value: string | string[] | number; confidence: Confidence; evidence: string[] };
export type AppFinding = { path: string; language: string; frameworks: string[] };
export type Detection = {
  manifest: Manifest;
  fields: Record<string, Finding>;
  apps: AppFinding[];
  existingAgents: string[];
  warnings: string[];
};

type Match = { field: string; id: string; dir: string; evidence: string; confidence: Confidence };

const FRAMEWORK_FIELDS = ['backend.framework', 'frontend.framework', 'mobile'];
// Optional parts: the files were inspected, so finding nothing means there is none.
const ABSENT_MEANS_NONE = [
  'mobile', 'data.cache', 'data.queue', 'data.search', 'data.storage', 'aiFeatures', 'infra.iac',
  'infra.observability', 'workflow.ci', 'workflow.unit', 'workflow.e2e', 'workflow.lint',
  'workflow.loadTest', 'workflow.commitHooks', 'workflow.dependencyBot', 'layout.tool',
];
const SINGLE_FIELDS = [
  'data.db', 'data.orm', 'auth', 'infra.target', 'layout.packageManager', ...ABSENT_MEANS_NONE,
];

const unique = <T>(list: T[]): T[] => [...new Set(list)];

function matchRules(repo: RepoView, packages: Package[]): Match[] {
  // The closest package directory containing a path.
  const owner = (path: string): string =>
    packages.map((p) => p.dir).filter((dir) => dir && path.startsWith(`${dir}/`)).sort((a, b) => b.length - a.length)[0] ?? '';

  const found: Match[] = [];
  for (const rule of RULES) {
    const add = (dir: string, evidence: string) =>
      found.push({ field: rule.field, id: rule.id, dir, evidence, confidence: rule.confidence ?? 'high' });
    for (const pack of packages) {
      for (const dep of rule.deps ?? []) {
        if (pack.deps.has(dep)) add(pack.dir, `${pack.sources.get(dep)}: ${dep}`);
      }
      if (rule.all?.every((dep) => pack.deps.has(dep))) {
        add(pack.dir, `${pack.sources.get(rule.all[0]!)}: ${rule.all.join(' + ')}`);
      }
    }
    const [pathPattern, textPattern] = rule.content ?? [rule.file];
    if (!pathPattern) continue;
    for (const path of repo.files) {
      if (!pathPattern.test(path)) continue;
      if (textPattern && !textPattern.test(repo.read(path) ?? '')) continue;
      add(owner(path), path);
    }
  }
  return found.filter(
    (m) => !found.some((other) => other.dir === m.dir && other.field === m.field && SUPERSEDES[other.id]?.includes(m.id)),
  );
}

// Which package represents the backend (or frontend) when several do.
function primaryDir(matches: Match[], field: string, names: string[]): string | undefined {
  const candidates = matches.filter((m) => m.field === field);
  const score = (dir: string) =>
    (names.includes(dir.split('/').at(-1)!) ? 1000 : 0) + candidates.filter((m) => m.dir === dir).length;
  return unique(candidates.map((m) => m.dir)).sort((a, b) => score(b) - score(a))[0];
}

export function detect(repo: RepoView, options: { name: string; lang: Lang }): Detection {
  const t = translate(options.lang);
  const { packages, broken } = findPackages(repo);
  const matches = matchRules(repo, packages);
  const fields: Record<string, Finding> = {};
  const notes: Record<string, string> = {};
  const warnings = broken.map((path) => t('detect.warn.broken', { path }));
  const set = (field: string, value: Finding['value'], confidence: Confidence, evidence: string[] = []) => {
    fields[field] = { value, confidence, evidence: unique(evidence) };
  };

  const backendDir = primaryDir(matches, 'backend.framework', ['api', 'server', 'backend']);
  const frontendDir = primaryDir(matches, 'frontend.framework', ['web', 'frontend', 'client']);
  const preference = unique([backendDir, frontendDir, ''].filter((d): d is string => d !== undefined));
  const rank = (dir: string) => (preference.includes(dir) ? preference.indexOf(dir) : preference.length);

  // One value per field: the most relevant package decides; disagreement inside it is a conflict.
  const resolve = (field: string, dir?: string): boolean => {
    const all = matches.filter((m) => m.field === field);
    if (!all.length) return false;
    const chosenDir = dir ?? unique(all.map((m) => m.dir)).sort((a, b) => rank(a) - rank(b))[0]!;
    const local = all.filter((m) => m.dir === chosenDir);
    const count = (id: string) => local.filter((m) => m.id === id).length;
    const ids = unique(local.map((m) => m.id)).sort((a, b) => count(b) - count(a));
    const id = ids[0]!;
    const evidence = local.map((m) => m.evidence);
    if (ids.length > 1) {
      warnings.push(t('detect.warn.conflict', { field, values: ids.join(', ') }));
      set(field, id, 'low', evidence);
    } else {
      set(field, id, local.some((m) => m.confidence === 'high') ? 'high' : local[0]!.confidence, evidence);
    }
    return true;
  };

  const hasBackend = resolve('backend.framework', backendDir);
  const hasFrontend = resolve('frontend.framework', frontendDir);
  for (const field of SINGLE_FIELDS) {
    if (resolve(field)) continue;
    if (ABSENT_MEANS_NONE.includes(field)) set(field, 'none', 'medium');
    else set(field, 'auto', 'low');
  }

  // The packageManager field is explicit, unlike lockfiles.
  const declared = packages.find((p) => p.packageManagerField);
  const manager = declared?.packageManagerField?.split('@')[0];
  if (manager && ['pnpm', 'npm', 'bun', 'yarn'].includes(manager)) {
    set('layout.packageManager', manager, 'high', [`${declared!.dir ? `${declared!.dir}/` : ''}package.json: packageManager`]);
    const index = warnings.findIndex((w) => w.includes('layout.packageManager'));
    if (index >= 0) warnings.splice(index, 1);
  } else if (fields['layout.packageManager']!.value === 'auto' && !packages.some((p) => p.languages.includes('javascript'))) {
    set('layout.packageManager', 'none', 'medium');
  }

  if (!fields['infra.target']!.evidence.length) {
    const compose = repo.files.find((f) => /(^|\/)(docker-)?compose[\w.-]*\.ya?ml$/.test(f));
    const docker = repo.files.find((f) => /(^|\/)Dockerfile[\w.-]*$/.test(f));
    // Compose is often only for local development, hence low.
    if (compose && docker) set('infra.target', 'vps-compose', 'low', [compose, docker]);
  }

  const list = (field: string, base: string[] = []) => {
    const found = matches.filter((m) => m.field === field);
    const values = unique([...base, ...found.map((m) => m.id)]);
    set(field, values.length ? values : ['none'], 'medium', found.map((m) => m.evidence));
  };
  list('backend.api', hasBackend ? ['rest'] : []);
  list('frontend.ui');
  list('frontend.state');

  if (fields['workflow.unit']!.value === 'none' && packages.some((p) => p.languages.includes('rust'))) {
    set('workflow.unit', 'cargo-test', 'medium');
  }

  // Apps and language.
  const typescript = (pack: Package) =>
    pack.deps.has('typescript') ||
    repo.files.some((f) => f === `${pack.dir ? `${pack.dir}/` : ''}tsconfig.json`) ||
    packages.some((p) => p.dir === '' && p.deps.has('typescript')) ||
    repo.files.includes('tsconfig.base.json');
  const languageOf = (pack: Package) => {
    // A package.json next to another manifest usually only builds assets.
    const language = pack.languages.find((l) => l !== 'javascript') ?? 'javascript';
    return language === 'javascript' && typescript(pack) ? 'typescript' : language;
  };
  const frameworksOf = (dir: string) =>
    unique(matches.filter((m) => m.dir === dir && FRAMEWORK_FIELDS.includes(m.field)).map((m) => m.id));
  const apps: AppFinding[] = packages
    // A root package that only holds the workspace together is not an app.
    .filter((p) => p.dir !== '' || packages.length === 1 || frameworksOf('').length > 0)
    .map((p) => ({ path: p.dir || '.', language: languageOf(p), frameworks: frameworksOf(p.dir) }));

  // Plain HTML counts only when nothing else describes the project.
  const staticSite: [RegExp, string][] = packages.length ? [] : [[/^[^/]+\.html$/, 'HTML/CSS/JavaScript static site']];
  const unknown = [...OTHER_STACKS, ...staticSite].flatMap(([pattern, label]) => {
    const path = repo.files.find((f) => pattern.test(f));
    return path ? [{ label, path }] : [];
  })[0];
  const main = [backendDir, frontendDir]
    .map((dir) => packages.find((p) => p.dir === dir))
    .find((p) => p !== undefined) ?? packages.find((p) => apps.some((a) => a.path === (p.dir || '.')));

  // An unlisted stack wins over helper packages (such as assets/) that declare no framework.
  const foreign = unknown && !backendDir && !frontendDir && fields.mobile!.value === 'none' ? unknown : undefined;

  if (main && !foreign) {
    const language = languageOf(main);
    const evidence = [...new Set(main.sources.values())];
    if (!evidence.length) evidence.push(main.dir || '.');
    if (language === 'javascript' || language === 'dart') {
      set('language', 'other', 'high', evidence);
      notes.language = language === 'dart' ? 'Dart' : 'JavaScript';
    } else set('language', language, 'high', evidence);
  } else if (foreign) {
    set('language', 'other', 'medium', [foreign.path]);
    notes.language = `${foreign.label} (${foreign.path})`;
  } else set('language', 'auto', 'low');

  const absent = (field: string) => {
    if (fields[field]) return;
    if (hasBackend || hasFrontend || fields.mobile!.value !== 'none' || unknown) set(field, 'none', 'medium');
    else set(field, 'auto', 'low');
  };
  absent('backend.framework');
  absent('frontend.framework');

  const mobile = fields.mobile!.value !== 'none';
  if (hasBackend && hasFrontend) set('type', mobile ? 'web-mobile' : 'fullstack', 'low');
  else if (hasBackend) set('type', 'api', 'low');
  else if (hasFrontend) set('type', 'frontend', 'low');
  else if (foreign) {
    set('type', 'other', 'low', [foreign.path]);
    notes.type = `${foreign.label} project`;
  } else set('type', 'auto', 'low');

  const workspace = repo.files.find((f) => /^(pnpm-workspace\.yaml|turbo\.json|nx\.json)$/.test(f))
    ?? (packages.some((p) => p.dir === '' && p.workspaces) ? 'package.json: workspaces' : undefined);
  if (workspace) set('layout.kind', 'monorepo', 'high', [workspace]);
  else if (apps.length > 1) set('layout.kind', 'monorepo', 'medium', apps.map((a) => a.path));
  else set('layout.kind', 'polyrepo', 'medium');

  const others = apps.filter(
    (a) => a.frameworks.length && ![backendDir, frontendDir].includes(a.path === '.' ? '' : a.path),
  );
  if (others.length) notes.layout = `Other apps: ${others.map((a) => `${a.path} (${a.frameworks.join(', ')})`).join('; ')}`;

  // Only the host name is read: remote URLs can embed credentials.
  const hosts: [RegExp, string][] = [
    [/(@|\/\/)([^/@]*\.)?github\.com[:/]/, 'github'],
    [/(@|\/\/)([^/@]*\.)?gitlab\.[\w.]+[:/]/, 'gitlab'],
    [/(@|\/\/)([^/@]*\.)?bitbucket\.org[:/]/, 'bitbucket'],
    [/(@|\/\/)([^/@]*\.)?(dev\.azure\.com|visualstudio\.com)[:/]/, 'azure-devops'],
  ];
  const host = hosts.find(([pattern]) => repo.git?.remotes.some((url) => pattern.test(url)))?.[1];
  const fromCi: Record<string, string> = {
    'github-actions': 'github',
    'gitlab-ci': 'gitlab',
    'bitbucket-pipelines': 'bitbucket',
    'azure-pipelines': 'azure-devops',
  };
  const ciHost = fromCi[String(fields['workflow.ci']!.value)];
  if (host) set('workflow.git', host, 'high', ['git remote']);
  else if (ciHost) set('workflow.git', ciHost, 'medium', fields['workflow.ci']!.evidence);
  else set('workflow.git', 'auto', 'low');

  // Never guessable from files.
  set('workflow.tasks', 'auto', 'low');
  set('workflow.coverage', 80, 'low');
  set('infra.envs', ['dev', 'prod'], 'low');

  const existingAgents = repo.files.filter((f) => AGENT_FILES.some(([pattern]) => pattern.test(f)));
  const agents = AGENT_FILES.filter(([pattern, id]) => id && existingAgents.some((f) => pattern.test(f))).map(([, id]) => id!);
  set('ai.agents', unique(['claude-code', ...agents]), agents.length ? 'high' : 'medium', existingAgents);

  const exposed = (repo.git?.tracked ?? []).filter(
    (f) => /(^|\/)\.env(\.[\w.-]+)?$/.test(f) && !/\.(example|sample|template|dist)$/.test(f),
  );
  if (exposed.length) warnings.push(t('detect.warn.env', { files: exposed.join(', ') }));
  if (repo.truncated) warnings.push(t('detect.warn.truncated'));

  const draft: Record<string, unknown> = { schemaVersion: 1, name: options.name, origin: 'adopt' };
  for (const [path, { value }] of Object.entries(fields)) {
    const parts = path.split('.');
    const key = parts.pop()!;
    let target = draft;
    for (const part of parts) target = (target[part] ??= {}) as Record<string, unknown>;
    target[key] = value;
  }
  (draft.ai as Record<string, unknown>).lang = options.lang;
  const parsed = parseManifest({ ...draft, notes });
  if (!parsed.ok) throw new Error(`Detection produced an invalid manifest:\n  ${parsed.errors.join('\n  ')}`);

  const sorted = Object.fromEntries(Object.entries(fields).sort(([a], [b]) => (a < b ? -1 : 1)));
  return { manifest: parsed.manifest, fields: sorted, apps, existingAgents, warnings };
}
