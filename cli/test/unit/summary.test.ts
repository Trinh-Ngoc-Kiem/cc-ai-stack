import { describe, expect, it } from 'vitest';
import { detectLang } from '../../src/i18n/i18n';
import { toProjectName } from '../../src/commands/init';
import { loadPreset } from '../../src/presets';
import { nextStep, summary } from '../../src/render/summary';

const files = { dir: '/x', create: ['CLAUDE.md'], keep: ['.gitignore'] };

describe('summary', () => {
  it('lists choices by label and warns about AI-guided, other and auto ones', () => {
    const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
    manifest.data.db = 'mongodb';
    manifest.auth = 'other';
    manifest.notes = { auth: 'LDAP' };
    manifest.infra.target = 'auto';
    const text = summary(manifest, 'en', files);
    expect(text).toMatch(/Backend framework +NestJS/);
    expect(text).toMatch(/AI-guided.*: MongoDB, LDAP/);
    expect(text).toMatch(/The AI will propose: Where it runs/);
    expect(text).toContain('+ CLAUDE.md');
    expect(text).toContain('= .gitignore');
  });

  it('follows the shared next-step block format', () => {
    const block = nextStep('vi', { dir: 'a', usesClaude: true });
    expect(block).toMatch(/^✔ Xong: +\S/m);
    expect(block).toMatch(/^→ Tiếp: +\S/m);
    expect(block).toMatch(/^ {2}Lệnh: +cd a && claude/m);
  });

  it('does not suggest kickoff without Claude Code, nor "cd ." for the current directory', () => {
    expect(nextStep('en', { dir: '.', usesClaude: true })).not.toContain('cd ');
    expect(nextStep('en', { usesClaude: false })).not.toContain('/cc:kickoff');
  });

  it.each([
    ['My Tool', 'my-tool'], ['Quản lý việc', 'quan-ly-viec'], ['Đơn hàng', 'don-hang'], ['___', 'my-app'], ['.config', 'config'],
  ])('derives a project name from %j', (input, name) => {
    expect(toProjectName(input)).toBe(name);
  });

  it.each([
    [undefined, { LANG: 'vi_VN.UTF-8' }, 'vi'], [undefined, { LANG: 'en_US' }, 'en'], [undefined, { LANG: 'C' }, undefined],
    [undefined, { LC_ALL: 'vi_VN', LANG: 'en_US' }, 'vi'], ['en', { LANG: 'vi_VN' }, 'en'],
  ] as const)('detects the language (%s, %j)', (flag, env, expected) => {
    expect(detectLang(flag, env)).toBe(expected);
  });
});
