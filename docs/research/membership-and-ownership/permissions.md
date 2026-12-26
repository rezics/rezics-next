# Comparing permission engines

[Current contract](../../../packages/access/README.md)

A single-object decision, a filtered list and an explanation ask different questions of an authorization system. Compare the primitives each engine provides. The [Access owner](../../../packages/access/README.md) defines the production behavior.

## Survey and build-or-adopt decision

Sources below were retrieved during this investigation, on the research date above. Product documentation describes
the retrieved version, not necessarily a version already deployed by REZICS. Transfer recommendations are this
report's judgments. No vendor's advertised throughput is used as a REZICS complexity guarantee.

### Relationship systems

**Zanzibar.** Namespaced objects, users and usersets are related by tuples. Userset rewrites combine direct membership
and traversal with union, intersection and exclusion, without an implicit universal deny-overrides rule. `Check`
evaluates membership; `Expand` returns userset expressions for inspection/indexing. Snapshot tokens and Spanner-backed
versions preserve causal ordering across ACL and content changes. Indexes and caches improve graph evaluation;
arbitrary expansion is not constant work, and the paper does not supply a general SQL compiler. Transfer typed
relations, explicit set composition and causal versions, while bounding nested-group traversal and search.
[Zanzibar, USENIX ATC 2019, especially §§2–3](https://www.usenix.org/system/files/atc19-pang.pdf).

**SpiceDB.** Typed objects/subjects, relations, permission expressions and traversals extend that model. CEL caveats
attach conditions; missing caveat inputs can yield conditional permissions rather than an unconditional yes.
Permission debugging exposes evaluation structure. Bulk checks serve a known resource page; resource lookup and
materialized views serve different listing needs. Its own list-endpoint guide describes lookup, page checking and
materialization, including a refill loop that would need a fixed stopping bound in REZICS. ZedTokens and selectable
consistency let an adapter require a sufficiently recent or exact revision; they do not atomically couple a separate
application write to ACL changes. Transfer relation schemas and revision-qualified evidence. Adoption would still
need REZICS's ceilings, private fact projection, structural graph caps and SQL integration.
[Schema](https://authzed.com/docs/spicedb/concepts/schema),
[caveats](https://authzed.com/docs/spicedb/concepts/caveats),
[querying](https://authzed.com/docs/spicedb/concepts/querying-data),
[list endpoints](https://authzed.com/docs/spicedb/modeling/protecting-a-list-endpoint),
[consistency](https://authzed.com/docs/spicedb/concepts/consistency).

**OpenFGA.** Types and relation tuples support direct users/usersets, relation rewrites, intersection, union,
difference, parent traversal and conditional relationships. Blocklists are modeled through difference, not a special
global deny mechanism. Conditions add typed contextual evaluation. Check/BatchCheck and Expand/ListObjects are
useful projections; an expanded userset is not a complete privacy-safe explanation of every denied conjunct.
`HIGHER_CONSISTENCY` bypasses caches according to the retrieved contract. Do not equate that preference with a
SpiceDB-style exact revision token or with a cross-database transaction. Good fit for roles, member sets and
hierarchies; weak fit as the sole bounded SQL filtering layer. Transfer immutable model versions and explicit
relationship algebra, while retaining all caller/ceiling requirements outside any positive relationship union.
[Language](https://openfga.dev/docs/configuration-language),
[conditions](https://openfga.dev/docs/modeling/conditions),
[query consistency](https://openfga.dev/docs/interacting/consistency),
[API source, including BatchCheck/ListObjects](https://github.com/openfga/go-sdk/blob/main/api_open_fga.go).

### Policy languages and query planning

**Cedar.** Requests are principal/action/resource/context; typed entities carry attributes and an ancestry relation.
Policies have scoped `permit` or `forbid` effects and conditions. A satisfied forbid wins; otherwise a satisfied
permit allows; otherwise deny. Diagnostics identify determining policies and evaluation errors. Crucially, Cedar
skips an erroneous policy: a failing forbid is not automatically a denial. REZICS must validate complete inputs and
choose a conservative diagnostics boundary. The language paper gives formal semantics, a type system and analysis
design. Its proof-oriented development is substantially stronger evidence than a hand-written evaluator plus unit
tests. [Cedar language paper](https://arxiv.org/pdf/2403.04651),
[authorization semantics](https://docs.cedarpolicy.com/auth/authorization.html).

The verification story has layers. Executable Lean models and differential testing support the Rust implementation;
that is not a proof of every production instruction. The later SymCert work verifies symbolic compilation,
authorization, hierarchy constraints and finite counterexample extraction for SMT-based analyses, with a trusted
solver assumption. This makes policy equivalence/containment a credible adoption advantage, but proves neither
REZICS's fact acquisition nor an independently written SQL compiler.
[Security model](https://docs.cedarpolicy.com/other/security.html),
[SymCert paper, especially §IV](https://cdn.amazon.science/9f/c9/5d18658a41c48628b686493aa327/scipub-approval152134-46496997-symcert-verifying-smtbased-policy-analyses.pdf).

Cedar has residual evaluation in its implementation and official JS/WASM bindings. Level validation bounds
dereference depth and assists entity slicing; it does not alone cap collection cardinality or database work.
The retrieved sources did not establish a general upstream compiler to REZICS's PostgreSQL grant predicates.
It is therefore a serious evaluator candidate, with a bounded entity loader and restricted residual compiler still
to qualify. Transfer typed schemas, explicit error semantics and conformance against an executable specification.
[Evaluator source](https://github.com/cedar-policy/cedar/blob/main/cedar-policy-core/src/evaluator.rs),
[WASM interface](https://github.com/cedar-policy/cedar/blob/main/cedar-wasm/README.md),
[level validation](https://docs.cedarpolicy.com/policies/level-validation.html).

**OPA/Rego.** Input and data are structured documents; declarative rules derive values and sets. Roles and
relationships are data, while combining is policy code: Rego does not inherently supply REZICS's deny/ceiling
formula. Undefined values and built-in failures matter under negation. The documented default treats built-in
runtime errors as undefined; strict built-in errors are not offered by every execution target, including Wasm in
the retrieved table. Explanation traces and explicit reason rules are available. Data/bundle freshness remains an
embedding/distribution concern.
[Rego semantics and errors](https://www.openpolicyagent.org/docs/policy-language),
[API explanations](https://www.openpolicyagent.org/docs/rest-api).

Current OPA supports partial evaluation and direct SQL/UCAST filter outputs. It would be inaccurate to reject it
because SQL generation supposedly does not exist. Unknown-resource expressions must fit a target-supported
fragment; known inputs can use a broader language. This is a strong alternative if REZICS accepts a restricted Rego
profile and its deployment/compiler machinery. It still needs bounded indexed fact selection and candidate plans.
Transfer the explicit distinction between checking one object and solving for an unknown object.
[Filtering](https://www.openpolicyagent.org/docs/filtering),
[supported fragment](https://www.openpolicyagent.org/docs/filtering/fragment),
[Compile API targets](https://www.openpolicyagent.org/docs/rest-api).

**Oso/Polar.** Polar represents authorization as logic-programming predicates over actors, actions, resources,
attributes and relations. Multiple successful rule derivations permit a query; deny precedence must be expressed
in the chosen authorization predicate. The data-filtering design leaves resource variables unbound, obtains
constraints and turns them into a filter plan for data-layer adapters. This is precisely the architectural insight
REZICS needs: one predicate can answer both point and list questions. Host-method calls and recursive logic still
require restrictions for predictable compilation and cost. Debugging derivations is distinct from a safe user
explanation. The fact snapshot is supplied by the application or service.
[Oso's filtering design](https://www.osohq.com/post/authorization-logic-into-sql).

The old open-source library is now archived and explicitly unmaintained. Oso Cloud retains Polar and offers
`list_local` SQL filtering, but adopting that service has different operational and commercial dependencies from
embedding the old library. Transfer the design; do not recommend the archived library as a maintenance-neutral
default. [Repository status](https://github.com/osohq/oso/blob/main/README.md),
[current local filtering](https://www.osohq.com/use-case/list-filtering).

**Cerbos, an additional strong candidate.** Principal roles/attributes, resource kinds/attributes, actions and
versioned/scoped policies drive batch decisions. Resource policy effects and scope inheritance modes require
explicit configuration; do not assume every scope combination is a simple global veto. `CheckResources` supplies
per-action outcomes and matched-policy metadata; `PlanResources` returns always-allowed, always-denied or conditional
ASTs. Query adapters, including a published conformance corpus comparing filters with checks, are directly relevant.
It has embedded WASM deployment options as well as a service. Caller fact freshness and bounded query plans remain
REZICS obligations. Transfer the plan/result API and compiler conformance method; evaluate its policy and deployment
surface before writing equivalent general-purpose machinery.
[API](https://docs.cerbos.dev/cerbos/latest/api/index.html),
[scope combination](https://www.cerbos.dev/blog/multi-tenant-saas-authorization-role-policies-and-scoped-resource-policies),
[adapter conformance](https://github.com/cerbos/query-plan-adapters/blob/main/conformance/README.md),
[embedded PDP](https://docs.cerbos.dev/cerbos-hub/deployments-epdp-rules.html).

### Embedded abilities and configurable enforcers

**CASL.** Rules contain action, subject type, optional fields/conditions, inverted effect and optional reason.
The principal is normally captured while building an ability. Source shows reverse rule indexing and first matching
rule selection, so later matching rules can override earlier ones; `cannot` is not an unconditional universal veto.
`@casl/prisma` interprets Prisma conditions in JS and produces query conditions for accessible records, with documented
operator limitations. This provides useful isomorphic checks and database projection. Relationships depend on supplied
objects or ORM predicates; consistency is the host's responsibility. Transfer a serializable condition AST, exact
query equivalence and frontend ergonomics. Do not flatten independent ceilings into one ordered rule list or ship
private membership/denial records to the browser.
[Rule indexing](https://github.com/stalniy/casl/blob/main/packages/casl-ability/src/RuleIndex.ts),
[decision selection](https://github.com/stalniy/casl/blob/main/packages/casl-ability/src/Ability.ts),
[Prisma adapter](https://github.com/stalniy/casl/blob/main/packages/casl-prisma/README.md).

**nmnmcc/ability.** Inspected README and implementation at the main branch corresponding to commit
`7ca30d74e43a3580ada5c8a17a6fac68c3e85a00` (package 3.2.0). Domain/resource schemas, path scopes, plain conditions,
policy trees, explanations and residuals are a close conceptual match. Rule combining is configurable; `all`, `any`,
`firstOf` and `ceiling` have distinct semantics. Source confirms that `ceiling` only vetoes a cap's explicit deny:
`NotApplicable` in the cap does not require its positive authorization. REZICS credential allow-list ceilings need
intersection instead. [README](https://github.com/nmnmcc/ability/blob/main/README.md),
[combining implementation](https://github.com/nmnmcc/ability/blob/main/src/internal/decide.ts).

The library is intentionally built around Effect 4.1 and Effect Schema; even `decideSync` executes the Effect
decision path. Predicate callbacks may be effectful and cannot generally become SQL. Conditions can be folded to
queries, but the application owns SQL semantics, cost, evidence loading and freshness. Constructors do not impose
policy size/depth caps. Its pure-data ideas transfer especially well; adopting it unchanged would directly violate
the requested framework/effect-independent core. An upstream split into a neutral AST/evaluator with an optional
Effect adapter would materially change that judgment.
[README](https://github.com/nmnmcc/ability/blob/main/README.md),
[condition algebra](https://github.com/nmnmcc/ability/blob/main/src/internal/algebra.ts),
[synchronous evaluator](https://github.com/nmnmcc/ability/blob/main/src/internal/decide.ts).

**Casbin.** A model defines request fields, policy tuples, optional role relations, matchers and an effect combiner.
Supported effect forms include allow-override, deny-override, allow-and-no-deny and priority; they are not arbitrary
user-defined effect expressions. Domains and role graphs cover scoped RBAC, while matchers supply ABAC. Explanation
requires model/rule context rather than a standard REZICS operand trace. Storage adapters and watchers do not by
themselves establish request snapshot freshness. The retrieved list-filtering guide explicitly says Casbin has no
query planner and describes application-built filtering patterns. Transfer the separation of request/model/policy
data and explicit combining, but a generic matcher engine would leave REZICS building the critical filter layer.
[Model syntax](https://casbin.apache.org/docs/syntax-for-models/),
[batch decisions](https://casbin.apache.org/docs/data-permissions/),
[list filtering](https://casbin.apache.org/docs/list-filtering/).

### Combining standards, capabilities and database enforcement

**XACML.** Attributes describe subjects, resources, actions and environment. Rules, policies and policy sets have
explicit combining algorithms, including deny-overrides, permit-overrides and ordered forms. Its Permit/Deny/
NotApplicable/Indeterminate distinctions, extended indeterminate categories, obligations and advice are useful
precedents. Missing required attributes must not be mistaken for no matching deny. The core standard is not a
general relational query compiler or distributed consistency protocol. Transfer result/error distinctions and
mandatory obligations, rather than the entire XML/function/profile ecosystem.
[XACML 3.0, §§7.14–7.19 and Appendix C](https://docs.oasis-open.org/xacml/3.0/xacml-3.0-core-spec-os-en.html).

**Biscuit.** Signed attenuable token blocks carry facts, Datalog rules and checks. Trusted fact origins matter:
an appended block must not invent issuer authority. All checks must succeed; the authorizer's first matching
allow/deny policy determines the final result, with default denial. Failed checks and authorizer state aid debugging.
It is well suited to delegation ceilings and offline restriction, but SQL filtering is not the token's native
execution target. Bound facts, derivations and token size; offline validity does not establish current suspension,
membership or consent revocation. Transfer monotonic attenuation and explicit fact provenance, without replacing
online current-state checks or REZICS grant storage.
[Specification](https://doc.biscuitsec.org/reference/specifications),
[Datalog and trust scopes](https://doc.biscuitsec.org/reference/datalog.html).

**Macaroons.** A bearer credential is attenuated by adding caveats through a chained-MAC construction. First-party
predicates and third-party discharge credentials restrict where and how it can be used. Caveats combine
conjunctively; they are not an RBAC registry or general relationship engine. A verifier can explain failed caveats,
but the format provides neither SQL search nor fresh global revocation. Transfer the rule that delegation may only
narrow authority, and distinguish cryptographic possession from current resource permission.
[Original paper](https://research.google.com/pubs/archive/41892.pdf).

**AWS IAM.** Principals, actions, resource selectors, conditions and policy families demonstrate why permits and
ceilings must be distinct. Identity/resource policies can union; boundaries and organization restrictions constrain;
explicit denies override. The detailed rules have principal/session and resource-policy exceptions, so the familiar
intersection diagram is not a universal formula to copy. Explanation is about which policy family blocked access;
IAM is not an application SQL-filter compiler or an embedded cross-language REZICS engine. Transfer explicit
composition and independent-denial tests, not AWS's special cases or resource-name grammar.
[Evaluation overview](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html),
[detailed evaluation](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html).

**PostgreSQL RLS.** Row policies combine permissive predicates with OR and restrictive predicates with AND; row
visibility and write checks run in the database. Owner/superuser/bypass behavior requires deliberate deployment.
RLS gains transaction-local facts and direct SQL execution, but is not a portable policy definition, viewer-action
API or user explanation engine. It does not bound a scan. It may be a later defense-in-depth target of the same
compiler; independently hand-authoring RLS and TypeScript permission rules would recreate duplication.
[Row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html).
