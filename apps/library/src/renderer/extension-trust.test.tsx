import {
  reviewExtensionPermissions,
  type ExtensionEdit,
  type ExtensionManifest,
  type WorkbenchExtension,
} from '@rezics/launcher-contract';
import { expect, test } from 'bun:test';
import { act } from 'react';
import { withDesktop } from './desktop-test';

const original: ExtensionManifest = {
  schemaVersion: 1,
  id: 'test.stars',
  version: '1.0.0',
  name: 'Stars',
  contributes: {
    games: [{ id: 'stars', title: 'Stars', executable: 'Stars.exe', collection: true }],
    surfaces: [
      {
        id: 'game',
        title: 'Overview',
        slot: 'overview',
        mode: 'replace',
        game: 'test.stars/stars',
        blocks: [{ kind: 'open', slot: 'mods' }],
      },
    ],
  },
};
const update: ExtensionManifest = {
  ...original,
  version: '2.0.0',
  contributes: { commands: [{ id: 'echo', title: 'Echo', script: '() => "private code"' }] },
};
const source = { kind: 'file' as const, sha256: 'a'.repeat(64) };

test('review separates new access from dropped access and discloses rollback before a revision-bound edit', () =>
  withDesktop(async ({ root, text, button, click }) => {
    const { ExtensionTrust, ExtensionRollbackAction } = await import('./extension-trust');
    const installed: WorkbenchExtension = {
      manifest: update,
      source,
      revision: 'active',
      enabled: false,
      settings: {},
      rollback: {
        version: original.version,
        source: { ...source, sha256: 'b'.repeat(64) },
        permissions: reviewExtensionPermissions(original, update),
      },
    };
    const edits: ExtensionEdit[] = [];
    const render = (revision: string, disabled = false) =>
      act(async () =>
        root.render(
          <ExtensionRollbackAction
            extension={{ ...installed, revision }}
            disabled={disabled}
            edit={(value) => edits.push(value)}
          />,
        ),
      );
    await act(async () =>
      root.render(
        <ExtensionTrust
          review={{
            manifest: update,
            source,
            revision: 'preview',
            replaces: { version: original.version, enabled: true, identical: false },
            permissions: reviewExtensionPermissions(update, original),
          }}
        />,
      ),
    );
    expect(text()).toContain('New permissions');
    expect(text()).toContain('Run a command');
    expect(text()).toContain('Permissions removed');
    expect(text()).not.toContain('private code');
    await render('active');
    expect(button('Roll back to 1.0.0')).toBeUndefined();
    await click('Review rollback to 1.0.0');
    expect(text()).toContain('Add a collection');
    expect(text()).toContain('Replace the overview panel');
    expect(text()).toContain('link to mods');
    expect(text()).toContain('b'.repeat(64));
    expect(text()).toContain('disabled');
    await render('changed');
    expect(button('Roll back to 1.0.0')).toBeUndefined();
    await click('Review rollback to 1.0.0');
    await click('Cancel rollback');
    expect(edits).toEqual([]);
    await click('Review rollback to 1.0.0');
    await render('changed', true);
    expect(button('Roll back to 1.0.0')?.hasAttribute('disabled')).toBe(true);
    await render('changed');
    await click('Roll back to 1.0.0');
    expect(edits).toEqual([{ action: 'rollback', id: original.id, revision: 'changed' }]);
  }));
