# Wish alerts on this device

On an exact Game, Release or asset open the wish controls and **Alerts on this device**.
A [rule](../../../apps/web/src/library/wish-alerts/rules.ts) belongs to the signed-in reader in
this browser. Preview it before subscribing. A wish, a play state and a rule can each exist
independently. Removing one leaves the others alone. To change the check interval, cancel an
alert or remove a delivered result, open **Inbox** on the same device.

Game-wide and language-pack checks require Advanced Search. Single-release checks read
the exact record directly.

- **Release** requires a cited full stage. **Demo** needs its own cited stage. Check inclusive
  UTC days on that release. A full release without an explicit start can use its exact publication
  day. An undated demo cannot establish current availability. Access terms still apply.
- **Language pack** requires a Package Release of that kind, declaring the selected language
  and an explicit compatibility or distribution link to the chosen Game or Release.
- **Price** matches a current unowned offer by kind, offer ID, product, exact target,
  version, full license, contents, dependencies, settlement asset and scale. A match points
  back to the offered version even when you started on a product. An updated price and its
  listing stamp can change while those facts remain fixed. A new license needs a new rule.
  The limit includes equality and scheduled reductions. Distribution markets in the Catalogue
  do not establish regional shop pricing. An unknown region never satisfies a regional rule.
  An alert is independent of a checkout quote, entitlement and payment.

[Checks](../../../apps/web/src/library/wish-alerts/observe.ts) resume while Web is open in a
visible signed-in tab. An indexed due queue admits three rules per pass. Each price check
reads a fresh shop page and verifies browse access before and after the read. Each Game
check follows at most three candidates and preserves a continuation if needed. A match
requires a fresh read of the target and selected record. Hiding the tab, replacing the reader
or changing permissions retires pending work. Delivery rechecks current permissions.

A versioned IndexedDB transaction admits one delivery per subscription. A late result cannot
replace a newer schedule, repeat a delivery, or recreate a canceled subscription. Other open
Inboxes receive only a refresh signal and read their own account's rows. These local notices
have separate paging from account notices.
They do not contribute to the account unread count. Clearing site data removes these rules.
No check runs on a closed device. No email, push or message is sent.
