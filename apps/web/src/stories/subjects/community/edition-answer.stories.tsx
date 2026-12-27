import type { Meta, StoryObj } from '@storybook/react-vite';
import { editionContributor, prepareEditionCorrection } from '../../../kernel/fake/book-identifiers';
import { acceptedEditionReply, prepareReplyExample, replyEdition } from '../../../kernel/fake/book-reply-evidence';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { PageStory } from '../../page';

const meta = {
  title: 'Subjects/Community/Edition answer',
  id: 'pages-subjects-edition-answer',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function visit(state: 'edited' | 'cleared' | 'withdrawn', direct = false) {
  const locale = getLocale();
  const edition = subjectHref({ id: replyEdition.id, label: replyEdition.labels.en! }, locale);
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={editionContributor}
      prepareFixture={() => {
        const closeEdition = prepareEditionCorrection();
        const closeReply = prepareReplyExample(state);
        return () => {
          closeReply();
          closeEdition();
        };
      }}
      path={direct ? exactRevisionHref(acceptedEditionReply, locale) : edition.href + '/questions?sort=oldest'}
    />
  );
}

export const Questions: Story = {
  name: 'Two printings · the reply was edited',
  render: () => visit('edited'),
};

export const Withdrawn: Story = {
  name: 'The selected reply becomes unavailable',
  render: () => visit('withdrawn'),
};

export const Cleared: Story = {
  name: 'The selection changes while opening the reply',
  render: () => visit('cleared'),
};

export const Direct: Story = {
  name: 'Open the shared revision independently',
  render: () => visit('edited', true),
};
