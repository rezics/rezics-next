# Which name identifies a resource?

[Current contract](../../capabilities/accounts/paths.md#how-names-resolve)

One resource can have a display label, an address and a stable key. These examples test where allowing a user-supplied name to double as authority would change the outcome.

## A plugin catalog with no public path

An editor vendor wants to let users install `aurora/format` in its desktop app. Neither the editor nor the registry needs a public REZICS name, a public landing page or even a catalogue Subject. The vendor needs a way to select its source, an authorization policy and a stable key for each plugin. A network client still needs a service endpoint or other transport. The transport address is independent of the names users claim.

### What existing systems do

- [Krew's custom indexes](https://krew.sigs.k8s.io/docs/user-guide/custom-indexes/) let a user configure a Git source under a local name and select a default. The same plugin name can occur in two indexes even though Krew permits only one such installation at a time. A global path would not settle that local conflict.
- [Theia products](https://theia-ide.org/docs/user_install_vscode_extensions/) can share the Open VSX Registry. What an individual editor can run still depends on its supported API. [JetBrains custom repositories](https://plugins.jetbrains.com/docs/intellij/custom-plugin-repository.html) use a configured repository URL and a distinct plugin ID. A single IDE can use several sources. Different hosts can consume the same source.
- [Cargo](https://doc.rust-lang.org/stable/cargo/reference/registries.html) configures an alternate registry name and index URL. [npm](https://docs.npmjs.com/cli/v11/using-npm/registry/) selects a registry from scope configuration or a default. The word npm alone cannot identify which registry instance serves an npm-compatible client. [Gradle](https://docs.gradle.org/current/userguide/plugins_intermediate.html) also supports searching plugin repositories in a declared order. That last behavior permits a different source to answer a miss. For a private source in REZICS, require explicit selection and fail on a miss.
- The [Plan 9 paper, Implementation of Name Spaces](https://9p.io/sys/doc/9.html) describes acquiring a connection independently before mounting it into a process's view. The useful distinction here is between acquiring a reference and choosing a local name for it. REZICS can use that distinction without directory mounts or union lookup.

### Provisioning and use

1. A permitted organization administrator creates a plugin registry or selects an existing one. At creation the registry can allocate a namespace with a stable ID, naming policy and controller. An existing service that needs only names can provision the namespace directly. Return the ID to the authorized caller and make it available through the organization's management inventory. No public name is requested. The ID grants no rights.
2. Configure the editor with a trusted source reference. A hosted product can store a mapping such as `(applicationId, plugins, default) → registryId`. A third-party app can carry the reference in its own configuration. The registry supplies the namespace ID. A direct naming client needs only that ID and the service connection. No global App-to-Namespace registry is necessary.
3. The host chooses one source for the request. The plugin key `[aurora, format]` is parsed in that namespace. It never expands into an address for the editor, an organization profile or a series of nested namespaces. If an input allows an index alias, make the source a separate field or unambiguous option. Guessing whether the first segment is an alias could silently reinterpret an existing plugin when a source is added.
4. An optional Web entry maps one reserved first segment to a namespace. With `npm → N` configured, the Web adapter may send `npm/aurora/ui` to N with the relative key `[aurora, ui]`. A request for `npm` alone need not return a resource. Creating a plugin called `npm` inside another namespace never creates this entry. Only an explicit administrative operation can publish it. A generic alias to an individual resource still exposes no descendants.
5. A private client can exchange a structured reference containing the stable authority ID and relative key, subject to access. For durable installation records preserve the original source and resolved identities. Removing the Web entry leaves configured clients working. Changing the default affects fresh unqualified requests. An unavailable pinned source stops an update.

The editor and a companion application might both select registry A. An enterprise edition might also select B explicitly. If A and B each contain `aurora/format`, keep the two results distinct. Confirm the source and host compatibility before replacing an installed plugin with the same runtime ID. The [Launcher](../../capabilities/launcher/plugin-architecture.md#choose-game-support) already distinguishes an installed extension from finding a provider again. The [registry implementation](../../../packages/launcher-core/src/extensions/registry.ts) carries separate origin and manifest checks. This proposal supplies name resolution upstream of those checks.

Reuse the same [organization authority](../../capabilities/accounts/README.md) where appropriate. A team can be granted the right to allocate names in A and B independently. Connecting a host to A creates no publisher rights in A. Removing the team grant at A leaves B unchanged. A registry supplies releases and source policy. A namespace controls collisions among names. Allocate a new namespace only when a separate set of claims is wanted. Two clients that should see the same allocation can simply share it.

## Three names that should survive independent changes

Imagine the public registry holds an unscoped package `acme` and a scoped package `@acme/ui`. A third party has the REZICS handle `acme`. No relationship between the three holders has been established.

| Input | Authority and key | Independent change |
| --- | --- | --- |
| `/@acme` | Access looks up the existing handle and Web renders the Account profile. | A rename affects the profile under the Account's former-name rules. |
| `npm/acme` | A configured registry R, unscoped name `acme`. | Withdrawing this package leaves the scoped package address alone. |
| `npm/acme/ui` | The same R, scoped name with scope `acme` and name `ui`. | Only a principal authorized for this registry scope can allocate that name. |
| `studio/acme/ui` | An independent REZICS naming authority S with the local key `[acme, ui]`. | S may bind a Collection or an eligible Subject. One claim wins if they compete for this exact key. |
