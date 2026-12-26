# Finding a site and its shared components in Storybook

[Current contract](../../../apps/web/.storybook/README.md#sidebar-organization)

Compare the owner of an example with the route a reviewer uses to find it. [Current catalogue](../../../apps/web/.storybook/README.md)

## Reference observations

| Reference | Observation | Application |
| --- | --- | --- |
| [Storybook organization guide](https://storybook.js.org/blog/structuring-your-storybook/) and [11 sidebar configuration](https://storybook.js.org/docs/11/api/main-config/main-config-story-sorts) | The guide shows groups by use and recommends visible examples of what an item does. The pinned configuration distinguishes title order from story name order. | Give the default Home the first story position and name the rest for routes and outcomes. Preserve the permalink for each continuing outcome when its group moves. |
| [GOV.UK Navigate a service](https://design-system.service.gov.uk/patterns/navigate-a-service/) | The task guide links to the navigation components it uses and explains the placement of related actions. The guidance and links were readable at 1280 and 390 pixels. | Link a directory workflow to its shared card and link the card examples back to the two implemented uses. |
| [USWDS Card](https://designsystem.digital.gov/components/card/) | One Card reference shows a summary that leads to a destination, in both default and horizontal flag layouts. Both examples appear in the same guide at 1280 and 390 pixels. | Teach one discovery component with compact Realm and tile Zone cases. Keep grouping, paging and source visibility with the callers. |
| [BBC Simorgh Home Page stories](https://github.com/bbc/simorgh/blob/bf40a304159afd776e1257d8bebc35be6280ea82/src/app/pages/HomePage/index.stories.tsx) | The pinned source supplies service-specific Home fixtures to the actual page with shared preview context. The public Storybook preview did not load in the reference browser session. The source is [Apache-2.0](https://github.com/bbc/simorgh/blob/bf40a304159afd776e1257d8bebc35be6280ea82/LICENSE). | Use an installed-contract fixture and the actual route tree for the named Realm. Keep the same identity and downstream data through the connected journey. |

The named route example answers what can I open and where can I go. The component reference answers what
can I reuse and where is it used. The project uses both, joined by Overview links and sidebar search.
The two directory inventories and route authorization stay with the product owners.
