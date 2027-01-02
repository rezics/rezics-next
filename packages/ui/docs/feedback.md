# Feedback and missing content

[UI components](../README.md)

Use the response supplied by the caller to distinguish progress, an empty result, a removed record and
an uncertain write. Keep recovery actions in the product that owns the operation.

## Content feedback

The vote pill presents two directions and a single net score. The reader’s current choice fills its arrow
and colors the group with `--vote-up` (derived from brand red) or `--vote-down` (destination blue).
The score can have either sign in either state. Unselected groups use the same neutral surface as adjacent
actions. The visible surface stays compact while each touch target has its own reserved space.
Other admitted reactions use the labelled smile-plus picker. Chips retain the text trigger and primary selection.

`Reactions`, `ContentActions`, `ReportDialog` and the rating components use the shared `Menu` for choices and overflow actions, with shadcn primitives for buttons, confirmations, dialogs, fields, textareas, sliders and badges.

- On a detail page the reaction cluster sits top right and reporting lives in the `ContentActions` overflow menu; there is no visible report button.
- `ReportDialog` groups the reason choices and additional details in consecutive form sections. The selected reason
  has a visible row state, and the character count sits beside the details hint when space permits. The verification
  slot and submission actions follow the fields within the dialog's scroll area.
- `Reactions` offers upvote, downvote, like, love, laugh, insightful and sad unless the caller narrows the permitted kinds. Each reader has one slot per target. `disabled` turns the chips and the React trigger off until the page has hydrated.
- `RatingBands` displays the admitted score ranges and counts shared by Subject reviews and the standard rating examples. Supply links for filtering only where a review destination exists. The caller owns scale, population and publication checks.
- `RatingSummary` shows the headline population and its count. Use `wholePointBands` for the standard ten-point question. Other questions retain their own histogram. Keep other populations and imported scores separate. Below threshold, show the missing votes. An empty population has no score.
- `RatingInput` is one slider over the question's scale plus a clear button. It works in displayed points and reports stored units, saves optimistically and rolls back with an announced message when saving fails.

## Work ratings

Use [StarRating](../src/components/star-rating.tsx) to edit one score. Pass the question label, localized
range and step in `scaleLabel`, and the draft in stored units. Use `null` for an unanswered question.
The [Subject editor](../../../apps/web/src/features/pages/rating-control-view.tsx) owns the audience, Save,
Clear and conflict handling. Stage `onChange` locally so cancelling a numeric edit can restore the draft.

- For the [standard rating](https://storybook.rezics.dev/ui/?path=/story/forms-rating--quarter-stars),
  omit `literalScale`. Each of 20 quarter-stars is half a point. A stored 17 displays as 8.5/10.
- For a [community work question](https://storybook.rezics.dev/ui/?path=/story/forms-rating--narration-stars),
  pass its validated integer `{ min, max, displayStep }` as `literalScale`. A stored 3 on a 0–4 question
  fills three of four stars. A stored 17 on a 0–20 question displays as 17/20. Keep the question's
  minimum and step when selecting points, including scales that start at 1. Every positive choice
  has equal space on the star row. A scale offering 1, 4, 7 and 10 has four whole-star targets.

Hover or drag to preview. Release to choose. The leftmost 0 on a custom scale is a valid score.
Arrow keys move one step. Home and End choose the bounds. Select the number or unrated label to
type a score. Enter or blur accepts the nearest permitted point, rounding ties up. Escape or invalid
input restores the previous draft.

## Deletion

Import `Tombstone` from `@rezics/ui/tombstone` for a reference to a deleted, withheld or unavailable record. Ordinary reads
omit deleted records; only references keep a tombstone, following [the deletion policy](../../../docs/capabilities/accounts/deletion.md).
Pass the replaced `shape` (`post`, `card` or `row`). Never pass the record's
title, author, image or link. Cards keep an empty cover frame and inherit the ratio from `CoverGrid` or `CoverRow`;
outside a collection pass `ratio`. Match a surface's known item dimensions with `className` or `style`.

`reason` defaults to `unavailable`: “Not available”, with no claim about why a reference cannot be read. Pass
`deleted` or `withheld` only when the wire supplies that reason. For a notice covering one part, import `Withheld`
from `@rezics/ui/withheld` in place of that image, passage or field, leaving the record's other fields visible.
Pass `shape="image"` with a numeric width/height `ratio`, `shape="passage"`, or `shape="field"` with its public `label`.
It keeps the image frame, passage block or field label on one muted surface with a notice message and no action;
`className` or `style` can reserve known dimensions. Pass no withheld content, alt text or file name. Its `labels`
prop overrides the English notice message. A purge keeps the record's identifier, type, relations, counts and
tombstone as the deletion policy requires; neither display component purges data.

Only an owner's deleted reference receives both `restoreUntil` and `onRestore`. It offers Restore with a relative
deadline until that instant, then removes the control and deadline automatically. Withheld records never offer
restore. The caller supplies the server's 30-day deadline and performs and authorizes the restore; the component
makes no request. `labels` accepts English-default message, Restore and deadline-format overrides; relative dates
use `LocaleProvider`.

Call `undoToast('Post deleted', onUndo)` from `@rezics/ui/undo-toast` after a successful action, with the existing
`Toaster` mounted once at the application composition root (`AppShell` imports `@rezics/ui/toaster`). Its manager and
accessible viewport remain mounted. The first notification loads its message renderer. Pages and their Library
regions share that provider without adding a Toaster. Standalone stories and fixtures must supply one provider;
intentionally independent managers may each own a separate Toaster. It announces the result politely and offers Undo for eight seconds, including while
hovered or focused. A second call replaces the previous result and invalidates its callback; Undo calls the current
callback at most once. Pass a third `labels` argument to translate Undo. This immediate feedback complements the
owner's longer restore window; the site supplies all delete and restore calls.

## Progress

Import `ProgressRow` from `@rezics/ui/progress-row`.

Reading, watching or playing progress shows as one row: the item's ⋯ menu at the start where the card has one, a
thin progress bar filling the remaining width, and the percentage after it in tabular figures. The bar and the
number never sit on separate lines. Where a unit is meaningful the number may be the unit instead ("Ep 3/12",
"p. 120/310"), with the same row layout. An item without known progress shows no bar rather than an empty one.
`CoverCard` builds this row when given `progress={{ value, label }}`; `value` is a fraction from 0 to 1, or `null`
when only the position label is known.

## Empty-state frame

Import `EmptyState` from `@rezics/ui/empty-state` for an explained page or compact empty/recovery state.
It composes the existing shadcn `Empty` family, with a decorative `icon`, semantic `title` heading
(`headingLevel`, default 2), optional `description` and independent `actions`. `density="page"` provides
feed-page spacing; `compact` fits a pending result. Both wrap long strings and action rows on a 390px phone.
Action links and buttons use the [shared control sizes](../README.md#control-sizes). Callers supply keyboard focus styles and
localized destinations; the frame never navigates, fetches or focuses.

The default has no live role. Supply `role="status"` for an ordinary explained state or `role="alert"` for
a failure that needs immediate attention. Only the title/description are live and atomic, not the icon or
controls. `tone="attention"` uses a neutral unavailable surface without implying a destructive action.
The owning page selects the state and heading level; the frame does not infer emptiness from missing data.
For a new shelf, a status without entries or a filtered result, see [ShelfEmpty](lists.md#shelves).

## Check changed behavior

See [reaction updates](../src/components/reactions.tsx), [late response checks](../tests/reactions-lifetime.test.tsx)
and [tombstone cases](../tests/tombstone.test.ts).
