# What did the other shopper buy?

[Current contract](../../capabilities/catalogue/recipes.md#compare-two-shopping-files)

Two shoppers save copies of the same list before going to different shops. One buys
carrots. The other checks off lentils and parsley and adds a tart. When they meet,
both want to know what is left. An unchecked box in a file might mean “I didn't buy
this” or “I returned this”. Neither copy records when that happened.

## Three ways to carry purchases

These observations come from public guides and source code. I did not join a household
or run a live synchronization session.

- [Tandoor's shopping guide](https://docs.tandoor.dev/features/shopping/#sharing-autosync)
  lets a shopper share a list with another user. Checks in viewing mode propagate to
  other clients with that list open, at a configurable interval. This is useful in
  the aisle, while somebody can still put an extra purchase back.
- [Paprika 4 for iOS](https://www.paprikaapp.com/help/v4/ios/groceries/#markingitemsaspurchased)
  lets a tap reverse a purchase and lets a shopper inspect hidden purchases while
  keeping the To Buy filter. Its grocery sharing action sends a plain text list.
  A readable reminder is useful at checkout. Two lines saying “carrots” give us
  no basis to transfer a check from a filling to an optional topping.
- In [Mealie at 4058f88d, AGPL v3](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/LICENSE),
  [bulk updates](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/mealie/services/household_services/shopping_lists.py#L358-L444)
  keep omitted recipe references and restore list references after unchecking.
  The [helper](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/mealie/services/household_services/shopping_lists.py#L238-L269)
  looks up stored items by ID to identify those transitions. Our two files have no
  such shared record. Even an identical statement can appear in two pastry versions.

## The choice in a local file

Keep the shopping list as the place to compare both copies. Show only the purchase
changes for an exact shared dish. Let the shopper accept either direction independently.
A conflict can explain why a dish stays as it is while leaving another dish available.
Do not let the same title, a rounded amount or an equal total number stand in for
the saved recipe and all its retained uses.

A manual total can span three dishes through two different ingredients. Importing two
of those dishes might leave a plausible total that was never reviewed. Start with one
dish, follow every total it touches, then check the other dishes reached that way.
Take that set intact or leave it out. One file holds at most eight dishes. Each walk
visits each reached group once, even if a dish contributes multiple rows. This conservative
rule can also leave an independent purchase on a grouped dish for manual checking.

## A local return visit

In the Web cooking checklist, the synthetic shopper saved Harbor soup for five and
the Dinner tart in B. The other file also used B for a different version called
Buffet and added the Picnic tart in A. Previously the first duplicate soup stopped
the whole import, hiding even the new dish.

1. In **Shopping list**, use **Open JSON** on the first file while the list is empty.
   Turn on **Still to buy** and open the second file. Inspect the three differences
   for the soup, including the purchased carrots hidden by the filter. Cancel and
   reopen to start over.
2. Select lentils and parsley. Leave the proposed reversal of the carrots alone.
   Compare Buffet with Dinner and keep Dinner. Expand the Picnic check count to
   read the optional glazed topping and its almond note. Select Picnic.
3. Apply one new dish and two purchase changes. Save the result. Reopen it to
   see three purchases across seven uses. Repeating the partner file leaves only
   the disputed carrot check available. It cannot add a second Picnic.
4. With eight dishes already on the list, try adding Picnic and a purchase. Reduce
   the selection to the purchase after the size warning, then apply and save.

## When to choose a shared list

Suppose both shoppers are about to pay for the last expensive ingredient. Even an
exact comparison after they return cannot prevent buying it twice. If the goal is
to see a purchase at the other till while it can still be reversed, choose a shared
list with timely updates and agree who will buy it. Local files are useful when
the goal is to agree what remains after separate trips.
