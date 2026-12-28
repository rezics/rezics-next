import { pendingCommand } from '../../economy/commands';
import type { WalletViewData } from '../../economy/native';
import type { FakeRoute } from '../fake-modules';
import { inferenceFixture } from './economy-inference';
import { storyAccountId, storyViewerId } from './identities';

type Balance = WalletViewData['directory']['balances'][number];
type Entry = NonNullable<WalletViewData['statement']>['entries'][number];
type Population = 'repeated' | 'large' | 'sparse' | 'empty';

export const walletFixtureSize = { balances: 241, entries: 257 } as const;
export const walletFixtureLongAsset = 'TEST-CREDIT-000-CREATOR-REVENUE-RESERVE-WITH-LONG-ASSET-NAME';
export const walletFixtureLongOperation = `fixture-${'creator-revenue-adjustment-'.repeat(8)}257`;

const primaryBalance: Balance = {
  asset: { id: 'TEST-CREDIT', scale: 2, transferable: true },
  available: '7125',
  posted: '8850',
  held: '1725',
  restricted: '0',
  pending: '0',
};

const sparseEntries: Entry[] = [
  {
    operationId: 'example-fill-quote',
    position: '3',
    kind: 'capture',
    postedDelta: '-1150',
    heldDelta: '-1150',
    recordedAt: '2026-11-22T07:24:10Z',
  },
  {
    operationId: 'example-hold',
    position: '2',
    kind: 'reserve',
    postedDelta: '0',
    heldDelta: '2875',
    recordedAt: '2026-11-22T07:18:10Z',
  },
  {
    operationId: 'example-award',
    position: '1',
    kind: 'issue',
    postedDelta: '10000',
    heldDelta: '0',
    recordedAt: '2026-11-22T07:12:10Z',
  },
];

const movements = [
  { kind: 'deposit', postedDelta: '4800', heldDelta: '0' },
  { kind: 'reserve', postedDelta: '0', heldDelta: '1275' },
  { kind: 'capture', postedDelta: '-875', heldDelta: '-875' },
  { kind: 'release', postedDelta: '0', heldDelta: '-400' },
  { kind: 'withdrawal', postedDelta: '-2050', heldDelta: '0' },
  { kind: 'withdrawal_return', postedDelta: '2050', heldDelta: '0' },
] satisfies Pick<Entry, 'kind' | 'postedDelta' | 'heldDelta'>[];

function walletFixtureTransaction(position: number) {
  return `80000000-0000-4000-8000-${String(position).padStart(12, '0')}`;
}

function largeEntries(): Entry[] {
  return Array.from({ length: walletFixtureSize.entries }, (_, index) => {
    const position = index + 1;
    const movement = movements[index % movements.length]!;
    return {
      ...movement,
      position: String(position),
      operationId:
        position === walletFixtureSize.entries ? walletFixtureLongOperation : `fixture-operation-${position}`,
      recordedAt: new Date(Date.UTC(2026, 10, 1, index * 2)).toISOString(),
      ...(movement.kind === 'withdrawal_return' ? { relatedOperationId: walletFixtureTransaction(position - 1) } : {}),
    };
  }).reverse();
}

function largeBalances(entries: Entry[]): Balance[] {
  const posted = entries.reduce((sum, entry) => sum + BigInt(entry.postedDelta), 0n);
  const held = entries.reduce((sum, entry) => sum + BigInt(entry.heldDelta), 0n);
  return [
    { ...primaryBalance, posted: posted.toString(), held: held.toString(), available: (posted - held).toString() },
    ...Array.from({ length: walletFixtureSize.balances - 1 }, (_, index) => {
      const pendingOnly = index % 7 === 0;
      const held = pendingOnly ? 0n : BigInt(index % 5) * 125n;
      const restricted = !pendingOnly && index % 3 === 0 ? 225n : 0n;
      const available = pendingOnly ? 0n : (index === 1 ? 922337203685477n : 987654321n) / BigInt(index + 1);
      return {
        asset: {
          id: index === 0 ? walletFixtureLongAsset : `TEST-CREDIT-${String(index).padStart(3, '0')}`,
          scale: index % 4,
          transferable: index % 3 !== 0,
        },
        available: available.toString(),
        posted: (available + held + restricted).toString(),
        held: held.toString(),
        restricted: restricted.toString(),
        pending: pendingOnly ? '5500' : '0',
      };
    }),
  ];
}

