import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef } from 'react';
import {
  interfaceRealmId,
  interfaceRealmTitle,
  newestRealmDiscussions,
} from '../../../kernel/fake/realm-home-interface';
import { MixedRealmDesk } from '../../../library/following-reading/mixed-desk';
import type { MixedSource } from '../../../library/following-reading/mixed-reader';
import { prepareFollowing } from '../../../library/following-reading/presentation';
import { getLocale } from '../../../paraglide/runtime.js';

const club = '01a17a3b-70ea-712a-9ff7-81fc6a9381b6';
const realms = new Map([
  [interfaceRealmId, interfaceRealmTitle],
  [club, 'A quiet Realm'],
]);

function Reading() {
  const locale = getLocale();
  const retry = useRef(false);
  const { rows } = prepareFollowing(
    {
      signedIn: true,
      next: null,
      follows: Array.from(realms, ([id, label]) => ({
        targetId: id,
        targetType: 'realm',
        state: 'following',
        reason: 'explicit',
        idempotencyKey: id,
        target: { id, label, type: 'realm', types: [], cover: null },
        destination: { kind: 'realm', realmId: id, address: null },
      })),
    },
    locale,
  );
  return (
    <div className="mx-auto max-w-3xl p-4">
      <MixedRealmDesk
        rows={rows}
        locale={locale}
        reader="member"
        credential={() => 'session'}
        load={async ({ data }) => ({
          reader: data.reader,
          locale,
          sources: data.points.map(({ id, position }): MixedSource => {
            const common = { id, title: realms.get(id)!, address: null };
            if (position === 'end') return { ...common, state: 'end' };
            const latest = position === 'latest';
            if (id === club && !latest && !retry.current) {
              retry.current = true;
              return { id, state: 'unavailable' };
            }
            const discussions =
              id === club
                ? [
                    {
                      id: latest ? '01a17a3b-70ea-712a-9ff7-81fc6a9381b7' : '01a17a3b-70ea-712a-9ff7-81fc6a9381b8',
                      title: latest
                        ? 'Reading notes from the winter book exchange — which translation would you give to a first-time reader?'
                        : null,
                      excerpt: 'Bring a passage to the next reading group.',
                      pinned: false,
                      createdAt: latest ? '2026-10-29T18:00:00Z' : '2026-10-27T18:00:00Z',
                    },
                  ]
                : (latest ? newestRealmDiscussions.slice(0, 2) : newestRealmDiscussions.slice(2)).map(
                    ({ id, title, createdAt }, i) => ({ id, title, createdAt, pinned: latest && i === 1, excerpt: '' }),
                  );
            return { ...common, state: 'ready', discussions, next: latest ? 'earlier' : null };
          }),
        })}
      />
    </div>
  );
}
const meta = {
  title: 'Library/Following/Read across Realms',
  id: 'pages-library-following-reading',
  component: Reading,
} satisfies Meta<typeof Reading>;
export default meta;
export const OverlappingPages: StoryObj<typeof meta> = { name: 'Sort two Realms and retry the second page' };
