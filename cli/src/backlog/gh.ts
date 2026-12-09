// Everything that talks to GitHub goes through GhRunner, so tests never need the network.
import { execa } from 'execa';

export type GhResult = { stdout: string; stderr: string; exitCode: number };
export type GhRunner = (args: string[], input?: string) => Promise<GhResult>;

export const realGh: GhRunner = async (args, input) => {
  const result = await execa('gh', args, { input, reject: false, env: { GH_PROMPT_DISABLED: '1' } });
  return {
    stdout: String(result.stdout ?? ''),
    stderr: String(result.stderr ?? result.shortMessage ?? ''),
    exitCode: result.exitCode ?? 127,
  };
};

export class GhError extends Error {
  constructor(
    readonly args: string[],
    readonly result: GhResult,
  ) {
    super(`gh ${args.slice(0, 2).join(' ')} failed: ${result.stderr.trim() || `exit ${result.exitCode}`}`);
  }
}

async function ok(run: GhRunner, args: string[], input?: string): Promise<string> {
  const result = await run(args, input);
  if (result.exitCode !== 0) throw new GhError(args, result);
  return result.stdout;
}

export type Label = { name: string; color: string; description: string };

/** Returns false when gh is missing or not logged in. */
export async function isReady(run: GhRunner): Promise<boolean> {
  return (await run(['auth', 'status', '--hostname', 'github.com'])).exitCode === 0;
}

export async function listLabels(run: GhRunner, repo: string): Promise<Set<string>> {
  const json = await ok(run, ['label', 'list', '--repo', repo, '--limit', '1000', '--json', 'name']);
  return new Set((JSON.parse(json) as { name: string }[]).map((l) => l.name.toLowerCase()));
}

export async function listMilestones(run: GhRunner, repo: string): Promise<Set<string>> {
  const out = await ok(run, ['api', '--paginate', `repos/${repo}/milestones?state=all&per_page=100`, '--jq', '.[].title']);
  return new Set(out.split('\n').map((l) => l.trim()).filter(Boolean));
}

/** Issues that carry a cc-backlog marker: task ID -> issue number. One call, so search indexing lag cannot hide a fresh issue. */
export async function listMarkedIssues(run: GhRunner, repo: string): Promise<Map<string, number>> {
  const json = await ok(run, ['issue', 'list', '--repo', repo, '--state', 'all', '--limit', '1000', '--json', 'number,body']);
  const found = new Map<string, number>();
  for (const { number, body } of JSON.parse(json) as { number: number; body: string }[]) {
    const id = body?.match(/<!-- cc-backlog:(B-\d+) -->/)?.[1];
    if (id && !found.has(id)) found.set(id, number);
  }
  return found;
}

export const createLabel = (run: GhRunner, repo: string, label: Label) =>
  ok(run, ['label', 'create', label.name, '--repo', repo, '--color', label.color, '--description', label.description]);

export const createMilestone = (run: GhRunner, repo: string, title: string, description: string) =>
  ok(run, ['api', `repos/${repo}/milestones`, '-X', 'POST', '-f', `title=${title}`, '-f', `description=${description}`]);

export async function createIssue(
  run: GhRunner,
  repo: string,
  issue: { title: string; body: string; labels: string[]; milestone?: string },
): Promise<number> {
  const args = ['issue', 'create', '--repo', repo, '--title', issue.title, '--body-file', '-'];
  for (const label of issue.labels) args.push('--label', label);
  if (issue.milestone) args.push('--milestone', issue.milestone);
  const url = (await ok(run, args, issue.body)).trim().split('\n').pop() ?? '';
  const number = url.match(/\/issues\/(\d+)$/)?.[1];
  if (!number) throw new Error(`gh did not return an issue URL: ${url}`);
  return Number(number);
}
