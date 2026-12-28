# Would I still take this file after switching computers?

[Current contract](../../../apps/web/src/features/catalogue/software-releases/README.md#choosing-one-file)

**For Node.js, choose the actual build on the publisher’s download page. For a shortlist across
projects, keep the earlier file in REZICS while you check what changed.** The two decisions
diverge when someone edits the target CPU. A publisher can map a fixed list of platforms to its
own binaries. A team researching offline notes might enter “x64 or universal” and have to read
several release descriptions before choosing again.

## One label, two downloads

I opened the [Node.js download chooser](https://nodejs.org/en/download) on Linux and inspected
the target of **Standalone Binary (.xz)** under the prebuilt options for v26.15.1 LTS.
Changing the platform from x64 to ARM64 kept that button label. The last part of its address
changed from `node-v26.15.1-linux-x64.tar.xz` to `node-v26.15.1-linux-arm64.tar.xz`. The menu
also distinguished x64 musl and disabled x86 and ARMv7 in this view. I inspected the links
without downloading or executing a file.

In the website’s [MIT-licensed source](https://github.com/nodejs/nodejs.org/blob/0662c900dd87de43bc61035d1596407b5a967cb0/LICENSE),
[PlatformDropdown](https://github.com/nodejs/nodejs.org/blob/0662c900dd87de43bc61035d1596407b5a967cb0/apps/site/components/Downloads/Release/PlatformDropdown.tsx)
tracks manual selection separately from detection and checks options against the release and OS.
[PrebuiltDownloadButtons](https://github.com/nodejs/nodejs.org/blob/0662c900dd87de43bc61035d1596407b5a967cb0/apps/site/components/Downloads/Release/PrebuiltDownloadButtons.tsx)
derives each destination from the version, OS, platform and download kind. The pinned revision
explains the design. I did not verify which commit served the live page.

Even a correct CPU can leave the wrong choice. If the destination needs musl, asking only for
x64 loses a distinction the publisher makes. Detecting the reviewer’s computer would add another
mistake when the package is for a colleague. We can withdraw an old decision immediately, while
only the reader can choose the replacement.

## A second look at the same ZIP

In the local Web catalogue example, start at a Global software release and open **Find alternatives**.
Search for offline notes on Linux with an MIT licence. Retry page two, keep Birch Desktop and
open the shortlist. Set CPU architecture to arm64. On the second page of Birch 3.8.0 files,
choose the ZIP ending in ID 741. Change the CPU to x64 and return in the same tab.

| File in the example | Disclosed text | What to do next |
| --- | --- | --- |
| Birch-3.8.0.zip · …741 | Linux arm64, glibc 2.36+ | Keep the old position to compare. Check the current target and sources before confirming again. |
| Birch-3.8.0.zip · …740 | Linux x64, glibc 2.34+ | Preview it through **Change file**. Check the runtime requirement before replacing the first choice. |

With a machine limited to glibc 2.31, I would leave both undecided. A literal x64 mention
does nothing to resolve the version gap. A cited MIT declaration answers a separate question.
The [earlier Android example](releasechoice.md) shows why a store name cannot settle it either.

The shortlist keeps a single position and the current requirements in this tab. Editing them
withdraws the check mark. Reopening rereads the release and file, so an updated record also
needs a fresh decision. A missing association requires choosing again even if the filename
survives. This costs another review for an unrelated revision or a requirement edited back
to its original value. It avoids storing a second copy of the old search or presenting
the last file as a fresh recommendation. Release history can still compare two readings
without making a personal choice.
