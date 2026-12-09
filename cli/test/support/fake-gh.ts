import type { GhRunner } from '../../src/backlog/gh';

export type FakeGhState = {
  authenticated: boolean;
  labels: string[];
  milestones: string[];
  issues: { number: number; body: string; title: string; labels: string[]; milestone?: string }[];
  calls: string[][];
  /** Fail the issue create call with this index (0-based, counting creates only). */
  failIssueAt?: number;
};

const flag = (args: string[], name: string): string[] => args.flatMap((a, i) => (a === name ? [args[i + 1]!] : []));
const done = (stdout = '') => ({ stdout, stderr: '', exitCode: 0 });

export function fakeGh(initial: Partial<FakeGhState> = {}): { run: GhRunner; state: FakeGhState } {
  const state: FakeGhState = { authenticated: true, labels: [], milestones: [], issues: [], calls: [], ...initial };
  let creates = 0;
  const run: GhRunner = async (args, input) => {
    state.calls.push(args);
    const [a, b] = args;
    if (a === 'auth') return state.authenticated ? done() : { stdout: '', stderr: 'not logged in', exitCode: 1 };
    if (a === 'label' && b === 'list') return done(JSON.stringify(state.labels.map((name) => ({ name }))));
    if (a === 'label' && b === 'create') {
      state.labels.push(args[2]!);
      return done();
    }
    if (a === 'api' && args.includes('--paginate')) return done(state.milestones.join('\n'));
    if (a === 'api') {
      state.milestones.push(flag(args, '-f').find((f) => f.startsWith('title='))!.slice(6));
      return done('{}');
    }
    if (a === 'issue' && b === 'list') return done(JSON.stringify(state.issues.map(({ number, body }) => ({ number, body }))));
    if (a === 'issue' && b === 'create') {
      if (state.failIssueAt === creates++) return { stdout: '', stderr: 'HTTP 502', exitCode: 1 };
      const number = 100 + state.issues.length;
      state.issues.push({ number, body: input ?? '', title: flag(args, '--title')[0]!, labels: flag(args, '--label'), milestone: flag(args, '--milestone')[0] });
      return done(`https://github.com/acme/app/issues/${number}\n`);
    }
    return { stdout: '', stderr: `unexpected: ${args.join(' ')}`, exitCode: 1 };
  };
  return { run, state };
}

export const writes = (state: FakeGhState): string[][] =>
  state.calls.filter(([a, b]) => (a === 'label' && b === 'create') || (a === 'issue' && b === 'create') || (a === 'api' && !state.calls[0]?.includes('--paginate') && b !== '--paginate'));
