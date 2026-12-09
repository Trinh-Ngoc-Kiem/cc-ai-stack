# Infrastructure: <project name>

- **Status:** Proposed
- **Updated:** YYYY-MM-DD
- **Target:** <infra.target> · **Environments:** <infra.envs>

## Environments
| Environment | Host | Domain | Trigger | Approver | Data |
|---|---|---|---|---|---|

## Topology
```mermaid
flowchart LR
  user --> proxy --> web
  proxy --> api --> db[(Postgres)]
```
Public ports: <list>.

## Secrets and variables
Names only, never values.
| Name | Where it lives | Who creates it |
|---|---|---|

First-time checklist:
- [ ] ...

## Pipeline
Build, push, deploy dev automatically, prod with approval. Where migrations run.

## Backup and restore
Frequency, off-server location, restore command, **restore tested?** (yes/no, date).

## Observability
Logs, health check, error tracking (`infra.observability`), minimum alerts.

## Cost
Monthly estimate per environment, prices checked on YYYY-MM-DD.

## Risks and open items
