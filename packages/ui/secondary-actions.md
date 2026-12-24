# Secondary actions on buttons

Use [useSecondaryAction](src/components/secondary-action.tsx) from `@rezics/ui/secondary-action`
when a button has a direct action and a separate choice. Keep a visible button that opens the
same choice, such as the chevron beside Follow. For an ordinary menu with no direct action,
use the existing Menu trigger.

Spread the hook on a dedicated button. Pass its disabled state into the hook and button.
The callback receives that button for focus return. Opening must only reveal choices.
A separate click or keyboard activation commits the action.

```tsx
const source = useRef<HTMLButtonElement | null>(null);
const [open, setOpen] = useState(false);
function options(button: HTMLButtonElement) {
  source.current = button;
  setOpen(true);
}
const secondary = useSecondaryAction(options, disabled);

<ButtonGroup aria-label={label}>
  <Button {...secondary} type="button" disabled={disabled} aria-keyshortcuts="Shift+F10" onClick={apply}>
    {label}
  </Button>
  <Button type="button" disabled={disabled} aria-haspopup="dialog" onClick={(event) => options(event.currentTarget)}>
    {optionsLabel}
  </Button>
</ButtonGroup>;
```

Use a named Base UI dialog with controlled `open`, `onOpenChange` and `finalFocus={source}`.
If the opener can disappear, return focus to the surviving action for the same item.
Keep native selection, link and image menus outside the button. Do not attach this hook to a
page, card, row or link. Leave scrolling enabled. Avoid overriding the returned capture handlers.

A half-second primary hold, secondary click, Context Menu key or Shift+F10 opens the same panel.
Movement beyond ten CSS pixels, scrolling, pointer cancellation and leaving the button cancel the hold.
A release after a hold cannot apply the primary action. The next independent tap can.

See [FollowAction](../../apps/web/src/library/follow-action.tsx) and the Web story
`patterns-following-follow-control--options`. Check a real touch scroll and release,
Escape back to the invoking button, the ordinary visible path and an uncertain write.
