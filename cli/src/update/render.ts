// The files this tool wants a project to have for a manifest, rendered by this version. No generator
// runs and nothing is downloaded, so files made by generators and package managers are not included.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { OutputFile } from '../fs/writer';
import { MANIFEST_PATH } from '../manifest/io';
import type { Manifest } from '../manifest/schema';
import { projectFiles } from '../render/project';
import { listFiles } from '../scaffold/overlay';
import { planScaffold } from '../scaffold/plan';
import { applyTemplates } from '../scaffold/templates';
import { ownershipOf, type Ownership } from './ownership';

export type RenderedFile = OutputFile & { ownership: Ownership };

/** `code` is true for a project that has been scaffolded; otherwise only the files of "init" are rendered. */
export function renderManaged(manifest: Manifest, { code }: { code: boolean }): RenderedFile[] {
  const files = new Map<string, OutputFile['content']>(projectFiles(manifest).map((f) => [f.path, f.content]));

  if (code) {
    const plan = planScaffold(manifest);
    if (plan.unsupported.length) throw new Error(`No tested stack pack for:\n  ${plan.unsupported.join('\n  ')}`);
    const directory = mkdtempSync(join(tmpdir(), 'cc-ai-stack-render-'));
    try {
      applyTemplates(directory, manifest, plan);
      for (const path of listFiles(directory)) files.set(path, readFileSync(join(directory, path)));
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }

  // The manifest and package.json files are the user's to edit; they are never rendered over.
  return [...files]
    .filter(([path]) => path !== MANIFEST_PATH && basename(path) !== 'package.json')
    .map(([path, content]) => ({ path, content, ownership: ownershipOf(path) }));
}
