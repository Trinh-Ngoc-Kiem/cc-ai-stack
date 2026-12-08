# Scaffolding a stack without a tested pack

1. Look up the current official generator for each part and its flags (`--help`); do not rely on memory.
2. Propose the commands with pinned versions and the target layout. Wait for agreement.
3. Generate into a new subdirectory; never overwrite existing files.
4. Add only what the project needs to be checkable: lint, one unit test, a health endpoint or smoke test, a test database separate from development, `.env.example`, a container file if the target uses containers, and a CI workflow for the declared host.
5. Verify install, lint, test and build, then fill in "Commands" in `CLAUDE.md` with the commands that actually ran.
6. State that this setup was not covered by the repository's tests.
