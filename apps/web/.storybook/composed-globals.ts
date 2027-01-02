import { GLOBALS_UPDATED, SET_GLOBALS, UPDATE_GLOBALS } from 'storybook/internal/core-events';
import { addons } from 'storybook/manager-api';

// Storybook 11 omits globals from ref URLs and targets the Web iframe for toolbar changes.
// Either preview can finish first. Use Web's user choices, never a story's fixed overrides.
addons.register('rezics/composed-globals', () => {
  const channel = addons.getChannel();
  const supportsVisitor = new Map<string, boolean>();
  let selected: Record<string, unknown> | undefined;

  function sync(refId: string) {
    if (!selected) return;
    const globals = { ...selected };
    // Independent UI and device catalogues do not declare a browser session.
    if (!supportsVisitor.get(refId)) delete globals.visitor;
    channel.emit(UPDATE_GLOBALS, { globals, options: { target: `storybook-ref-${refId}` } });
  }

  function select(globals: Record<string, unknown>) {
    selected = globals;
    for (const refId of supportsVisitor.keys()) sync(refId);
  }

  channel.on(SET_GLOBALS, function (this: { refId?: string }, { globals, globalTypes }) {
    if (!this.refId) return select(globals);
    supportsVisitor.set(this.refId, Object.hasOwn(globalTypes, 'visitor'));
    sync(this.refId);
  });

  channel.on(GLOBALS_UPDATED, function (this: { refId?: string }, { userGlobals }) {
    if (!this.refId) select(userGlobals);
  });
});
