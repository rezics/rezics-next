import { BookStory } from '../../support/book-showcase-story';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageStory } from '../../page';
import { catalogueContributor } from '../../../kernel/fake/catalogue-actions';
import { literaryCurrentVisitSearch } from '../../../features/catalogue/literary-current-visit';
import { getLocale } from '../../../paraglide/runtime';

const id = '0192f3a0-6c1e-7b2a-9d4e-000000000941';
const realm = '0192f3a0-6c1e-7b2a-9d4e-000000000942';
const meta = {
  title: 'Book/Components/Context Admission',
  id: 'pages-catalogue-literary-current-visit',
  parameters: { layout: 'fullscreen' },
  render: () => {
    const locale = getLocale();
    const subject = `/${locale}/subjects/${id}/book`;
    const search = literaryCurrentVisitSearch({
      context: '0192f3a0-6c1e-7b2a-9d4e-000000000943',
      realm,
      type: 'schema:Book',
      source: `${subject}?realm=${realm}`,
    });
    return (
      <PageStory
        visitor="Signed In"
        accountId={catalogueContributor}
        credentialMode="session"
        path={`${subject}/literary${search}`}
      />
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const NonGlobalCorrection: Story = {};
export const FromRealm: Story = { render: () => <BookStory realm /> };
