import { describe, expect, it } from 'vitest';
import { parseBacklog, setIssueNumber, setStatus, slugify, type Backlog } from '../../src/backlog/parse';

export const SAMPLE = `# Backlog

- **Status:** Approved
- **Tracker:** github-issues (acme/app)
- **Format:** 1

## Milestones
| ID | Name | Goal |
|---|---|---|
| M1 | MVP | Log in and manage items |

## Epic E1 — Authentication
| ID | Title | Type | Size | Milestone | Depends on | Issue | State | Risk |
|---|---|---|---|---|---|---|---|---|
| B-001 | Register and log in | feature | M | M1 | — | | todo | passwords |
| B-002 | Reset password | feature | S | M1 | B-001 | #7 | doing | — |

### B-001 — Register and log in
Acceptance criteria:
- [ ] Given a new email, when registering, then an account exists

## Epic E2 — Hạ tầng & CI
| ID | Title | Type | Size | Milestone | Depends on | Issue | State | Risk |
|---|---|---|---|---|---|---|---|---|
| B-003 | Set up CI | chore | S | — | | | todo | |

### B-003 — Set up CI
- [ ] CI runs on every PR
`;

const parse = (text: string): Backlog => {
  const result = parseBacklog(text);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.backlog;
};
const errors = (text: string) => {
  const result = parseBacklog(text);
  return result.ok ? [] : result.errors.map((e) => `${e.line}: ${e.message}`);
};
const edit = (old: string, to: string) => SAMPLE.replace(old, to);

