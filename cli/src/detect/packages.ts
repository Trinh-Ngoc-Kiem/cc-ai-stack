// Finds the packages of a repository and what each one depends on.
import type { RepoView } from './repo';

export type Package = {
  /** '' for the repository root. */
  dir: string;
  deps: Set<string>;
  /** Manifest files, for evidence. */
  sources: Map<string, string>;
  languages: string[];
  packageManagerField?: string;
  workspaces?: boolean;
};

const keys = (...objects: unknown[]): string[] => objects.flatMap((o) => (o && typeof o === 'object' ? Object.keys(o) : []));
const matches = (content: string, pattern: RegExp): string[] => [...content.matchAll(pattern)].map((m) => m[1]!);

// A requirement string such as "uvicorn[standard]>=0.3".
const requirement = (value: string): string[] => matches(value, /^([A-Za-z0-9][\w.-]{0,100})/g);

// Only dependency tables count: tool settings also list package names.
function pyproject(content: string): string[] {
  const found: string[] = [];
  let section = '';
  let inArray = false;
  for (const raw of content.split('\n')) {
    const line = raw.trim();
    if (line.length > 500 || line.startsWith('#')) continue;
    if (!inArray) {
      const header = line.match(/^\[\[?([^\]]{1,200})\]/);
      if (header) {
        section = header[1]!;
        continue;
      }
      // Poetry tables use the package name as the key.
      if (/^tool\.poetry(\.group\.[\w-]+)?\.(dev-)?dependencies$/.test(section)) {
        found.push(...matches(line, /^([A-Za-z0-9][\w.-]{0,100})[ \t]{0,10}=/g));
        continue;
      }
      const key = line.match(/^([\w-]{1,100})[ \t]{0,10}=[ \t]{0,10}\[/)?.[1];
      if (!key) continue;
      const lists =
        (section === 'project' && key === 'dependencies') ||
        section === 'project.optional-dependencies' ||
        section === 'dependency-groups' ||
        (section === 'tool.uv' && key === 'dev-dependencies');
      if (!lists) continue;
      inArray = true;
    }
    const strings = [...line.matchAll(/"([^"]*)"|'([^']*)'/g)].map((m) => m[1] ?? m[2]!);
    found.push(...strings.flatMap(requirement));
    // A "]" outside quotes closes the array.
    if (line.replace(/"[^"]*"|'[^']*'/g, '').replace(/#.*/, '').includes(']')) inArray = false;
  }
  return found;
}

type Parser = [RegExp, string, (content: string) => string[]];

const PARSERS: Parser[] = [
  [
    /^package\.json$/,
    'javascript',
    (c) => {
      const json = JSON.parse(c);
      return keys(json.dependencies, json.devDependencies);
    },
  ],
  [
    /^composer\.json$/,
    'php',
    (c) => {
      const json = JSON.parse(c);
      return keys(json.require, json['require-dev']);
    },
  ],
  [/^requirements[\w.-]*\.txt$/, 'python', (c) => matches(c, /^[ \t]*([A-Za-z0-9][\w.-]*)/gm)],
  [/^pyproject\.toml$/, 'python', pyproject],
  [
    /^go\.mod$/,
    'go',
    // Line by line with a length cap, so a crafted file cannot make the pattern backtrack for long.
    (c) => c.split('\n').filter((line) => line.length <= 300).flatMap((line) => matches(line, /([\w.-]+\.[a-z]+\/[\w./-]+?)(?:\/v\d+)?\s+v\d/g)),
  ],
  [/^Gemfile$/, 'ruby', (c) => matches(c, /^[ \t]*gem[ \t]+["']([\w-]+)["']/gm)],
  [/^Cargo\.toml$/, 'rust', (c) => matches(c, /^([\w-]+)[ \t]*=/gm)],
  [/^pom\.xml$|^build\.gradle$/, 'java', () => []],
  [/^build\.gradle\.kts$/, 'java', () => []],
  [/\.csproj$/, 'csharp', () => []],
  [/^pubspec\.yaml$/, 'dart', () => []],
];

export function findPackages(repo: RepoView): { packages: Package[]; broken: string[] } {
  const byDir = new Map<string, Package>();
  const broken: string[] = [];
  for (const path of repo.files) {
    const parts = path.split('/');
    const name = parts.pop()!;
    // requirements/base.txt belongs to the package holding the "requirements" folder.
    const split = parts.at(-1) === 'requirements' && name.endsWith('.txt');
    if (split) parts.pop();
    const parser = split ? PARSERS.find(([, language]) => language === 'python') : PARSERS.find(([pattern]) => pattern.test(name));
    if (!parser) continue;
    const dir = parts.join('/');
    const pack: Package = byDir.get(dir) ?? { dir, deps: new Set(), sources: new Map(), languages: [] };
    byDir.set(dir, pack);
    const read = repo.read(path);
    // Too large or unreadable: say so rather than silently seeing no dependencies.
    if (read === undefined) broken.push(path);
    const content = read ?? '';
    const kotlin = /\.gradle(\.kts)?$/.test(name) && /kotlin[("]|org\.jetbrains\.kotlin/.test(content);
    pack.languages.push(kotlin ? 'kotlin' : parser[1]);
    try {
      for (const dep of parser[2](content || '{}')) {
        const key = parser[1] === 'python' ? dep.toLowerCase() : dep;
        pack.deps.add(key);
        pack.sources.set(key, path);
      }
      if (name === 'package.json' && content) {
        const json = JSON.parse(content);
        pack.packageManagerField = typeof json.packageManager === 'string' ? json.packageManager : undefined;
        pack.workspaces = Boolean(json.workspaces);
      }
    } catch {
      broken.push(path);
    }
  }
  return { packages: [...byDir.values()].sort((a, b) => (a.dir < b.dir ? -1 : 1)), broken };
}
