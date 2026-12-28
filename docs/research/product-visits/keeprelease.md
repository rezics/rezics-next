# Keeping two releases I already know

[Current contract](../../../apps/web/src/features/catalogue/software-releases/README.md#choosing-one-file)

**Keep each release where you read its version and licence. Open the shortlist when you want
to check the evidence.** A colleague might send a stable release and a preview in two messages.
Each address already identifies one release. Searching for the same title can turn up several
versions, and a reader with permission to open both addresses may have no public Search access.

## Three ways to start a comparison

On [Git v2.48.1](https://github.com/git/git/releases/tag/v2.48.1) I opened **Compare**.
That tag was selected. I picked v2.48.0. The [comparison](https://github.com/git/git/compare/v2.48.0...v2.48.1)
labelled v2.48.0 as the base and v2.48.1 as the comparison and offered 26 commits. Back
returned to the v2.48.1 heading and its Compare control. The [GitHub guide](https://docs.github.com/en/repositories/releasing-projects-on-github/comparing-releases)
describes starting from a release and choosing another tag with read access. Here the repository
provides a natural boundary for the second choice.

On the [RTINGS Sony headphone review](https://www.rtings.com/headphones/reviews/sony/wh-1000xm5-wireless)
I followed the general **Compare** link. In this visit it opened an
[Astro A50 pair](https://www.rtings.com/headphones/tools/compare/astro-a50-gen-4-vs-astro-a50-x/927/48565)
with a testing methodology and an update date per model. An account offer covered the page
after I tried adding a product. I stopped there. That comparison had useful context for
interpreting measurements, but reaching a comparison page alone did little for my Sony selection.

[Adobe Commerce’s storefront guide](https://experienceleague.adobe.com/en/docs/commerce-admin/stores-sales/shopper-tools/product-compare)
describes adding products separately, then opening a comparison and removing individual items.
I read the [Magento 2.4.7 add controller](https://github.com/magento/magento2/blob/2.4.7/app/code/Magento/Catalog/Controller/Product/Compare/Add.php#L75-L101)
([OSL 3.0](https://github.com/magento/magento2/blob/2.4.7/LICENSE.txt)).
It looks up the supplied product ID in the store, checks comparison eligibility and includes a
list address in its success message. This was a source and manual review. I made no store visit
or account change. Adding a product and reviewing the list are separate decisions. That fits our
case. We can make the same distinction in one tab without maintaining a server-side visitor or
customer list.

## Which comparison would settle the question?

If a maintainer asks which commits landed between those two Git tags, use GitHub. Even two
identical version labels and file names in a catalogue cannot answer that question. If a
reader needs to check a specific licence declaration, application membership and file description
on each of two releases, a commit range alone leaves the decision open. The releases might
even come from different projects. In that case use the shortlist and follow the cited sources.

## Two versions of Winter Notes

I used the fictional [Web software examples](../../../apps/web/src/stories/subjects/software/software-showcase.stories.tsx)
as a signed-out reader. The original **Find alternatives** form asked for a task. The
[finder](../../../apps/web/src/features/catalogue/software-alternatives/finder.tsx) excludes
the starting release from results. Even with both addresses in hand, starting a list required
finding one release from the other page.

1. In **Build Choices**, keep Fieldnotes Winter Notes 2.4.0, open **On shortlist** and enter
   “Winter map” and “Linux” under **Edit requirements**. Inspect the desktop ZIP ending in
   ID 78. A second ZIP has the same name. Choose the first and close the dialog.
2. In the same tab open **Keep Another Release**. Winter Notes 2.5.0-preview.1 has the same
   title. Keep it and open the two-item list. The earlier release is temporarily unavailable.
   The preview still has its own version, MIT declaration and file options.
3. Retry the earlier release. Its title now ends in “Stable”. Its ID and version have stayed
   the same. **Review file choice** shows that the record changed. Check the new evidence
   before confirming that exact file. A Linux mention cannot settle whether the winter map
   works. Back returns to the two releases, then to the preview.

Opening the file automatically from the preview initially hid that preview behind the failed
read. The [review](../../../apps/web/src/features/catalogue/software-alternatives/decision.tsx)
now resumes the file directly from its own release and opens the full list from another one.
The [overview action](../../../apps/web/src/features/catalogue/software-alternatives/entry.tsx)
keeps only the release ID. Each review needs fresh public evidence. An unconfirmed ID can be
retried or removed without borrowing a title from the earlier visit.

In **Extended History** three Horizon releases share a title. Version and short ID distinguish
them after selection. Revisiting one leaves the count alone. A fourth entry fills the tab’s
list. On the fifth overview, remove one deliberately before adding its replacement. The limit
keeps the review to at most four overview reads per opening, regardless of history length.
No shared comparison address, account list or editorial change results from keeping an item.