describe('backlog parser', () => {
  it('[P-01] reads the header, milestones, epics and tasks', () => {
    const backlog = parse(SAMPLE);
    expect(backlog).toMatchObject({ status: 'approved', tracker: 'github-issues', repo: 'acme/app' });
    expect(backlog.milestones).toEqual([{ id: 'M1', name: 'MVP', goal: 'Log in and manage items' }]);
    expect(backlog.tasks.map((t) => [t.id, t.epic.slug, t.issue, t.state, t.milestone, t.dependsOn, t.risk])).toEqual([
      ['B-001', 'authentication', undefined, 'todo', 'M1', [], 'passwords'],
      ['B-002', 'authentication', 7, 'doing', 'M1', ['B-001'], ''],
      ['B-003', 'ha-tang-ci', undefined, 'todo', undefined, [], ''],
    ]);
    expect(backlog.tasks[0]!.body).toContain('Given a new email');
    expect(backlog.tasks[1]!.body).toBe('');
  });

  it('[P-02] accepts CRLF and Vietnamese status words', () => {
    const vi = SAMPLE.replace('**Status:** Approved', '**Trạng thái:** Đã đồng bộ 2026-12-10').replace(/\n/g, '\r\n');
    expect(parse(vi)).toMatchObject({ status: 'synced', syncedOn: '2026-12-10' });
    expect(parse(SAMPLE.replace('Approved', 'Nháp')).status).toBe('draft');
  });

  it('[P-03] works without the optional Risk column and the Tracker line', () => {
    const text = SAMPLE.replace(/\| Risk \|/, '|').replace(/\|---\|\n\| B-001/, '|\n| B-001').replace(/- \*\*Tracker.*\n/, '');
    const result = parseBacklog(text.replace(/ \| (passwords|—|) \|$/gm, ' |'));
    expect(result.ok).toBe(true);
  });

  it.each([
    ['a missing Status line', edit('- **Status:** Approved\n', ''), /^1: The Status line is missing/],
    ['an unknown status', edit('Approved', 'Maybe'), /Unknown status "Maybe"/],
    ['a newer format', edit('Format:** 1', 'Format:** 2'), /newer than this tool/],
    ['a missing column', edit('| Size |', '|'), /missing the column\(s\): size/],
    ['a duplicate ID', edit('| B-002 |', '| B-001 |'), /Duplicate task B-001/],
    ['a bad ID', edit('| B-002 |', '| X-2 |'), /must look like B-001/],
    ['a bad size', edit('| S | M1 |', '| XL | M1 |'), /size must be one of S, M, L/],
    ['a bad state', edit('| doing |', '| started |'), /state must be one of/],
    ['a bad type', edit('| chore |', '| task |'), /type must be one of/],
    ['an unknown milestone', edit('| B-001 | Register and log in | feature | M | M1 |', '| B-001 | Register and log in | feature | M | M9 |'), /unknown milestone M9/],
    ['an unknown dependency', edit('| M1 | — | | todo | passwords |', '| M1 | B-099 | | todo | passwords |'), /depends on unknown task B-099/],
    ['a bad issue cell', edit('| #7 |', '| seven |'), /Issue must be empty or a number/],
    ['details of a missing task', `${SAMPLE}\n### B-009 — Ghost\ntext\n`, /Details for B-009/],
    ['duplicate details', `${SAMPLE}\n### B-001 — Again\ntext\n`, /appear twice/],
    ['a task table outside an epic', SAMPLE.replace(/## Epic E1.*\n/, ''), /must come after/],
    ['an empty epic slug', SAMPLE.replace('Authentication', '!!!'), /needs a title/],
    ['an empty title', edit('Register and log in | feature', ' | feature'), /title is empty/],
    ['a milestone without a name', edit('| M1 | MVP |', '| M1 | |'), /needs an ID and a name/],
    ['a duplicate milestone', edit('| M1 | MVP | Log in and manage items |', '| M1 | MVP | x |\n| m1 | Again | y |'), /Duplicate milestone/],
  ])('[P-04] reports %s with the line number', (_, text, pattern) => {
    const found = errors(text);
    expect(found.join('\n')).toMatch(pattern);
    expect(found.every((line) => /^\d+: /.test(line))).toBe(true);
  });

  it('[P-05] lists every error, in line order', () => {
    const lines = errors(edit('| doing |', '| started |').replace('| chore |', '| task |')).map((l) => Number(l.split(':')[0]));
    expect(lines).toHaveLength(2);
    expect(lines).toEqual([...lines].sort((a, b) => a - b));
  });

  it('[P-06] makes ASCII epic slugs', () => {
    expect(slugify('Hạ tầng & CI/CD')).toBe('ha-tang-ci-cd');
    expect(slugify('Đăng nhập')).toBe('dang-nhap');
    expect(slugify('x'.repeat(60))).toHaveLength(40);
  });
});

describe('review findings', () => {
  it('[R-10] a heading inside a code fence stays in the task body', () => {
    const text = SAMPLE.replace('- [ ] Given a new email, when registering, then an account exists', '- [ ] a\n\n```md\n## Notes\n### B-099 — not a task\n```\nmore');
    const task = parse(text).tasks[0]!;
    expect(task.body).toContain('```md\n## Notes');
    expect(task.body).toMatch(/```\nmore/);
  });

  it('[R-11] a row without its closing pipe or with missing cells is a parse error, so no issue is created before the write-back fails', () => {
    expect(errors(edit('| passwords |', '| passwords')).join()).toMatch(/must have 9 cells and end with "\|"/);
    expect(errors(edit('| M1 | — | | todo | passwords |', '| M1 | — |')).join()).toMatch(/must have 9 cells/);
  });

  it('[R-12] keeps each line ending as it was in a file with mixed endings', () => {
    const mixed = SAMPLE.replace('# Backlog\n', '# Backlog\r\n');
    const after = setIssueNumber(mixed, parse(mixed).tasks[0]!, 3);
    expect(after.match(/\r\n/g)).toHaveLength(1);
    expect(setStatus(mixed, 'synced', '2026-12-10').match(/\r\n/g)).toHaveLength(1);
  });

  it('[R-13] reads a status label typed in decomposed Unicode (macOS)', () => {
    const nfd = SAMPLE.replace('**Status:** Approved', '**Trạng thái:** Đã duyệt').normalize('NFD');
    expect(parse(nfd).status).toBe('approved');
    expect(setStatus(nfd, 'synced', '2026-12-10')).toContain('Đã đồng bộ 2026-12-10');
  });

  it('[R-14] unescapes \\| in a title', () => {
    expect(parse(edit('Reset password', 'x')).tasks.length).toBe(3);
    expect(parse(SAMPLE.replace('Set up CI', 'A \\| B')).tasks[2]!.title).toBe('A | B');
  });
});

describe('backlog edits', () => {
  it('[E-01] writes an issue number into one cell and changes nothing else', () => {
    const task = parse(SAMPLE).tasks[0]!;
    const after = setIssueNumber(SAMPLE, task, 12);
    expect(after).toBe(SAMPLE.replace('| M1 | — | | todo | passwords |', '| M1 | — | #12 | todo | passwords |'));
    expect(parse(after).tasks[0]!.issue).toBe(12);
  });

  it('[E-02] keeps CRLF line endings and finds the Issue column in tables without Risk', () => {
    const crlf = SAMPLE.replace(/\n/g, '\r\n');
    const after = setIssueNumber(crlf, parse(crlf).tasks[2]!, 5);
    expect(after.split('\r\n')).toHaveLength(crlf.split('\r\n').length);
    expect(after).not.toMatch(/[^\r]\n/);
    expect(parse(after).tasks[2]!.issue).toBe(5);
  });

  it('[E-03] fails when the row has no Issue cell', () => {
    const task = { ...parse(SAMPLE).tasks[0]!, line: 0 };
    expect(() => setIssueNumber(SAMPLE, task, 1)).toThrow('Cannot find the Issue cell');
  });

  it('[E-04] rewrites the status in the language of the line', () => {
    expect(setStatus(SAMPLE, 'synced', '2026-12-10')).toContain('- **Status:** Synced 2026-12-10');
    const vi = SAMPLE.replace('**Status:** Approved', '**Trạng thái:** Nháp');
    expect(setStatus(vi, 'approved', '2026-12-10')).toContain('- **Trạng thái:** Đã duyệt');
    expect(setStatus(vi, 'synced', '2026-12-10')).toContain('- **Trạng thái:** Đã đồng bộ 2026-12-10');
    expect(() => setStatus('# no status\n', 'synced', 'x')).toThrow('Status line is missing');
  });
});
