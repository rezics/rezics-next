# Work buyout: unpublished benefit contract

Status: typed terms and exact delivery-binding foundation only. No public endpoint, provider request,
purchase effect, entitlement storage, or Access decision uses this contract yet.

- The buyer acquires an account-bound benefit for a specific Work and immutable sale programme,
  not a locale, catalogue, chapter, or edition. Use the same acquisition scope as a programme
  graduates from Early Access to complete. Preserve phase and terms in the exact offer revision
  and order consent; do not rewrite prior consent or charge that buyer for the transition.
- A purchased programme can admit future eligible releases and translations without issuing new
  grants. Work identity comes from Semantic; an explicitly authorized and current programme
  assignment is needed for each Content publication. A catalogue's discoverability from a Work,
  shared title, language code, and ordinary subject association do not establish sale rights.
- Buyer-home ownership and revocation, Work-home programme authority, and the selected Content
  home's publication, occurrence, immutable chapter body and final Access checks are separate.
  Validate those facts via bounded owner reads with the live request and existing fences; do not
  hold a checked-out client across a foreign owner read. Missing or ambiguous authority does not
  unlock anything. A successful binding comparison alone is not permission.
- Existing fixed Edition and single Post benefit terms are not migrated or expanded. Normal
  publication lifecycle, withdrawal, privacy and lawful takedown still apply. Preserve the
  receipt and distinguish temporarily unavailable content from a revoked buyer entitlement.

## Private evidence: future chapter and translation admission

An isolated native candidate `6459c8526d854a39f01dd16dc6e844c71a3d983e` ran
`test/commerce/work-buyout-protected-source-native.test.ts` on registered host B: one test, 35 assertions,
native exit 0. The fixture seeds one Early Access Work grant, creates the original and translated private
sources through Content's native boundary, checks both owner proofs before and after a later chapter,
withdraws the translation separately, and denies the remaining buyer proof after refund.

This positively tests a boundary, not the whole user journey: the fixture seeds the grant instead of paying through
a Work order, and the proof does not serve protected chapter bytes to a reader. Finish the real private
offer → deterministic settlement → durable Work grant and Content's final protected-body read before claiming
a buyer can prepay for a serial and automatically read the new chapter. Keep provider ingress and public routes
closed; one native test is not release admission.
