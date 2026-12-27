# Can a curator prepare Friday’s links without changing Monday’s profile?

[Current contract](../../../apps/web/src/settings/profile.md#keep-a-private-alternative)

**Use a file for occasional alternatives on a personal profile.** A curator can keep the
current five recommendations visible, try a new opening pair on the phone and finish later
with the same account. The file belongs to its holder. The visitor has no way to request it
from the profile. Someone who can read the file can read both lists.

## Three different meanings of preview

**What is on the site today?** In the [public GitHub profile](https://github.com/torvalds)
I visited, linux and GuitarPedal appeared among the pins before the contribution graph.
GitHub’s [pin instructions](https://docs.github.com/en/account-and-profile/how-tos/profile-customization/pinning-items-to-your-profile)
describe a filtered choice of repositories and gists, up to six together, with ordering and a
save action. In REZICS the curator can also choose someone else’s discussion or a website.
Keep the selected URL beside its label through a move. At five, require the curator to
identify which exact pair to replace. Use the signed-out overview to verify the saved result.

**How would a change look?** [Carrd’s mobile view](https://carrd.co/docs/building/using-mobile-view)
keeps the builder editable. A change there can also affect desktop. Its
[site clone](https://carrd.co/docs/sites/cloning) creates a separate site and consumes a slot.
Here a duplicate profile would imply a second identity. Keep one editor and show the order
inside its preview. A public list or thread has a current title. A website has a host, with no
claim of availability. A hidden or unresolved native destination drops out of that preview.
The publication review still shows every URL the account would disclose.

**What can I bring back?** [Linktree’s Hide](https://linktr.ee/help/articles/5434145-how-to-hide-or-make-a-link-inactive)
keeps a link in the editor with an indicator and a way to show it again. In the
[LittleLink source](https://github.com/sethcottle/littlelink/blob/3c9162c9f8324d5e002259ed8b4b3cc377b08486/index.html)
([v3.11.0](https://github.com/sethcottle/littlelink/blob/3c9162c9f8324d5e002259ed8b4b3cc377b08486/VERSION.md),
[MIT](https://github.com/sethcottle/littlelink/blob/3c9162c9f8324d5e002259ed8b4b3cc377b08486/LICENSE.md))
I read a navigation block of anchors with destinations in markup. Hiding such an anchor
visually would still deliver the address. The same problem applies to a hidden flag on
already public Account links. Download the alternative before removing it from the editor.
Only a confirmed profile change withdraws an existing public pair.

These are observations of a public page, help articles and source. I did not sign into the
other products or test their editors. The file and reconciliation choices are REZICS decisions.

## Return to a full list

In the [Web example](../../../apps/web/src/stories/account/profile/showcase.stories.tsx),
start from Website. Add a reading list and a discussion. Keep a possible announcement in the
file only. Close the editor. On return, suppose the curator has already added a journal,
archive, projects and contact link. Taking the whole file would lose four live choices and
announce the extra link. Choose just the reading list for Archive and the discussion for
Projects. Move the reading list first. Compare the saved and proposed URLs before confirming.
The journal and contact remain. Reopen the signed-out profile to check the two destinations.

The first interruption previously lost all unsaved links. The file now carries two arrays
of up to five pairs in 128 KiB. Comparison needs no history, title inventory or extra account
read. Opening the file alone sends no links. Applying it can check native IDs, and the
existing Web preflight can reject a changed list before dispatch. A write racing that last
read can still win. There is no atomic conditional update.

**Reverse the recommendation** for a weekly campaign maintained by two editors who must
recover hidden items on any device after losing the original file. A file cannot deliver
that guarantee. Prefer a service with private, shared staging and recovery. Automatic expiry,
revocation of previously copied URLs and scheduled publication are separate requirements.
