# Choose Storybook examples and controls

[Storybook catalogue](../storybook.md)

## Choosing Storybook features

Use typed CSF and stable IDs. Share defaults through args and providers through decorators.
Set up and clean up fixtures per story. Give each independently reviewed outcome a named story
and use Controls for variations.
[Story format](https://storybook.js.org/docs/writing-stories/component-story-format),
[decorators](https://storybook.js.org/docs/writing-stories/decorators),
[interaction tests](https://storybook.js.org/docs/writing-tests/interaction-testing).

Storybook 11 recommends CSF 4 factories for typed composition. When changing a story family to use them, verify its
index, Docs/source and browser tests together. Use the installed `migrate --list` and `doctor` for supported mechanical
changes and version diagnostics. Review codemod output and check IDs before landing it.
[Migration guide](https://storybook.js.org/docs/11/releases/migration-guide),
[CLI options](https://storybook.js.org/docs/api/cli-options).

| Tool | Use in REZICS |
| --- | --- |
| [Args](https://storybook.js.org/docs/writing-stories/args) and [Controls](https://storybook.js.org/docs/essentials/controls) | Describe inputs with `argTypes`. Map scalar presets to large fixtures. Keep controlled inputs in sync with `useArgs`. |
| [Actions](https://storybook.js.org/docs/essentials/actions) | Record meaningful payloads with `fn()`. Assert expected callbacks in `play`. |
| Fixtures and [loaders](https://storybook.js.org/docs/writing-stories/loaders) | Use `PageStory`, recordings and fake Kernel responses for routes. Prepare async data in loaders. Isolate dependencies with [module mocks](https://storybook.js.org/docs/writing-stories/mocking-data-and-modules/mocking-modules). Use [network mocks](https://storybook.js.org/docs/writing-stories/mocking-data-and-modules/mocking-network-requests) where the catalogue supports MSW. |
| Toolbar and [globals](https://storybook.js.org/docs/essentials/toolbars-and-globals) | Change theme, locale, [viewport](https://storybook.js.org/docs/essentials/viewport) and [visitor](preview.md#visitor). Keep permissions, records and [image choices](../../../fixtures/storybook/README.md) in the story. Check transparent art against different [backgrounds](https://storybook.js.org/docs/essentials/backgrounds). |
| [Measure and Outline](https://storybook.js.org/docs/essentials/measure-and-outline) | Inspect spacing and bounds or [highlight an element](https://storybook.js.org/docs/essentials/highlight). Reproduce regressions with an assertion or capture. |
| [Autodocs](https://storybook.js.org/docs/writing-docs/autodocs) | Document stable APIs and examples. Explain workflows, tradeoffs or fixture sources in [MDX](https://storybook.js.org/docs/writing-docs/mdx). Show reusable source in the [Code Panel](https://storybook.js.org/docs/writing-docs/code-panel). |
| Index, [tags](https://storybook.js.org/docs/writing-stories/tags) and sharing | Browse by sidebar name. Share exact index IDs, revision, args and globals. [Compose](https://storybook.js.org/docs/sharing/storybook-composition) the UI catalogue. Add [embeds](https://storybook.js.org/docs/sharing/embed) or [design links](https://storybook.js.org/docs/sharing/design-integrations) when helpful. |
| `play` and [Interactions](https://storybook.js.org/docs/writing-tests/interaction-testing) | Use accessible locators, await actions and assertions, then inspect the steps. Run selected stories in a browser with [Vitest](https://storybook.js.org/docs/writing-tests/integrations/vitest-addon). Reuse setup in outside tests with [portable stories](https://storybook.js.org/docs/api/portable-stories/portable-stories-vitest). |
| [Accessibility](https://storybook.js.org/docs/writing-tests/accessibility-testing) and [visual tests](https://storybook.js.org/docs/writing-tests/visual-testing) | Review axe findings, keyboard use and focus. Capture stable browser widths. Reserve [snapshots](https://storybook.js.org/docs/writing-tests/snapshot-testing) for small structural contracts. Use [coverage](https://storybook.js.org/docs/writing-tests/test-coverage) to spot missed paths. |

Choose addons for the review. Follow the [verification workflow](../verification.md) to select and
record browser, visual and native checks.
