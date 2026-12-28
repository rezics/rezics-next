import { prepareChapterPlans } from '../../../kernel/fake/a-chapter-plans';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { useCallback } from 'react';
import { mangaSubjects, mangaSubjectIds, prepareNarrativeShowcase } from '../../../kernel/fake/a-narrative-showcase';
import accounts from '../../../kernel/recorded/accounts.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

// Follow the exact address in a second renderer without losing the selected installment.
function exactSubject(url: URL, member: boolean) {
  const [, locale, resource, id] = url.pathname.split('/');
  if (locale !== getLocale() || resource !== 'subjects' || !id || !mangaSubjectIds.has(id)) return;
  const preview = new URL('iframe.html', window.location.href);
  preview.searchParams.set('viewMode', 'story');
  preview.searchParams.set(
    'id',
    member ? 'pages-subjects-manga-showcase--series' : 'pages-subjects-manga-showcase--visitor',
  );
  preview.searchParams.set('globals', 'locale:' + locale);
  preview.searchParams.set('subject', url.pathname + url.search + url.hash);
  return preview;
}

export function MangaShowcase({
  entry = 'series',
  view = 'overview',
  member = false,
  interruption,
}: {
  entry?: keyof typeof mangaSubjects;
  view?: 'overview' | 'contents';
  member?: boolean;
  interruption?: Parameters<typeof prepareNarrativeShowcase>[0];
}) {
  const subject = mangaSubjects[entry];
  const locale = getLocale();
  const prepare = useCallback(() => {
    const release = prepareStoryServerRequests();
    const undo = prepareNarrativeShowcase(interruption);
    const finish = prepareChapterPlans();
    return () => {
      finish();
      undo();
      release();
    };
  }, [interruption]);
  const tab = useCallback((url: URL) => exactSubject(url, member), [member]);
  const selected = new URLSearchParams(window.location.search).get('subject');
  const path =
    entry === 'series' &&
    selected?.startsWith('/' + locale + '/subjects/') &&
    mangaSubjectIds.has(selected.split('/')[3] ?? '')
      ? selected
      : subjectViewHref({ id: subject.id, label: subject.labels.en! }, locale, view);
  return (
    <PageStory
      path={path}
      visitor={member ? 'Signed In' : 'Signed Out'}
      {...(member ? { accountId: accounts.accounts[0]!.id } : {})}
      credentialMode={member ? 'session' : 'anonymous'}
      previewNewTabs={tab}
      prepareFixture={prepare}
      audienceFixture="manga"
      ratingsFixture={entry === 'sparse' ? 'subject-ratings-empty' : 'subject-ratings-global'}
    />
  );
}
