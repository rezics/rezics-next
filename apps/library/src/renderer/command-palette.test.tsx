import type { CommandInvocation, CreativeTool, Instance, WorkbenchContext } from '@rezics/launcher-contract';
import { expect, mock, test } from 'bun:test';
import { act, useState } from 'react';
import type { CommandPaletteProps } from './command-palette';
import { withDesktop } from './desktop-test';

type Desktop = Parameters<Parameters<typeof withDesktop>[0]>[0];
const game: Instance = { id: 'wood', name: 'Woodland', kind: 'local' };
const second: Instance = { id: 'city', name: 'Neon City', kind: 'visual-novel' };
const libraryCommand = { id: 'sample.clock/time', title: 'Read clock', extension: 'sample.clock' };
const gameCommand = { id: 'sample.clock/label', title: 'Show game label', extension: 'sample.clock' };

function context(...commands: WorkbenchContext['commands']): WorkbenchContext {
  return { commands, games: [], views: [], loaders: [], libraries: [] };
}

async function fixture(
  { window, root, network }: Desktop,
  applications: Pick<CommandPaletteProps, 'tools' | 'inWorkspace'> = {},
) {
  const { CommandPalette } = await import('./command-palette');
  await network(false);
  const extensions = new Set<() => void>();
  const installed = new Set<() => void>();
  function subscribe(list: Set<() => void>) {
    return (listener: () => void) => {
      list.add(listener);
      return () => {
        list.delete(listener);
      };
    };
  }
  const api = {
    workbenchContext: mock(async (id?: string) => context(id ? gameCommand : libraryCommand)),
    runWorkbenchCommand: mock(async (_input: CommandInvocation) => '<button>Text only</button>'),
    onExtensionsChanged: subscribe(extensions),
    onInstalledChanged: subscribe(installed),
  };
  const openGame = mock((_instance: Instance) => {});
  const openCollection = mock((_id: string) => {});
  const settings = mock(() => {});
  const props = {
    ...applications,
    api,
    instances: [game, second],
    collections: [{ id: 'pinned', title: 'Late nights', games: [second] }],
    destinations: [{ id: 'settings', title: 'Settings', keywords: 'preferences', open: settings }],
    openGame,
    openCollection,
  };
  function Host({
    instance,
    instances,
  }: {
    instance?: Instance | undefined;
    instances: CommandPaletteProps['instances'];
  }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Open palette</button>
        <input name="unrelated" />
        <CommandPalette {...props} instances={instances} instance={instance} open={open} onOpenChange={setOpen} />
      </>
    );
  }
  const render = async (instance?: Instance, instances = props.instances) =>
    act(async () => {
      root.render(<Host instance={instance} instances={instances} />);
    });
  const doc = window.document;
  const press = async (
    key: string,
    modifiers: ConstructorParameters<typeof window.KeyboardEvent>[1] = {},
    target: import('happy-dom').Element = doc.activeElement ?? doc.body,
  ) => {
    const event = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...modifiers });
    // cmdk dispatches its own selection event. Use the DOM's Event for this dispatch.
    const nativeEvent = Object.getOwnPropertyDescriptor(globalThis, 'Event')!;
    Object.defineProperty(globalThis, 'Event', { configurable: true, value: window.Event });
    try {
      await act(async () => {
        target.dispatchEvent(event);
      });
    } finally {
      Object.defineProperty(globalThis, 'Event', nativeEvent);
    }
    return event.defaultPrevented;
  };
  const options = () => [...doc.querySelectorAll('[role="option"]')];
  const chosen = () => doc.querySelector('[role="option"][aria-selected="true"]');
  const search = () => doc.querySelector<import('happy-dom').HTMLInputElement>('input[name="paletteSearch"]');
  const choose = async (title: string) => {
    const option = options().find((option) => option.textContent?.includes(title));
    if (!option) throw new Error('Missing result ' + title);
    await act(async () => {
      (option as import('happy-dom').HTMLElement).click();
    });
  };
  const refresh = async (list: Set<() => void>) =>
    act(async () => {
      for (const listener of list) listener();
    });
  return {
    api,
    doc,
    render,
    settings,
    openGame,
    openCollection,
    press,
    options,
    chosen,
    search,
    choose,
    extensions,
    installed,
    refresh,
  };
}

