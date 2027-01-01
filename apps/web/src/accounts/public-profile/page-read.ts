import type { KernelClient } from '@rezics/client';
import type { SubjectPageData } from '../../features/pages/page-model';
import {
  AgentReadError,
  agentPath,
  agentTitle,
  continueAgentList,
  formerHandleRedirect,
  loadAgentPages,
} from '../../features/pages/agent';
import { isRecord } from '../../features/pages/shared';
import {
  pageProfile,
  plannedAccountProfileSource,
  viewIsPublic,
  type AccountView,
} from '../../features/pages/account-profile-reading';
import { subjectTabs } from '../../features/pages/views';
import { readPageAuthors } from '../../identity/read';
import { keepSearch } from '../../subject/subject-href';
import { activityFields, hasActivitySearch } from './activity-search/fields';
import { profileAuthor } from './book-credits';
import { readBookCredits } from './book-credits-read';
import { readPublicRealms } from './read';
import { OPERATOR_READ_MS, publicAccountRead } from './request';

/** A different account view starts a different list; other query selections keep their original bytes. */
function overviewFallback(locale: string, handle: string, view: AccountView, search = ''): string {
  const href = agentPath(locale, handle);
  const removed = ['cursor', 'viewUnavailable'];
  if (view === 'posts' || view === 'discussion') removed.push(...activityFields);
  if (view === 'posts' || view === 'discussion' || view === 'reviews') removed.push('order');
  const fragmentAt = search.indexOf('#');
  const query = fragmentAt < 0 ? search : search.slice(0, fragmentAt);
  const fragment = fragmentAt < 0 ? '' : search.slice(fragmentAt);
  const parameters = query.replace(/^\?/, '').split('&');
  const retained: string[] = [];
  for (const parameter of parameters) {
    // Decode names as URL query parameters, including escaped names and duplicate cursors.
    // Keep retained parameters verbatim so unrelated selections are not normalized.
    if (!parameter) continue;
    const entry = new URLSearchParams(parameter);
    if (!removed.some((key) => entry.has(key))) retained.push(parameter);
  }
  retained.push('viewUnavailable=1');
  return keepSearch(href, retained.join('&'), fragment);
}

export { pageProfile };

/** Keep the relationship's existence without returning its raw operator identifier. */
function hideUnavailableOperatorIds<T extends SubjectPageData>(page: T, accountId: string): T {
  let changed = false;
  const reads = Object.fromEntries(
    Object.entries(page.reads).map(([key, read]) => {
      if (!isRecord(read.body) || !Array.isArray(read.body.accounts)) return [key, read];
      let changedRead = false;
      const accounts = read.body.accounts.map((account) => {
        if (!isRecord(account) || account.id !== accountId || typeof account.operatorId !== 'string') return account;
        changed = true;
        changedRead = true;
        return { ...account, operatorId: null, operated: true };
      });
      return [key, changedRead ? { ...read, body: { ...read.body, accounts } } : read];
    }),
  );
  return changed ? ({ ...page, reads } as T) : page;
}

