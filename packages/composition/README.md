# @rezics/composition

Composition describes a page using a closed set of components. The same document format works
for a Subject’s default view, a Zone template and a Zone page. A renderer chooses the implementation
of each component. A document cannot supply executable code or choose an arbitrary data request.

## Start with a page

A document stores its children in declared slot props. This shape works with Puck.
The package itself depends on neither Puck nor React.

```json
{
  "root": { "props": {} },
  "content": [{ "type": "Stack", "props": { "id": "stack-1", "gap": "md", "children": [] } }]
}
```

Only `root` and `content` are allowed at the top level. The root has exactly `props`.
Each component has `type` and `props`. Extra fields, including Puck’s `zones`, are rejected.

`props.id` matches `^[A-Za-z0-9_-]{1,64}$` and is unique across the document. Component types
come from a registry built with `defineRegistry`. Each component's props are a closed object
and never declare `id`. A slot is a prop that holds an array of child nodes; its name cannot
also be a data prop. Every declared slot is present as an array.

## Find the owning decision

| Task                                             | Guide                                                                                     | Code                                                                     |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Publish a page or a Zone starter                 | [Document validation, language and safety](validation.md)                                 | [Validator](src/validate.ts), [Zone configuration](src/zone.ts)          |
| Add a component or choose a slot                 | [Platform registry](components.md), [Subject data](components.md#subject-data-components) | [Registry](src/registry.ts)                                              |
| Load lists or dependent documents                | [Read planning and limits](reads.md)                                                      | [Planner](src/reads.ts), [document selection](src/documents.ts)          |
| Change the page chosen for a route, Type or base | [Profiles and view resolution](profiles.md)                                               | [Resolver](src/profile.ts), [platform templates](profiles/platform.json) |

## Compare disclosed records

[`@rezics/composition/analysis`](src/analysis.ts) groups two ordered inputs by a key supplied
by the caller. Keep the original occurrences and disclose each side before alignment.
The [Subject model](../../apps/web/src/features/catalogue/subject-comparison/model.ts) chooses
linked or scalar keys. The [edition reader](../../apps/web/src/features/catalogue/literary-reader/edition-chapters.tsx)
uses Chapter identity and keeps positions. See [Index & Analytics](../../docs/capabilities/catalogue/entity-analysis.md)
for the scope of conclusions.

## Validate before reading

Use the [public entry](src/index.ts) in Node, Workers and browsers. Keep Node built-ins out of
the runtime import graph. Reading routes can use [`@rezics/composition/display`](src/display.ts)
for locale selection, view names and display constants.

```ts
import { planReads, platformRegistry, validateComposition } from '@rezics/composition';

const page = {
  root: { props: {} },
  content: [{ type: 'Stack', props: { id: 'stack-1', gap: 'md', children: [] } }],
};
const violations = validateComposition(platformRegistry, page);
if (violations.length === 0) {
  const { reads } = planReads(platformRegistry, page, { subject: null });
  console.log(reads); // An empty Stack needs no data reads.
}
```

The validator reports pointers into the input. The planner returns descriptors and node bindings.
[Kernel presentation](../../services/kernel/src/presentation/README.md) owns admission, authorization
and execution. For a concrete Subject, plan with its current page context.

## Verify a change

Run `bun run --cwd packages/composition check` from the repository root. It checks formatting,
types, tests and schema freshness. If the registry changes the wire shape, regenerate the
[closed schema](schema/composition-v1.schema.json) with `bun scripts/schema.ts` inside this package.

Check the [public entry](test/public-entry.test.ts) and [isomorphic imports](test/isomorphic.test.ts).
For a behavior change, follow the guide to the corresponding validation, planning or profile case.
Verify routing and rendering with the consuming application.
