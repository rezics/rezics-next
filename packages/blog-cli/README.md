# REZICS Blog CLI

Write CommonMark in a local directory, preview the site on loopback and choose which revision goes live. A connected
project uses the same [Page and Blog contract](../blog/README.md) and [client](../client/README.md) as Web.
An independent project can build a static site without an account.

From the installed workspace, run `bun run --cwd packages/blog-cli bundle`. Put the resulting
`packages/blog-cli/dist/rezics-blog.js` on your path as `rezics-blog` and keep Bun installed. The bundle includes
the interactive reader. To run from source, use `bun --no-env-file /absolute/path/to/packages/blog-cli/src/index.ts` in place of
`rezics-blog`. Run commands from the project directory. Use `rezics-blog help` for the full list.

## Start writing

```sh
mkdir essays
cd essays
rezics-blog init 'Field notes' --site https://notes.example.test
rezics-blog new coastal-road 'The coastal road'
rezics-blog new about 'About this journal' --page
rezics-blog dev
```

Edit the generated files in `content/`. Reload the preview at `http://127.0.0.1:4100` after saving. It includes drafts
and future entries. Use `--port` to choose another port. In a connected project, `dev --connected` reads the
published Blog anonymously. Source filenames are the permanent slug, with lowercase letters, digits and hyphens.
Choose the language and kind before the first push. A Page has one namespace across languages and kinds.

```md
---
title: The coastal road
kind: article
language: en
draft: true
date: '2026-10-03T09:00:00.000Z'
summary: Finding the old route between two ports.
categoryPaths:
  - [Travel, Coast, Footpaths]
  - [Fieldwork]
tags: [Maps, Walking]
series: [Along the coast]
fields:
  Season: [Autumn]
comments: true
---

A folded **survey map** led us past the harbour.
```

Use ISO UTC timestamps including milliseconds. The example sets the original publication date. This date
controls the archive month and feed order and must fall on or before the release. Corrections keep the
article’s place in the archive unless you supply a new original date. Pulled entries
with no original date carry `originalDate: null` to preserve that choice. Optional fields include `byline`,
`coverUrl`, `subjectIds` and `licence` (default `LicenseRef-All-Rights-Reserved`). Use public HTTPS URLs for media. A cover or Markdown image can also reference
`/media/{uuid}/blog` from the REZICS editor. Each revision may use up to 32 distinct native images, including
its cover. The independent preview and site resolve native paths against `webUrl`. They never copy image bytes or
send the writer's credentials. A private image can remain unavailable to a public reader until publication.
The [document importer](../document/README.md) preserves editable tasks, footnotes and spoilers. Inline HTML stays
literal. Each UTF-8 file is limited to 8 MiB and the canonical document to 2 MiB.

## Publish through a Page

In your own terminal, sign in with the permissions you need. For the full workflow run
`rezics-blog login "Writing desk" --scope read,draft,publish,manage`. Open the displayed address privately.
Check the account, host, permissions and duration before entering the code. A single-use approval covers only
one request. Synchronizing and publishing require multiple requests.

- `login NAME` defaults to read access. Add `--scope draft` to upload edits, `--scope draft,publish` to release
  them or `--scope draft,manage` to create and configure Pages. All include read access. The Page role still applies.
- `whoami` shows the locally approved account, API and permissions. `logout` revokes the connection. Sign out before
  changing accounts, origins or permissions. Each project pins its approved API, account and Page. Use a new
  directory when connecting a different account.
- The private connection lives under `~/.rezics-blog/` in an owner-only POSIX directory. Login defaults to
  production. For a local stack, supply matching loopback origins via `login NAME --api ORIGIN --issuer ORIGIN`
  and use `init --web ORIGIN` for Web.
- For manual mode, sign out first. Supply the matching account UUID and access JWT via `REZICS_ACCOUNT_ID` and
  `REZICS_ACCESS_TOKEN` in the trusted host environment. Only this mode accepts `REZICS_ORIGIN` to override
  `https://api.rezics.com`. Never mix Agent credentials with a Blog session.

Keep credentials outside the project. Exclude `.rezics/`, `.env*`, private sources and deployment output from public repositories.

1. Review `blog.json`. Run `rezics-blog create` to create a Page with Blog, private by default.
   Alternatively use `rezics-blog connect PAGE_ID` for an existing Page. Run `pull` in a new checkout.
