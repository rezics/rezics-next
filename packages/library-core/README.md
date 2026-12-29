# Library host

Use [portable definitions](../library-contract/README.md) and
[device bindings](src/bindings/README.md) for the project and game journeys in
[REZICS Library](../../docs/products/applications/library.md). The host keeps them separate.
[Offline storage](src/local.md) persists across sign-in changes. Opening a folder or showing
a file needs its own decision after resolving the reference.

Create one [host session](../../apps/library/src/main/resource-library.ts) for the
current account and profile. Switches, sign-out, closing a host and abandoning a renderer
cancel pending access, plans and continuations. The reader delegates local work to
`createLocalLibrary` and connected work to the [signed reader](../../apps/library/src/main/resource-cloud.ts).
Only `createBindings` records where those definitions work on this machine.

Bind a repository by its repository target. Use the project component's reference when
asking to open a subdirectory. A user who grants just that subdirectory can bind the
component directly. No background scanner, clone, file replication or editor trust is
required. [Human and agent operations](../../apps/library/resources.md) use these same
decisions.
