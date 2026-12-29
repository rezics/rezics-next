# What to reuse from existing editors

[Current contract](../../capabilities/creation/editor.md)

These upstream examples address key bindings, selection, long documents and recovery. Use the [editor contract](../../capabilities/creation/editor.md) to find the implementation that owns each decision.

## References ranked by the job they solve

### Complete document workflow: Docmost and Outline

Docmost is the closest primary reference for a modern knowledge document experience on React and Tiptap. Its editor component tree separates fixed and floating tools, slash commands, search/replace, tables, media, mentions, code, diagrams and document navigation. This is a better product completeness reference than an isolated formatting demo. Its actual user settings include page width, a fixed-toolbar preference and default edit mode; the fixed-toolbar setting is marked experimental in the inspected source.

Read: [editor component tree](https://github.com/docmost/docmost/tree/844828e285240f989065673ceaa3dc452f3082f2/apps/client/src/features/editor/components), [full editor](https://github.com/docmost/docmost/blob/844828e285240f989065673ceaa3dc452f3082f2/apps/client/src/features/editor/full-editor.tsx), [toolbar preference](https://github.com/docmost/docmost/blob/844828e285240f989065673ceaa3dc452f3082f2/apps/client/src/features/user/components/fixed-toolbar-pref.tsx), [width preference](https://github.com/docmost/docmost/blob/844828e285240f989065673ceaa3dc452f3082f2/apps/client/src/features/user/components/page-width-pref.tsx) and [edit-mode preference](https://github.com/docmost/docmost/blob/844828e285240f989065673ceaa3dc452f3082f2/apps/client/src/features/user/components/page-state-pref.tsx).

Outline is an equally valuable workflow and interaction reference. The inspected editor uses ProseMirror directly; it should not be described as a drop-in Tiptap component. Its source separates formatting, block, table, row, column, image and attachment menus. User preferences include document statistics, code line numbers, comment markers, separate versus seamless editing and smart text. These are useful examples of user choices affecting the writing environment rather than only developer configuration.

Read: [editor](https://github.com/outline/outline/blob/4554494ed88f66a12459cc6ab4dd1c8c9d551bf9/app/editor/index.tsx), [menus](https://github.com/outline/outline/tree/4554494ed88f66a12459cc6ab4dd1c8c9d551bf9/app/editor/menus) and [preferences](https://github.com/outline/outline/blob/4554494ed88f66a12459cc6ab4dd1c8c9d551bf9/app/scenes/Settings/Preferences.tsx).

Docmost core is AGPL-3.0 with separately licensed enterprise paths. Outline's inspected source is BSL-1.1 with an additional-use restriction. Both remain primary behaviour references; implementation strategy must account for the applicable source rights. Their application backends, permissions and persistence are not replacements for REZICS's existing owners.

### User preferences: AFFiNE and SiYuan

AFFiNE has an explicit typed editor settings schema. It distinguishes font family, custom font family, font size, full-width layout, document information, insertion affordances, new-document defaults, document-opening mode and code line numbers. This is particularly useful for designing a coherent preference model and defaults. Its underlying editor architecture differs from REZICS, so reuse the product separation and relevant patterns rather than adopting its document runtime as part of this work.

Read: [editor settings schema](https://github.com/toeverything/AFFiNE/blob/9c615502796516da5d0ff91bed1597b1476c7978/packages/frontend/core/src/modules/editor-setting/schema.ts). The repository licence identifies MIT-covered areas and exceptions for backend/native areas and incorporated components; check the exact file when adapting source.

SiYuan supplies the strongest inspected reference for detailed author control and keyboard customization. Its settings expose spellchecking, cursor context, block gutters, indentation, URL-paste conversion and numerous content-specific display choices. Its shortcut UI includes assigned/customized/unassigned/conflicting filters and reset behaviour. REZICS can adopt a much smaller set while preserving the underlying principle: settings are discoverable, explain their effect and can be reset.

Read: [editor settings](https://github.com/siyuan-note/siyuan/blob/be17ed1e0510bb6371cb8a162e16898a697fa118/app/src/config/tabs/editorTab.ts) and [shortcut settings](https://github.com/siyuan-note/siyuan/blob/be17ed1e0510bb6371cb8a162e16898a697fa118/app/src/config/tabs/keymapUi.ts). The inspected repository licence is AGPL-3.0. Its settings engine and editor runtime are not React/Tiptap components to install unchanged.

### React/Tiptap implementation: official UI and reactjs-tiptap-editor

The official [Tiptap Simple Editor](https://tiptap.dev/docs/ui-components/templates/simple-editor) is MIT-licensed and includes responsive formatting, lists, alignment, headings, images, links, search/replace and undo/redo. It is a useful maintained baseline for individual controls and mobile behaviour. The separate [Notion-like template](https://tiptap.dev/templates/notion-like-template) is a paid template; do not attribute its complete workflow to the free Simple Editor. Both can inform product behaviour, with different paths to obtaining or implementing code.

reactjs-tiptap-editor is the closest inspected source donor for the current React, Tiptap and shadcn stack. Its current 1.x API lets the host own the editor instance and compose controls, which is compatible in principle with a REZICS-owned schema. It has separate feature entry points and concrete table controls, resize support, search/replace, media, slash commands and other authoring tools.

Read: [1.x integration](https://github.com/hunghg255/reactjs-tiptap-editor/blob/496b84967ef58b85465edb1c4eae517de11fba73/docs/guide/getting-started.md), [table extension](https://github.com/hunghg255/reactjs-tiptap-editor/blob/496b84967ef58b85465edb1c4eae517de11fba73/src/extensions/Table/Table.ts), [table controls](https://github.com/hunghg255/reactjs-tiptap-editor/blob/496b84967ef58b85465edb1c4eae517de11fba73/src/components/Bubble/RichTextBubbleTable.tsx), [search/replace](https://github.com/hunghg255/reactjs-tiptap-editor/blob/496b84967ef58b85465edb1c4eae517de11fba73/src/extensions/SearchAndReplace/SearchAndReplace.ts) and [control configuration types](https://github.com/hunghg255/reactjs-tiptap-editor/blob/496b84967ef58b85465edb1c4eae517de11fba73/src/types.ts).

Its source is MIT-licensed. Nevertheless, importing every default extension would change the supported content model, visual primitives and CSS behaviour. The inspected package requests Tiptap `^3.33.0`, while REZICS pins `3.32.2`; integration must align workspace versions rather than introduce parallel incompatible copies. The guide's example version also trails its package metadata. Together with the public-demo failure, this makes it a promising source donor and integration candidate, not an already verified replacement.

Most of its configuration is a developer API. A host still has to supply the user's settings screen, persistence and reset behaviour.

### Block interactions: BlockNote and Plate

BlockNote has ready-made formatting, side menus, drag menus, suggestions, file panels and table handles, including a shadcn integration package. Study block discovery, movement, nesting, file operations and narrow-screen interaction. Its higher-level block model is not interchangeable with REZICS's existing document profiles.

Read: [React controls](https://github.com/TypeCellOS/BlockNote/tree/58a40d2f55553110266de6bd644026b863ae5445/packages/react/src/components), [formatting actions](https://github.com/TypeCellOS/BlockNote/blob/58a40d2f55553110266de6bd644026b863ae5445/packages/react/src/components/FormattingToolbar/FormattingToolbar.tsx) and [side menu](https://github.com/TypeCellOS/BlockNote/tree/58a40d2f55553110266de6bd644026b863ae5445/packages/react/src/components/SideMenu). The inspected core package is version 0.57.0 and declares MPL-2.0; XL packages have separate licensing. The [official terms](https://www.blocknotejs.org/legal/terms-and-conditions) distinguish these packages.

Plate provides a rich React component registry and editor kit over Slate. Its live editor was visually inspected. The useful reference is the command grouping, contextual controls, media, table, navigation and review interaction. Adapting these ideas does not require changing REZICS to Slate. The repository's Notion-like application template is separate from the public component registry.

Read: [editor registry](https://github.com/udecode/plate/tree/32e54c71582609ffbc8dd5fbb9618ac6fad11ffb/apps/www/src/registry/components/editor) and [editor kit](https://github.com/udecode/plate/blob/32e54c71582609ffbc8dd5fbb9618ac6fad11ffb/apps/www/src/registry/components/editor/plugins.ts). In particular, the file named [settings-dialog](https://github.com/udecode/plate/blob/32e54c71582609ffbc8dd5fbb9618ac6fad11ffb/apps/www/src/registry/components/editor/settings-dialog.tsx) explicitly identifies itself as demonstration-only and configures AI access/model choices. It is not evidence of a production editor-preferences subsystem. The root licence is MIT with package-specific exceptions.

### Additional useful references

Umo's open-source Vue 3/Tiptap 3 editor is useful for Chinese authoring, ribbon versus web-oriented controls, page options, zoom, outline, preview, theme and reset. Its source includes an actual theme menu backed by stored state, not just a theme prop. Study these user flows and adapt suitable extension logic; Vue controls need a React implementation. The inspected repository is MIT-licensed. The documentation also covers Next, Mobile and Server products, whose advertised features must not be assumed to belong to this open-source edition. Read [repository introduction](https://github.com/umodoc/editor/blob/aec4e45f6ea99ea94f878e638a9535c378a01baa/README.md), [default options](https://github.com/umodoc/editor/blob/aec4e45f6ea99ea94f878e638a9535c378a01baa/src/options/config/index.js), [view controls](https://github.com/umodoc/editor/tree/aec4e45f6ea99ea94f878e638a9535c378a01baa/src/components/menus/toolbar/view) and [page options](https://github.com/umodoc/editor/blob/aec4e45f6ea99ea94f878e638a9535c378a01baa/src/components/page-options.vue).

Milkdown Crepe is an MIT-licensed ProseMirror-based reference for a cohesive Markdown-first editing experience. Its builder composes clipboard, history, indentation, uploads and CommonMark/GFM features. Borrow suitable interactions; preserving REZICS's full JSON content through Markdown would require separate fidelity work. Read [builder](https://github.com/Milkdown/milkdown/blob/0655111f3bb8393e959ce3f3d107c83edce29c3a/packages/crepe/src/core/builder.ts).

Novel remains useful for a compact Notion-like composition, but the inspected default branch's latest commit is 2025-01-18. Its inspected licence is Apache-2.0. It should not be the primary maintenance reference without further evidence. Minimal Tiptap is MIT-licensed and appropriate for a small shadcn input, but that scope does not supply the requested complete authoring product. mui-tiptap is MIT-licensed and composable, but bringing its MUI presentation into REZICS would duplicate the current visual system. Read [Novel](https://github.com/steven-tey/novel/tree/fa95098e66476c466faebb8211baa5869c101a9c), [Minimal Tiptap](https://github.com/Aslam97/minimal-tiptap/tree/93b55598a206f809cd8d37a481d7391a829c6623) and [mui-tiptap](https://github.com/sjdemartini/mui-tiptap/tree/f5e3e62e1bdbeb5fb82e9751317772de4e18a82c).

## Revision index

| Reference | Inspected revision | Commit date (UTC) | Inspected licence scope |
| --- | --- | --- | --- |
| Docmost | `844828e285240f989065673ceaa3dc452f3082f2` | 2026-11-14 | AGPL-3.0 core; enterprise exceptions |
| Outline | `4554494ed88f66a12459cc6ab4dd1c8c9d551bf9` | 2026-11-14 | BSL-1.1 and additional-use grant |
| AFFiNE | `9c615502796516da5d0ff91bed1597b1476c7978` | 2026-11-12 | MIT areas with backend/native/component exceptions |
| SiYuan | `be17ed1e0510bb6371cb8a162e16898a697fa118` | 2026-11-10 | AGPL-3.0 |
| reactjs-tiptap-editor | `496b84967ef58b85465edb1c4eae517de11fba73` | 2026-11-08 | MIT |
| BlockNote | `58a40d2f55553110266de6bd644026b863ae5445` | 2026-11-13 | MPL-2.0 core; separate XL terms |
| Plate | `32e54c71582609ffbc8dd5fbb9618ac6fad11ffb` | 2026-11-14 | MIT root; package/template exceptions |
| Umo | `aec4e45f6ea99ea94f878e638a9535c378a01baa` | 2026-10-30 | MIT inspected repository |
| Milkdown | `0655111f3bb8393e959ce3f3d107c83edce29c3a` | 2026-10-27 | MIT |
| Novel | `fa95098e66476c466faebb8211baa5869c101a9c` | 2025-01-18 | Apache-2.0 |
| Minimal Tiptap | `93b55598a206f809cd8d37a481d7391a829c6623` | 2026-03-30 | MIT |
| mui-tiptap | `f5e3e62e1bdbeb5fb82e9751317772de4e18a82c` | 2026-11-08 | MIT |

Commit recency is evidence of a particular branch's activity, not a quality score. Confidence is high for the inspected code structures, preference definitions, licence declarations and local observations; moderate for source-based integration suitability; unproven for comparative performance, full accessibility and complete device behaviour.

The recommendation would change if a candidate demonstrates a materially more complete experience while preserving REZICS's profiles, IDs, domain notation and host lifecycle at lower sustained maintenance cost. That requires a representative integration and acceptance evidence, rather than screenshots or a feature list alone.