export const walletTransferFixture = {
  asset: primaryBalance.asset.id,
  senderId: '0a300000-0000-4000-8000-000000000301',
  recipient: {
    id: '0a300000-0000-4000-8000-000000000302',
    handle: 'wallet-recipient',
    displayName: 'Wallet Recipient',
  },
  amount: '9007199254740993',
  transactionId: walletFixtureTransaction(1),
} as const;
type TransferFixture = { viewer: string; operationId: string | undefined };
let active:
  | {
      directory: Balance[];
      statement: Entry[];
      transfer?: TransferFixture;
      usage?: ReturnType<typeof inferenceFixture>['usage'];
    }
  | undefined;

export function prepareWalletInference() {
  const fixture = inferenceFixture(primaryBalance.asset);
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

function transferEntry(operationId: string, postedDelta: string): Entry {
  return {
    operationId,
    transactionId: walletTransferFixture.transactionId,
    position: '1',
    kind: 'transfer',
    postedDelta,
    heldDelta: '0',
    recordedAt: '2026-11-22T07:24:10Z',
  };
}

export function prepareWalletTransferFixture(actor: 'sender' | 'recipient') {
  return () => {
    const { senderId, recipient, amount, transactionId } = walletTransferFixture;
    const incoming = actor === 'recipient';
    const viewer = incoming ? recipient.id : senderId;
    const storage = pendingCommand(viewer, 'transfer');
    const clearPending = () => {
      const command = storage.read();
      if (command) storage.accept(command);
    };
    clearPending();
    const posted = incoming ? amount : '9223372036854775807';
    const fixture = {
      directory: [{ ...primaryBalance, available: posted, posted, held: '0' }],
      statement: incoming ? [transferEntry(transactionId, amount)] : [],
      transfer: { viewer, operationId: undefined },
    };
    active = fixture;
    return () => {
      clearPending();
      if (active === fixture) active = undefined;
    };
  };
}

export const repeatedOperations = [
  '018ffd3a-5401-7000-8000-f7cce63ba100',
  '018ffd3a-5402-7000-8000-f7cce63ba100',
  '018ffd3a-5403-7000-8000-f7cce63ba100',
];
export function prepareWalletFixture(population: Population) {
  return () => {
    const statement =
      population === 'repeated'
        ? [
            ...repeatedOperations.map((id, index) => ({
              ...transferEntry(id, '-2500'),
              position: String(4 - index),
              transactionId: walletFixtureTransaction(4 - index),
              recordedAt: new Date(Date.UTC(2026, 10, 22, 7, index === 2 ? 23 : 24, 45 - index * 15)).toISOString(),
            })),
            { ...sparseEntries[2]!, postedDelta: '15000' },
          ]
        : population === 'large'
          ? largeEntries()
          : population === 'sparse'
            ? sparseEntries
            : [];
    const directory =
      population === 'repeated'
        ? [{ ...primaryBalance, posted: '7500', available: '7500', held: '0' }]
        : population === 'large'
          ? largeBalances(statement)
          : population === 'sparse'
            ? [primaryBalance]
            : [];
    const fixture = { directory, statement };
    active = fixture;
    return () => {
      if (active === fixture) active = undefined;
    };
  };
}

function page<T>(rows: T[], limit: number, cursor: (row: T) => string) {
  const shown = rows.slice(0, limit);
  return { shown, next: rows.length > limit ? cursor(shown.at(-1)!) : null };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (!active || !request.headers.has('authorization')) return;
      const { resources } = (await request.json()) as { resources: { type: string; id: string }[] };
      const resource = resources[0];
      const viewer = active.transfer?.viewer ?? storyViewerId;
      if (resources.length !== 1 || resource?.type !== 'access.account' || resource.id !== viewer) return;
      return {
        status: 200,
        resources: [
          {
            ...resource,
            viewerActions: [
              {
                action: 'wallet:read',
                operations: [
                  'wallet.list',
                  'wallet.read_statement_entry',
                  ...(active.usage ? ['wallet.inference_history'] : []),
                ],
              },
              ...(viewer === walletTransferFixture.senderId
                ? [{ action: 'wallet:transfer', operations: ['wallet.transfer', 'wallet.read_transfer_recipient'] }]
                : []),
            ],
          },
        ],
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/economy/inference',
    story: ({ request }) => {
      if (!active?.usage || !request.headers.has('authorization') || storyAccountId() !== storyViewerId) return;
      const query = new URL(request.url).searchParams;
      const after = query.get('after');
      const limit = Number(query.get('limit') ?? 20);
      const { shown, next } = page(
        active.usage.filter((entry) => !after || `${entry.reservedAt}/${entry.quoteId}` < after),
        limit,
        (entry) => `${entry.reservedAt}/${entry.quoteId}`,
      );
      return { status: 200, entries: shown, next };
    },
  },
  {
    method: 'GET',
    path: '/v1/economy/transfer-recipient',
    story: ({ request }) => {
      const { senderId, recipient } = walletTransferFixture;
      if (
        active?.transfer?.viewer !== senderId ||
        storyAccountId() !== senderId ||
        !request.headers.has('authorization')
      )
        return;
      const handle = new URL(request.url).searchParams.get('handle');
      return handle === recipient.handle ? { status: 200, __responseBody: recipient } : { status: 404 };
    },
  },
  {
    method: 'POST',
    path: `/v1/economy/wallets/${walletTransferFixture.asset}/transfers`,
    story: async ({ request }) => {
      const fixture = active;
      const { senderId, recipient, amount, transactionId } = walletTransferFixture;
      if (
        fixture?.transfer?.viewer !== senderId ||
        storyAccountId() !== senderId ||
        !request.headers.has('authorization')
      )
        return;
      const transfer = fixture.transfer;
      const body = (await request.json()) as { recipientId?: string; amount?: string };
      const key = JSON.parse(request.headers.get('idempotency-key') ?? 'null') as string | null;
      if (!key || body.recipientId !== recipient.id || body.amount !== amount) return { status: 400 };
      if (transfer.operationId) {
        return transfer.operationId === key ? { status: 200, operationId: key, transactionId } : { status: 422 };
      }
      transfer.operationId = key;
      const balance = fixture.directory[0]!;
      const posted = (BigInt(balance.posted) - BigInt(amount)).toString();
      fixture.directory[0] = { ...balance, available: posted, posted };
      fixture.statement.push(transferEntry(key, `-${amount}`));
      return { status: 503 };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/economy\/wallets(?:\/([^/]+)(\/statement(?:\/([^/]+))?)?)?$/,
    story: ({ request, match }) => {
      if (!active || !request.headers.has('authorization')) return;
      const params = new URL(request.url).searchParams;
      const { directory, statement } = active;
      const limit = Number(params.get('limit') ?? 20);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) return { status: 400 };
      const asset = match?.[1];
      if (!asset) {
        const after = params.get('after') ?? '';
        const { shown, next } = page(
          directory.filter((row) => row.asset.id > after),
          limit,
          (row) => row.asset.id,
        );
        return { status: 200, balances: shown, next };
      }
      const balance = directory.find((row) => row.asset.id === decodeURIComponent(asset));
      if (!balance) return { status: 404 };
      if (!match?.[2]) return { status: 200, ...balance };
      const history = balance.asset.id === primaryBalance.asset.id ? statement : [];
      if (match[3]) {
        const receipt = history.find((entry) => walletFixtureTransaction(Number(entry.position)) === match[3]);
        return receipt ? { status: 200, ...receipt } : { status: 404 };
      }
      const before = params.get('before');
      const { shown, next } = page(
        before === null ? history : history.filter((entry) => BigInt(entry.position) < BigInt(before)),
        limit,
        (entry) => entry.position,
      );
      return { status: 200, entries: shown, next };
    },
  },
];
