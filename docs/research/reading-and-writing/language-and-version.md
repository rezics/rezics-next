# Returning to a language and a version

[Current contract](../../products/applications/reader.md)

A link to a passage may need to survive an update or language switch. These examples separate following the current version from reopening a particular text. [Reading a book](../../products/applications/reader.md)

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
