# Which other books carry this author’s name?

[Current contract](../../../apps/web/src/accounts/public-profile/README.md#follow-a-book-credit-to-a-profile)

**Let readers browse the catalogue from a verified Person’s profile.** A reader opens
the first author in a book byline. The account recommends one reading list. The reader
recognizes a volume from the author’s river series but wants the following volume too.
An ordered introduction cannot answer which books credit this author.

## What counts as a book by this person?

In BookWyrm [v0.10.1](https://github.com/bookwyrm-social/bookwyrm/releases/tag/v0.10.1)
the [author view](https://github.com/bookwyrm-social/bookwyrm/blob/1b2b2c87b15ea1ced117fd6623ce50cc15ec081e/bookwyrm/views/author.py)
finds works through their editions’ authors, removes blocked books for a signed-in reader,
takes distinct works and supports a text query and series filter before paging.
The [template](https://github.com/bookwyrm-social/bookwyrm/blob/1b2b2c87b15ea1ced117fd6623ce50cc15ec081e/bookwyrm/templates/author/author.html)
puts the biography before the books and chooses an edition for each work. This is a source
reading under the [Anti-Capitalist Software License 1.4](https://github.com/bookwyrm-social/bookwyrm/blob/1b2b2c87b15ea1ced117fd6623ce50cc15ec081e/LICENSE.md).

Adopt the visible change of scope from introduction to bibliography. REZICS has direct
book credits. Ask the catalogue for those, using the represented Person’s ID. An account
can represent a person without writing their books. A credit can be shared with a
coauthor. A name alone cannot identify the right Person. Keep the ordinary
[Person visit](../../../apps/web/src/features/pages/showcase-people/README.md#reading-priority)
for other catalogue entries and roles.

## What remains the account’s choice?

I saw Linux and GuitarPedal in the pinned area of a [public GitHub profile](https://github.com/torvalds)
above contribution history. The [pin editor](https://docs.github.com/en/account-and-profile/how-tos/profile-customization/pinning-items-to-your-profile)
allows six selected repositories and gists in a chosen order. [Ko-fi](https://help.ko-fi.com/hc/en-us/articles/20378289245469-Pinning-a-post)
uses one featured post across Feed and Posts. Pinning another replaces it in both places.
[Linktree](https://linktr.ee/help/articles/5434144-how-to-move-and-reorder-your-links)
lets a curator move destinations in the editor. These are published instructions.
I did not edit a live profile. Keep the [showcase](showcase.md) and notebook intact.
The catalogue link costs none of the five editorial slots.

## Can a reader pick up where they left off?

Mastodon v4.4.0’s [account status controller](https://github.com/mastodon/mastodon/blob/v4.4.0/app/controllers/api/v1/accounts/statuses_controller.rb)
keeps filter parameters in continuation links, scopes results to the reader and checks
account availability ([AGPL v3](https://github.com/mastodon/mastodon/blob/v4.4.0/LICENSE)).
Apply that principle to the current verified subject and opaque book cursor.
A page without visible rows may still have a successor. The
[routed local example](../../../apps/web/src/stories/account/profile/book-directory.stories.tsx)
uses a fictional catalogue. Open two neighbouring volumes beyond the mixed preview.
Back checks the original book and statement together. A missing credit leaves the
reader at the updated list, even when another volume shares its title.

**When the recommendation changes.** Suppose an anthology credits a translator only
on its French edition. A reader asks for every edition that translator worked on.
A direct book-author directory misses the very item that matters. Use the catalogue’s
role and edition evidence. A language-filtered edition bibliography would require its own
bounded query. This visit offers no such search, publication-date guarantee or completeness
claim for historical or merged credits.
