import type { Meta, StoryObj } from '@storybook/react-vite';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { catalogueEntries } from '../../../features/catalogue/catalogue-entry';
import { characterFragment } from '../../../features/catalogue/game-content-visit';
import { namesakeRealm, namesakeWork, selectPeopleReading, peopleReadingId } from '../../../kernel/fake/people-reading';
import { getLocale } from '../../../paraglide/runtime';
import { subjectViewHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

function prepare() {
  selectPeopleReading('namesakes');
  return () => selectPeopleReading();
}
function unavailableCorrection() {
  selectPeopleReading('unavailable-correction');
  return () => selectPeopleReading();
}
function WorkCharacters({
  contributor = false,
  scoped = false,
  changed = false,
  unavailable = false,
}: {
  contributor?: boolean;
  scoped?: boolean;
  changed?: boolean;
  unavailable?: boolean;
}) {
  const locale = getLocale();
  const path = subjectViewHref(
    namesakeWork,
    locale,
    changed || unavailable ? 'characters' : 'overview',
    scoped ? 'realm=' + namesakeRealm.id : '',
  );
  const entry = unavailable
    ? catalogueEntries.character({
        id: peopleReadingId(1),
        label: 'Sora',
        locale,
        context: PAGE_GLOBAL_CONTEXT,
        via: path + characterFragment(peopleReadingId(1), peopleReadingId(120)),
      }).href
    : changed
      ? path + characterFragment(peopleReadingId(1), peopleReadingId(119))
      : path;
  return (
    <PageStory
      visitor={contributor ? 'Signed In' : 'Signed Out'}
      prepareSessionOnEntry
      previewNewTabs
      prepareFixture={unavailable ? unavailableCorrection : prepare}
      path={entry}
    />
  );
}
const meta = {
  title: 'Subjects/Characters/Work and characters',
  id: 'subjects-work-characters',
  component: WorkCharacters,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Two fictional characters named Sora appear in the same novel. Open the cartographer, inspect the recorded height and return to the exact appearance. The changed visit pairs a current statement with a different target.',
      },
    },
  },
} satisfies Meta<typeof WorkCharacters>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Guest: Story = {};
export const Contributor: Story = { args: { contributor: true } };
export const Community: Story = { args: { scoped: true } };
export const Unavailable: Story = { args: { unavailable: true } };
export const Changed: Story = { args: { changed: true } };
