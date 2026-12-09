// Creates the labels, milestones and issues of an approved backlog, and writes the issue numbers back.
import { readFileSync, writeFileSync } from 'node:fs';
import { createIssue, createLabel, createMilestone, listLabels, listMarkedIssues, listMilestones, type GhRunner } from './gh';
import { setIssueNumber, setStatus, parseBacklog, type Backlog } from './parse';
import { isEmpty, planSync, type SyncPlan } from './plan';

export type Translator = (key: string, values?: Record<string, string>) => string;
export type SyncInput = { file: string; backlog: Backlog; gh: GhRunner; repo: string; apply: boolean; today: string; t: Translator; log: (line: string) => void };

export function describePlan(plan: SyncPlan, repo: string, t: Translator): string[] {
  const n = (count: number) => String(count);
  return [
    t('backlog.repo', { repo }),
    ...(plan.labels.length ? [t('backlog.labels', { count: n(plan.labels.length), names: plan.labels.map((l) => l.name).join(', ') })] : []),
    ...(plan.milestones.length ? [t('backlog.milestones', { count: n(plan.milestones.length), names: plan.milestones.map((m) => m.title).join(', ') })] : []),
    ...(plan.links.length ? [t('backlog.links', { count: n(plan.links.length), ids: plan.links.map((l) => `${l.task.id} → #${l.issue}`).join(', ') })] : []),
    ...(plan.issues.length ? [t('backlog.issues', { count: n(plan.issues.length) }), ...plan.issues.map((i) => `  ${i.id}  ${i.title}  [${i.labels.join(' ')}]${i.milestone ? ` → ${i.milestone}` : ''}`)] : []),
    t('backlog.linked', { count: n(plan.linked) }),
  ];
}

/** Returns the number of issues created. The file is rewritten after every issue, so an interruption loses nothing. */
export async function syncBacklog({ file, backlog, gh, repo, apply, today, t, log }: SyncInput): Promise<number> {
  const plan = planSync(backlog, {
    labels: await listLabels(gh, repo),
    milestones: await listMilestones(gh, repo),
    marked: await listMarkedIssues(gh, repo),
  });
  for (const line of describePlan(plan, repo, t)) log(line);
  if (isEmpty(plan)) {
    log(t('backlog.nothing'));
    return 0;
  }
  if (!apply) {
    log(t('backlog.dryRun'));
    return 0;
  }

  // New rows in an already synced backlog are new work: they need their own approval, which resets the status.
  if (backlog.status === 'synced' && plan.issues.length) throw new Error(t('backlog.needsApproval', { path: file }));

  // Each edit re-reads the file, so changes made by hand between steps are kept.
  const write = (change: (text: string) => string) => writeFileSync(file, change(readFileSync(file, 'utf8')));
  const taskOf = (id: string) => {
    const parsed = parseBacklog(readFileSync(file, 'utf8'));
    if (!parsed.ok) throw new Error(`${file} changed and no longer parses`);
    return parsed.backlog.tasks.find((task) => task.id === id)!;
  };
  for (const label of plan.labels) await createLabel(gh, repo, label);
  for (const milestone of plan.milestones) await createMilestone(gh, repo, milestone.title, milestone.description);
  for (const { task, issue } of plan.links) plan.known.set(task.id, issue);
  for (const { task, issue } of plan.links) write((text) => setIssueNumber(text, taskOf(task.id), issue));
  let created = 0;
  for (const draft of plan.issues) {
    const number = await createIssue(gh, repo, { ...draft, body: draft.body(plan.known) });
    plan.known.set(draft.id, number);
    write((text) => setIssueNumber(text, taskOf(draft.id), number));
    log(t('backlog.created', { id: draft.id, number: String(number) }));
    created++;
  }
  write((text) => setStatus(text, 'synced', today));
  log(t('backlog.done', { count: String(created) }));
  return created;
}
