# Private provider payment profile

The Stripe port requires explicit private test wiring, a test key, an exact provider namespace and direct mode.
It uses card-only [SetupIntents](https://docs.stripe.com/api/setup_intents) with `usage=on_session`. Native
Commerce records the buyer's affirmative terms before starting setup and authorizes the settings display.
Stripe's `allow_redisplay` governs saved method selection in Checkout and Elements. The settings handoff
uses the exact SetupIntent and hosted card fields. [Private consumer settings](../../../../docs/capabilities/economy/commerce.md#private-consumer-commerce)

Before provider I/O, persist the buyer-home scope, attempt time and exact request operands. Customer creation
correlates by native profile revision and namespace. Setup creation correlates by native setup attempt and bound
Customer. Use the original idempotency key and operands during the first 23 hours. After that, an unresolved Customer
can be recovered from one exact positive metadata search result. Empty or ambiguous search results leave recovery
unresolved. The known SetupIntent locator can be read after the creation window. A lost SetupIntent locator
requires provider-side reconciliation after that window.

The adapter retrieves the exact SetupIntent and verifies its test mode, Customer, usage and native metadata.
The owning method then requires its own exact test-mode attachment evidence. Persist only the provider IDs and
native evidence. Keep both the ephemeral SetupIntent client secret and the card summary out of durable records.
Provider metadata contains opaque operation and profile IDs.

Method removal retrieves the exact attached card before calling Stripe detach. A retry can observe the same
PaymentMethod's terminal detached state, so a lost acknowledgement needs no second detach. Customer erasure
validates the exact active Customer metadata before deletion and accepts an exact terminal deleted Customer
when resuming an interrupted erasure. [Stripe detach semantics](https://docs.stripe.com/api/payment_methods/detach)
