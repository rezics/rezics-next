# Returning to an exact Hosted Book chapter across languages and releases

CI-RESEARCH-04 · 2026-12-03 · Open research for Reader and Content.
[Improvement queue](https://github.com/rezics/rezics-next/blob/d9760319e379be5640f2569e219ce64dc14bb38d/docs/development/continuous-improvement.md#active-and-ready-increments) ·
[REZICS source inspected](https://github.com/rezics/rezics-next/commit/fd84eedfdee4f57028b7feca38c0122dc72a5d17).

A reader can return to an exact published chapter in one language while the interface uses another. Current
Hosted Book contracts already cover that identity, fallback for a fresh destination and recovery when the exact
body is withheld. The ordinary chapter landing has a narrower presentation gap. A readable earlier release
can look like the current release when the chapter still has a place in the current outline.

## Current Hosted Book paths

- **Open a shared exact chapter address.** The localized path controls the interface. The URL pins the release,
  occurrence, Post, revision and digest, plus the body language when declared. The reader admits the selected
  release and exact target. A different language preference or a later published body leaves that selection
  intact. **Reading** inside the language control identifies the served language, and the article carries its
  language and direction. If disclosure fails, Retry keeps the exact address. A failure after publication
  admission can also offer Contents. [Reader language contract](../../apps/web/src/books/reader/contents.md#chapter-body-languages) ·
  [localized address](../../apps/web/src/books/reader/address.ts#L101) ·
  [visit admission](../../apps/web/src/books/reader/visit.ts#L36) ·
  [served language](../../apps/web/src/books/reader/language-controls.tsx#L45) ·
  [initial rejection](../../apps/web/src/books/reader/route.tsx#L454) ·
  [reader recovery](../../apps/web/src/books/reader/hosted-book-reader.tsx#L678).
- **Reopen a passage bookmark.** The device entry navigates to the original release and body coordinates. The
  block and quotation selector stay private and are applied only after the admitted page matches. The device
  list can say **Open retained version** before opening an earlier saved quotation. If the body or original
  anchor is unavailable, the bookmark cannot transfer to a similar passage. Account bookmarks use a separate
  list scoped to the admitted chapter and reveal its saved block in place.
  [Bookmark contract](../../apps/web/src/books/reader/progress.md#passage-bookmarks) ·
  [device reopen URL](../../apps/web/src/books/reader/route.tsx#L644) ·
  [device bookmark action](../../apps/web/src/books/reader/device-passage-bookmarks-panel.tsx#L173) ·
  [account bookmark action](../../apps/web/src/books/reader/account-passage-bookmarks.tsx#L149).
- **Use the saved-position control or Library Continue.** The saved address includes release, occurrence,
  Post, revision and digest, and the declared body language if present. The link uses the current interface
  locale. The private position stays out of the URL and can restore on the matching admitted body. A withheld
  entry has no Resume link. The Reader can offer Clear and a separately disclosed public Contents link where
  available. Library displays its withheld state. [Reader checkpoint](../../apps/web/src/books/reader/checkpoint.tsx#L285) ·
  [Reader recovery controls](../../apps/web/src/books/reader/checkpoint-controls.tsx#L99) ·
  [Library link admission](../../apps/web/src/library/hosted-checkpoint-source.ts#L119) ·
  [Library withheld output](../../apps/web/src/library/hosted-checkpoint-books.tsx#L174).

The kernel freezes published translations, defaults and target identities under the release and rechecks the
current disclosure of each exact target. For a **new** destination, it tries the requested language, then the
ordered preferred exact keys, then the declared default among readable alternatives. The UI reports the language
it receives. A failed choice in the open language control keeps the admitted page available and permits retry.
A concealed alternative contributes no private label, count or target. A retained release and a redacted or
revoked target are separate conditions. [Content contract](../../services/kernel/src/content/hosted-chapters.md#chapter-body-languages) ·
[Reader retry witness](../../apps/web/tests/book-language-selection-recovery.test.ts#L1) ·
[Content fallback and revocation witness](../../services/kernel/test/content/hosted-chapter-languages.test.ts#L48).

## Django documentation

BrowserOS opened the Japanese 5.2 translation topic. Its controls show Japanese and 5.2 separately. The language
link leads to English 5.2, and the version link leads to Japanese 4.2. The topic survives both changes. The
Japanese 4.2 page has a Japanese heading and an English warning paragraph. The Japanese 1.8 direct topic shows
a missing-page screen while English 1.8 remains readable. A reader can predict which coordinate a switch will
carry. Actual translation coverage and page availability require separate evidence.
[Japanese 5.2 topic](https://docs.djangoproject.com/ja/5.2/topics/i18n/translation/) ·
[English 5.2 topic](https://docs.djangoproject.com/en/5.2/topics/i18n/translation/) ·
[Japanese 4.2 topic](https://docs.djangoproject.com/ja/4.2/topics/i18n/translation/) ·
[Japanese 1.8 missing page](https://docs.djangoproject.com/ja/1.8/topics/i18n/translation/) ·
[English 1.8 topic](https://docs.djangoproject.com/en/1.8/topics/i18n/translation/).

At the pinned source the request activates the path locale for the UI and requires a documentation root and page
for the language and version. The template keeps the topic through both controls. Its language choices come from
releases available in that version; the version choices on a topic check whether the page exists. The builder
refreshes source and translation checkouts, so the version is a release series that can be rebuilt.
[Request and availability](https://github.com/django/djangoproject.com/blob/4a4d61c8c9b93806bb27e3bfc5f14e81f8303dde/docs/views.py#L38-L96) ·
[controls and lifecycle notice](https://github.com/django/djangoproject.com/blob/4a4d61c8c9b93806bb27e3bfc5f14e81f8303dde/docs/templates/docs/doc.html#L38-L101) ·
[topic checks](https://github.com/django/djangoproject.com/blob/4a4d61c8c9b93806bb27e3bfc5f14e81f8303dde/docs/templatetags/docs.py#L54-L69) ·
[source build](https://github.com/django/djangoproject.com/blob/4a4d61c8c9b93806bb27e3bfc5f14e81f8303dde/docs/management/commands/update_docs.py#L132-L174).

REZICS can use the visible separation of coordinates. Its native choices already improve on the release-level
language directory by listing admitted bodies for this occurrence and release. Copying the release selector
would require a new visible history and chapter-matching contract. Copying the version label as a claim about
exact bytes would lose the distinction REZICS already preserves.

## Wikisource on MediaWiki

BrowserOS opened the French first chapter of Alice, its revision history and the 25 October 2017 revision.
The old revision displays a date and a link to the current page above the text. Opening the same revision with
English interface text changes the notice and navigation labels to English. The 22 rendered French paragraph
strings have the same length and checksum in both views.
[French chapter](https://fr.wikisource.org/wiki/Alice_au_pays_des_merveilles/1) ·
[revision history](https://fr.wikisource.org/w/index.php?title=Alice_au_pays_des_merveilles%2F1&action=history) ·
[French UI at revision 7002287](https://fr.wikisource.org/w/index.php?title=Alice_au_pays_des_merveilles%2F1&oldid=7002287) ·
[English UI at revision 7002287](https://fr.wikisource.org/w/index.php?title=Alice_au_pays_des_merveilles%2F1&oldid=7002287&uselang=en).

The tested 2017 page still links to an English chapter with an ordinary current-page URL. From the explicitly
named English 1866 edition the Français link opens the French chapter. Its English link opens an English
chapter whose URL lacks the 1866 edition qualifier. A language link can preserve the reader's topic while
losing their exact revision or edition.
[English 1866 edition chapter](<https://en.wikisource.org/wiki/Alice%27s_Adventures_in_Wonderland_(1866)/Chapter_1>) ·
[English target from French](https://en.wikisource.org/wiki/Alice%27s_Adventures_in_Wonderland/Chapter_1).

In pinned MediaWiki REL1_45, the request selects `oldid` and resolves that page revision. A separate request
context chooses the display language using `uselang`. The old-page subtitle renders explicit version context
and a latest link. Language links in the skin resolve ordinary target titles. The source was inspected at the
fixed revision below, and the public observation identifies the behavior of the deployed site.
[Revision selection](https://github.com/wikimedia/mediawiki/blob/5cd5bbfda1a34bd4d5655cb9d54c63935faae76d/includes/page/Article.php#L284-L301) ·
[revision read](https://github.com/wikimedia/mediawiki/blob/5cd5bbfda1a34bd4d5655cb9d54c63935faae76d/includes/page/Article.php#L352-L397) ·
[old revision notice](https://github.com/wikimedia/mediawiki/blob/5cd5bbfda1a34bd4d5655cb9d54c63935faae76d/includes/page/Article.php#L1751-L1842) ·
[interface language](https://github.com/wikimedia/mediawiki/blob/5cd5bbfda1a34bd4d5655cb9d54c63935faae76d/includes/context/RequestContext.php#L439-L480) ·
[language link assembly](https://github.com/wikimedia/mediawiki/blob/5cd5bbfda1a34bd4d5655cb9d54c63935faae76d/includes/skins/Skin.php#L1200-L1255).

The transferable part is a version notice next to the title on arrival. A latest link like Wikisource's needs
independent proof that a corresponding chapter and current body are readable. The different English landing
is a concrete failure case for assuming that switching translation and returning recovers the same edition.

## One follow-up for Reader

The native adapter already exposes both the selected release in the page address and the current release revision
in a ready chapter. When the same occurrence can still be located, it uses current outline context while keeping
the original body and its selected-release neighbors. The ordinary heading renders the chapter and publication
titles. Its existing selected-revision status is for an unavailable **current location**, and the device
quotation's preflight label is visible in the bookmark list. A shared exact link or Continue can arrive at the
same earlier body without either cue. [Current occurrence lookup](../../apps/web/src/books/reader/native-mapper.ts#L288) ·
[ready chapter and both release fields](../../apps/web/src/books/reader/native-mapper.ts#L302) ·
[ordinary heading](../../apps/web/src/books/reader/hosted-book-reader.tsx#L490) ·
[location status](../../apps/web/src/books/reader/hosted-book-reader.tsx#L580).

Review the managed chapter landing for this case. If the distinction remains absent there, one small Web slice
can show a localized “Earlier published version” cue in a **ready online chapter** when both a readable selected
release and a distinct observed current release are known. The cue can use fields already on the admitted page.
It costs eight localizations and a check of phone wrapping, keyboard navigation and assistive announcement.
Keep **Reading** for the served language. Retain the exact address and the existing Contents and Retry behavior.
Treat a missing current pointer as unknown, keep the existing location warning when applicable and avoid drawing
conclusions from an offline cache. The slice requires no new endpoint, public release directory or cross-release
navigation. A mounted trace that already makes the release visible before interaction closes the candidate as
covered.

### Reuse the managed witness

Use a chapter whose occurrence and title survive releases A and B. In A publish distinguishable French text.
In B replace that French body and retain a readable default. Use one English interface to check the shared exact
A URL anonymously, the saved A device passage and Library Continue as the prepared account. Use the same title
and chapter location in both releases so the location warning cannot supply the answer. For each landing record
the selected and current release IDs, body revision and text sentinel, interface locale, article language, and
whether the earlier release is identifiable before using a tool. Check a current-B visit and a return where the
original location is unavailable as separate controls. On a new destination with no matching readable preference,
check the actual served fallback. Then revoke the A French target in the fixture and require its exact paths
to withhold the body and protected source labels, keep private anchor coordinates out of URLs, and avoid a
version cue that would suggest the body was served. An exact ready passage must still restore its original Range or block under
the ordinary route rules. A screen-reader and phone pass should identify the earlier release without moving
the normal heading or bookmark focus.

The managed source already asserts exact French body history and English UI, an exact French Library Continue,
and private later edits leaving earlier bodies frozen. Focused fixtures cover language retry, withheld checkpoints
and restoring a chosen quotation occurrence. Previous native qualification also covered returning to the original
target after a replacement. The published queue at the inspected tip records the full mounted Hosted Book
journey as open behind CI-WEB-03. This research reused those sources and that status. It did not start a new
managed run or independently accept the REZICS browser route. The remaining question is whether the ready
retained landing supplies a clear release cue in the ordinary reader.
[Managed language journey](../../apps/web/tests/native/hosted-book-journey.host.test.ts#L2134) ·
[French Continue witness](../../apps/web/tests/native/hosted-book-journey.host.test.ts#L2276) ·
[quotation witness](../../apps/web/tests/hosted-book-retained-quotation.test.ts#L105) ·
[withheld checkpoint witness](../../apps/web/tests/hosted-book-checkpoint.test.tsx#L666) ·
[managed status](https://github.com/rezics/rezics-next/blob/fd84eedfdee4f57028b7feca38c0122dc72a5d17/docs/development/continuous-improvement.md#L26-L36).
