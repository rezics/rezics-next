# Measuring Drive releases

One [Drive file](README.md#operations-and-recovery) can have several retained versions. An approved release
pins one version. A project can contain both published packages and private source material. Approval of
one version changes the measurements for that version only. Personal shares, pending proposals and citations
have no effect. Delivery still checks current grants and access on every request.

## Which bytes can a policy use?

The resource stores four byte counts over ready versions outside Trash. Each file contributes at most one
current head. Selecting an existing digest can change the head without adding a version.

| Version group | Bytes |
| --- | --- |
| Current and released | `released_head_bytes` |
| Current and private | `head_bytes - released_head_bytes` |
| Historical and released | `released_bytes - released_head_bytes` |
| Historical and private | `used_bytes - head_bytes - released_bytes + released_head_bytes` |

Every ready version belongs to one group. An upload reserves its full size until completion or cancellation.
Reselecting a digest frees the reservation immediately. Its scratch bytes remain physical until cleanup.
A withdrawn version remains in the original owner's private storage outside the project. Restoring it
leaves the current head alone and requires fresh approval to release it. Revocation and cleanup can
finish even if the owner is over quota.

## Measuring one change

The first approval for a version adds its size. Subsequent active links increment the version's link count.
The last revocation removes the size. Release links have no expiry. A share's expiry never changes the
classification. File withdrawal advances the file generation. Version withdrawal clears its count and
advances the version generation. Transfer advances the root generation and resets the aggregate release
totals before admitting the recipient. Old approvals stay ineffective if the original owner later returns.

A release transition locks its exact version, the containing project in shared mode when present and
the file. The file balance carries its file and project generations. A generation mismatch discards the
old released subtotal on the next file change. The resource also compares its own generation with each
binding before subtraction. This avoids a child walk or a later double subtraction. The ready head uses
one indexed version read. The additional work per transition stays bounded by a fixed number of keyed
reads and writes, with logarithmic index descent. Concurrent changes to one project's totals serialize
on its resource row. A transfer updates one aggregate, independent of its file, version and link counts.

The [native example](../../../test/content/drive-releases.test.ts) follows two approvals of a version,
a head change, withdrawal, digest reselection and a round-trip transfer. The recipient pays for private
history, so the first acceptance fails until its quota covers every retained version.