/** Public reads always use anonymous authority, including continuations and optional operator hydration. */
export async function loadPublicAccountJourney(
  client: KernelClient,
  input: {
    handle: string;
    locale: string;
    view?: AccountView | undefined;
    cursor?: string | undefined;
    search?: string | undefined;
  },
  signal?: AbortSignal,
) {
  const { handle, locale, cursor, search } = input;
  const view = input.view && input.view !== 'overview' ? input.view : undefined;
  const compositionView = view === 'realms' ? undefined : view;
  try {
    const [result, overview] = await publicAccountRead(
      client,
      (client) => loadAgentPages(client, handle, compositionView, locale),
      signal,
    );
    if (result.kind === 'missing' || overview?.kind === 'missing') {
      const moved = await publicAccountRead(
        client,
        (client) => formerHandleRedirect(client, handle, locale, view, search),
        signal,
      );
      if (moved) return { kind: 'redirect' as const, redirectTo: moved.href };
      if (view && overview?.kind === 'page')
        return {
          kind: 'redirect' as const,
          redirectTo: overviewFallback(locale, overview.page.account.handle, view, search),
        };
      return { kind: 'missing' as const };
    }
    const shown = overview ?? result;
    const profile = pageProfile(shown.page);
    if (profile?.movedTo)
      return {
        kind: 'redirect' as const,
        redirectTo: keepSearch(agentPath(locale, profile.movedTo, view), search),
      };
    if (
      view &&
      (!viewIsPublic(profile, view) || (view !== 'realms' && shown.page.views && !shown.page.views.includes(view)))
    )
      return {
        kind: 'redirect' as const,
        redirectTo: overviewFallback(locale, shown.page.account.handle, view, search),
      };
    // An absent/malformed public projection cannot opt into membership publication.
    if (view === 'realms' && !profile?.publicViews.realms)
      return {
        kind: 'redirect' as const,
        redirectTo: overviewFallback(locale, shown.page.account.handle, view, search),
      };
    const operatorId = profile?.operatorId;
    const identities = operatorId
      ? await publicAccountRead(
          client,
          (client) => readPageAuthors(client, [operatorId]),
          signal,
          OPERATOR_READ_MS,
        ).catch(() => null)
      : null;
    const identity = profile?.operatorId ? identities?.[profile.operatorId] : undefined;
    const operatorHandle =
      identity && 'handle' in identity && typeof identity.handle === 'string' && identity.handle
        ? identity.handle
        : null;
    const displayName =
      identity && 'displayName' in identity && typeof identity.displayName === 'string' && identity.displayName
        ? identity.displayName
        : null;
    const operator =
      identity && identity.state !== 'deleted' && 'handle' in identity && (operatorHandle || displayName)
        ? { id: identity.id, handle: operatorHandle, displayName }
        : undefined;
    const activity = view === 'posts' || view === 'discussion';
    const contributionParams = activity || view === 'reviews' ? new URLSearchParams(search) : undefined;
    const oldest =
      contributionParams !== undefined &&
      (!activity || !hasActivitySearch(contributionParams)) &&
      contributionParams.get('order') === 'oldest';
    const page =
      compositionView && (cursor || oldest)
        ? await publicAccountRead(client, (client) => continueAgentList(client, result.page, cursor, oldest), signal)
        : result.page;
    signal?.throwIfAborted();
    const publicOverview = hideUnavailableOperatorIds(shown.page, shown.page.account.id);
    const publicPage = hideUnavailableOperatorIds(page, shown.page.account.id);
    const params = contributionParams ?? new URLSearchParams(search);
    const selected = params.getAll('booksBy');
    const author = !view && selected.length === 1 ? profileAuthor(publicOverview) : undefined;
    const bookCredits =
      author && selected[0] === author.id ? await readBookCredits(client, author, params, locale, signal) : undefined;
    const accountProfileSource = compositionView ? plannedAccountProfileSource(publicOverview) : undefined;
    return {
      kind: 'page' as const,
      view: (view ?? 'overview') as AccountView,
      handle,
      page: accountProfileSource ? { ...publicPage, accountProfileSource } : publicPage,
      overview: publicOverview,
      bookCredits,
      ...(operator ? { operator } : {}),
      ...(cursor ? { cursor } : {}),
      ...(view === 'realms' && profile ? { realms: await readPublicRealms(client, profile, cursor, signal) } : {}),
      publicRealms: profile?.publicViews.realms === true,
      tabs: subjectTabs(shown.page),
      title: agentTitle(shown.page),
    };
  } catch (error) {
    return {
      kind: 'state' as const,
      state: error instanceof AgentReadError ? error.state : ('unavailable' as const),
      ...(error instanceof AgentReadError && error.retryAt !== undefined ? { retryAt: error.retryAt } : {}),
    };
  }
}