const shortcut = { ctrlKey: true, shiftKey: true };

test('the shortcut yields to editing, composition and other dialogs, and closes without saving the search', () =>
  withDesktop(async (desktop) => {
    const { doc, render, press, api, search, extensions, installed } = await fixture(desktop);
    await render();
    expect(api.workbenchContext).not.toHaveBeenCalled();
    const editor = doc.querySelector<import('happy-dom').HTMLInputElement>('input[name="unrelated"]')!;
    expect(await press('P', shortcut, editor)).toBe(false);
    expect(await press('P', { ...shortcut, isComposing: true })).toBe(false);
    expect(await press('P', { ...shortcut, repeat: true })).toBe(false);
    const dialog = doc.createElement('div');
    dialog.setAttribute('role', 'alertdialog');
    doc.body.append(dialog);
    expect(await press('P', shortcut)).toBe(false);
    dialog.hidden = true;
    expect(api.workbenchContext).not.toHaveBeenCalled();
    desktop.button('Open palette')!.focus();
    expect(await press('P', shortcut)).toBe(true);
    expect(doc.activeElement).toBe(search()!);
    expect(api.workbenchContext.mock.calls).toEqual([[]]);
    await desktop.input('paletteSearch', 'private query');
    await press('Escape');
    expect(search()).toBeNull();
    expect(extensions.size + installed.size).toBe(0);
    expect(doc.activeElement).toBe(desktop.button('Open palette')!);
    expect(await press('p', { metaKey: true, shiftKey: true })).toBe(true);
    expect(search()?.value).toBe('');
  }));

test('matching names and local IDs rank the workspace game first and open the other tool by path', () =>
  withDesktop(async (desktop) => {
    const tool: CreativeTool = {
      id: game.id,
      name: game.name,
      path: 'D:/Tools/Woodland.exe',
      revision: 'one',
      running: false,
    };
    const showTool = mock((_tool: CreativeTool) => {});
    const { render, press, chosen, openGame } = await fixture(desktop, {
      tools: { items: [tool], open: showTool },
      inWorkspace: (key) => key === 'game:wood',
    });
    await render();
    await desktop.click('Open palette');
    await desktop.input('paletteSearch', game.name);
    expect(chosen()?.textContent).toContain('Local games');
    await press('ArrowDown');
    expect(chosen()?.textContent).toContain(tool.path);
    await press('Enter');
    expect(showTool).toHaveBeenCalledWith(tool);
    expect(openGame).not.toHaveBeenCalled();
  }));

test('offline navigation uses arrows, Enter and clicks across all games, collections and host destinations', () =>
  withDesktop(async (desktop) => {
    const { render, press, api, search, chosen, choose, openGame, openCollection, settings } = await fixture(desktop);
    await render();
    await desktop.click('Open palette');
    expect(chosen()?.textContent).toContain('Settings');
    await press('ArrowDown');
    expect(chosen()?.textContent).toContain(libraryCommand.title);
    expect(search()?.getAttribute('aria-activedescendant')).toBe(chosen()?.id);
    await press('End');
    expect(chosen()?.textContent).toContain(second.name);
    await press('ArrowDown');
    expect(chosen()?.textContent).toContain('Settings');
    await desktop.input('paletteSearch', 'ＣＩＴＹ visual');
    expect(chosen()?.textContent).toContain(second.name);
    await press('Enter', { repeat: true });
    await press('Enter', { isComposing: true });
    expect(openGame).not.toHaveBeenCalled();
    await press('Enter');
    expect(openGame).toHaveBeenCalledWith(second);
    expect(search()).toBeNull();
    await desktop.click('Open palette');
    await choose('Late nights');
    expect(openCollection).toHaveBeenCalledWith('pinned');
    await desktop.click('Open palette');
    await desktop.input('paletteSearch', 'preferences');
    await press('Enter');
    expect(settings).toHaveBeenCalledTimes(1);
    expect(api.runWorkbenchCommand).not.toHaveBeenCalled();
  }));

