# Can I replace a notebook app with one that runs on Linux?

[Current contract](../../../apps/web/src/features/catalogue/software-releases/README.md#finding-an-alternative)

**Use REZICS to shortlist and check specific releases. Keep a specialist directory for discovery by
platform or capability.** A researcher has Fieldnotes 2.4.0 and wants offline notes on Linux
under MIT. They cannot supply a second name. A project can change licence between versions, a store
can list several builds and a changelog can mention Linux because support just ended.

## Start from an application

The indexed public [Photoshop alternatives for Linux under open source licences](https://alternativeto.net/software/adobe-photoshop/?license=opensource&platform=linux)
preserve both filters in the address. The list leads to GIMP and Krita. Changing the task from editing
photographs to digital painting narrows the choice further. On [Krita’s Linux alternatives](https://alternativeto.net/software/krita/?platform=linux)
a reader questions whether GIMP suits painting. A recommendation in one direction need not hold
in reverse. These were public search snapshots. Browser verification prevented direct interaction
with AlternativeTo. I could not verify its sort algorithm, filter persistence across visits or how
release-specific a voter’s experience was.

I followed [Krita](https://apps.kde.org/krita/) to [Graphics](https://apps.kde.org/categories/graphics/)
in KDE Applications. Short descriptions separated an image viewer from a paint program and a vector
editor. Opening [KolourPaint](https://apps.kde.org/kolourpaint/) revealed drawing tools, a Linux
AppStream action, separate stores, dated releases and a separate nightly section. Krita’s 5.3.5
entry exposed architecture-specific downloads. I did not install either product. A store button
and a versioned build answer different questions.

The [KolourPaint v26.08.3 AppStream file](https://github.com/KDE/kolourpaint/blob/v26.08.3/org.kde.kolourpaint.appdata.xml)
identifies the desktop component, executable and release dates. Its metadata licence is MIT.
Its project licence combines BSD-2-Clause, LGPL-2.0+ and GFDL-1.2. The release element for
26.08.3 records a version and date. Reading the metadata licence as a software licence would
produce precisely the wrong shortlist for this reader. This is a reading of the published XML.
I could not examine the KDE catalogue renderer on Invent.

## Follow the decision in REZICS

[Search scope](../../scope.md) matters. A reader needs General Search for this directory and
Advanced Search for the platform condition. Both remain closed by default. For an ungranted guest
the known-pair reader cannot replace an alternatives directory.

| Reader action | What transfers | Where the comparison stops |
| --- | --- | --- |
| Start with a release | [Find alternatives](../../../apps/web/src/features/catalogue/software-alternatives/entry.tsx) keeps its title and version visible. Search for a task before knowing any competitor. | No community nominations, popularity ordering or implied similarity. Other releases of the same application can surface. |
| Narrow by distribution | [Release search](../../../apps/web/src/features/catalogue/software-alternatives/search.ts) can require a disclosed platform from the starting release across result pages. Remove it to see candidates elsewhere. | The [platform relation](../../../packages/definitions/docs/software.md#platforms-and-distribution) describes a listing. Neither market nor store proves compatibility. |
| Check an operating system and feature | [Review](../../../apps/web/src/features/catalogue/software-alternatives/review.tsx) keeps literal text in context beside the pair. Follow the release, files or notes for more. | The search index can lag. Terms in localized descriptions or filenames cannot establish behaviour. Missing words leave a question open. |
| Decide on rights | [Compare](../../../apps/web/src/features/catalogue/README.md#choosing-editions-and-software) rereads both exact releases. Match the declared spelling, show sources and inspect the statement. | A broader licence family, an equivalent expression, permission to redistribute a specific binary and project-level declarations require separate evidence. |
| Try another candidate | Return from the source to the pair, then to the selected result. Edit the search or follow the cursor. | A public comparison link carries the pair and named requirements. It cannot recreate the private search session. |

**Counterexample.** In the fictional Web fixture, searching for offline notes reaches Sky Ledger.
Its MIT declaration passes an exact check. Its Linux mention says export support ended. A filter
counting both words as positive would send the researcher to the wrong build. On the next page
Birch mentions Linux export, but that still leaves offline operation on the required distribution
unproven. Tern supplies no version or licence to verify. If acceptance requires a runnable build,
stop here and check upstream release documentation or test the exact package. I would recommend
replacing the specialist filter only after a query can distinguish supported, withdrawn and unknown
features on a specific OS and build, with dated evidence across page boundaries.
