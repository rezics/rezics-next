# What a path prefix should control

Can REZICS offer names like `npm/acme/ui` without creating an organization at `npm/acme`? Can a Profile, package and Collection all be called Acme? This report considers both questions together. The proposal is open. The existing [Resource identity contract](../architecture.md#resource-identity) and [Account handles](../accounts.md#handles) govern current behavior.

**Recommendation.** Accept a stable namespace ID and an exact relative name. A client can obtain the ID from trusted configuration before reading any address. A website may offer short public entries such as `u/`, `r/`, `z/` or `npm/`. A namespace can operate without any of them. A prefix can help people browse. Only an explicit grant can let a principal allocate names under it. Keep each resource owner's visibility and publication checks. Reserve recursive traversal for a product that actually needs delegated directories.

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

The editor and a companion application might both select registry A. An enterprise edition might also select B explicitly. If A and B each contain `aurora/format`, keep the two results distinct. Confirm the source and host compatibility before replacing an installed plugin with the same runtime ID. The [Launcher](../launcher/plugin-architecture.md#choose-game-support) already distinguishes an installed extension from finding a provider again. The [registry implementation](../../packages/launcher-core/src/extensions/registry.ts) carries separate origin and manifest checks. This proposal supplies name resolution upstream of those checks.

Reuse the same [organization authority](../accounts.md) where appropriate. A team can be granted the right to allocate names in A and B independently. Connecting a host to A creates no publisher rights in A. Removing the team grant at A leaves B unchanged. A registry supplies releases and source policy. A namespace controls collisions among names. Allocate a new namespace only when a separate set of claims is wanted. Two clients that should see the same allocation can simply share it.

## Three names that should survive independent changes

Imagine the public registry holds an unscoped package `acme` and a scoped package `@acme/ui`. A third party has the REZICS handle `acme`. No relationship between the three holders has been established.

| Input | Authority and key | Independent change |
| --- | --- | --- |
| `/@acme` | Access looks up the existing handle and Web renders the Account profile. | A rename affects the profile under the Account's former-name rules. |
| `npm/acme` | A configured registry R, unscoped name `acme`. | Withdrawing this package leaves the scoped package address alone. |
| `npm/acme/ui` | The same R, scoped name with scope `acme` and name `ui`. | Only a principal authorized for this registry scope can allocate that name. |
| `studio/acme/ui` | An independent REZICS naming authority S with the local key `[acme, ui]`. | S may bind a Collection or an eligible Subject. One claim wins if they compete for this exact key. |

This table uses the current profile URL and illustrative configured namespace entries. The next section proposes complete public addresses from a clean slate. Publishing a package in the second row must never grant authority over the third. The third must work even when the first two have never existed. A separate, authenticated association could identify a common publisher.

## A clean-slate public grammar

Three choices differ when unrelated groups want the same spelling.

| Policy | What happens to an account, Realm and Zone all called Aurora? | Cost |
| --- | --- | --- |
| One public name pool | One holder wins `aurora`. It can host a page linking to the other two. | Control of that page becomes a cross-product governance decision. A brand with one controller benefits. Independent communities compete. |
| A special Profile channel and an ordinary channel | `@aurora` selects the profile. The Realm and Zone still compete for `aurora`. | Adding more resource-specific symbols or probing visible types shifts the conflict to clients. |
| Explicit namespaces | `u/aurora`, `r/aurora` and `z/aurora` can resolve independently. | Readers need the prefix or a typed link. Matching spelling provides no evidence of affiliation. |

**Prefer explicit namespaces.** A namespace is warranted when people need to claim names under independent rules. Most resource families can keep their stable ID links. A generic workspace can admit multiple families with one winner per key. A package registry can admit only packages. None of this requires a new symbol, table or namespace for each new family.

[Matrix URI syntax](https://spec.matrix.org/latest/appendices/#matrix-uri-scheme) uses `u` for a user, `r` for a room alias and a separate designation for a room ID. It converts a symbolic identifier into a typed URI. [Reddit Markdown](https://support.reddithelp.com/hc/en-us/articles/360043033952-Formatting-Guide) recognizes `u/` and `r/` links in ordinary text. [MediaWiki](https://www.mediawiki.org/wiki/Manual:Namespace/en) permits the same title in different namespaces and gives namespaces numeric identities. Its warning about adding a new prefix that shadows an existing title argues for reserving the dispatch position early. These are precedents for the grammar. They establish no quantitative preference for a particular letter.

### One allocation, several input forms

The following paths omit the site’s origin and locale. Reserve the first position on this Web surface for platform-managed routes and optional named entries. An unknown prefix in a shared Web path fails. Search can suggest matches across namespaces without resolving a link. Each row states where Path lookup ends.

| Proposed public path | Exact name lookup | Remaining work |
| --- | --- | --- |
| `u/aurora` | Account namespace, `[aurora]` → Account A | Render the current profile. Actors and organizations share the namespace since a bare mention must be unambiguous. |
| `u/aurora/-/collections` | Same Account A | The Account view owner decides whether the tab is available. |
| `r/aurora/-/members` | Realm namespace, `[aurora]` → Realm R | Community decides which members, if any, the viewer may see. |
| `z/aurora/guides/start` | Zone namespace, `[aurora]` → Zone Z | The Zone reader looks up the complete authored page key `[guides, start]` in Z's published configuration. A page called `guides` need never exist. |
| `z/aurora/settings` | Same Zone Z | Render an authored page if registered. |
| `z/aurora/-/settings` | Same Zone Z | Enforce Zone management access. An absent or hidden page never changes the interpretation. |
| `npm/acme/ui` | An optional `npm` entry selects registry R1. Resolve one scoped package key in R1. | Display R1 with the native name `@acme/ui`. The release selector belongs to the registry. |
| `company/acme/ui` | Another optional entry selects registry R2, also compatible with npm. | A missing package at R2 cannot resolve through R1. |

When offering a public link, choose one canonical rendering for that entry. In a client configured for R1, the relative name suffices. A platform may use a grouped Web route like `pkg/npm/…` without imposing that prefix on other clients. A raw `@aurora` in mention syntax can expand to `u/aurora`. Avoid a second claim for that spelling. An editor can also use `@` to open a multi-kind picker, as [Notion's mention model](https://developers.notion.com/reference/rich-text#mention) illustrates. A deliberate Realm choice should render as a labeled Realm link or `r/aurora`, never an ambiguous account mention. Persist the selected typed ID for durable references. Merely linking a resource must not notify a person.

[GitLab's routing guidance](https://docs.gitlab.com/development/routing/) explains its use of `/-/` to separate names from application routes. Reserve the complete `-` component in REZICS-authored routes that support this convention. Keep provider-native keys under their own grammar. A fixed one-component Realm or Account name already determines where its views begin. The marker there would provide consistency across products, at the cost of extra characters. It is essential to provide an unambiguous boundary wherever names and views accept overlapping suffixes.

Only a primary route whose grammar explicitly admits a suffix can dispatch it. A generic alias for Z opens the Zone itself. Appending a page to that alias fails. A change to the primary Zone handle does affect every authored URL under it. Treat it as a separate rename operation, reserve the retired handle, disclose its effect before committing and keep internal page lookups keyed by Z. A stable Zone ID does not preserve a renamed page key by itself. If permanent page citations are required, give those pages stable owner-defined identities. The alternative with zero prefix-wide renames is to use stable Zone IDs for page URLs and permit handles only on landing pages.

### Which current decisions would change

- [Account handles](../accounts.md#handles) and [Realm address claims](../../services/kernel/src/community/README.md) currently interact. A live or reserved account handle blocks an unrelated claimant for that Realm address. With independent public namespaces, remove that automatic veto. Keep explicit platform reservations and impersonation review. Show the resource kind and verified links between independently controlled resources wherever affiliation matters. Control of `u/aurora` proves nothing about `r/aurora`, `z/aurora` or the npm scope.
- Use Path as the one allocator for the proposed public keys, with Access and Community authorizing eligible claims and owning their underlying records. Avoid a second writable copy in each service. Every operation accepting an account handle should use the same authoritative lookup. Cross-owner claim activation and retirement need a recoverable protocol before implementation.
- [Zones](../zones.md) already have [localized authored names](../../services/kernel/src/zones/README.md#authored-names) and page routes under a Zone ID. Give the proposed handle a separate explicit allocation. Never derive it from a translated title. The [current URL contract](../seo.md#urls) would also need an explicit replacement for profile links. These changes are options under review.

## Evidence that changes the model

### A slash has several uses

The [OCI Distribution Specification 1.1.1](https://github.com/opencontainers/distribution-spec/blob/v1.1.1/spec.md#pulling-manifests) admits multiple slash-separated components inside the repository name in a manifest request. The protocol separates that name from a tag or digest. It leaves the registry's internal storage and permission model open. [Amazon S3 object keys](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-keys.html) show a concrete flat implementation where delimiters support folder-like browsing. [Cloud Storage managed folders](https://docs.cloud.google.com/storage/docs/managed-folders) demonstrate another decision. A separately created policy resource can grant access over matching prefixes. For REZICS a new browsing prefix should have no effect on access.

There is a legitimate competing requirement. [Rust RFC 3243](https://rust-lang.github.io/rfcs/3243-packages-as-optional-namespaces.html) proposes that owners of a parent crate always have ownership rights over its namespaced crates. This provides a family of officially related packages. Applying it to unrelated holders in the example would grant the wrong publisher control. Treat that RFC as a design proposal, without assuming deployment.

### An alias for a traversable directory affects future names

The experimental WebDAV binding extension [RFC 5842 §§2.1–2.2](https://www.rfc-editor.org/rfc/rfc5842.html#section-2.1) explicitly derives additional member URLs from a second binding to a collection and discusses cycles. Even a cycle-free second entry to a directory changes its set of routes. In DNS, [RFC 6672 §2.3](https://www.rfc-editor.org/rfc/rfc6672.html#section-2.3) distinguishes rewriting names below a node from redirecting that node itself.

Suppose a curator adds `studio/featured` as an alias to the resource at `studio/tools`. A week later someone registers `studio/tools/private-preview`. A directory mount would also create a candidate route at `studio/featured/private-preview`. This can change discoverability even when the source enforces every read. A direct alias to the same Resource creates no such route. In the proposed design changing a root's mapping is a separate operation with consequences for every key in that authority. Keep public registry roots stable and reserved. Do not offer root aliasing or reassignment through the ordinary claim API.

### Context resolves ambiguity before resource lookup

[Saltzer's naming model](https://web.mit.edu/Saltzer/www/publications/nbo/nbo.html) makes the interpretation context part of resolution. The [W3C Web architecture, §§2.2.1 and 2.5](https://www.w3.org/TR/webarch/#URI-collision) explains the cost of giving one URI incompatible meanings. [Kubernetes API concepts](https://kubernetes.io/docs/reference/using-api/api-concepts/#resource-uris) demonstrate an alternative where the API group and resource type are explicitly supplied in the request. In that system a Pod and Deployment can share a local name. A link with neither type supplied needs its own unambiguous allocation rule.

REZICS already has a concrete collision. The [account route](../../apps/web/src/routes/@%7B$handle%7D_.$view.tsx) interprets `/@acme/collections` using the [profile view grammar](../../apps/web/src/features/pages/agent-page.ts) and [named views](../../packages/composition/src/views.ts). Trying a Path lookup when a tab is hidden could send different readers of the same link to unrelated objects. [GitLab's reserved names](https://docs.gitlab.com/user/reserved_names/) document the ongoing restrictions that sharing a route grammar imposes. The proposed grammar separates the Account view from independently allocated names even if a tab disappears.

### Package scope and source matter to users

Neupane et al. identified 13 mechanisms across over 1,200 documented attacks. Their [USENIX Security 2023 paper, Table 2 and scope detector](https://www.usenix.org/system/files/usenixsecurity23-neupane.pdf) describes confusion between scoped names and unscoped lookalikes. The study gives a reason to preserve scope during display and installation. It does not measure comprehension of any proposed REZICS spelling. Gu et al. studied six registries and 17 mirrors in [Investigating Package Related Security Threats in Software Registries](https://xgao-work.github.io/paper/sp2023_1.pdf). Their analysis of obsolete repository locations shows why following a reused textual address can select a different source. [GitHub's current username reference](https://docs.github.com/en/account-and-profile/reference/username-reference) also documents different rename outcomes for repositories, package consumers and mentions.

[ECMA-427](https://ecma-international.org/publications-and-standards/standards/ecma-427/) defines a shared package reference syntax with ecosystem-specific meaning. The separate [npm PURL definition](https://github.com/package-url/purl-spec/blob/main/docs/types/definitions/npm-definition.md) assigns npm scope to the namespace component. The [npm CLI scope rules](https://docs.npmjs.com/cli/v11/using-npm/scope/#associating-a-scope-with-a-registry) let clients direct a particular scope to a different registry. Two npm-compatible registries can supply different packages for the same text. Preserve their distinct registry IDs. Use PURL for interchange where appropriate. It supplies no authority to bind a name or publish a release.

### Granting a prefix is an independent decision

[NuGet prefix reservations](https://learn.microsoft.com/en-us/nuget/nuget-org/id-prefix-reservation) allow subdelegation and preserve previously held packages, including the ability of unrelated existing owners to release updates. [Zanzibar, Figure 1](https://www.usenix.org/system/files/atc19-pang.pdf#page=5) models inheritance through an explicit parent relation and a rule that uses it. [Diplomat §5.4](https://theupdateframework.io/papers/protect-community-repositories-nsdi2016.pdf#page=5) describes terminating delegations that prevent later trust statements from changing the result. These systems govern different operations. The transferable question is which authority may decide after a refusal.

For a first release, let the namespace steward or its authorized registry adapter create exact bindings. If team self-service is needed, use an explicit grant for new names within a component prefix. A grant for descendants of `acme` excludes the exact key `acme` and excludes `acme-tools/x`. It grants no ability to replace existing targets, issue subgrants, publish releases or read a private item. Initially disallow overlapping exclusive grants. Require an explicit disposition for previously occupied names before calling a prefix exclusive. Revocation stops new writes. Withdrawing a route, hiding a target and suspending a whole registry have independent effects.

## Candidate contract for REZICS

A namespace is a set of claims with a stable ID and a declared grammar. Clients can supply the ID directly or obtain it through one explicit source selection. The input grammar is known before looking up any resource. There is no search across starting points.

```text
namespace(namespaceId)                -> grammar, allocation policy
parse(grammar, relativeInput)         -> canonicalKey
binding(namespaceId, canonicalKey)     -> Resource { family, id }, generation
```

Keep the complete component boundaries in the canonical key. Apply the same validation on claims and reads, with bounds on raw bytes, decoded bytes and component count. Reject ambiguous escaping, empty components and relative traversal before storage. Choose a single serialization per entry point. Treat a grammar change as a potential change to uniqueness and check collisions before activation.

- In the illustrative npm adapter, `npm/acme` gives an unscoped key and `npm/acme/ui` gives a scoped key. The native npm input `@acme/ui` round-trips through that adapter. Show the registry and native spelling at installation. A native tree of additional names such as `studio/acme/tools/editor` can use another grammar. A given authority accepts only the forms it can interpret exactly.
- Keep `@` in account mentions, existing profile routes and native package syntax according to the entry point. Remove the universal Profile selector from the proposed Path key. Under the same namespace, resource family is returned with the binding. A caller expecting a package validates eligibility with the owner, including the actual package type for a catalogue Subject. A mismatch stops resolution. Resolve unrelated duplicate names with another explicit path or authority. If the product needs distinct registries for every type, require that discriminator on every affected link.
- A naming grant authorizes a claim. The target owner must independently admit the attachment and check current disclosure. On reads a missing binding or hidden resource never selects a substitute. Provide a retryable result when authority cannot be established. Keep generations non-reusable, validate authority at write admission and fence stale claims after revocation. A cross-partition owner check still needs a concurrency protocol under the [data access rules](../architecture.md#data-access).
- For installation keep registry identity, exact package and release IDs and verified artifact evidence. The existing [solver](../../packages/distribution/SOLVER.md) pins package and release IDs. Registry selection and file verification belong around it. Refuse to replace the locked source on rename, withdrawal or reinstall. A release can become unavailable without changing identity.
- An ordinary alias is another exact claim on the same Resource. Retiring it leaves other names intact. Keep retired installable coordinates reserved against unrelated reuse. A prefix listing, if needed, is a separate, visibility-filtered operation. Its presence says nothing about the existence of an exact binding at that prefix.

### What the trade costs

The [earlier Profile-relative walk](profile-relative-address-resolution-astra.md) is useful when the task requires starting inside an independently controlled directory and resolving against each successive directory. The [authority-based alternative](address-namespaces-standards-astra.md) works when one owner understands a whole suffix. The ordinary package cases here fit the second model. A namespace with a known ID needs one logical binding lookup after processing the suffix. Resolving a textual root costs another lookup. This excludes access, freshness, registry and target-owner reads. The [previous index experiment](profile-address-cost-review-astra.md) measured a different, component-by-component walk.

An exact key makes an internal prefix rename expensive. Renaming `acme` as one resource leaves `acme/ui` unchanged. Moving all names beginning with `acme/` would require new claims for each affected key or a dedicated indirection. Avoid offering that bulk operation as a side effect of profile editing. A prefix reservation alone also provides no general nested delegation, ownership transfer or hierarchical transactions.

### Cases that could overturn the recommendation

1. A publisher needs to move 100,000 coordinates together while continuing to delegate grandchildren to separate teams. Investigate stable delegated namespaces with a single parent and an explicit transition protocol. Keep direct aliases to resources separate from mounts. The number is a hypothetical workload.
2. Clients require two unrelated resources at the same spelling under the same authority. Establish whether every shared link carries an explicit type. If it does, evaluate a consistently type-qualified key for all families. If it does not, the link still needs one winning allocation.
3. Compare the proposed short spelling against one preserving the native scope marker. Ask readers to distinguish the profile, the unscoped package, the scoped package and the same package text on a private registry. A high rate of wrong source selections would favor showing the native scope in every package address. No preference study has been run.

Before adoption, trace the three independent holders through registration in both orders, a private target, an added alias followed by a new descendant, concurrent conflicting claims, prefix-grant revocation and a locked reinstall after rename. Include a profile view that disappears for one reader. None of these actions should silently select another resource.

Sources inspected on 2026-12-26 in the project time zone. Local observations use dev revisions `7b86979947b76`, `33442cd977420` and `43ac02e4b2f67`. Confidence is high in the distinction between exact bindings, scope delegation and resource authority. The preferred public spelling and demand for movable subtrees remain open. This is a literature and source review. No live claims, implementation changes, performance experiments or usability measurements were made.
