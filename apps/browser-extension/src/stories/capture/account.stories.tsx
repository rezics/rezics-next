import type { Companion } from '@rezics/account-sync/companion';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import {
  describeAccountClip,
  decodeClip,
  encodeClip,
  prepareAccountClip,
  validAccountClip,
} from '../../capture/account-clip';
import { ConnectStory } from '../connect-story';
import { useRecord } from '../record';
import { highlighted } from './fixtures';
import { createCapture } from './runtime';

const reader = '019ab702-a446-7000-8000-d0c14ec94a01';

function sample() {
  const clips = new Map<string, string>();
  for (const item of [highlighted[0]!, ...highlighted.slice(3, -1)]) {
    const clip = prepareAccountClip(item, true);
    clips.set('clip_' + crypto.randomUUID(), encodeClip(clip));
  }
  return clips;
}

// Only the identity and transport are fictional. The clip projection, review,
// reader, updates and library tab are the same ones the panel uses.
function AccountExample({ interrupted = false, conflict = false }: { interrupted?: boolean; conflict?: boolean }) {
  const record = useRecord();
  const [device] = useState(() => createCapture(record, { clips: highlighted, sets: [] }));
  const [store] = useState(() => ({ clips: sample(), linked: true, reader, updated: false }));
  const [items, show] = useState(store.clips);
  const [linked, link] = useState(true);
  const [enabled, enable] = useState(true);
  const [versions, compare] = useState(() => {
    if (!conflict) return;
    const id = store.clips.keys().next().value!;
    const clip = decodeClip(id, store.clips.get(id)!);
    const note =
      'The harbor crew kept the original recording for the exhibition and decided to meet at the lighthouse on ';
    const local = encodeClip({ ...clip, note: note + 'Monday morning after sunrise.' });
    const remote = encodeClip({ ...clip, note: note + 'Friday evening before sunset.' });
    store.clips.set(id, local);
    return { id, local, remote, revision: 2 };
  });
  const account: Companion = {
    owner: linked ? store.reader : null,
    ready: linked,
    enabled: linked && enabled,
    status: linked && enabled ? (versions ? 'conflict' : 'current') : 'off',
    describe: describeAccountClip,
    conflicts: linked && enabled && versions ? [versions] : [],
    review(decision) {
      if (decision.use === 'clear' || !versions) return;
      store.clips = new Map(store.clips).set(versions.id, versions[decision.use]);
      show(store.clips);
      compare(undefined);
    },
    items: linked ? items : new Map(),
    connect() {
      if (interrupted && store.reader === reader) {
        store.reader = '019bc605-b660-7000-8000-d0c14ec94a02';
        store.clips = new Map();
        show(store.clips);
      }
      store.linked = true;
      link(true);
    },
    disconnect() {
      store.linked = false;
      link(false);
    },
    enable,
    sync() {
      if (interrupted && !store.updated && store.reader === reader) {
        const id = store.clips.keys().next().value;
        if (id) {
          const clip = decodeClip(id, store.clips.get(id)!);
          store.clips = new Map(store.clips).set(
            id,
            encodeClip({ ...clip, title: 'Listening to the breakwater · corrected take' }),
          );
          store.updated = true;
        }
      }
      show(store.clips);
    },
    async save(id, previous, next) {
      if (
        !store.linked ||
        store.reader !== account.owner ||
        (store.clips.get(id) ?? null) !== previous ||
        (next !== null && !validAccountClip(id, next))
      )
        return false;
      const updated = new Map(store.clips);
      if (next === null) updated.delete(id);
      else updated.set(id, next);
      store.clips = updated;
      show(updated);
      return true;
    },
  };
  return (
    <ConnectStory section="clip" account={account} captureServices={device} capture={{ initialAction: 'selection' }} />
  );
}

const meta = {
  title: 'Connect/Account clips',
  component: AccountExample,
  parameters: {
    docs: {
      description: {
        component:
          'A fictional linked reader opens Connect with a passage selected. Save to the account, follow the evening recording under Highlights and compare the separate device copy. Open in tab shares these in-memory copies. Reload restores both libraries. No account, permission or network operation runs here.',
      },
    },
  },
} satisfies Meta<typeof AccountExample>;
export default meta;
export const ReadingAcrossDevices: StoryObj<typeof meta> = {};
export const ChangedElsewhere: StoryObj<typeof meta> = {
  args: { interrupted: true },
  parameters: {
    docs: {
      description: {
        story:
          'In Saved, search for breakwater. Change the annotation, then choose Sync now in the account menu to simulate a correction. Save separately. Disconnect and reconnect to see a different fictional reader with an empty account.',
      },
    },
  },
};

export const LaterAnnotationChange: StoryObj<typeof meta> = { args: { conflict: true } };
