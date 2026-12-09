# Changelog

## [Unreleased]

### Added
- CLI 0.5.0: `backlog sync` creates labels, milestones and GitHub issues from an approved `docs/backlog.md` (dry run by default, no duplicates on rerun). `cc` plugin: the `backlog` skill; `kickoff`, `onboard`, `dev-workflow` and the transition table use it.
- `init` writes `.github/pull_request_template.md`, issue forms (task, bug) and Dependabot or Renovate config for GitHub projects; `adopt` level 1 adds the templates only when the repository has none; generated `ci.yml` cancels superseded runs.
- `cc` plugin hooks: a guard for catastrophic commands and `.env*` files, auto format of edited files, a session start hint; optional manifest key `ai.hooks.format`.
- CLI 0.4.0: `detect`, `adopt` and `remove` for existing projects.
- `cc` plugin 0.4.0: the `onboard` skill; `kickoff` and `scaffold` leave adopted projects alone.
- `cc` plugin 0.1.0: the `dev-*` skills (translated to English, with Vietnamese trigger phrases), the `independent-reviewer` agent, and the new `next` skill with the shared next-step transition table.
- Plugin marketplace manifest, `scripts/validate.sh` with its self-test, and the `validate` CI workflow.
- Placeholder npm package `cc-ai-stack` 0.0.1; 0.0.2 adds usage documentation and package metadata.
- CLI 0.3.0, fixes from the pilot: a double click no longer creates two items in generated projects; the project profile lists every declared choice and both test runners; `.idea/` is ignored.
- CLI 0.2.0: `scaffold` command with tested stack packs; plugin 0.3.0 with the `scaffold` skill; nightly scaffold end-to-end workflow.
- The GitHub owner is now `kiemtn-98`; every reference, including the marketplace that `init` declares, was updated.
- `cc` plugin 0.2.0: `kickoff`, `discovery` and `architecture` skills and the `architect` agent; the transition table is now checked for commands without a skill.
- CLI `init` (0.1.0): questions in English or Vietnamese, presets `nest-next-pg` and `nest-react-pg`, `--config`, `--yes`, `--force`.
- CLI foundation: `doctor` command, manifest schema (`schemaVersion: 1`), safe file writer with `.claude-stack/managed.json`, and a `cli` CI job.
