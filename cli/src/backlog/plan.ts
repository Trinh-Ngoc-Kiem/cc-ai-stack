// Decides what a sync would create. Pure: it never touches GitHub or the disk.
import type { Label } from './gh';
import type { Backlog, Task } from './parse';

export type IssueDraft = { id: string; title: string; body: (known: Map<string, number>) => string; labels: string[]; milestone?: string };
export type SyncPlan = {
  labels: Label[];
  milestones: { title: string; description: string }[];
  /** Tasks whose issue exists on GitHub but was never written to the file. */
  links: { task: Task; issue: number }[];
  issues: IssueDraft[];
  /** Tasks that already have an issue number. */
  linked: number;
  /** Task ID -> issue number for everything that already has an issue. */
  known: Map<string, number>;
};

const COLORS = { size: 'c5def5', feature: '0e8a16', chore: 'ededed', bug: 'd73a4a', epic: '5319e7', risk: 'b60205' };

export const marker = (id: string): string => `<!-- cc-backlog:${id} -->`;
export const milestoneTitle = (m: { id: string; name: string }): string => `${m.id} — ${m.name}`;

export const labelsOf = (task: Task): Label[] => [
  { name: `size:${task.size}`, color: COLORS.size, description: 'Task size' },
  { name: `type:${task.type}`, color: COLORS[task.type], description: 'Task type' },
  { name: `epic:${task.epic.slug}`, color: COLORS.epic, description: `Epic ${task.epic.id}: ${task.epic.title}`.slice(0, 100) },
  ...(task.risk ? [{ name: 'risk', color: COLORS.risk, description: 'Touches permissions, payments, migrations or personal data' }] : []),
];

function bodyOf(task: Task, issues: Map<string, number>): string {
  const depends = task.dependsOn.map((id) => (issues.has(id) ? `${id} (#${issues.get(id)})` : id));
  return [
    task.body || '_No details yet._',
    ...(task.risk ? [`**Risk:** ${task.risk}`] : []),
    ...(depends.length ? [`**Depends on:** ${depends.join(', ')}`] : []),
    `${marker(task.id)}`,
  ].join('\n\n');
}

export function planSync(
  backlog: Backlog,
  existing: { labels: Set<string>; milestones: Set<string>; marked: Map<string, number> },
): SyncPlan {
  // Tasks that are finished or dropped before ever getting an issue are not worth one now.
  const open = (t: Task) => t.issue === undefined && t.state !== 'done' && t.state !== 'dropped';
  const links = backlog.tasks.filter((t) => open(t) && existing.marked.has(t.id)).map((task) => ({ task, issue: existing.marked.get(task.id)! }));
  const toCreate = backlog.tasks.filter((t) => open(t) && !existing.marked.has(t.id));

  const known = new Map<string, number>([
    ...backlog.tasks.filter((t) => t.issue !== undefined).map((t): [string, number] => [t.id, t.issue!]),
    ...existing.marked,
  ]);
  const labels = new Map<string, Label>();
  for (const task of toCreate) for (const label of labelsOf(task)) if (!existing.labels.has(label.name.toLowerCase())) labels.set(label.name, label);

  const needed = new Set(toCreate.map((t) => t.milestone).filter(Boolean));
  const milestones = backlog.milestones
    .filter((m) => needed.has(m.id) && !existing.milestones.has(milestoneTitle(m)))
    .map((m) => ({ title: milestoneTitle(m), description: m.goal }));

  return {
    labels: [...labels.values()],
    milestones,
    links,
    issues: toCreate.map((task) => {
      const milestone = backlog.milestones.find((m) => m.id === task.milestone);
      return {
        id: task.id,
        title: task.title,
        body: (numbers) => bodyOf(task, numbers),
        labels: labelsOf(task).map((l) => l.name),
        milestone: milestone && milestoneTitle(milestone),
      };
    }),
    linked: backlog.tasks.filter((t) => t.issue !== undefined).length,
    known,
  };
}

export const isEmpty = (plan: SyncPlan): boolean => !plan.labels.length && !plan.milestones.length && !plan.links.length && !plan.issues.length;
