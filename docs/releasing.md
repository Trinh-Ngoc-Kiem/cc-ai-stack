# Releasing

`cc-ai-stack` and `create-cc-ai-stack` are published by the `release` workflow
(`.github/workflows/release.yml`), from `main`, after an approval. It uses no npm token.

## Each release

1. Open a pull request "chore: prepare release x.y.z":
   - set the version in `cli/package.json` and `packages/create-cc-ai-stack/package.json`;
   - set `dependencies.cc-ai-stack` of the alias to the same version, then run `pnpm install` to update the lockfile;
   - if a plugin changed, raise the version in its `plugins/*/.claude-plugin/plugin.json`;
   - add the `## x.y.z` section to `CHANGELOG.md`;
   - check with `node scripts/release-check.mjs --offline`.
2. Merge it, then run Actions › release › Run workflow on `main`, first with `dry_run` on.
3. Run it again with `dry_run` off, and approve the `publish` job.

A version with a `-` (`0.10.0-rc.0`) goes to the `next` dist-tag, any other to `latest`.
After publishing, the workflow installs both packages from the registry, checks signatures and provenance,
creates `cli--vx.y.z` and any missing plugin tag (stable releases only), and a GitHub Release.

## When a run fails

- **`ENEEDAUTH` in `publish`:** npm found no trusted publisher that matches the run. Check the settings of
  both packages (see below), then "Re-run failed jobs".

- **In `publish`, `verify` or `tag`:** use "Re-run failed jobs". Packages already on npm with the same
  content are skipped, and existing tags and releases are kept.
- **Do not start a new run** for the same version from another commit: `publish` refuses a package whose
  content differs from what npm has. Bump the version instead.
- npm does not let a version be published twice. A broken release is fixed by a new version
  (`npm deprecate` marks the old one).

## One-time setup

Do this in order, before the first run with `dry_run` off.

1. **GitHub environment** (Settings › Environments › New environment `npm`):
   - Required reviewers: the maintainer. With a single maintainer, "Prevent self-review" has to stay
     unchecked, or nobody can approve the run that the maintainer started.
   - Uncheck "Allow administrators to bypass configured protection rules".
   - Deployment branches and tags: "Selected branches and tags", with the single rule: branch `main`.
     A branch can change the workflow file, so this setting, not the workflow, is what keeps other
     branches from publishing.

   A run with `dry_run` off checks these three settings first and stops when one is missing.
2. **Reserve the alias name:** npm configures a trusted publisher only for a package that exists. Publish
   `create-cc-ai-stack` version `0.0.1` by hand once, from a temporary copy of the package with no
   dependencies, then deprecate it.
3. **Trusted publisher**, added separately to each of the two packages
   (npmjs.com › package › Settings › Trusted publishing; an empty form means there is none yet):
   GitHub Actions, user `kiemtn-98`, repository `cc-ai-stack`, workflow `release.yml`, environment `npm`,
   and allow **`npm publish`** (a new configuration allows only `npm stage publish` by default).
   A new configuration expires unless it publishes within 2 days, so set it up right before releasing.
4. **After the first release succeeds:** in each package's Settings › Publishing access choose
   "Require two-factor authentication and disallow tokens", and revoke old npm tokens.
