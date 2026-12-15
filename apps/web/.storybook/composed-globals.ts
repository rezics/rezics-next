import { GLOBALS_UPDATED, SET_GLOBALS, UPDATE_GLOBALS } from 'storybook/internal/core-events';
import { addons } from 'storybook/manager-api';

// Storybook 11 omits globals from ref URLs and targets the Web iframe for toolbar changes.
// Either preview can finish first. Use Web's user choices, never a story's fixed overrides.
addons.register('rezics/composed-globals', () => {
  const channel = addons.getChannel();
  const ready = new Set<string>();
  let selected: Record<string, unknown> | undefined;

  function sync(refId: string) {
    if (!selected) return;
    channel.emit(UPDATE_GLOBALS, { globals: selected, options: { target: `storybook-ref-${refId}` } });
  }

  function select(globals: Record<string, unknown>) {
    selected = globals;
    ready.forEach(sync);
  }

  channel.on(SET_GLOBALS, function (this: { refId?: string }, { globals }) {
    if (!this.refId) return select(globals);
    ready.add(this.refId);
    sync(this.refId);
  });

  channel.on(GLOBALS_UPDATED, function (this: { refId?: string }, { userGlobals }) {
    if (!this.refId) select(userGlobals);
  });
});
