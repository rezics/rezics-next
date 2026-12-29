# Product artwork

Use the original SVGs in this directory for interface and package builds. The design identifiers refer to
the approved sources in `brand-explore` at `38372ca`. Builds need only this repository.

| File | Artwork | Product |
| --- | --- | --- |
| rezics.svg | V34 | REZICS, Account, Desktop, Mobile and tools without a separate identity |
| browser.svg | BR-H2 | REZICS Browser and its Workspace |
| reader.svg | RD-H1 | Reader, including its offline entry |
| vault.svg | VT-G3 | Vault, including the component embedded in Browser |
| library.svg | LA-G3 | REZICS Library |

Use `RezicsMark` from `@rezics/ui/rezics-mark` beside an accessible product name. Keep ordinary command
icons, user avatars, covers and site favicons specific to the content or action they identify.
Use the original colors, gradients and transparent areas. The two `-mono.svg` files preserve the gaps in
the single-ink forms of the interlocking bands and folded bolt. The other marks use the same paths in one ink.

Use `@rezics/brand-tools` in build hooks or `node scripts/brand-icons.mjs browser .temp/browser.ico`
from the repository root. PNG output takes a pixel size after the path. Pass `--ink=#ffffff` for a themed
mask. Render at the target density and allow room for the host's safe area. Place generated assets only
in ignored output or the package staging directory. The Web and Account Vite builds serve stable public
URLs through `@rezics/brand-tools/web`.
