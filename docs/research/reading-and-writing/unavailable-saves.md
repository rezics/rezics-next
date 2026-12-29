# Choosing between unavailable saves

[Current contract](../../../services/kernel/src/content/private-favorites.md#returning-to-saved-content)

Two privately saved links can lose their sources on the same day. Which link will the reader
remove? The same question arises when unpinning a Collection or unfollowing one of two
communities with the same name.

## What the products distinguish

[Mastodon’s network guide](https://docs.joinmastodon.org/user/network/) treats a bookmark
as a private action on a post. Following acts on a profile, with notifications as a separate
choice. In Mastodon 4.4.0 the [bookmark controller](https://github.com/mastodon/mastodon/blob/v4.4.0/app/controllers/api/v1/bookmarks_controller.rb)
pages the current account’s bookmarks by ID and renders the joined statuses.
The [following controller](https://github.com/mastodon/mastodon/blob/v4.4.0/app/controllers/api/v1/accounts/following_accounts_controller.rb)
checks the account’s visibility before returning a page of accounts. The
[display name component](https://github.com/mastodon/mastodon/blob/v4.4.0/app/javascript/mastodon/components/display_name.tsx)
pairs a single account’s name with its address. These sources explain how to recognize a
disclosed person. They do not establish that a hidden record can be managed in Mastodon.

[Mozilla’s bookmarks API](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/bookmarks/remove)
takes the ID of one bookmark or empty folder. It rejects a missing item.
[Firefox 140 Places](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_140_0_RELEASE/toolkit/components/places/Bookmarks.sys.mjs)
stores the bookmark’s GUID separately from its optional title, URL and position.
Removal by GUID still checks the item and protects root folders. These sources describe the
operation. The appearance of the Firefox interface was outside this comparison.

## Decision for REZICS

Keep the current name and handle where disclosed. A missing source can leave an owner record
with a personal note. Dropping that row would hide the note and the reader’s removal action.
A row number changes when the reader sorts or moves a pin. Reusing a former title can disclose
a withdrawn identity or name a different destination.

Compare unavailable saves by their own save times. Break a tie within the displayed minute
with a reference to the save. For [pins](../../capabilities/library/pins.md#current-target-projection)
the owner already has the stored Collection IDs. For
[Following](../../../apps/web/src/library/following-reading/README.md#finding-and-saving-a-follow)
the supplied kind and owner reference can distinguish namesakes. Keep identifying details
through the choice, even when the phone menu covers the row. A reference identifies the
owner’s choice within the displayed set. It cannot recover the source or grant access.
