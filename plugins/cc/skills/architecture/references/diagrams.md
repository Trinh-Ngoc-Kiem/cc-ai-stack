# C4 diagrams in mermaid

Use plain `flowchart`, which renders everywhere. Label every arrow with what flows and the protocol.

## Context: the system and who or what touches it

```mermaid
flowchart LR
  user([User]) -- uses, HTTPS --> app[Task app]
  app -- sends reminders, SMTP --> mail[(Email provider)]
```

## Containers: what is deployed

```mermaid
flowchart LR
  user([User]) -- HTTPS --> web[Web app<br/>Next.js]
  subgraph system [Task app]
    web -- REST/JSON --> api[API<br/>NestJS]
    api -- SQL --> db[(PostgreSQL)]
  end
```

Show only containers that exist in the first release. Later ones go in the text.