test('show both scopes, review exact IDs, send only explicit input and render result as text', () =>
  withDesktop(async (desktop) => {
    const { render, api, search, press, choose, doc, options } = await fixture(desktop);
    await render(game);
    await desktop.click('Open palette');
    expect(api.workbenchContext.mock.calls).toEqual([[], [game.id]]);
    await desktop.click('Commands only');
    expect(options()).toHaveLength(2);
    await desktop.input('paletteSearch', '> SAMPLE.CLOCK/label');
    expect(options()).toHaveLength(1);
    await press('Enter');
    expect(doc.activeElement?.getAttribute('name')).toBe('paletteArgument');
    expect(doc.querySelector<import('happy-dom').HTMLInputElement>('input[name="paletteArgument"]')?.value).toBe('');
    expect(desktop.text()).toContain('Game · Woodland');
    await desktop.input('paletteArgument', 'hello');
    await press('Enter');
    expect(api.runWorkbenchCommand).not.toHaveBeenCalled();
    await desktop.click('Run command');
    expect(api.runWorkbenchCommand.mock.calls).toEqual([
      [{ command: gameCommand.id, instanceId: game.id, argument: 'hello' }],
    ]);
    expect(doc.querySelector('output')?.textContent).toBe('<button>Text only</button>');
    expect(desktop.button('Text only')).toBeUndefined();
    await press('Escape');
    expect(doc.activeElement).toBe(search()!);
    expect(search()?.value).toBe('> SAMPLE.CLOCK/label');
    await desktop.input('paletteSearch', 'Read clock');
    await choose(libraryCommand.title);
    expect(doc.querySelector<import('happy-dom').HTMLInputElement>('input[name="paletteArgument"]')?.value).toBe('');
    api.runWorkbenchCommand.mockRejectedValueOnce(new Error('Command unavailable'));
    await desktop.click('Run command');
    expect(desktop.text()).toContain('Command unavailable');
    expect(api.runWorkbenchCommand.mock.calls.at(-1)).toEqual([{ command: libraryCommand.id, argument: '' }]);
    await desktop.click('Run command');
    expect(desktop.text()).not.toContain('Command unavailable');
    await desktop.click('Back to results');
    expect(doc.querySelector('output')).toBeNull();
  }));

test('the visible set is bounded and searches can reach games outside the initial suggestions', () =>
  withDesktop(async (desktop) => {
    const { render, options, press, openGame, api, chosen } = await fixture(desktop);
    const games = Array.from({ length: 100 }, (_, i) => ({ id: String(i), name: 'Game ' + i, kind: 'local' as const }));
    await render(undefined, games);
    await desktop.click('Open palette');
    expect(options().length).toBeLessThanOrEqual(40);
    expect(desktop.text()).toContain(libraryCommand.title);
    await desktop.input('paletteSearch', 'game');
    expect(options()).toHaveLength(40);
    expect(desktop.text()).toContain('Refine search');
    await desktop.input('paletteSearch', 'game 99');
    expect(chosen()?.textContent).toContain('Game 99');
    await desktop.input('paletteSearch', 'no such game');
    expect(options()).toHaveLength(0);
    expect(desktop.text()).toContain('No matches');
    await press('Enter');
    expect(openGame).not.toHaveBeenCalled();
    await desktop.input('paletteSearch', 'game 99');
    await press('Enter');
    expect(openGame).toHaveBeenCalledWith(games[99]);
    expect(api.workbenchContext).toHaveBeenCalledTimes(1);
  }));

test('changes to the current game and providers clear drafts and never reuse a removed command', () =>
  withDesktop(async (desktop) => {
    const { render, api, choose, doc, refresh, extensions, installed, options } = await fixture(desktop);
    await render(game);
    await desktop.click('Open palette');
    await choose(gameCommand.title);
    await desktop.input('paletteArgument', 'draft for first game');
    await render(second);
    expect(desktop.button('Run command')).toBeUndefined();
    expect(desktop.text()).toContain('Choose a command again');
    await choose(gameCommand.title);
    expect(doc.querySelector<import('happy-dom').HTMLInputElement>('input[name="paletteArgument"]')?.value).toBe('');
    expect(desktop.text()).toContain('Game · Neon City');
    await refresh(installed);
    expect(desktop.button('Run command')).toBeUndefined();
    expect(api.workbenchContext.mock.calls.at(-1)).toEqual([second.id]);
    await render(second, [game]);
    expect(options().some((option) => option.textContent?.includes(gameCommand.title))).toBe(false);
    await choose(libraryCommand.title);
    api.workbenchContext.mockResolvedValueOnce(context());
    await refresh(extensions);
    expect(desktop.button('Run command')).toBeUndefined();
    expect(options().some((option) => option.textContent?.includes(libraryCommand.title))).toBe(false);
    expect(api.runWorkbenchCommand).not.toHaveBeenCalled();
  }));

