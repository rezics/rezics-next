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
If the runtime is incompatible, the previous record stays available. After a successful
comparison, check these details before saving the proposed selection.

- Under **Dependencies**, compare the previous and proposed requirements together.
  For example, Beacon runtime 1.4.3 meets `>=1.4` but falls short of `>=2`. Check which
  package asks for it and whether it is required or optional. Expand
  **Unchanged dependencies** to check requirements that carry over.
- Under **Files and licences**, two files called `lens.png` can both be 262,144 bytes
  yet have different SHA-256 checksums. Check whether the same size and checksum
  appear anywhere in both snapshots. A missing checksum leaves that comparison open.
  Even a match can come with new terms. Check the licence on the [asset version](assets.md#inspect-a-version)
  as well as the file.

Keep both snapshots to preserve the earlier evidence.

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
3. **Preview text draft** shows the same private copy as **Download text draft**. The
   instructions and reminders in brackets use your interface language. Source names,
   licence details and checked credit lines keep their original wording. Resolve the
   reminders and check external software separately. Verify your sources, permissions
   and wording before publishing credits.

## Prepare a catalogue draft

In Web, sign in and choose **Create subject** → **Assets and packages** → **Asset version**.
Name the revision, enter its data language and check for an existing match. Use a separate
version entry for each [asset](assets.md) you want people to find independently.

1. Under **Initial cited facts**, choose **Use file details** and select one GLB or PNG
   up to 64 MiB. The browser reads that file locally. It never opens linked files or URLs.
   You can also add each field by hand using ordinary digits for counts and dimensions.
2. Check the byte size and measurements. For a local GLB, the reader counts triangles
   once per mesh definition. A 3,000-triangle mesh placed 20 times contributes 3,000
   here. Check warnings about extensions or missing resources in your editor.
   For a PNG, verify the header dimensions and choose the image's actual role.
   For a 128 × 64 px **Sprite**, enter 4 columns and 2 rows only if you know the layout.
   The 32 × 32 px estimate assumes no gaps or margins. Leave both counts blank if unsure.
3. Enter the version and choose one **File format** value. For example, a GLB can be
   recorded as `model/gltf-binary` or `GLB`. Search matches that exact spelling.
   **Add to draft** copies the selected facts. It leaves existing fields intact. Cancel
   to discard the suggestions. The file, its name, local paths and digest stay private.
4. Choose **Version of asset** under **Add**, then **Add Version of asset** to link the parent.
   Add creator, licence and source evidence separately. **Review subject** shows the
   proposed record. Only **Create subject** submits it. Once the version is searchable,
   try the [model or sprite filters](assets.md#find-a-model-or-sprite-sheet).

For a model with separate buffers and textures or a package of files, use the
[local intake command](../../../packages/distribution/INTAKE.md) to prepare a private report.
The [Blender add-on](../../../examples/assets/blender/README.md) helps prepare the command.
Review names, file locations, credits and rights before sharing any draft, including one
prepared from a public Fab listing.
