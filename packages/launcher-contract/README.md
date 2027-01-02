# Launcher contract

Import `@rezics/launcher-contract` for the shared instance, command, plugin and Overlay types and values. The
[package entry](src/index.ts) defines the public exports. The [Launcher owner contract](../../docs/capabilities/launcher/README.md#desktop-ownership)
describes how Launcher, Launcher Core and Overlay use them.

Independent extensions use the [workbench contract](src/workbench.ts) and
[@rezics/launcher-contract/extension.schema.json](extension.schema.json). See the
[SDK guide](../../docs/capabilities/launcher/extension-sdk.md) for examples, targets and review boundaries.

## Local game clips

[packGameClip and unpackGameClip](src/game-clip.ts) frame a private `.rezclip` handoff.
The file begins with the bytes `52 5a 43 00` and a two-byte big-endian header length.
An 8 KiB maximum UTF-8 JSON object holds the game, version, optional Subject,
package and release pair, optional guide step and spoiler flag. A rendered WebM follows,
at most 32 MiB. Notes cannot carry upload instructions. Read them as a person's labels.
The consumer must inspect the media separately before offering transfer.
