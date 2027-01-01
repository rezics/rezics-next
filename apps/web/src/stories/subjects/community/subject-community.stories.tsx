import { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { SubjectRealmSettingsEditor } from '../../../community/subject-community-realm-settings';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { createKernelClient } from '@rezics/client';
import {
  readSubjectCommunity,
  type CommunityKind,
  type CommunityRegion,
  type SubjectCommunity,
} from '../../../features/pages/subject-community';
import { SubjectCommunityContext, SubjectCommunityRegion } from '../../../features/pages/subject-community-view';
import { createStoryRecordedKernelFetch } from '../../../kernel/fake';
import { communityCharacter, communitySubject } from '../../../kernel/fake/subject-community';
import { GLOBAL } from '../../../features/pages/subject-ratings';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { PatternStory } from '../../page';

type State = 'populated' | 'empty' | 'loading' | 'unavailable' | 'closed' | 'continuation';

function CommunityPattern({
  state = 'populated',
  subject = communitySubject,
  kind = 'review',
}: {
  state?: State;
  subject?: typeof communitySubject;
  kind?: CommunityKind;
}) {
  const locale = getLocale();
  const [data, setData] = useState<SubjectCommunity>();

  useEffect(() => {
    if (state !== 'populated') return;
    let current = true;
    const client = createKernelClient('https://kernel.invalid', { fetch: createStoryRecordedKernelFetch() });
    void readSubjectCommunity(client, subject.id, [kind]).then((result) => {
      if (current) setData(result);
    });
    return () => {
      current = false;
    };
  }, [state, locale, subject.id, kind]);
  const loaded = data?.regions[kind] ?? { state: 'loading' };
  const context =
    loaded.state === 'ready'
      ? loaded.context
      : {
          subjectId: subject.id,
          subjectLabel: subject.label,
          place: { kind: 'global' as const, id: GLOBAL },
        };
  const readyRegion: CommunityRegion = {
    state: 'ready',
    threads: [],
    next: null,
    context,
    reactionsAsOf: { epoch: 1, position: '1' },
  };
  const region: CommunityRegion =
    state === 'populated'
      ? loaded
      : state === 'empty'
        ? readyRegion
        : state === 'continuation'
          ? { ...readyRegion, next: 'community-next' }
          : { state };
  const href = subjectViewHref(subject, locale, kind === 'review' ? 'reviews' : 'discussion');
  return (
    <SubjectCommunityContext.Provider value={data}>
      <PatternStory>
        <div className="w-full max-w-4xl p-4 sm:p-8">
          <SubjectCommunityRegion
            id="subject-community"
            kind={kind}
            region={region}
            authors={data?.authors ?? {}}
            now={data?.now ?? '2026-10-31T00:00:00.000Z'}
            subject={subject}
            locale={locale}
            href={href}
            paged={kind === 'review'}
          />
        </div>
      </PatternStory>
    </SubjectCommunityContext.Provider>
  );
}

const meta = {
  title: 'Subjects/Community/Subject Community',
  id: 'patterns-subject-community',
  component: CommunityPattern,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof CommunityPattern>;
export default meta;
type Story = StoryObj<typeof meta>;

export const CharacterDiscussion: Story = {
  args: { state: 'populated', subject: communityCharacter, kind: 'discussion' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('link', { name: 'What does the fox teach the prince?' })).toBeVisible();
    const replies = canvas.getByRole('link', { name: m.board_thread_replies({ count: '2' }) });
    await expect(replies).toHaveAttribute('href', expect.stringMatching(/#thread-posts-heading$/));
    await expect(canvas.queryByRole('link', { name: m.subject_community_more() })).toBeNull();
    const start = canvas.getByRole('link', { name: m.subject_community_discuss() }) as HTMLAnchorElement;
    const signIn = new URL(start.href);
    expect(signIn.pathname).toBe('/auth/sign-in');
    expect(signIn.searchParams.get('return_to')).toBe(
      `/${getLocale()}/subjects/${communityCharacter.id}/publish/${GLOBAL}/discussion`,
    );
  },
};
export const Empty: Story = {
  args: { state: 'empty' },
  parameters: {
    docs: {
      description: {
        story: 'An empty Global review page without publication advice in the fixture.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.subject_reviews_empty())).toBeVisible();
    await expect(canvas.queryByText(m.subject_community_board_unavailable())).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.subject_community_review() })).toBeNull();
  },
};
export const Loading: Story = { args: { state: 'loading' } };
export const Unavailable: Story = { args: { state: 'unavailable' } };
export const Closed: Story = { args: { state: 'closed' } };
export const FilteredPage: Story = { args: { state: 'continuation' } };

const sourceA = { id: '0192f3a0-6c1e-7b2a-9d4e-9a2b3c4d0005', title: 'Reading club' };
const sourceB = { id: '0192f3a0-6c1e-7b2a-9d4e-9a2b3c4d0006', title: 'Reader forum' };
function checkedSources(failure: 'conflict' | 'unavailable' | 'withheld'): Story {
  return {
    loaders: [async () => ({ activity: { reads: 0, commands: [] } })],
    render: (_args, { loaded: { activity } }) => (
      <PatternStory visitor="Signed In">
        <div className="max-w-xl px-4">
          <SubjectRealmSettingsEditor
            subjectId={communitySubject.id}
            reader="0192f3a0-6c1e-7b2a-9d4e-9a2b3c4d0011"
            realms={[sourceA, sourceB]}
            read={async () => {
              const changed = activity.reads++ > 0;
              return {
                kind: 'current',
                configuration: {
                  revision: changed ? sourceB.id : sourceA.id,
                  officialRealmId: changed ? sourceB.id : null,
                  sourceRealmIds: changed && failure === 'unavailable' ? [sourceA.id] : [],
                  withheld: changed && failure === 'withheld',
                },
              };
            }}
            save={async (command) => {
              activity.commands.push(command);
              return activity.commands.length === 1
                ? { kind: failure === 'unavailable' ? 'unavailable' : 'conflict' }
                : { kind: 'current', configuration: { ...command.configuration, withheld: false } };
            }}
          />
        </div>
      </PatternStory>
    ),
    play: async ({ canvasElement, loaded: { activity } }) => {
      const canvas = within(canvasElement);
      await userEvent.click(await canvas.findByText(m.subject_realm_settings()));
      const choice = () => canvas.getByRole('checkbox', { name: sourceA.title });
      const submit = () => userEvent.click(canvas.getByRole('button', { name: m.subject_realm_settings_save() }));
      await userEvent.click(choice());
      await submit();
      await waitFor(() => expect(activity.reads).toBe(2));
      await expect(activity.commands).toHaveLength(1);
      if (failure === 'withheld') {
        await expect(await canvas.findByRole('button', { name: m.subject_realm_settings_use_visible() })).toBeVisible();
        await expect(canvas.queryByRole('checkbox', { name: sourceA.title })).toBeNull();
      } else if (failure === 'unavailable') {
        await userEvent.click(await canvas.findByRole('button', { name: m.realm_appearance_retry() }));
        await waitFor(() => expect(activity.commands).toHaveLength(2));
        await expect(activity.commands[1]).toEqual(activity.commands[0]);
      } else {
        await expect(choice()).toBeChecked();
        await userEvent.click(await canvas.findByRole('button', { name: m.realm_appearance_review() }));
        await submit();
        await waitFor(() => expect(activity.commands).toHaveLength(2));
        await expect(activity.commands[1].configuration).toEqual({
          revision: sourceB.id,
          officialRealmId: sourceB.id,
          sourceRealmIds: [sourceA.id],
        });
      }
    },
  };
}

export const ChangedSources = checkedSources('conflict');
export const InterruptedSources = checkedSources('unavailable');
export const WithheldSources = checkedSources('withheld');
