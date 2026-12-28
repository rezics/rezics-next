import { visitGuestShelf } from '../../support/book-shelf';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { SubjectLibrarySlot } from '../../../library/subject-slot-view';
import type { SubjectLibrarySlotData } from '../../../library/subject-slot-contract';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { subjectHref } from '../../../subject/subject-href';
import subjectRecording from '../../../kernel/recorded/subject.json';
import { qualifiedRealm as realm, qualifiedSubject } from '../../../kernel/fake/qualified-relations';
import { PageStory, PatternStory, pageReady } from '../../page';

const meta = {
  title: 'Subjects/Library and Rating/Library Sign-in Return Context',
  id: 'pages-subjects-library-sign-in-return-context',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Use a shelf action, inspect the account prompt, then return to the same reader. The installed route covers a requested Realm. Direct leaf examples exercise the full view address and canonical fallback without starting authentication.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const realmPath = () => `${subjectHref(qualifiedSubject, getLocale()).href}?realm=${realm}`;
const signedOut: SubjectLibrarySlotData = {
  session: 'signed-out',
  csrfToken: null,
  entryAvailable: false,
  entry: null,
  publicCollections: null,
  publicCollectionsNext: null,
  collectionsLoaded: false,
  collections: null,
  labels: null,
};

function currentSubject() {
  const locale = getLocale();
  return {
    id: subjectRecording.subject.id,
    label: subjectRecording.subject.labels[locale],
    type: subjectRecording.subject.type,
  };
}

function LeafStory({ fallback = false }: { fallback?: boolean }) {
  const subject = currentSubject();
  const path = subjectHref(subject, getLocale()).href;
  return (
    <PatternStory
      visitor="Signed Out"
      path={fallback ? '/' : `${path}/editions?realm=${realm}&node=editions&cursor=opaque%2Bnext`}
    >
      <AppShell>
        <h1 className="font-sans text-3xl font-semibold">{subject.label}</h1>
        <SubjectLibrarySlot presentation="book" subject={subject} locale={getLocale()} data={signedOut} />
      </AppShell>
    </PatternStory>
  );
}

async function expectReturn(context: { canvasElement: HTMLElement }, target: string) {
  await pageReady(context);
  await visitGuestShelf(context.canvasElement, target);
  await expect(context.canvasElement.querySelector('[name="csrf_token"]')).toBeNull();
}

export const RealmReader: Story = {
  render: () => <PageStory visitor="Signed Out" path={realmPath()} />,
  play: (context) => expectReturn(context, realmPath()),
};

export const CurrentReaderView: Story = {
  render: () => <LeafStory />,
  play: (context) =>
    expectReturn(
      context,
      `${subjectHref(currentSubject(), getLocale()).href}/editions?realm=${realm}&node=editions&cursor=opaque%2Bnext`,
    ),
};

export const CanonicalFallback: Story = {
  render: () => <LeafStory fallback />,
  play: (context) => expectReturn(context, subjectHref(currentSubject(), getLocale()).href),
};

export const PrivateParametersExcluded: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={`${realmPath()}&code=private-code&csrf_token=private-csrf&return_to=https%3A%2F%2Fevil.test`}
    />
  ),
  play: async (context) => {
    await expectReturn(context, realmPath());
    const slot = within(context.canvasElement).getByRole('region', { name: m.library_subject_heading() });
    await expect(slot.querySelector('form')).toBeNull();
  },
};
