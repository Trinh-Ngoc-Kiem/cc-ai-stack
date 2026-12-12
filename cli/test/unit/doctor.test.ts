import { describe, expect, it } from 'vitest';
import { formatReport, runDoctor, type Runner } from '../../src/commands/doctor';
import { parseManifest, type Manifest } from '../../src/manifest/schema';
import { validManifest } from './helpers';

const manifest = (patch: (m: Record<string, any>) => void = () => {}): Manifest => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const input = validManifest();
  patch(input);
  const result = parseManifest(input);
  if (!result.ok) throw new Error(result.errors.join());
  return result.manifest;
};

// Every command succeeds unless its full command line is listed as missing.
const fakeRunner =
  (...missing: string[]): Runner =>
  async (command, args) => {
    const line = [command, ...args].join(' ');
    return missing.includes(line) ? { ok: false, output: '' } : { ok: true, output: `${command} version 1.2.3` };
  };

const run = (opts: { missing?: string[]; manifest?: Manifest; node?: string } = {}) =>
  runDoctor({ runner: fakeRunner(...(opts.missing ?? [])), manifest: opts.manifest, nodeVersion: opts.node ?? '22.1.0' });

const find = async (name: string, opts: Parameters<typeof run>[0] = {}) =>
  (await run(opts)).checks.find((c) => c.name === name);

describe('doctor', () => {
  it('passes when every tool is present', async () => {
    const report = await run({ manifest: manifest() });
    expect(report.ok).toBe(true);
    expect(report.checks.map((c) => c.name)).toEqual([
      'node', 'git', 'claude', 'pnpm', 'gh', 'gh auth', 'docker', 'docker compose',
    ]);
  });

  it.each([['20.11.1', false], ['20.12.0', true], ['18.20.0', false], ['26.0.0', true]])(
    'node %s satisfies the minimum: %s',
    async (node, ok) => {
      expect((await find('node', { node }))?.ok).toBe(ok);
    },
  );

  it('only warns about docker without a manifest', async () => {
    const opts = { missing: ['docker --version', 'docker compose version'] };
    expect((await run(opts)).ok).toBe(true);
    expect(await find('docker', opts)).toMatchObject({ ok: false, required: false });
  });

  it('requires docker for a compose target but not for vercel', async () => {
    const missing = ['docker compose version'];
    expect((await run({ missing, manifest: manifest() })).ok).toBe(false);
    expect((await run({ missing, manifest: manifest((m) => (m.infra.target = 'vercel')) })).ok).toBe(true);
  });

  it('[C-DOC-01] warns, without failing, when the AWS tools are missing', async () => {
    const aws = manifest((m) => { m.infra.target = 'aws-ecs'; m.infra.iac = 'terraform'; });
    const report = await run({ missing: ['terraform version', 'tofu version', 'aws --version'], manifest: aws });
    expect(report.ok).toBe(true);
    expect(report.checks.filter((c) => !c.ok).map((c) => [c.name, c.required])).toEqual([['tofu', false], ['aws', false]]);
    expect(report.checks.find((c) => c.name === 'tofu')!.hint).toContain('Terraform');
  });

  it('[C-DOC-01] accepts OpenTofu in place of Terraform and skips both for vps-compose', async () => {
    const aws = manifest((m) => { m.infra.target = 'aws-ecs'; m.infra.iac = 'terraform'; });
    expect((await run({ missing: ['terraform version'], manifest: aws })).checks.map((c) => c.name)).toContain('tofu');
    expect((await run({ manifest: aws })).checks.map((c) => c.name)).toEqual(expect.arrayContaining(['terraform', 'aws']));
    const names = (await run({ manifest: manifest() })).checks.map((c) => c.name);
    expect(names).not.toContain('terraform');
    expect(names).not.toContain('aws');
  });

  it('requires gh login only for GitHub issue tracking', async () => {
    const missing = ['gh auth status'];
    expect((await run({ missing, manifest: manifest() })).ok).toBe(false);
    expect((await run({ missing, manifest: manifest((m) => (m.workflow.tasks = 'jira')) })).ok).toBe(true);
  });

  it('requires claude only when claude-code is among the agents', async () => {
    const missing = ['claude --version'];
    expect((await run({ missing })).ok).toBe(false);
    expect((await run({ missing, manifest: manifest((m) => (m.ai.agents = ['codex'])) })).ok).toBe(true);
  });

  it('checks the package manager of the manifest, or none', async () => {
    const npm = manifest((m) => (m.layout.packageManager = 'npm'));
    expect((await find('npm', { manifest: npm }))?.required).toBe(true);
    const none = manifest((m) => (m.layout.packageManager = 'none'));
    expect((await run({ manifest: none })).checks.map((c) => c.name)).not.toContain('pnpm');
  });

  it('accepts corepack when pnpm itself is not on PATH', async () => {
    expect((await find('pnpm', { missing: ['pnpm --version'] }))?.ok).toBe(true);
    expect((await find('pnpm', { missing: ['pnpm --version', 'corepack --version'] }))?.ok).toBe(false);
  });

  it('prints a hint only for failing checks and never echoes command output for gh auth', async () => {
    const text = formatReport(await run({ missing: ['claude --version'] }));
    expect(text).toMatch(/✖ claude .*npm install -g @anthropic-ai\/claude-code/);
    expect(text).toMatch(/✔ git +1\.2\.3$/m);
    expect(text).toMatch(/✔ gh auth *$/m);
  });
});
