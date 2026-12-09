// Reads and edits docs/backlog.md. The format is fixed so that people can review it and code can sync it.
export const FORMAT_VERSION = 1;

export type BacklogStatus = 'draft' | 'approved' | 'synced';
export type TaskState = 'todo' | 'doing' | 'done' | 'dropped';
export type Milestone = { id: string; name: string; goal: string };
export type Epic = { id: string; title: string; slug: string };
export type Task = {
  id: string;
  title: string;
  type: 'feature' | 'chore' | 'bug';
  size: 'S' | 'M' | 'L';
  milestone?: string;
  dependsOn: string[];
  issue?: number;
  state: TaskState;
  /** Why the task touches permissions, payments, migrations or personal data; empty when it does not. */
  risk: string;
  epic: Epic;
  /** The "### B-001" section: acceptance criteria and notes. */
  body: string;
  /** 0-based line of the table row, used to write the issue number back. */
  line: number;
};
export type Backlog = {
  status: BacklogStatus;
  syncedOn?: string;
  tracker?: string;
  repo?: string;
  milestones: Milestone[];
  tasks: Task[];
};
export type BacklogIssue = { line: number; message: string };
export type ParseResult = { ok: true; backlog: Backlog } | { ok: false; errors: BacklogIssue[] };

const TYPES = ['feature', 'chore', 'bug'];
const SIZES = ['S', 'M', 'L'];
const STATES = ['todo', 'doing', 'done', 'dropped'];
const REQUIRED = ['id', 'title', 'type', 'size', 'milestone', 'depends on', 'issue', 'state'];
const NONE = /^(—|–|-|)$/;
const STATUS_LINE = /^[-*]\s*\*\*(Status|Trạng thái):?\*\*:?\s*(.*)$/i;

export const slugify = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');

const splitLines = (text: string): string[] => text.split(/\r?\n/);

/** Cells of a table row with the character span of each, so one cell can be rewritten in place. */
function cellsOf(line: string): { text: string; start: number; end: number }[] {
  const cells: { text: string; start: number; end: number }[] = [];
  let start = line.indexOf('|') + 1;
  for (let i = start; i < line.length; i++) {
    if (line[i] === '\\') i++;
    else if (line[i] === '|') {
      cells.push({ text: line.slice(start, i).trim().replace(/\\\|/g, '|'), start, end: i });
      start = i + 1;
    }
  }
  if (start < line.length && line.slice(start).trim()) cells.push({ text: line.slice(start).trim().replace(/\\\|/g, '|'), start, end: line.length });
  return cells;
}

const isRow = (line: string) => line.trimStart().startsWith('|');

function parseStatus(value: string): { status: BacklogStatus; syncedOn?: string } | undefined {
  const text = value.normalize('NFC').toLowerCase();
  if (/^(draft|nháp)\b/.test(text)) return { status: 'draft' };
  if (/^(approved|đã duyệt)/.test(text)) return { status: 'approved' };
  if (/^(synced|đã đồng bộ)/.test(text)) return { status: 'synced', syncedOn: text.match(/\d{4}-\d{2}-\d{2}/)?.[0] };
  return undefined;
}

