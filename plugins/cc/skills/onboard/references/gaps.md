# Gap catalogue

Report only what you verified, with evidence. Never copy a secret value into the report: name the file and the kind of secret.

| Priority | Gap | How to check |
|---|---|---|
| P0 | Secrets committed to git | `git ls-files` for env files, keys, credentials; hard-coded tokens in config. Removing the file is not enough: the secret must be rotated |
| P0 | Tests or local scripts can reach production data | Test and dev configuration, default connection strings |
| P1 | No automated tests, or they do not run | Test command, baseline result |
| P1 | No CI on pull requests | CI files and what they actually run |
| P1 | No lockfile, or CI installs without it | Lockfiles, CI install step |
| P1 | Database changes without migrations | ORM config, migration folder |
| P2 | No end-to-end test of the main flow | e2e folder and config |
| P2 | Missing `.env.example` | Variables read by the code compared with documented ones |
| P2 | No lint or type check | Config and CI |
| P2 | No runbook or rollback path | `docs/`, deploy files |
| P2 | Manifest disagrees with the code | Compare `project.yaml` with what you read |
| P3 | Outdated or unpinned runtime | Version files, Docker base images |
