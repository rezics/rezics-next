/** Use a horizontal outline ToggleGroup with spacing={0}. Wrap labels within the shared edge. */
export const choiceGroupClass = 'min-w-0 max-w-full items-stretch';

/** Keep padding, border width and font weight constant when an outline Toggle is pressed. */
export const choiceToggleClass =
  'ui-control py-1 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/90 aria-pressed:hover:text-primary-foreground forced-colors:aria-pressed:underline';

export const choiceItemClass = `${choiceToggleClass} shrink`;

/** Four connected choices can form two rows below sm. Only the exposed corners curve. */
export const choiceGridGroupClass = `${choiceGroupClass} max-sm:grid max-sm:w-full max-sm:grid-cols-2`;
export const choiceGridItemClass = [
  choiceItemClass,
  'max-sm:odd:border-l! max-sm:nth-[n+3]:border-t-0 max-sm:rounded-none!',
  'max-sm:first:rounded-tl-2xl! max-sm:nth-2:rounded-tr-2xl!',
  'max-sm:nth-3:rounded-bl-2xl! max-sm:last:rounded-br-2xl!',
].join(' ');

/** When the trailing option is hidden below sm, expose the previous item's end. */
export const choiceMobileEndClass = 'max-sm:rounded-r-3xl!';
