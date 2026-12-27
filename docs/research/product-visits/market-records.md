# Can the reader identify two records from the same minute?

[Current contract](../../products/economy/exchange.md#trace-a-fill)

**Keep the Spot table for comparison and the [Predictions](../../products/economy/predictions.md#follow-a-position)
timeline for inspection.** These private test reads support different conclusions. A reader can
distinguish observations with identical evidence. A settled trade row alone cannot identify a
particular order.

## What the examples show

The [USWDS table examples](https://designsystem.digital.gov/components/table/) show four rows
with title, description and year in both compact and stacked layouts. The compact
version keeps years in a column. Stacking keeps the description close to its document. The guide
recommends aligning comparable numbers and considering scrolling or stacking at narrow widths.
[USWDS 3.14.0 styles](https://github.com/uswds/uswds/blob/v3.14.0/packages/usa-table/src/styles/_usa-table.scss)
separate these variants. See the [public domain terms and exceptions](https://github.com/uswds/uswds/blob/v3.14.0/LICENSE.md).

In the [Ministry of Justice example](https://design-patterns.service.justice.gov.uk/components/timeline/examples/default)
the first five events run from 14 June back to 21 May. Visible times stop at minutes even
though the underlying timestamps include seconds and fractions. The [guide](https://design-patterns.service.justice.gov.uk/components/timeline/)
marks the component for review and distinguishes history from progress and navigation. Its
[MIT-licensed 13.1.0 template](https://github.com/ministryofjustice/moj-frontend/blob/82e4c368c171e606b43fb38f11939d7d03f729d5/src/moj/components/timeline/template.njk)
groups each event label, timestamp and description while following the supplied list order.

## Apply the patterns to the private Web reads

**Spot.** Open an instrument with a selected order. In **Settled trades**, compare the local
time and offset, execution price and lots under shared headers. A narrow reader can wrap the
time while keeping both numbers aligned. Repeating three labels per record pushes times apart.
Sorting a single page would break comparison across the cursor. The next page keeps the order
and its list position and returns focus to the table heading.

The [Spot reader](../../../services/kernel/src/economy/storage/spot-store.ts) returns microseconds
but omits the tie-breaking fill ID. In the synthetic history, two rows with the same price and lots at
07:24:09.500001 and 07:24:09.500000 UTC collapse under millisecond formatting. Preserving all six digits separates
them. If both stamps were exactly equal, even this table could not prove a match. Keep both
occurrences. Only the order's own fills and admitted statement links provide that trail.

**Predictions.** Open the admitted market address. Read each observed outcome with its market
time and source, then open the digest and close it in place. The
[observation reader](../../../services/kernel/src/economy/prediction/store.ts) supplies up to
32 records in ascending time and ID order. Preserve that order. A long reference needs the width
of its item. In the synthetic example, records two and three share even their millisecond time,
source, result and digest. A short observation ID distinguishes them before expansion and the
full ID remains available inside. The decision stays separate from the observations.

The [Web stories](../../../apps/web/src/stories/commerce/economy/private-economy.stories.tsx)
use synthetic records. Neither example establishes native host support or changes admission.
