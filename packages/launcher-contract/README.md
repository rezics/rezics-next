# Launcher contract

Import `@rezics/launcher-contract` for the shared instance, command, plugin and Overlay types and values. The
[package entry](src/index.ts) defines the public exports. The [Launcher owner contract](../../docs/capabilities/launcher/README.md#desktop-ownership)
describes how Launcher, Launcher Core and Overlay use them.

Independent extensions use the [workbench contract](src/workbench.ts) and
[@rezics/launcher-contract/extension.schema.json](extension.schema.json). See the
[SDK guide](../../docs/capabilities/launcher/extension-sdk.md) for examples, targets and review boundaries.
