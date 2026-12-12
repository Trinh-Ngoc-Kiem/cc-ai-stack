// The modules "add" knows: each one is a change of the manifest, with its conditions.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { IDS } from '../catalog/ids';
import type { Manifest } from '../manifest/schema';
import { dependencyBotFiles } from '../render/github';
import { planScaffold } from '../scaffold/plan';

export const MODULES: Record<string, readonly string[]> = {
  sentry: [],
  mobile: ['expo'],
  deploy: ['aws-ecs'],
  agent: IDS.agent,
  'dependency-bot': IDS.dependencyBot,
};

export const usage = (): string[] =>
  Object.entries(MODULES).map(([name, ids]) => (ids.length ? `${name} <${ids.join('|')}>` : name));

export type Project = { root: string; manifest: Manifest; adopted: boolean; code: boolean };

export type Change =
  | { kind: 'already' }
  /** Why the module cannot be added, as a message key. */
  | { kind: 'refused'; key: string; values?: Record<string, string> }
  | {
      kind: 'change';
      /** Part of the branch name. */
      slug: string;
      manifest: Manifest;
      /** The one field to write into project.yaml. */
      edit: { path: string[]; value: string; append?: boolean; /** Fields written together with it. */ also?: { path: string[]; value: string }[] };
    };

const refused = (key: string, values?: Record<string, string>): Change => ({ kind: 'refused', key, values });

function change(manifest: Manifest, slug: string, path: string[], value: string, append = false): Change {
  const next = structuredClone(manifest);
  const parent = path.slice(0, -1).reduce<Record<string, unknown>>((o, key) => o[key] as Record<string, unknown>, next);
  const key = path.at(-1)!;
  parent[key] = append ? [...(parent[key] as string[]), value] : value;
  return { kind: 'change', slug, manifest: next, edit: { path, value, append } };
}

/** For modules that change code: only a project "scaffold" built from tested packs can take them. */
function codeChange(project: Project, result: Change): Change {
  if (project.adopted) return refused('add.adopted');
  if (!project.code) return refused('add.notScaffolded');
  if (result.kind !== 'change') return result;
  const unsupported = [...new Set([...planScaffold(project.manifest).unsupported, ...planScaffold(result.manifest).unsupported])];
  return unsupported.length ? refused('add.unsupported', { fields: unsupported.join('; ') }) : result;
}

/** `id` has been checked against MODULES. */
export function moduleChange(name: string, id: string, project: Project): Change {
  const { manifest, root } = project;
  const { workflow, infra, ai } = manifest;

  if (name === 'sentry') {
    if (infra.observability === 'sentry') return { kind: 'already' };
    if (!['none', 'auto'].includes(infra.observability)) {
      return refused('add.taken', { field: 'infra.observability', value: infra.observability });
    }
    return codeChange(project, change(manifest, 'sentry', ['infra', 'observability'], 'sentry'));
  }

  if (name === 'mobile') {
    const exists = existsSync(join(root, 'apps/mobile'));
    if (manifest.mobile === id) return { kind: 'already' };
    if (!['none', 'auto'].includes(manifest.mobile)) return refused('add.taken', { field: 'mobile', value: manifest.mobile });
    if (exists) return refused('add.mobileExists');
    return codeChange(project, change(manifest, `mobile-${id}`, ['mobile'], id));
  }

  if (name === 'deploy') {
    if (infra.target === id) return { kind: 'already' };
    if (!['none', 'auto'].includes(infra.target)) return refused('add.taken', { field: 'infra.target', value: infra.target });
    if (!['none', 'auto', 'terraform'].includes(infra.iac)) return refused('add.taken', { field: 'infra.iac', value: infra.iac });
    const result = change(manifest, `deploy-${id}`, ['infra', 'target'], id);
    if (result.kind === 'change') {
      result.manifest.infra.iac = 'terraform';
      result.edit.also = [{ path: ['infra', 'iac'], value: 'terraform' }];
    }
    return codeChange(project, result);
  }

  if (name === 'agent') {
    if ((ai.agents as string[]).includes(id)) return { kind: 'already' };
    return change(manifest, `agent-${id}`, ['ai', 'agents'], id, true);
  }

  if (workflow.dependencyBot === id) return { kind: 'already' };
  if (!['none', 'auto'].includes(workflow.dependencyBot)) {
    return refused('add.taken', { field: 'workflow.dependencyBot', value: workflow.dependencyBot });
  }
  if (workflow.git !== 'github') return refused('add.notGithub', { git: workflow.git });
  const result = change(manifest, `dependency-bot-${id}`, ['workflow', 'dependencyBot'], id);
  if (result.kind === 'change' && !dependencyBotFiles(result.manifest).length) {
    return refused('add.noBotConfig', { language: manifest.language });
  }
  return result;
}
