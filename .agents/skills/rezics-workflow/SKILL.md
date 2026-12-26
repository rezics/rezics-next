---
name: rezics-workflow
description: Use when designing a REZICS feature, adopting a Goal, assigning acceptance, qualifying a release, or routing production, deployment, rollback, incident, migration and recovery work.
---

# REZICS workflow

- For production, switch to [rezics/ops](https://github.com/rezics/ops), read its AGENTS.md and follow
  [rezics-ops](https://github.com/rezics/ops/blob/main/.agents/skills/rezics-ops/SKILL.md). Locate it from the primary
  checkout or clone the private repository. Do not fall back to a product command or direct host access.
  This repository owns artifact builds, staging and the development Storybook.

- For visible journeys use [frontend design](../rezics-frontend-design/SKILL.md).
- Define behaviour in the owner document. [Feature design](../../../docs/development/feature-design.md)
- [Reuse prior decisions](../../../docs/development/delivery.md#reuse-a-decision) and [decide when to involve another owner](../../../docs/development/delivery.md#before-assigning-work) throughout a Goal.
- Assign [source and acceptance](../../../docs/development/delivery.md#implementation-and-acceptance). Adopt a [Goal](../../../docs/goals/README.md) when needed.
- Follow [maximum efficiency mode](../../../docs/development/delivery.md#maximum-efficiency-mode) for development.
- [Review test value](../../../docs/development/verification.md#test-value) at assignment, during edits and at integration.
  Clean up ineffective checks as you encounter them.
- For a blocker or release qualification, select [checks](../../../docs/development/verification.md#check-selection-and-failures) or [review](../../../docs/development/verification.md#review).
- Qualify and publish a [pinned candidate](../../../docs/development/release.md).
- Route ownership, reference research, modeling and handoff. [Direct ownership](../../../docs/development/ownership.md)
- Select [new work](../../../docs/development/tasks/README.md) and [register a native unit](../../../docs/development/supermanager.md#execution-units).
