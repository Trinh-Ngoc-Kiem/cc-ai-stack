// A three-way merge of text, done by git so conflicts look the way users know them.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execa } from 'execa';

export const CONFLICT = /^<{7} yours\r?$[\s\S]*^>{7} cc-ai-stack/m;

/** Undefined when git cannot merge these files, for example because one is binary. */
export async function mergeText(
  yours: Buffer,
  base: Buffer,
  theirs: Buffer,
  version: string,
): Promise<{ content: Buffer; conflict: boolean } | undefined> {
  const directory = mkdtempSync(join(tmpdir(), 'cc-ai-stack-merge-'));
  try {
    const files = [yours, base, theirs].map((content, index) => {
      const file = join(directory, String(index));
      writeFileSync(file, content);
      return file;
    });
    const labels = ['yours', 'previous cc-ai-stack', `cc-ai-stack ${version}`].flatMap((label) => ['-L', label]);
    const result = await execa('git', ['merge-file', '-p', ...labels, ...files], {
      reject: false,
      encoding: 'buffer',
      stripFinalNewline: false,
    });
    // The exit code counts the conflicts; errors are reported as 255.
    if (result.exitCode === undefined || result.exitCode >= 128) return undefined;
    return { content: Buffer.from(result.stdout), conflict: result.exitCode > 0 };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
