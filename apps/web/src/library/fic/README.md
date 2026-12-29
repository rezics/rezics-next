# REZICS Fic in Lists

A reader can keep a friend's recommendation before the title is safe to see, read on the author's
site and return to the same exchange. Start with the [reader guide](../../../../../docs/products/personal/fic.md).
For a visit, use [FicPage](index.tsx) at `/{locale}/collections?view=fic`.
The [invitation study](../../../../../docs/research/product-visits/fic.md) covers retrieval and consent.

## Enter and return

[Address parsing](address.ts) accepts at most one selector alongside `view=fic`.
`subject` and `character` seed an exact catalogue match, `realm` opens a group's requests and
`post` addresses a single recommendation, request or reply. `task=ask` opens an empty composer
and `task=transfer` opens file review. These routes skip the public Collection directory.
The task is excluded from indexing. A direct Post address still requires current membership.

[Visit state](panels.ts) retains up to 24 positions under opaque handles in one viewer and locale.
Keep the public Post selector current as the conversation changes. Clear it while editing a personal
record. A return can restore a selected version, scrolling and focus in that visit. A new tab or a
lost handle can reconstruct only the public selector. Never put a private ID, a filter, an address,
a held title or a reveal in a link. A hidden view pauses its scans and a protected view must acquire
current access again.

## Read privately

[Library](../../../../../docs/capabilities/library/fic.md) owns account records, scopes, retention and recovery.
[Web commands](commands.ts) verify the current session and viewer. [This browser](device.ts)
stores guest entries in IndexedDB. Signing in switches storage. It leaves those entries on the
device. Treat a shared profile and any file on disk as readable by everyone using them.

- Create one record per chosen version. Save an independent label before the reveal.
  Use a Post ID to keep the relationship. Multiple groups can recommend the same version.
  Recheck each Post in its own place. Never fill a record from protected wording automatically.
- [Compare progress](model.ts) in the original independently of a reading of the fic.
  Match the version, optional catalogue identity and unit. Routes require exact agreement.
  A threshold can prefill [the progress editor](quick-progress.tsx) after an explicit choice.
  Only a confirmed save changes the record. A reread keeps earlier sessions.
- [Today](today.ts) keeps up to two current reads and three versions per other section, ordered by
  last change. At most three saved Post cards add current context. Continue the scan for a long shelf.
  [Saved recommendations](saved-links.ts) checks up to 12 current cards, six results and 25 Library
  pages per step. Resume at a page or the exact still-linked version, revision and Post.
- [Find fic and My year](discovery/README.md) own matching, unresolved results, per-pass work and
  reviewed copying. A year can include counts from a covered reading while its title stays hidden.
  A search or a recap grants no permission to publish.

For an assistant, ask which entries and constraints the reader wants considered. Follow Library
cursors for that owner and preserve unknowns. Give the reader the matched conditions and the
specific missing information. For a recommendation use [Content](../../../../../services/kernel/src/content/fic-post.md)
and its separate card, details and later remark reads. Each reveal requires a choice for that
revision. For any publication, review the place, audience, text and mentions separately.
[Group interactions](community/README.md) also cover private list placement, correction and reports.

A [thank-you draft](record.tsx) is local to a revealed version with a source. Its only seed
is a localized greeting. Keep private notes, ratings, group replies and identities outside
the editable text. Copy requires an explicit action in the current shelf. Posting stays
on the original site.

## Move a selection

[File review](transfer.tsx) recognizes two [closed formats](portable.ts). Reject unsupported keys
and invalid entries before offering a save. `rezics-fic-link-v1` carries one canonical address from
[Connect](../../../../../docs/products/applications/connect.md#take-a-story-link-to-fic).
The mounted file input accepts the same file from the optional direct transfer. Both
routes pass through the same parser and source-only editor seed. Neither saves a record.
`rezics-fic-v1` carries up to 200 personal versions without group references. Prepare successive
files for a larger shelf. Only selected rows create records. A matching title never replaces one.
Retain the exact write and key on an uncertain response. A fresh review starts a fresh import.
Use the [full owner export](../../../../../docs/capabilities/library/export.md#private-fic-records) for recovery
including Post references. It has a different format and is never accepted as an import here.

### Compare a file with the current shelf

On request, [compare](portable.ts) each remaining uncovered row with the current owner's
portable fields. Skip covered entries on both sides. Keep array order and every field, including
unknown versus empty warnings, notes and all readings. Ignore object key order, Library metadata
and Post IDs. Match each shelf ID once to the first unpaired equal row in file order. Exclude
confirmed rows and their receipts from the next pass. A match cannot establish identity or
replace an entry. Changing one rating can remove a match. Leave selections alone until the
reader asks to clear matches across the file. An interrupted check offers retry or cancellation.
Keep the original selection on cancellation. Starting a save discards the comparison.

Use [the shelf scan](discovery/README.md#work-and-continuation) through the last page. Show no
partial matches. Keep one key per distinct portable draft in the file, up to 200 × 32 KiB,
at most 200 positions, matches and receipts each, and one shelf page. Per shelf entry, order
the fixed fields once and check at most 200 file positions under its key. Never store a
comparison or send file contents to search. A later edit can change the result.
An assistant should return file positions to review, leaving the save decision to the reader.

## External source review

Readers can independently type or transfer a [direct work address](../../../../../packages/operations/src/fic-source.ts)
for a private record. Show the full HTTPS destination before navigation and suppress the referrer.
An address check cannot establish publication rights or predict a redirect. Readers must check the
path for private information. Do not fetch the work, extract its text or observe offsite progress.

In [Edit record](editor.tsx), replacing or clearing a saved link keeps every reading and its
notes on that record. When readings exist, show the saved address beside the proposed change.
**Restore saved link** resets only that field before saving. Keep the comparison out of covered,
stale or locked views. After saving, the editor cannot recover the previous link. Give a
different edition its own record.

For a **group destination**, leave `REZICS_FIC_NOTICES` unset on Web and Kernel until both the
source and the particular edition have been reviewed. Keep private evidence with the operator.
Require a public, author-controlled opt-in that identifies the exact work and the permitted use.
Verify the author, host rules, destination and withdrawal path before enabling it.
Supply the same JSON string to the Web binding and the Kernel environment. These example IDs and
address are fictitious.

```json
{
  "hosts": ["stories.example"],
  "notices": [
    {
      "source": "https://stories.example/works/19",
      "authorId": "0193f000-0000-7000-8000-000000000011",
      "threadId": "0193f000-0000-7000-8000-000000000012",
      "postId": "0193f000-0000-7000-8000-000000000013",
      "revisionId": "0193f000-0000-7000-8000-000000000014"
    }
  ]
}
```

The complete input is limited to 32,768 characters, 32 distinct exact lowercase hosts and 64
distinct canonical work addresses. An invalid binding closes group sharing for all sources.
The host alone grants nothing. [Web](notice-lookup.ts) checks the exact notice.
[Kernel](../../../../../services/kernel/src/content/fic-notice.ts) checks that an anonymous reader
can still see the matching published discussion opening by that author at that exact revision.
A delegate cannot opt in. An edit, withdrawal or access loss invalidates the reviewed head.

An author can withdraw the notice through ordinary Post controls. A reader can inspect or report
the public notice without entering any group. For a credible dispute, deletion or locked source,
remove the notice on both services while reviewing the case. Remove a host to suspend all of its
links. Check that new submissions and fresh disclosure of affected links fail, that authors can
withdraw existing Posts and that unrelated notices still work. Existing downloads and independent
personal records remain with their owners. Reopen only after renewed review.
