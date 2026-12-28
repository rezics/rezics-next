/** Keep only page addresses for the active search. Never retain another page's results. */
export type PickerPosition = { number: number; cursors: readonly string[] };
export const firstPickerPage: PickerPosition = { number: 1, cursors: [] };

/** Allow local comparisons and return to the start from the oldest retained address. */
export function pickerPages(page?: PickerPosition, next?: string | null) {
  const previous =
    page && page.number > 1
      ? page.cursors.length > 1
        ? { number: page.number - 1, cursors: page.cursors.slice(0, -1) }
        : firstPickerPage
      : undefined;
  const following = page && next ? { number: page.number + 1, cursors: [...page.cursors.slice(-15), next] } : undefined;
  return { previous, following };
}
