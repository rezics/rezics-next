# Private provider payment profile

The closed Stripe port can create a test Customer, create a SetupIntent and read the exact SetupIntent. It requires
explicit in-code test wiring, a test key, a configured matching provider namespace, and direct (not Managed Payments)
mode. No current server composition opts in. Setup uses [Stripe SetupIntent](https://docs.stripe.com/api/setup_intents)
with `usage=on_session`; setup success neither posts a charge nor grants recurring billing or method redisplay.

Each write assumes an already authenticated actor and durable buyer-home attempt. Persist the first provider attempt
time and immutable provider request operands before I/O. Customer creation correlates by native profile revision.
Setup correlates by an independent native setup attempt and the exact captured Customer, with explicit on-session
consent. IDs must be on the buyer route. A repeat must use the original idempotency key and operands for at most 23
hours; after that, unresolved creation must enter recovery instead of blindly creating a second resource. The
port does not infer that a successful redirect proves setup: retrieve the exact SetupIntent and compare current
signed-in owner admission and its provider scope before recording completion. The setup client secret is an
ephemeral handoff only; never log or persist it. Provider metadata contains opaque operation/profile IDs, not buyer
contact or card data.

Before composing this port into an admitted handler, provide the buyer-home binding and attempt journal,
revocation/erasure, cross-account tests, SetupIntent confirmation and exact terminal recovery. Add/remove/list and
redisplay need their own current provider evidence and consent. Existing Checkout buyer/order creation does not call
these methods and the direct port cannot be enabled through environment configuration.
