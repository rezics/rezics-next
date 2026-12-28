import type { KernelClient, Loan, LoanPage, LoanWrite } from '@rezics/client';
import { loanCalendarDay } from '../../library/loans-query';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId, storyViewerId } from './identities';
import { blueBinding, readingGroupCopy } from './copies-page-stories';
import inventory from '../recorded/library-copies.json';

/** Illustrative contracts, not recorded native acceptance or a second loan implementation. */
export type LoansStoryMode =
  | 'planning'
  | 'pages'
  | 'counter'
  | 'calendar'
  | 'paired'
  | 'open'
  | 'history'
  | 'concealed'
  | 'uncertain'
  | 'conflict'
  | 'copy'
  | 'later'
  | 'inventory';
export const loanStoryBoundary: LoanPage['boundary'] = { calendar: 'gregorian', zone: 'UTC', today: '2026-11-14' };
const id = (value: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(value).padStart(12, '0')}`;
export const exactLoanStoryIds = { overdue: id(1), undated: id(3) };
export const loanStoryNonOwner = id(201);
const availableAction = { allowed: true, reason: null } as const;
const returnedAction = { allowed: false, reason: 'returned' } as const;
const voidedAction = { allowed: false, reason: 'voided' } as const;

function loanIsOpen(loan: Loan): boolean {
  return loan.state !== 'returned' && loan.state !== 'voided';
}

export function illustrativeLoan(overrides: Partial<Loan> = {}): Loan {
  const action =
    overrides.state === 'returned' ? returnedAction : overrides.state === 'voided' ? voidedAction : availableAction;
  return {
    id: exactLoanStoryIds.overdue,
    copyId: '01a17a3b-700b-7781-9456-f4cc234fc6cc',
    revision: 3,
    direction: 'lent',
    counterparty: { kind: 'name', name: '  Camille — private loan note  ' },
    startedOn: '2026-11-01',
    dueOn: '2026-11-10',
    returnedOn: null,
    state: 'overdue',
    viewer: { state: 'owner' },
    actions: { extend: action, return: action, void: action },
    ...overrides,
  };
}
const item = (loan: Loan, title: string, revision = 7): LoanPage['items'][number] => ({
  loan,
  copy: {
    state: 'available',
    id: loan.copyId,
    revision,
    kind: 'physical',
    status: 'owned',
    context: { state: 'available', work: [{ id: id(101), labels: { en: title } }], facts: {} },
  },
});
export function illustrativeLoanPage(mode: LoansStoryMode): LoanPage {
  let items: LoanPage['items'] = [
    item(illustrativeLoan(), inventory.copies[0]!.subject.label, inventory.copies[0]!.revision),
    item(
      illustrativeLoan({
        id: id(2),
        copyId: id(12),
        direction: 'borrowed',
        dueOn: '2026-11-14',
        state: 'due',
        counterparty: { kind: 'name', name: 'Mira at the neighbourhood reading group' },
      }),
      'Kokoro',
    ),
    item(
      illustrativeLoan({ id: exactLoanStoryIds.undated, copyId: id(13), dueOn: null, state: 'undated' }),
      'A long illustrated collection of stories for the whole reading group',
    ),
  ];
  if (mode === 'counter') {
    const [paper, cloth, bag] = illustrativeLoanPage('paired').items;
    const person = { kind: 'name', name: 'River Lee' } as const;
    const earlier = Array.from({ length: 19 }, (_, i) =>
      item(
        illustrativeLoan({
          id: id(300 + i),
          copyId: id(400 + i),
          dueOn: '2026-11-06',
          counterparty: i ? { kind: 'name', name: `Workshop table ${i}` } : person,
        }),
        `Field journal · Volume ${i + 1}`,
      ),
    );
    items = [
      ...earlier,
      { ...paper!, loan: { ...paper!.loan, counterparty: person } },
      { ...cloth!, loan: { ...cloth!.loan, counterparty: { ...person, name: '  River   Lee  ' } } },
      { ...bag!, loan: { ...bag!.loan, counterparty: person, dueOn: null, state: 'undated' } },
    ];
  } else if (mode === 'planning' || mode === 'pages') {
    const [paper, cloth, borrowed] = illustrativeLoanPage('paired').items;
    const digital = inventory.copies[1]!;
    const ebook = item(
      illustrativeLoan({
        id: id(5),
        copyId: digital.id,
        direction: 'borrowed',
        dueOn: '2026-11-19',
        state: 'due',
        counterparty: { kind: 'person', state: 'concealed' },
      }),
      digital.subject.label,
      digital.revision,
    );
    ebook.copy.kind = 'digital';
    ebook.copy.holding = { subject: digital.subject, location: digital.location, note: digital.note };
    const earlier =
      mode === 'pages'
        ? Array.from({ length: 20 }, (_, i) =>
            item(
              illustrativeLoan({
                id: id(300 + i),
                copyId: id(400 + i),
                dueOn: '2026-11-06',
                counterparty: { kind: 'name', name: `Workshop table ${i + 1}` },
              }),
              `Field journal · Volume ${i + 1}`,
            ),
          )
        : [];
    items = [
      ...earlier,
      paper!,
      {
        ...cloth!,
        loan: { ...cloth!.loan, dueOn: '2026-11-13', counterparty: { kind: 'name', name: '  Jun · Saturday group  ' } },
      },
      borrowed!,
      ebook,
      items[2]!,
    ];
  } else if (mode === 'paired' || mode === 'calendar') {
    const original = inventory.copies[0]!;
    const pair = [original, blueBinding].map(({ id: copyId, subject, revision, note, location }, index) => {
      const row = item(illustrativeLoan({ id: index ? id(4) : id(1), copyId }), subject.label, revision);
      row.copy.holding = { subject, note, location };
      row.copy.context = {
        state: 'unsupported',
        facts: { 'schema:author': [{ kind: 'item', id: id(102), labels: { en: 'Antoine de Saint-Exupéry' } }] },
      };
      return row;
    });
    const borrowed = items[1]!;
    const { subject, location, note, revision } = readingGroupCopy;
    borrowed.copy.revision = revision;
    borrowed.copy.context = { state: 'unsupported', facts: {} };
    borrowed.copy.holding = { subject, location, note };
    items = [...pair, borrowed, ...items.slice(2)];
  } else if (mode === 'history') {
    const returned = illustrativeLoan({
      returnedOn: '2026-11-13',
      state: 'returned',
      actions: { extend: returnedAction, return: returnedAction },
    });
    items = [
      {
        ...item(returned, ''),
        copy: {
          state: 'deleted',
          id: returned.copyId,
          revision: null,
          kind: null,
          status: null,
          context: { state: 'missing' },
        },
      },
      {
        ...item({ ...returned, id: id(2), copyId: id(12), returnedOn: '2026-11-12' }, ''),
        copy: { state: 'missing', id: id(12), revision: null, kind: null, status: null, context: { state: 'missing' } },
      },
      item(
        illustrativeLoan({ id: id(3), copyId: id(13), state: 'voided', voidedOn: '2026-11-11' }),
        'A long illustrated collection of stories for the whole reading group',
      ),
    ];
  } else if (mode === 'concealed') {
    items = items.map((row, index) => ({
      ...row,
      loan: { ...row.loan, counterparty: { kind: 'person', state: 'concealed' } },
      copy: {
        ...row.copy,
        context:
          index === 0 ? { state: 'withheld' } : index === 1 ? { state: 'scope' } : { state: 'unsupported', facts: {} },
      },
    }));
  } else if (mode === 'later') {
    const paperback = inventory.copies[0]!;
    const earlier = Array.from({ length: 100 }, (_, index) =>
      item(
        illustrativeLoan({ id: id(1000 + index), copyId: index ? id(1200 + index) : id(851), dueOn: '2026-11-07' }),
        paperback.subject.label,
        paperback.revision,
      ),
    );
    items = [...earlier, items[0]!];
  } else if (mode === 'inventory') {
    const paperback = inventory.copies[0]!;
    items = [item(illustrativeLoan({ copyId: paperback.id }), paperback.subject.label, paperback.revision)];
  } else if (mode === 'copy') items = [];
  else if (mode === 'uncertain' || mode === 'conflict') items = items.slice(0, 1);
  return {
    filter: mode === 'history' ? 'history' : 'open',
    boundary: loanStoryBoundary,
    generation: 1,
    items,
    nextCursor: null,
  };
}

let mode: LoansStoryMode | undefined;
let page: LoanPage | undefined;
let lost = false;
let conflicted = false;
const receipts = new Map<string, { body: string; loan: Loan }>();

type StoryHolding = Pick<typeof blueBinding, 'id' | 'revision' | 'location' | 'note' | 'subject'>;
const holdings = new Map<string, StoryHolding>();

export function updateStoryLoanCopy(copy: StoryHolding) {
  holdings.set(copy.id, copy);
  if (!page) return;
  page.items = page.items.map((item) =>
    item.copy.id === copy.id && item.copy.state === 'available'
      ? {
          ...item,
          copy: {
            ...item.copy,
            revision: copy.revision,
            holding: { subject: copy.subject, note: copy.note, location: copy.location },
          },
        }
      : item,
  );
}

export function hasOpenStoryLoan(copyId: string) {
  return !!page?.items.some(({ loan }) => loan.copyId === copyId && loanIsOpen(loan));
}

export function setLoansStoryMode(next: LoansStoryMode) {
  mode = next;
  holdings.clear();
  page = illustrativeLoanPage(next);
  lost = false;
  conflicted = false;
  receipts.clear();
}
export function resetLoansStoryMode() {
  mode = undefined;
  page = undefined;
  holdings.clear();
  receipts.clear();
}
const conflict = { status: 409, code: 'conflict', type: 'https://rezics.com/problems/conflict' };
const invalid = { status: 400, code: 'invalid_request', type: 'https://rezics.com/problems/invalid_request' };
const unavailable = { status: 503, code: 'unavailable', type: 'https://rezics.com/problems/unavailable' };
const privateResponse = { 'cache-control': 'private, no-store' };
const notFound = { status: 404, code: 'not_found', headers: privateResponse };

type LoanDetailRoute = ReturnType<KernelClient['copy-loans']>;
type StoryLoanWrite =
  | { operation: 'create'; input: LoanWrite }
  | { operation: 'extend'; input: Parameters<LoanDetailRoute['patch']>[0] }
  | { operation: 'return'; input: Parameters<LoanDetailRoute['return']['post']>[0] }
  | { operation: 'void'; input: Parameters<LoanDetailRoute['void']['post']>[0] };

async function write(request: Request, routeOperation: StoryLoanWrite['operation']) {
  if (!mode || !page) return;
  if (storyAccountId() !== storyViewerId) return notFound;
  const { operation, input } = { operation: routeOperation, input: await request.json() } as StoryLoanWrite;
  const path = new URL(request.url).pathname;
  const key = request.headers.get('idempotency-key') ?? '';
  if (
    operation === 'void' &&
    (!key ||
      !input ||
      typeof input !== 'object' ||
      Object.keys(input).length !== 1 ||
      !Number.isSafeInteger(input.revision) ||
      input.revision < 1 ||
      input.revision > 2_147_483_647)
  )
    return invalid;
  const body = JSON.stringify({ operation, path, input });
  const receipt = receipts.get(key);
  if (receipt)
    return receipt.body === body ? { status: 200, loan: receipt.loan, boundary: loanStoryBoundary } : conflict;
  let loan: Loan;
  if (operation === 'create') {
    if (page.items.some(({ loan }) => loan.copyId === input.copyId && loanIsOpen(loan))) return conflict;
    loan = illustrativeLoan({
      id: id(49 + page.generation),
      copyId: input.copyId,
      revision: 1,
      direction: input.direction,
      counterparty: input.counterparty.kind === 'name' ? input.counterparty : { kind: 'person', state: 'concealed' },
      startedOn: input.startedOn,
      dueOn: input.dueOn ?? null,
      state: input.dueOn ? 'due' : 'undated',
    });
    page = {
      ...page,
      generation: page.generation + 1,
      items: [item(loan, inventory.copies[0]!.subject.label, input.copyRevision), ...page.items],
    };
    const selected = holdings.get(loan.copyId);
    if (selected) updateStoryLoanCopy(selected);
  } else {
    const loanId = path.split('/')[3];
    const row = page.items.find((row) => row.loan.id === loanId);
    if (!row || !loanIsOpen(row.loan) || row.loan.revision !== input.revision) return conflict;
    if (mode === 'conflict' && !conflicted) {
      conflicted = true;
      page = {
        ...page,
        generation: page.generation + 1,
        items: page.items.map((item) =>
          item === row
            ? { ...item, loan: { ...item.loan, revision: item.loan.revision + 1, dueOn: '2026-12-01', state: 'due' } }
            : item,
        ),
      };
      return conflict;
    }
    loan = {
      ...row.loan,
      revision: row.loan.revision + 1,
      ...(operation === 'extend'
        ? { dueOn: input.dueOn, state: input.dueOn < loanStoryBoundary.today ? ('overdue' as const) : ('due' as const) }
        : operation === 'void'
          ? {
              returnedOn: null,
              voidedOn: loanStoryBoundary.today,
              state: 'voided' as const,
              actions: { extend: voidedAction, return: voidedAction, void: voidedAction },
            }
          : {
              returnedOn: input.returnedOn,
              state: 'returned' as const,
              actions: { extend: returnedAction, return: returnedAction },
            }),
    };
    page = {
      ...page,
      generation: page.generation + 1,
      items: page.items.map((item) => (item === row ? { ...item, loan } : item)),
    };
  }
  receipts.set(key, { body, loan });
  if (
    (mode === 'uncertain' ||
      (mode === 'pages' && operation === 'extend') ||
      (mode === 'counter' && operation === 'return')) &&
    !lost
  ) {
    lost = true;
    return unavailable;
  }
  return { status: 200, loan, boundary: loanStoryBoundary };
}

function changePair(renewed: number) {
  if (!page) return;
  // A second session returned one copy and extended another during review.
  conflicted = true;
  page = {
    ...page,
    generation: page.generation + 1,
    items: page.items.map((item, index) => {
      if (index !== 0 && index !== renewed) return item;
      const loan = { ...item.loan, revision: item.loan.revision + 1 };
      return {
        ...item,
        loan:
          index === 0
            ? {
                ...loan,
                state: 'returned' as const,
                returnedOn: loanStoryBoundary.today,
                actions: { extend: returnedAction, return: returnedAction },
              }
            : { ...loan, state: 'due' as const, dueOn: '2026-11-21' },
      };
    }),
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/copy-loans',
    story: ({ request }) => {
      if (!mode || !page) return;
      const query = new URL(request.url).searchParams;
      const filter = query.get('filter') === 'history' ? 'history' : 'open';
      const requested = query.get('copyIds')?.split(',');
      if (mode === 'calendar' && requested && !conflicted) changePair(1);
      const direction = query.get('direction');
      const dueThrough = query.get('dueThrough');
      if (
        query.getAll('direction').length > 1 ||
        query.getAll('dueThrough').length > 1 ||
        (direction !== null && direction !== 'borrowed' && direction !== 'lent') ||
        (dueThrough !== null && (filter !== 'open' || !loanCalendarDay(dueThrough)))
      )
        return invalid;
      const items =
        storyAccountId() === storyViewerId
          ? page.items.filter(
              ({ loan }) =>
                (!requested || requested.includes(loan.copyId)) &&
                (filter === 'open') === loanIsOpen(loan) &&
                (direction === null || loan.direction === direction) &&
                (dueThrough === null || (loan.dueOn !== null && loan.dueOn <= dueThrough)),
            )
          : [];
      if (
        (mode === 'pages' || mode === 'planning' || mode === 'calendar' || mode === 'counter') &&
        !requested &&
        filter === 'open'
      ) {
        items.sort(
          (a, b) => (a.loan.dueOn ?? 'z').localeCompare(b.loan.dueOn ?? 'z') || a.loan.id.localeCompare(b.loan.id),
        );
        const next = `meeting-${page.generation}`;
        const cursor = query.get('cursor');
        if (cursor && cursor !== next) return { status: 409, code: 'stale_cursor' };
        const start = cursor ? 20 : 0;
        return {
          status: 200,
          ...page,
          filter,
          items: items.slice(start, start + 20),
          nextCursor: items.length > start + 20 ? next : null,
        };
      }
      if (mode === 'later') {
        const start = query.get('cursor') === 'more-open-loans' ? 100 : 0;
        return {
          status: 200,
          ...page,
          filter,
          items: items.slice(start, start + 100),
          nextCursor: items.length > start + 100 ? 'more-open-loans' : null,
        };
      }
      return { status: 200, ...page, filter, items };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/copy-loans\/([^/]+)$/,
    story: ({ request, match }) => {
      if (!mode || !page || request.headers.get('authorization') !== 'Bearer recorded-story-token') return;
      if (mode === 'counter' && !conflicted) changePair(20);
      const item =
        storyAccountId() === storyViewerId ? page.items.find(({ loan }) => loan.id === match?.[1]) : undefined;
      return item ? { status: 200, item, boundary: page.boundary, headers: privateResponse } : notFound;
    },
  },
  { method: 'POST', path: '/v1/copy-loans', story: ({ request }) => write(request, 'create') },
  { method: 'PATCH', path: /^\/v1\/copy-loans\/[^/]+$/, story: ({ request }) => write(request, 'extend') },
  { method: 'POST', path: /^\/v1\/copy-loans\/[^/]+\/return$/, story: ({ request }) => write(request, 'return') },
  { method: 'POST', path: /^\/v1\/copy-loans\/[^/]+\/void$/, story: ({ request }) => write(request, 'void') },
];
