---
title: "Package distribution"
description: "Check requirements for a pack, compare file locations and keep a record of the versions a project uses."
---

Suppose a lighting kit needs a newer runtime than your game supports. A package plan
can expose that conflict before you change the installation. Package planning and local
project tools are in development. Public access to paid distribution is outside the first
release.

## Review the plan

Open a package or release in the [Catalogue](../knowledge/catalogue.md). Check its contents
and required dependencies. A texture bundled with the kit and a runtime you must obtain
separately play different roles.

1. Open the package planner where offered. Confirm which works and versions you already have.
2. Choose any optional components. Pin a specific release if the project depends on it.
   Allow replacements only when you want to consider alternatives.
3. Read the selected versions and any missing requirements, conflicts or skipped choices.
   If the plan succeeds, save its version lock to record the selection.

The planner leaves your installation untouched. For supported game installations, use
[Launcher](../applications/launcher.md). A file can have several locations, including
a GitHub Release and a mirror. Check the publisher, terms and exact file details. Where a
checksum is available, compare a local copy with it. Matching files still carry the
publisher's terms.

## Keep a project record

The local tools can index folders you select, identify duplicate files and find projects
that refer to them. Keep a private project snapshot with the chosen versions, file details,
licences and credits. Compare a new snapshot with the previous one before importing an
update. Moving a file or refreshing the local index leaves the snapshot intact.

For your own [assets](assets.md), start a catalogue draft from selected local files or a
public Fab listing. Review names, file locations, credits and rights before sharing.
Preparing a local draft uploads nothing.
