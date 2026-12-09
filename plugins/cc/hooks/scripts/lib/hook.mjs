// Shared plumbing: read the hook input and never let a broken hook block the user's work.
import { realpathSync } from 'node:fs';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

const isEntry = (metaUrl) => {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(metaUrl);
  } catch {
    return false;
  }
};

export async function runHook(metaUrl, handle) {
  if (!isEntry(metaUrl)) return;
  try {
    const output = handle(JSON.parse(await text(process.stdin)));
    if (output) process.stdout.write(output);
  } catch {
    // Fail open: these hooks are reminders, not a security boundary.
  }
}
