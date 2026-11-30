# Zone discovery home

Games, Software, Zones and Realms use the same home composition. Their Zone definitions choose the menu,
featured order, daily selection and catalogue scopes. The previews use fictional data and run inside the
Web application shell. The preview routes are development-only.

## Navigation

Discovery Zones use `ZoneDiscoveryNavigation` for a persistent row of browse groups below the measured
application toolbar. Configured Zones with a masthead use the shell's compact replacement or scroll auto-hide mode,
as selected in their configuration. Use the discovery row for catalogue browsing across related scopes.

## Software feature media

Flathub's home joins its scheduled selection to the software's AppStream metadata. The banner uses the
first screenshot and the app's declared primary colour for the active appearance. It chooses text colour
from the resulting background. [Banner source](https://github.com/flathub-infra/website/blob/65ebc3f5914fe2154bd146c1e791aff1cf56722d/frontend/src/components/application/HeroBanner.tsx)
and [AppStream branding guidance](https://docs.flathub.org/docs/for-app-authors/metainfo-guidelines#brand-color).

The primary checkout retains a reference clone in `.reference/zones/flathub-website` at
`65ebc3f5914fe2154bd146c1e791aff1cf56722d` under the upstream
[Apache-2.0 licence](https://github.com/flathub-infra/website/blob/65ebc3f5914fe2154bd146c1e791aff1cf56722d/LICENSE).

For a native REZICS implementation, the Software module owns the ordered preview gallery and optional
light, dark and shared primary colour values. For selected readable software IDs, its presentation read
should return the authorized media summary of the first gallery slot and those primary colours. Resolve
the first slot against current Content media authority, and return no preview if the slot is empty,
withheld or unavailable. Reordering the gallery changes the banner on the next read. A selected colour
comes from the current scheme, then the shared value, then the Zone theme. The renderer derives readable
text from the chosen background. One bounded read for the selected IDs can reuse Content's media variants.

The current Zone page response returns its document and admitted reads. The native subject summary offers
one cover and has no ordered preview gallery or software primary colours. The Software story exercises
these proposed inputs with its first-slot, second-slot and empty-gallery fixtures. The promotion opens the
desktop scope in Software until a verified REZICS Desktop destination is available.