2. Use `rezics-blog fields` to inspect classification. `fields --add` creates missing field and option names
   from **all** local sources, including drafts. Only add labels which may appear publicly. Existing rules,
   option privileges and parent links stay in place. The shortcuts map to Categories, Tags and Series.
   Each `categoryPaths` row names a complete branch from root to leaf. Only the last option is selected.
   To pick options directly by label use `categories: [Coast, Fieldwork]`. A direct selection reuses the existing
   option even under a parent. Use `fields` in front matter for custom field names. Manage hierarchy, limits and required fields in Web.
3. Run `rezics-blog push coastal-road` to save a draft. Omit the slug to upload all local changes.
   Use `rezics-blog status` to compare local files with the complete managed inventory.
4. Review the saved revision. Run `rezics-blog publish coastal-road` for a public release or include
   `--unlisted` for direct links only. `--at 2030-04-12T10:00:00.000Z` schedules a future release.
   Use `--replace-schedule` to intentionally replace an existing schedule. Corrections require another push
   and publish. `cancel-schedule SLUG` keeps any current release. `withdraw SLUG` removes both releases.
5. A private Page still limits readers. Edit `settings.visibility` and `settings.blogEnabled` in `blog.json`.
   Run `rezics-blog settings`, compare the full proposal against current Page settings, then run
   `rezics-blog settings --apply VERSION` with the displayed version ID. The same review is available for
   visual settings through `appearance` and `appearance --apply VERSION`.

`draft` controls local static export. Upload and publication are separate explicit commands on a linked Page.
The CLI pins publication to the synced head revision and refuses outstanding local edits or a stale remote version.
No synchronization command deletes an entry.

### Recover changes

`pull [SLUG]` backs up replaced sources in `.rezics/`. If both copies changed or an unrelated file uses the
same slug, read the differences first. `pull SLUG --backup` saves the local file before taking the remote copy.
Merge selected changes from the printed backup path, preview again and push. A release-only change advances the
stored version without losing an unsent edit. A renamed, moved or replaced option on a selected branch requires
a pull and review even if the leaf label looks unchanged. Unrelated labels can still be added.

An unchanged body retains its original Markdown when possible. A rich draft that cannot round-trip through
CommonMark uses `format: document` with the canonical REZICS document as the body. Use Web to edit rich blocks.
Pulled files start as local drafts.

A write with an uncertain outcome leaves `.rezics/pending.json`, containing the private request and its key.
Inspect the account, target and command locally. Check `status` and the Web desk. If retry is appropriate,
`retry KEY` sends the saved request with its original idempotency key. Once reconciled,
`acknowledge KEY` archives the request without submitting it. Pull any applied changes before continuing.
For an applied Page creation, connect its existing ID. Keep the private synchronization history with its project.

## Import and export Hexo sources

`rezics-blog import-hexo ../journal/source` reads YAML-fronted Markdown under `_posts` and `_drafts`, site
`index.md` files and entries with `layout: page`. All imports start as drafts. Dates without a zone are UTC.
A missing date uses the source file's modification time. Hexo's flat `categories: [Travel, Coast]` means one
branch. Nested lists mean multiple paths. Import and export preserve those branches in `categoryPaths`.
Page option labels are unique within one field. If two branches use the same label under different parents,
choose distinct labels before importing. The CLI checks all paths before writing imports and refuses to reparent
an existing option. Tags and series stay independent. Check normalized slugs, links and media before publishing. Move local images to public HTTPS URLs. Replace Hexo-specific tags manually.
The importer leaves the original files, plugins and theme configuration in place.

`rezics-blog export-hexo ../out` writes a Hexo source directory. It refuses a lossy rich document conversion
or a collision with a different file. Keep the original Hexo tree for custom metadata and assets.

## Themes and hosting

The visual settings in `blog.json` use the shared [theme SDK](../blog-theme/README.md). For executable themes,
run `rezics-blog theme`, edit `theme.js` and pass `--theme ./theme.js` to dev, build or deploy. Restart preview
after editing the module. Only load trusted modules. They run locally with your process permissions.
The Page receives presentation settings only.

- `rezics-blog build` produces `dist/` from the public connected Blog. Public comment links go to REZICS Web.
- `rezics-blog build --local` uses local files. Set the Blog's local visibility to public and mark each
  intended file `draft: false`. Future dates stay out until you rebuild. Local-only sites omit social actions.
- `rezics-blog deploy -- PROGRAM ARG...` makes a fresh public build, then runs the supplied executable directly
  with `REZICS_BLOG_OUTPUT` set to the absolute output path. Use `--local` before the separator for local sources.
  Set `siteUrl` to the final HTTPS address, including any deployment path. Deploy only the contents of `dist/`.

A static host serves a snapshot. Rebuild and replace the entire published output for corrections, scheduled
changes, withdrawal or access changes. For live reads use the [connected runtime](../../apps/blog/README.md).
