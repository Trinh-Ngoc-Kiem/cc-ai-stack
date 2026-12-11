import { compareVersions } from './version';

/** The "Operations" notes of every release after `from`, up to `to`, each led by its version. */
export function operationsBetween(changelog: string, from: string, to: string): string[] {
  const notes: string[] = [];
  for (const section of changelog.split(/^## /m).slice(1)) {
    const version = /^\d+\.\d+\.\d+\S*/.exec(section)?.[0];
    if (!version || compareVersions(version, from) <= 0 || compareVersions(version, to) > 0) continue;
    const operations = section.split(/^### /m).find((part) => part.startsWith('Operations'));
    const lines = operations?.split('\n').slice(1).filter((line) => line.trim());
    if (lines?.length) notes.push(version, ...lines);
  }
  return notes;
}
