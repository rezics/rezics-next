import { expect, test } from 'bun:test';
import { audit } from './audit.ts';

test('offline paths separate optional sources, paired restrictions and extra host requirements', async () => {
  const report = await audit();
  const tool = (name: string) => report.tools.find((entry) => entry.name === name)!;
  const paths = tool('reading_choices').pairing.paths;
  const selected = (source: string) => paths.find((path) => path.selection === source)!.scopes;
  expect(selected('catalogue')).toEqual(['agent_subjects:read']);
  expect(selected('catalogue with includeLibrary')?.toSorted()).toEqual([
    'agent_library:read',
    'agent_progress:read',
    'agent_subjects:read',
  ]);
  expect(selected('shelf / owned / planned')).toContain('agent_collections:read');
  expect(tool('collection_designation_get').pairing).toMatchObject({
    status: 'partial',
    paths: [
      { selection: 'collection_designation.get', scopes: ['agent_collections:read'] },
      { selection: 'subject_designation.get', outside: ['subject_designation.get'] },
    ],
  });
  expect(report.pairing.manualOnly).toContain('collection_designation_put');
  for (const id of ['collection_designation.put', 'notifications.mark_seen'])
    expect(report.operations.find((row) => row.operationId === id)?.pairing).toBeNull();
  const filters = tool('collection_member_list').pairing.paths;
  expect(filters.find((row) => row.selection === 'presence')?.scopes?.toSorted()).toEqual([
    'agent_collections:read',
    'agent_library:read',
    'agent_progress:read',
  ]);
  expect(filters.find((row) => row.selection === 'holding')?.scopes).not.toContain('agent_progress:read');
  expect(tool('collection_member_reading').pairing.paths[0]?.scopes).toContain('agent_collections:read');

  const preferences = report.operations.find((row) => row.operationId === 'account.set_preferences')!;
  expect(preferences.tools).toContain('notification_preference_set');
  expect(preferences.pairedTools).not.toContain('notification_preference_set');
  expect(preferences.pairedTools).toContain('feed_configuration_save');
  expect(report.pairing.manualOnly).toContain('notification_preference_set');
  expect(report.pairing.guestWithoutPairing).toContain('knowledge_public_export');
  expect(report.separateHosts.some((host) => host.tools.includes('discussion_publish'))).toBe(true);
});
