# Work buyout: unpublished benefit contract

Status: the private native composition can create and quote an exact Work offer, capture the accepted order,
and use the existing Checkout settlement path to grant or revoke its durable buyer-home entitlement.
The composition is installed explicitly with an owner-approved seller, Work, programme and sale phase.
It uses the existing selling and purchases gate authorities, exact caller scopes and normal resource authorization.
Semantic must recognize the offered identity as the current readable Creative Work. The seller chooses the price,
and the buyer accepts the returned offer revision with the recorded currency, unit, tax terms and programme.

Only that private composition can claim a Work checkout refresh. Claim the order revision before reading fresh
loopback provider evidence. The issuing executor requires the original test-mode snapshot to apply it and marks
order updates as test-only. Ordinary workers cannot claim these orders.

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

That candidate establishes the independent Content source-consent boundary with fixture rights and a seeded grant.
The private checkout witness in `test/commerce/private-work-preorder-native.test.ts` creates its grant through the
order and the existing loopback fake provider. The same resolved payment and purchase replay retain one order,
movement and entitlement. The acquisition slot is keyed by buyer, Work and programme across sale phases. A full
refund revokes that entitlement while the paid receipt keeps its original price and Early Access terms.

The private commands are absent from HTTP and default worker composition. They accept only the existing loopback
test provider for Work creation and settlement. Ordinary Commerce HTTP reads conceal the test Work rows, and the
native sales and payout consumers exclude their simulated financial evidence. The Work-home programme reader
still requires the exact current assignment and its separately provisioned publisher authority. The test provisions
those rights for real native source targets, then checks that the purchase covers a later assigned chapter and
loses that coverage after refund.

The protected reader now composes [Content's private placement and body disclosure](../content/hosted-source-access.md#private-work-placement-and-reading)
with the exact native buyer grant and Work assignment. The regression exercises the original and later canonical
chapter bytes using the same settled order, rejects a different admitted account, and denies both chapters after
provider refund. The ordinary Post route continues to conceal the source. Placement and publisher rights are
fixture-provisioned. The composed native checkout regression passes with the isolated PostgreSQL
fixture and loopback payment provider.