test('a failed provider read can be retried without blocking local navigation or other scopes', () =>
  withDesktop(async (desktop) => {
    const { render, api, choose, options, openGame } = await fixture(desktop);
    api.workbenchContext.mockRejectedValueOnce(new Error('Registry busy'));
    await render(game);
    await desktop.click('Open palette');
    expect(desktop.text()).toContain('Library commands unavailable. Registry busy');
    expect(desktop.text()).toContain(gameCommand.title);
    expect(options().some((option) => option.textContent?.includes(game.name))).toBe(true);
    await desktop.click('Retry');
    expect(desktop.text()).toContain(libraryCommand.title);
    expect(desktop.text()).not.toContain('Registry busy');
    await choose(second.name);
    expect(openGame).toHaveBeenCalledWith(second);
  }));

test('pending commands run once and late output cannot appear under another command', () =>
  withDesktop(async (desktop) => {
    const { render, api, choose, doc } = await fixture(desktop);
    const pending = Promise.withResolvers<string>();
    api.runWorkbenchCommand.mockReturnValueOnce(pending.promise);
    await render(game);
    await desktop.click('Open palette');
    await choose(gameCommand.title);
    await desktop.click('Run command');
    expect(desktop.button('Running…')?.getAttribute('aria-disabled')).toBe('true');
    await desktop.click('Running…');
    expect(api.runWorkbenchCommand).toHaveBeenCalledTimes(1);
    await desktop.click('Back to results');
    await choose(libraryCommand.title);
    await act(async () => {
      pending.resolve('Previous result');
    });
    expect(doc.querySelector('output')).toBeNull();
    expect(desktop.text()).not.toContain('Previous result');
  }));

test('duplicate names can be distinguished and a renamed game cannot inherit the reviewed input', () =>
  withDesktop(async (desktop) => {
    const { render, api, choose, options, openGame } = await fixture(desktop);
    const copy = { ...game, id: 'game-6f18a531' };
    await render(game, [game, copy]);
    await desktop.click('Open palette');
    await desktop.input('paletteSearch', 'Woodland 6f18a531');
    expect(options()).toHaveLength(1);
    await choose('6f18a531');
    expect(openGame).toHaveBeenCalledWith(copy);
    await desktop.click('Open palette');
    await choose(gameCommand.title);
    await desktop.input('paletteArgument', 'old name');
    await render(game, [{ ...game, name: 'New name' }]);
    expect(desktop.button('Run command')).toBeUndefined();
    expect(api.runWorkbenchCommand).not.toHaveBeenCalled();
    expect(desktop.text()).toContain('New name');
  }));

test('an out-of-order game provider response cannot replace the latest search results', () =>
  withDesktop(async (desktop) => {
    const { render, api, choose, options } = await fixture(desktop);
    const previous = Promise.withResolvers<WorkbenchContext>();
    api.workbenchContext.mockResolvedValueOnce(context(libraryCommand)).mockReturnValueOnce(previous.promise);
    await render(game);
    await desktop.click('Open palette');
    await desktop.input('paletteSearch', '> clock');
    expect(options()).toHaveLength(1);
    await render(second);
    expect(options()).toHaveLength(2);
    await act(async () => {
      previous.resolve(context({ ...gameCommand, title: 'Old title' }));
    });
    expect(desktop.text()).not.toContain('Old title');
    await choose(gameCommand.title);
    await desktop.click('Run command');
    expect(api.runWorkbenchCommand.mock.calls).toEqual([
      [{ command: gameCommand.id, instanceId: second.id, argument: '' }],
    ]);
  }));
