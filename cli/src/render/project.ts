// The set of files "init" creates for a manifest.
import { readAsset } from '../assets-dir';
import type { OutputFile } from '../fs/writer';
import { MANIFEST_PATH, serializeManifest } from '../manifest/io';
import type { Manifest } from '../manifest/schema';
import { dependencyBotFiles, githubTemplates } from './github';
import { render } from './render';

export function projectFiles(manifest: Manifest): OutputFile[] {
  const { agents, lang } = manifest.ai;
  const data = { ...manifest, description: manifest.description ?? '' };
  const localized = (path: string): OutputFile => ({
    path,
    content: render(readAsset(`templates/${lang}/${path}`), data),
  });
  // Stored without leading dots: npm drops files such as .gitignore from packages.
  const common = (source: string, path: string): OutputFile => ({
    path,
    content: readAsset(`templates/common/${source}`),
  });
  const usesClaude = agents.includes('claude-code');

  return [
    { path: MANIFEST_PATH, content: serializeManifest(manifest) },
    localized('CLAUDE.md'),
    ...(agents.some((a) => a !== 'claude-code') ? [localized('AGENTS.md')] : []),
    ...(usesClaude ? [common('claude/settings.json', '.claude/settings.json')] : []),
    common('claude/test-checklist.md', '.claude/test-checklist.md'),
    localized('docs/prd.md'),
    localized('docs/adr/0000-template.md'),
    localized('docs/plan.md'),
    localized('docs/test-matrix.md'),
    localized('docs/runbook.md'),
    ...githubTemplates(manifest),
    ...dependencyBotFiles(manifest),
    common('gitignore', '.gitignore'),
    common('editorconfig', '.editorconfig'),
  ];
}
