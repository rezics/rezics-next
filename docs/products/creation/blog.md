---
title: "REZICS Blog"
description: "Write on Web or in Markdown, publish a specific revision and bring your own design and domain."
---

Choose **Start a blog** to publish as a person or small team. REZICS creates a [Page](../community/pages.md)
for the publisher. If you already manage a Page, enable its Blog in settings. The publishing team,
articles, [category tree](../community/pages.md#organize-articles) and readers stay together.

## Write the first article

1. Open **My Pages and blogs**, choose your Page and **Write article**. For a standing introduction or
   contact page choose **New site page** instead. Site pages have their own navigation and stay out of
   the chronological article feed.
2. Enter a title, language and short address. The address can use lowercase English letters, digits and
   single hyphens between words. Article and site page addresses share a namespace. Check the type,
   address and language before saving for the first time.
3. Write with the [shared editor](../applications/editor.md). Add a summary, cover, byline and licence.
   Link a Subject when the article discusses a catalogued work. The link preserves that work’s identity
   and respects its visibility. You can also write without a catalogue entry.
4. Save the draft. You can then upload images for this article and use one as its cover.
   Set categories and check the preview, including images, references and spoiler
   disclosure. The byline appears to readers. The team can see who saved each revision.
5. Select the saved revision, review the audience and confirm publication. An unlisted release opens
   by direct link and stays out of the archive and feeds. A public release still respects a private or
   unlisted Page. Open **Visit** as a reader to confirm the result.

New Pages start private. **Start a blog** enables signed-in comments by default. Check both settings
before sharing the first link.

## Correct or withdraw a release

Editing after publication creates another draft revision. Readers keep the selected release.
Preview an earlier revision in history and use it as the basis for a correction. If another editor
saved first, the editor shows the current version beside your draft. Compare the text and
changed details. **Preview current version** can load external images. Choose whether to keep
your edits for another save or discard them and use the saved version.

If a response goes missing, the current article can still be displayed. Matching text cannot
confirm a save. **Retry the same operation** uses the original request and key. After a known
receipt, recovery reads the article again without sending another change.

Set the original publication date when bringing over a past article. The archive and feeds use
that date. A correction keeps its place in the archive by default. The original date cannot be
later than the release. Archive months use UTC.

Schedule a revision for a future time to leave the current release in place until then.
Cancel the schedule to keep the current release. Withdrawing an article removes the live
version and cancels its schedule. Trash also withdraws it. Restoring a trashed article
returns it to the desk as a draft. Publish again to make it readable.

## Talk to readers

Enable comments in the Page settings and allow them on the revision you publish.
A reader can view the discussion without an account on a readable article.
Choosing **Sign in to REZICS to comment** opens account sign-in. Returning to the article
restores the comment section or the reply target. A reader confirms their own comment
after signing in. Authors can remove their own comments. Editors and managers can hide,
restore or remove a comment from the discussion. Removing a parent preserves replies.

A standalone site opens the same article on REZICS, ready to sign in or write a comment.
The independently hosted theme receives no account session. Reload the article after a permission or publication change.

## Make the site yours

In **Appearance**, start with Journal or Folio. Choose a typeface, column width, cover treatment
and listing. Move the introduction, articles and links into reading order. Check a real article
on a phone-sized screen before applying. [Export a design](../../../apps/web/src/blog/appearance/README.md)
as JSON to reuse it on another Page. Switching themes leaves the articles and addresses intact.

For a layout you write yourself, use the [theme SDK](../../../packages/blog-theme/README.md#author-a-layout)
with your own deployment. Keep custom React code and CSS on that host. Web loads validated settings
and shared components.

## Write locally or run your own site

Use the [Blog CLI](../../../packages/blog-cli/README.md) to start a Markdown project or import a Hexo
source directory. Review the imported drafts, category paths, dates and media. Connect to the Page,
preview, push a draft and select a release. Pull before editing on a second device.
[Agent tools](../../../apps/web/public/agents/skills/rezics-blog/SKILL.md) use the same publishing contract.

| Delivery | What happens after a correction or withdrawal |
| --- | --- |
| REZICS Web | The current Page and released revision control the next read. |
| [Connected site](../../../apps/blog/README.md) on your domain | Requests read the public Blog from REZICS. Keep sign-in and comments on REZICS. |
| [Static output](../../../apps/blog/README.md#connected-or-static) | Rebuild and replace the deployment. Invalidate any caches you control. Copies already downloaded can persist. |

Check RSS and Atom from the Blog footer. Each feed lists public articles. Site pages, drafts and
unlisted articles stay out of connected public exports. See [acceptance cases](../../areas/content/pages.md)
for how to review a release.
