// Files for GitHub and dependency bots; they do not depend on the stack, so "init" writes them directly.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readAsset } from '../assets-dir';
import type { OutputFile } from '../fs/writer';
import type { Manifest } from '../manifest/schema';
import { render } from './render';

const TEMPLATES = [
  ['pull_request_template.md', '.github/pull_request_template.md'],
  ['ISSUE_TEMPLATE/task.yml', '.github/ISSUE_TEMPLATE/task.yml'],
  ['ISSUE_TEMPLATE/bug.yml', '.github/ISSUE_TEMPLATE/bug.yml'],
  ['ISSUE_TEMPLATE/config.yml', '.github/ISSUE_TEMPLATE/config.yml'],
] as const;

export const PULL_REQUEST_FILES = ['.github/pull_request_template.md'];
export const ISSUE_FILES = ['.github/ISSUE_TEMPLATE/task.yml', '.github/ISSUE_TEMPLATE/bug.yml', '.github/ISSUE_TEMPLATE/config.yml'];

const ECOSYSTEM: Record<string, string> = {
  typescript: 'npm', python: 'pip', go: 'gomod', rust: 'cargo', csharp: 'nuget', php: 'composer', ruby: 'bundler',
};

/** Backends that live in their own directory of the monorepo, next to the pnpm workspace of the web apps. */
const API_ECOSYSTEM: Record<string, string> = { python: 'uv', java: 'maven', go: 'gomod' };

type Update = { ecosystem: string; directory: string };

/** One entry per place a dependency file lives: the pnpm workspace at the root, the API in apps/api, the workflows. */
function dependabotUpdates(manifest: Manifest): Update[] {
  const api = API_ECOSYSTEM[manifest.language];
  const monorepo = manifest.layout.kind === 'monorepo' && manifest.layout.packageManager === 'pnpm';
  const updates: Update[] = [];
  if (api && monorepo) {
    // The workspace holds the web and mobile apps; a TypeScript API is part of it, so it needs no entry of its own.
    updates.push({ ecosystem: 'npm', directory: '/' }, { ecosystem: api, directory: '/apps/api' });
  } else if (ECOSYSTEM[manifest.language] || api) {
    updates.push({ ecosystem: ECOSYSTEM[manifest.language] ?? api!, directory: '/' });
  }
  if (manifest.workflow.ci === 'github-actions') updates.push({ ecosystem: 'github-actions', directory: '/' });
  return updates;
}

export function dependabotConfig(manifest: Manifest): string | undefined {
  const updates = dependabotUpdates(manifest);
  if (!updates.length) return undefined;
  const entries = updates.map(
    ({ ecosystem, directory }) => `  - package-ecosystem: ${ecosystem}
    directory: ${directory}
    schedule:
      interval: weekly
    groups:
      minor-and-patch:
        update-types: [minor, patch]
`,
  );
  return `version: 2\nupdates:\n${entries.join('')}`;
}

export const renovateConfig = (): string =>
  `${JSON.stringify(
    {
      $schema: 'https://docs.renovatebot.com/renovate-schema.json',
      extends: ['config:recommended'],
      packageRules: [{ matchUpdateTypes: ['minor', 'patch'], groupName: 'all non-major dependencies' }],
    },
    null,
    2,
  )}\n`;

/** Issue forms and the PR template, when the project lives on GitHub. */
export function githubTemplates(manifest: Manifest): OutputFile[] {
  if (manifest.workflow.git !== 'github') return [];
  return TEMPLATES.map(([source, path]) => ({ path, content: render(readAsset(`templates/common/github/${source}`), manifest) }));
}

/** The bot's config file for "init". Dependabot only exists on GitHub; Renovate works anywhere. */
export function dependencyBotFiles(manifest: Manifest): OutputFile[] {
  const { dependencyBot } = manifest.workflow;
  if (dependencyBot === 'renovate') return [{ path: 'renovate.json', content: renovateConfig() }];
  const dependabot = dependencyBot === 'dependabot' && manifest.workflow.git === 'github' ? dependabotConfig(manifest) : undefined;
  return dependabot ? [{ path: '.github/dependabot.yml', content: dependabot }] : [];
}

// GitHub accepts these in the repository root, in docs/ or in .github/, as a file or a folder, in any letter case.
const LOCATIONS = ['.', 'docs', '.github'];
const KINDS = { pullRequest: /^pull_request_template(\.[a-z]+)?$/i, issue: /^issue_template(\.[a-z]+)?$/i };

export function hasGithubTemplate(root: string, kind: keyof typeof KINDS): boolean {
  return LOCATIONS.some((dir) => {
    try {
      return readdirSync(join(root, dir)).some((name) => KINDS[kind].test(name));
    } catch {
      return false;
    }
  });
}
