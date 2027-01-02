# Blog appearance

Open **My Pages**, choose the Page and select **Appearance**. The owner, an administrator or a designer
can edit the Page’s theme. The [desk](../admin/desks.tsx) sends the change at the Page version the designer
opened. **Apply theme** changes the design for visitors. **Revert** discards edits after confirmation.

Choose Journal or Folio, name the design and adjust its styles. The presets keep the name, home page sections
and links. Move posts, the introduction and links into reading order. Hiding the links keeps their labels and
addresses available for later. Removing an individual link deletes it from the draft.

The preview uses the Page identity, up to four public articles and the first article’s body on request.
Use the monitor to check the desktop sidebar and the phone to check the stacked header. Select the active
width again to fit the available space. On a phone, switch between **Preview** and **Edit**. The preview
shows a reading layout with inactive links. Visit the public blog after applying to try navigation and comments.

**Export JSON** saves the current valid design, including the curated links. Import it on another Page and
check host-relative paths before applying. A file over 256 KiB or one that fails the
[theme contract](../../../../../packages/blog-theme/README.md#design-a-page) leaves the draft intact.
If another designer saves first, compare the current values with your draft on the same screen.
Apply the draft to replace those values, edit it further or revert to the saved theme.
The [independent layout SDK](../../../../../packages/blog-theme/README.md#author-a-layout)
covers custom code for a separate deployment.

## Review

Use the [published journal](https://storybook.rezics.dev/?path=/story/patterns-blog-appearance--published)
to compare both layouts with the same articles. Move links below posts, export, change preset and import.
Confirm the order before applying. Compare the [empty blog](https://storybook.rezics.dev/?path=/story/patterns-blog-appearance--before-publishing)
and check that sample prose remains confined to its preview.