export function parseBacklog(text: string): ParseResult {
  const lines = splitLines(text);
  const errors: BacklogIssue[] = [];
  const fail = (line: number, message: string) => void errors.push({ line: line + 1, message });
  const milestones: Milestone[] = [];
  const tasks: Task[] = [];
  const details = new Map<string, { line: number; body: string[] }>();
  let header: { status: BacklogStatus; syncedOn?: string } | undefined;
  let tracker: string | undefined;
  let repo: string | undefined;
  let epic: Epic | undefined;
  let current: { line: number; body: string[] } | undefined;
  let fenced = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    // A heading inside a code fence is text, not structure.
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced || /^\s*(```|~~~)/.test(line)) {
      current?.body.push(line);
      continue;
    }
    if (/^#{2,3}\s/.test(line)) current = undefined;
    const heading = line.match(/^###\s+(B-\d+)\b/);
    const epicHeading = line.match(/^##\s+Epic\s+(\S+)\s*[—–-]\s*(.+?)\s*$/i);
    if (heading) {
      current = { line: i, body: [] };
      if (details.has(heading[1]!)) fail(i, `Details of ${heading[1]} appear twice`);
      details.set(heading[1]!, current);
    } else if (epicHeading) {
      epic = { id: epicHeading[1]!, title: epicHeading[2]!, slug: slugify(epicHeading[2]!) };
      if (!epic.slug) fail(i, `Epic ${epic.id} needs a title with letters or digits`);
    } else if (current) current.body.push(line);

    if (!epic) {
      const match = line.normalize('NFC').match(STATUS_LINE);
      if (match && !header) {
        header = parseStatus(match[2]!);
        if (!header) fail(i, `Unknown status "${match[2]!.trim()}": use Draft, Approved or Synced`);
      }
      const trackerLine = line.match(/^[-*]\s*\*\*Tracker:?\*\*:?\s*(.*)$/i);
      if (trackerLine) {
        tracker = trackerLine[1]!.trim().split(/\s/)[0];
        repo = trackerLine[1]!.match(/\(([\w.-]+\/[\w.-]+)\)/)?.[1];
      }
      const format = line.match(/^[-*]\s*\*\*Format:?\*\*:?\s*(\d+)/i);
      if (format && Number(format[1]) > FORMAT_VERSION) {
        fail(i, `Backlog format ${format[1]} is newer than this tool understands (${FORMAT_VERSION}); update cc-ai-stack`);
      }
    }

    if (!isRow(line) || (i > 0 && isRow(lines[i - 1]!))) continue;
    // A table starts here: header row, separator, then rows.
    const names = cellsOf(line).map((c) => c.text.toLowerCase());
    const end = lines.findIndex((l, j) => j > i && !isRow(l));
    const rows = lines.slice(i + 2, end === -1 ? undefined : end);
    const at = (row: string) => cellsOf(row).map((c) => c.text);
    if (names.includes('id') && names.includes('name')) {
      rows.forEach((row, j) => {
        const [id, name, goal] = at(row);
        if (!id || !name) fail(i + 2 + j, 'A milestone needs an ID and a name');
        else if (milestones.some((m) => m.id.toLowerCase() === id.toLowerCase())) fail(i + 2 + j, `Duplicate milestone ${id}`);
        else milestones.push({ id, name, goal: goal ?? '' });
      });
    } else if (names.includes('id') && names.includes('title')) {
      const missing = REQUIRED.filter((name) => !names.includes(name));
      if (missing.length) fail(i, `The task table is missing the column(s): ${missing.join(', ')}`);
      else if (!epic) fail(i, 'A task table must come after a "## Epic <id> — <title>" heading');
      else {
        rows.forEach((row, j) => {
          const cells = at(row);
          if (!row.trimEnd().endsWith('|') || cells.length < names.length) return fail(i + 2 + j, `Each task row must have ${names.length} cells and end with "|"`);
          const get = (name: string) => cells[names.indexOf(name)] ?? '';
          const n = i + 2 + j;
          const id = get('id');
          const value = (name: string, allowed: string[]) => {
            const found = allowed.find((a) => a.toLowerCase() === get(name).toLowerCase());
            if (!found) fail(n, `${id || 'Task'}: ${name} must be one of ${allowed.join(', ')}`);
            return found;
          };
          if (!/^B-\d{3,}$/.test(id)) return fail(n, `Task ID "${id}" must look like B-001`);
          if (tasks.some((t) => t.id === id)) return fail(n, `Duplicate task ${id}`);
          const type = value('type', TYPES);
          const size = value('size', SIZES);
          const state = value('state', STATES);
          const issue = get('issue').replace(/^#/, '');
          if (issue && !/^\d+$/.test(issue)) fail(n, `${id}: Issue must be empty or a number such as #12`);
          if (!get('title')) fail(n, `${id}: the title is empty`);
          tasks.push({
            id,
            title: get('title'),
            type: type as Task['type'],
            size: size as Task['size'],
            milestone: NONE.test(get('milestone')) ? undefined : get('milestone'),
            dependsOn: get('depends on').split(/[\s,]+/).filter((d) => !NONE.test(d)),
            issue: /^\d+$/.test(issue) ? Number(issue) : undefined,
            state: state as TaskState,
            risk: NONE.test(get('risk')) ? '' : get('risk'),
            epic: epic!,
            body: '',
            line: n,
          });
        });
      }
    }
  }

  if (!header && !errors.some((e) => e.message.startsWith('Unknown status'))) fail(0, 'The Status line is missing: "- **Status:** Draft | Approved | Synced <date>"');
  for (const task of tasks) {
    if (task.milestone) {
      const milestone = milestones.find((m) => m.id.toLowerCase() === task.milestone!.toLowerCase());
      if (milestone) task.milestone = milestone.id;
      else fail(task.line, `${task.id}: unknown milestone ${task.milestone}`);
    }
    for (const dependency of task.dependsOn) if (!tasks.some((t) => t.id === dependency)) fail(task.line, `${task.id}: depends on unknown task ${dependency}`);
    const detail = details.get(task.id);
    if (detail) task.body = detail.body.join('\n').trim();
  }
  for (const [id, { line }] of details) if (!tasks.some((t) => t.id === id)) fail(line, `Details for ${id}, which is not in a task table`);

  if (errors.length || !header) return { ok: false, errors: errors.sort((a, b) => a.line - b.line) };
  return { ok: true, backlog: { ...header, tracker, repo, milestones, tasks } };
}

// Line endings are kept one by one, so a file with mixed endings changes only where it is edited.
const edit = (text: string, change: (lines: string[]) => void): string => {
  const parts = text.split(/(\r?\n)/);
  const lines = parts.filter((_, i) => i % 2 === 0);
  change(lines);
  return lines.flatMap((line, i) => (i === 0 ? [line] : [parts[2 * i - 1]!, line])).join('');
};

/** Writes the issue number into the Issue cell of one task row and leaves everything else as it was. */
export function setIssueNumber(text: string, task: Task, issue: number): string {
  return edit(text, (lines) => {
    const row = lines[task.line]!;
    // The header row is the nearest table start above the task.
    let head = task.line;
    while (head > 0 && isRow(lines[head - 1]!)) head--;
    const names = cellsOf(lines[head]!).map((c) => c.text.toLowerCase());
    const cell = cellsOf(row)[names.indexOf('issue')];
    if (!cell) throw new Error(`Cannot find the Issue cell of ${task.id}`);
    lines[task.line] = `${row.slice(0, cell.start)} #${issue} ${row.slice(cell.end)}`;
  });
}

/** Rewrites the Status line, in the language the line already uses. */
export function setStatus(text: string, status: 'approved' | 'synced', date: string): string {
  return edit(text, (lines) => {
    const index = lines.findIndex((l) => STATUS_LINE.test(l.normalize('NFC')));
    if (index === -1) throw new Error('The Status line is missing');
    const line = lines[index]!.normalize('NFC');
    const vi = /Trạng thái/i.test(line);
    const words = { approved: vi ? 'Đã duyệt' : 'Approved', synced: `${vi ? 'Đã đồng bộ' : 'Synced'} ${date}` };
    lines[index] = line.replace(STATUS_LINE, (_, label: string) => `- **${label}:** ${words[status]}`);
  });
}
