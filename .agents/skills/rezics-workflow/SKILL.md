---
name: rezics-workflow
description: Use when designing a REZICS feature, scoping work, assigning acceptance, qualifying a release, or routing production, deployment, rollback, incident, migration and recovery work.
---

# REZICS workflow

- Use [hosted releases](../../../tools/release/README.md) for product status, staging, deployment, schema
  jobs and rollback. Use [application releases](../../../tools/release/applications.md) for Browser, Vault
  and the update Worker. Use [static Worker releases](../../../docs/development/README.md#static-worker-releases)
  for Handbook and Storybook. Follow [restore admission](../../../docs/development/database-restore.md) before
  returning a restored database to service.
- For host changes, network administration, mail, shared services, backups or physical restores, follow
  [rezics/ops](https://github.com/rezics/ops/blob/main/AGENTS.md). A product release needs no ops checkout.

- For visible journeys use [frontend design](../rezics-frontend-design/SKILL.md).
- Define behaviour in the owner document. [Feature design](../../../docs/development/feature-design.md)
- Find the owning contract with `bun run guide --path <file>`. Follow its public entry and a caller.
  [Reuse prior decisions](../../../docs/development/delivery.md#reuse-a-decision) and [decide when to involve another owner](../../../docs/development/delivery.md#before-assigning-work) throughout an assignment.
- Assign [source and acceptance](../../../docs/development/delivery.md#implementation-and-acceptance). Check the [area brief](../../../docs/areas/README.md).
- Follow [maximum efficiency mode](../../../docs/development/delivery.md#maximum-efficiency-mode) for development.
- [Review test value](../../../docs/development/verification.md#test-value) at assignment, during edits and at integration.
  Clean up ineffective checks as you encounter them.
- For a blocker or release qualification, select [checks](../../../docs/development/verification.md#check-selection-and-failures) or [review](../../../docs/development/verification.md#review).
- Qualify and publish a [pinned candidate](../../../docs/development/release.md).
- Route ownership, reference research, modeling and handoff. [Direct ownership](../../../docs/development/ownership.md)
- Select [new work](../../../docs/development/tasks/README.md) and give each owner a [return path](../../../docs/development/delivery.md#worker-questions).
