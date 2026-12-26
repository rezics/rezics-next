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

1. In **Dependency plan**, choose **Resolve dependencies** to find the available releases
   and the software to check. Confirm which works and versions you already have.
2. Choose optional components. Pin a specific release if the project depends on it.
   Allow replacements only when you want to consider alternatives.
3. Resolve again. Check the selected releases, missing requirements, conflicts and
   skipped choices. **Save version lock** keeps the exact package and release IDs.

The planner leaves your installation untouched. For supported game installations, use
[Launcher](../applications/launcher.md). A file can have several locations, including
a GitHub Release and a mirror. Check the publisher, terms and exact file details. Where a
checksum is available, compare a local copy with it. Matching files still carry the
publisher's terms.

## Keep a project record

After a successful plan, check **Files and licences** when available. **Save project snapshot** downloads
a private JSON record of the selection, requirements, contents and available file and
licence evidence. Check any gaps. A record can lack a checksum or licence. A snapshot
keeps the required runtime range. It cannot confirm what is installed.

On the same package or another release of it, choose **Open previous project** in the
same catalogue context. Select the unedited snapshot for one root package, including
its dependency plan (up to 8 MiB of JSON and 4 MiB of project data). The previous project
stays on your device. Confirm the installed software again and resolve the new selection.
If the runtime is incompatible, the previous record stays available. A successful comparison
shows what changed. Two files called `lens.png` can have the same size and different checksums.
Keep both downloads to preserve the earlier evidence.

Use the [local project tools](../../../packages/distribution/PROJECT.md) for projects
with purchases or local files. The [local index](../../../packages/distribution/LOCAL.md)
can find duplicates in selected folders and show which projects use them.

## Review credits for one snapshot

In **Dependency plan**, choose **Review credits** for the resolved project. To revisit a
saved snapshot, open it and expand **Previous project**. When comparing, choose either
**Review previous credits** or **Review proposed credits**. Check the release and project
fingerprint. A change to one licence can require a fresh sheet even when all files match.

1. Read each item's terms. Enter the exact credit line from your source or choose
   **Open credit sheet** to reopen a matching JSON sheet (up to 1 MiB) on this device.
   Check the wording, then tick each line to include. Editing a line clears its tick.
2. **Save credit sheet** downloads the checked lines for that exact snapshot.
   Keep the sheet and its project JSON together. Save before closing or leaving the page.
   Unchecked text stays out of both downloads.
3. **Download text draft** gives you a private working copy. It includes English reminders
   to check missing terms and attribution. Check external software separately. Verify your
   sources, permissions and wording before publishing.

## Prepare a catalogue draft

For your own [assets](assets.md), start a catalogue draft from selected local files or a
public Fab listing. Review names, file locations, credits and rights before sharing.
Preparing a local draft uploads nothing.
