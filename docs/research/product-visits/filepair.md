# Which file should replace the one I kept?

[Current contract](../../../apps/web/src/features/catalogue/software-releases/README.md#choosing-one-file)

**Compare two files inside a single release before replacing a shortlist choice.** If you
already know the interpreter and platform for a Python package, start with the package
index. If you need to weigh two catalogue records with identical names and separate
sources, keep both readings together in REZICS.

## Two wheels in one release

I opened [NumPy 2.2.4 on PyPI](https://pypi.org/project/numpy/2.2.4/#files). The wheel table
offered search and filters for interpreter, ABI and platform. I opened **Details**, returned
to **Release files** and opened the other wheel. These entries share a Python release,
a glibc floor and a March 17, 2025 upload date. Their measurements and tags differ.

| CPython 3.12 wheel | Displayed size | Displayed platform | SHA-256 prefix |
| --- | --- | --- | --- |
| [x86-64 details](https://pypi.org/project/numpy/2.2.4/#numpy-2.2.4-cp312-cp312-manylinux_2_17_x86_64.manylinux2014_x86_64.whl) | 16.1 MB | Linux glibc 2.17+ x86-64 | `4f92084d` |
| [ARM64 details](https://pypi.org/project/numpy/2.2.4/#numpy-2.2.4-cp312-cp312-manylinux_2_17_aarch64.manylinux2014_aarch64.whl) | 14.1 MB | Linux glibc 2.17+ ARM64 | `c3f7ac96` |

I read the displayed values without fetching the files. Prefixes here distinguish the
entries. A reader checking a file needs the full digest. PyPI also separates publishing
information from the checksum. Knowing what a registry reports does not authenticate a
local file.

The [Python packaging specification](https://packaging.python.org/en/latest/specifications/platform-compatibility-tags/)
defines interpreter, ABI and platform tags. The [Warehouse release file template](https://github.com/pypi/warehouse/blob/7dc151045aed016c70239bed93aee5b565e17406/warehouse/templates/includes/packaging/project-files.html)
uses the wheel tags for filtering and the filename as a fragment for the detail view.
That [Apache-2.0 source revision](https://github.com/pypi/warehouse/blob/7dc151045aed016c70239bed93aee5b565e17406/LICENSE)
illustrates the design. I did not identify the running deployment revision.

## A filename that cannot select the row

The local catalogue example starts at **Find alternatives** on a software release.
Keep Birch Desktop on the second results page for offline notes. Choose the ARM64 ZIP
on its second file page. Under **Change file**, open the x64 ZIP. Both labels read
`Birch-3.8.0.zip`. A filename shortcut would collapse the decision to one row.

| Birch Desktop 3.8.0 | File description | Cited size |
| --- | --- | --- |
| Previous choice …741 | Linux arm64 · glibc 2.36+ | 8,192,753 bytes |
| Proposed file …740 | Linux x64 · glibc 2.34+ | 8,192,750 bytes |

For an ARM64 machine with glibc 2.35 I would leave the decision open. Taking the smaller
file to get a lower glibc floor would also change architecture. For an x64 target I would
investigate …740 first, check its own sources, then explicitly replace the previous
choice if appropriate. Free-form descriptions lack the packaging contract behind a wheel
filter. Neither a smaller size nor a text match settles suitability.

The [shortlist](../../../apps/web/src/features/catalogue/software-alternatives/file-comparison.tsx)
rereads the current release and the exact file associations, even across pages. Inspect
the two columns or scroll through the same two readings on a phone. Open **Sources**
beside each size or digest. If the previous file now discloses only a size, the missing
SHA-256 stays visible as a gap. If the file itself is inaccessible, replacement is
withheld. Return to the saved position to retry or clear it deliberately. The extra
reads cost a second overview and sometimes another file page. The tab retains one
choice and no copies of the claims. [Editing requirements](repick.md) still requires a
fresh decision.
