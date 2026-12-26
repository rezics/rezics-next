# Run the Accounts journeys and interpret the evidence

[Acceptance criteria](../accounts.capabilities.md) · [Native permissions](authority.md) ·
[Preferences and erasure](lifecycle.md)

## First-public journeys

Use [one seeded stack](../../development/stack/walks.md#seeded-journey-walks) with native and browser
admission. From the repository root, start the launcher once. It starts the stack itself.

```sh
bun apps/web/scripts/accounts-journey-walk.ts --launch
```

Use native Auth and Access, the Kernel worker and relay, real persona credentials and independent
readback. Inspect hydrated Home, Security, public identity and Settings at desktop 1280 and phone 390.
Record the observed revision, operations reached, elapsed time, first failure and responsible owner.
Keep runtime identifiers, credentials and delivery contents private.

| Selection | What to follow                                                                            | What to verify independently                                                                    |
| --------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| J01–J02   | Signup, callback and authenticated Home. Sign in, refresh, review and sign out            | Current session before sign-out and loss of that authority afterwards                           |
| J03–J04   | Recover access, then exercise Security with fresh step-up and credential or token changes | Old and new credentials and the previous session. Use the [API capture](#post-seed-api-capture) |
| J05       | Edit and save a profile                                                                   | Public handle and disclosed fields from a different reader                                      |
| J06–J08   | Create an organization, manage roles and membership, transfer control and rename          | The new owner can manage it. The new address resolves and the old one retires                   |
| J09       | Create a software agent and act as operator or delegate                                   | Only held permissions work. Refuse an outsider                                                  |
| J10       | Consent to website access and revoke the refresh family                                   | Repeat the same Kernel request with the original bearer                                         |
| J11–J12   | Verify and unverify an address. Inspect one public page per account kind                  | Follow the resolved address after publication and check that private fields stay absent         |
| J13–J14   | Follow, inspect Following and unfollow, including a stored unavailable target             | Check current owner counts and a stranger's refusal                                             |
| J15–J16   | Join, exercise protected reads and leave. Ban a member, revoke the ban and readmit        | Recheck before cleanup and after actual settlement                                              |
| J17       | Change a notification kind and reopen Settings                                            | Observe actual eligibility at send time                                                         |
| J18       | Confirm deletion with fresh proof                                                         | Check attribution and erasure across [the whole graph](lifecycle.md#terminal-erasure)           |
| J19       | Grant a product capability, open it and revoke access                                     | Compare [discovery](authority.md#platform-gates) with actual access at each transition          |

Resolve a follow target's actual `subject.id` from the
[public handle](../../../services/kernel/src/access/README.md#public-profile-by-handle) before the
[native follow](../../../services/kernel/src/library/README.md#follow). Send the PUT without a body.
For a protected Realm, add the member with `POST /v1/realms/{id}/members` and inspect the member's
own `GET /v1/realms/{id}/members/me`. An accepted request alone cannot establish settlement.

If startup fails before the driver, record the first diagnostic and that no persona was provisioned.
Distinguish [shared admission](../../development/stack/walks.md#walk-stacks) from
[Auth startup](../../../services/auth/README.md#cost-complete-stack-startup-coordination). If the
website bearer receives `401 invalid_credentials` from Kernel, mark J05, J10, J11, J15, J16, J17 and J19
unreached where they depend on that bearer. Continue Auth-only and anonymous reads. Record the ending cause for every unobserved
case after an interruption.

## Post-seed API capture

Use the [original three API cases](../../research/accounts-post-seed-api-capture-codex.md) on one
admitted, seeded runtime. The stack owner provides `REZICS_API_CAPTURE_HANDOFF` with the current
slot, full revision, exact Web, issuer, Auth and Kernel loopback origins, completed seed result
and matching private key, binding and local recovery-delivery paths. Keep those values outside
the report. Run the following inside that environment.

```sh
bun apps/web/scripts/accounts-journey-walk.ts --api-capture --journey=J03 --journey=J04 --journey=J10
```

Select one case or repeat the option. Omitting it selects all three. Use a newly registered ordinary
human for each. Continue after a sibling failure and record the source revision, runtime revision and
seed-result hash. Missing setup yields no result for an unreached API phase. A focused capture cannot
qualify the browser journey.

For focused credential replacement and Website revocation, use the ordinary Auth fixture on an admitted native
walk with `REZICS_WALK_AUTH_FIXTURE=1`. The fixture verifies discovery at the slot issuer and completes public
signup, login and a native session read for an independent human before the selected cases create their own accounts.
The capture binds that completed fixture to the slot and observed Git revision. Commerce stays unconfigured and
the walk does not run development showcase provisioning or catalogue imports.

| Selection                    | Required phases                                                                                                                                                             |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recovery (J03)               | Sign up and sign in. Start recovery, receive the actual private delivery and finish recovery. Try both passwords and read with the original session.                        |
| Credential replacement (J04) | Sign up and sign in. Stage, approve and apply the same effect under the original subject and session binding. Inspect password and current-session consequences separately. |
| Website revocation (J10)     | Obtain website OAuth authority. Read with the original Kernel bearer, revoke its refresh family, then repeat the Kernel read with that same bearer.                         |

Record elapsed time, reached phase, first failing operation, allowlisted public response codes/shapes, request-field
names and presence, authority relationships and native readbacks. Keep passwords, credentials, proofs, assertions,
raw private keys and fixture contents private. Trusted internal diagnostics become causal evidence only when the
runtime owner can correlate them to the actual request. Nearby log lines are insufficient. A response status alone does
not locate a service defect. In particular, a successful revocation response does not establish the original
family or Kernel-authority consequence without the formerly admitted bearer readback.

Recovery and credential replacement qualify a stale password or session refusal only on Auth HTTP 401 with
`authentication_denied`. Overload, transport errors and missing runtime prerequisites leave the evidence unknown.
The replacement session read must include the native current-session marker.

For Website revocation, require discovery from the configured issuer and refuse a mismatched issuer or missing
`revocation_endpoint` before sending the refresh token. Send the six form fields `client_id`, `client_assertion_type`,
`client_assertion`, `resource`, `token` and `token_type_hint=refresh_token` without browser Origin or cookies.
The capture request cases in `apps/web/scripts/accounts-journey-walk.test.ts` cover the form.
[Auth security tests](../../../services/auth/test/website-security.test.ts) cover resource refusal
and family invalidation.

Transport failure or overload during revocation or its required readback leaves the result unknown. If the
revocation response caused the uncertainty, the capture attributes it to revocation after the diagnostic readback.
The admitted ordinary Auth walk can record the last native revocation stage and allowlisted provider result from
that exact response. Its loopback diagnostic does not enter the public response contract or carry request values.

[Guarded recovery](../../../services/auth/README.md#guarded-human-recovery),
[trusted account effects](../../../services/auth/README.md#trusted-account-effects),
[website endpoints](../../../services/auth/README.md#endpoints) and
[source diagnostics](../../../services/auth/README.md#source-diagnostic-emission) retain native behaviour and authority.

Use real Auth and Access recovery with private initial fencing and delivery. Measure setup,
registration, request, delivery and restart under the individual
[guarded recovery budgets](../../../services/auth/README.md#guarded-human-recovery).
Bind the command pool and restart children to the same dedicated
[receipt ring](../../../services/kernel/README.md) before registration. A generic five-second
timeout by itself cannot determine a recovery result. Collect independent failures using the
owning Kernel check. Attribute a setup ordering error to capture, a startup failure to the stack,
and a demonstrated service error to Auth or Access.

## What fixture checks can establish

- Login, signup, recovery and step-up page fixtures exercise mounted pages with issuer responses.
  Web's `session.test.ts` uses a fixture provider. Verify persisted registration through Home,
  real challenge and recovery delivery, passkey support and integrated browser behavior separately.
- `createAuthDeployment` binds native delivery and challenge ports, callback destinations and page
  configuration. The [operation client](../../../services/auth/test/auth-page-operation-client.test.ts)
  and [website client](../../../services/auth/test/website-client.test.ts) cases require persisted
  destinations and refusal of the retired callback. Share `AccountOperation.operationKey` across
  the host and durable approvals, including revoke and transfer acceptance.
- Copy the once-migrated Kernel template. Register SQL modules before installing native History and
  its event catalogue. In isolated Auth composition bind the dedicated receipt ring to the actual
  Access pool. Persist the workflow request, bind provisioning receipts to the locked reservation
  and finish expired registration before owner erasure. Capture the first actual step failure as
  the cause and retain the original Access error on the child stream.
- Exercise failed launch followed by recovery, close during launch, sequential startup, cleanup
  failure and late completion. Await launch settlement and release the DBOS owner on failure or
  explicit close. Close is idempotent. Preserve the first error. A late cleanup cannot stop or
  clear a successor.
- The [native account workflow outcomes](../../../specs/native-account-workflow-outcomes.test.ts)
  govern the lifecycle. The managed-account walk reuses the stack persona and public signup, uses native Auth HTTP,
  runs native work before starting Vite and uses the host's Kernel plus one Chromium process.
  Keep catalogue import, duplicate persona assembly, OpenSearch and the additional worker out
  of this focused walk. The complete seeded walk has different prerequisites.

## Original journey census

At `70f7c7e9c7fc6ff08025044be46763221763f9d3`, the original run marked 12 of 19 paths successful.
Recovery returned HTTP 503 during completion. Credential replacement refused the effect with
HTTP 403 and `not_applied`. Website revocation returned HTTP 400 `invalid_request`. Both follow
paths lacked a public agent Subject. The protected member read returned 404, blocking the later
ban case. The slowest failing path took 32.579 seconds. Classify these by the reached operation.
In particular, the 503 cannot establish refusal of a stale credential.

An earlier managed-account attempt stopped at organization creation with HTTP 503
`account_operation_denied` and `effect_status: not_applied` after readiness and developer token
setup. Other attempts exceeded the 6 GiB fixture budget while duplicating services and provisioning.
Those attempts cannot qualify the managed lifecycle. Record a fresh result for the revision under
review. A preference read, retained attribution or open/closed response in isolation cannot prove
send-time eligibility, erasure or operation discovery.
