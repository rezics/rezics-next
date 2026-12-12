/** Use a horizontal outline ToggleGroup with spacing={0}. Wrap labels within the shared edge. */
export const choiceGroupClass = 'min-w-0 max-w-full items-stretch';

/** Keep padding, border width and font weight constant when an outline Toggle is pressed. */
export const choiceToggleClass =
  'ui-control py-1 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/90 aria-pressed:hover:text-primary-foreground forced-colors:aria-pressed:underline';

export const choiceItemClass = `${choiceToggleClass} shrink`;
