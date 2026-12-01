# Finding sites and shared components in Storybook

Inspected 2026-11-30. The question was whether a reviewer could find the current public Realm and Zone
directories, open a concrete example by name and learn which component to use for a discovery entry.

## REZICS observations

The published index at revision `45cc35a7605` had 4,920 stories, with 4,858 tagged for the sidebar.
The Game Zone kept Home, Catalogue and its other destinations under one name. The Realm area grouped
stories by claims, membership, appearance and publication. The populated Readers Across Languages home
was a state of a generic Space story. Both named directory Zone groups opened an editorial preview under
Home and used Public Home for the current directory route. Static Reading Room and the retired combined
Explore appeared in the normal catalogue. The attached Realm Discovery doc described a Realm response
and list. The row and Zone directory tile used separate implementations.

The sidebar had no duplicate title and story-name pairs. Those checks did not detect the difference
between the label and the canvas it opened. A reviewer needs an entry by the site's name, its nearby
destinations and a link from each directory to the card contract. See the [published catalogue](https://storybook.rezics.com/)
and [directory scope](../scope.md#zone-and-realm-directories).

## Reference observations

| Reference                                                                                                                                                                                          | Observation                                                                                                                                                                                                                                                                                             | Application                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Storybook organization guide](https://storybook.js.org/blog/structuring-your-storybook/) and [11 sidebar configuration](https://storybook.js.org/docs/11/api/main-config/main-config-story-sorts) | The guide shows groups by use and recommends visible examples of what an item does. The pinned configuration distinguishes title order from story name order.                                                                                                                                           | Give the default Home the first story position and name the rest for routes and outcomes. Preserve the permalink for each continuing outcome when its group moves. |
| [GOV.UK Navigate a service](https://design-system.service.gov.uk/patterns/navigate-a-service/)                                                                                                     | The task guide links to the navigation components it uses and explains the placement of related actions. The guidance and links were readable at 1280 and 390 pixels.                                                                                                                                   | Link a directory workflow to its shared card and link the card examples back to the two implemented uses.                                                          |
| [USWDS Card](https://designsystem.digital.gov/components/card/)                                                                                                                                    | One Card reference shows a summary that leads to a destination, in both default and horizontal flag layouts. Both examples appear in the same guide at 1280 and 390 pixels.                                                                                                                             | Teach one discovery component with compact Realm and tile Zone cases. Keep grouping, paging and source visibility with the callers.                                |
| [BBC Simorgh Home Page stories](https://github.com/bbc/simorgh/blob/bf40a304159afd776e1257d8bebc35be6280ea82/src/app/pages/HomePage/index.stories.tsx)                                             | The pinned source supplies service-specific Home fixtures to the actual page with shared preview context. The public Storybook preview did not load in the reference browser session. The source is [Apache-2.0](https://github.com/bbc/simorgh/blob/bf40a304159afd776e1257d8bebc35be6280ea82/LICENSE). | Use an installed-contract fixture and the actual route tree for the named Realm. Keep the same identity and downstream data through the connected journey.         |

The named route example answers what can I open and where can I go. The component reference answers what
can I reuse and where is it used. The project uses both, joined by Overview links and sidebar search.
The two directory inventories and route authorization stay with the product owners.
