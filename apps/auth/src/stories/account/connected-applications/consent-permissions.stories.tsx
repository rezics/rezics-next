import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useMemo } from 'react';
import { SecurityInventory, type InventorySource } from '../../../security-inventory-view';
import type { GrantedConsent, InventoryPage } from '../../../security-inventory';
import { SecurityPage } from '../../../routes/security';
import { initial } from '../security/fixtures';
import { AuthPage } from '../../../frame';
import { m } from '../../../paraglide/messages.js';
import { permissionRemovalLabel } from '../../../permission-description';
import { AuthStory, button, waitFor, preparingInventory, unavailableInventory } from '../../support/auth-story';

export default {
  title: 'Account/Connected Applications/Review App Permissions',
  id: 'pages-account-consent-permissions',
};
const consent: GrantedConsent = {
  client_id: 'third-party',
  display_name: 'Reading companion',
  granted: ['openid', 'offline_access', 'subject:read'],
  status: 'current',
  reducible: true,
  pending_reduction: false,
};
function inventory(rows: () => GrantedConsent[]): InventorySource {
  return async (view) =>
    ({ kind: 'ready', rows: view === 'clients' ? [] : rows(), next: null }) as InventoryPage<typeof view>;
}
const current = inventory(() => [consent]);
const identitySource = async () => ({
  kind: 'ready' as const,
  accountId: initial.accountId,
  email: 'reader@example.test',
});

// Keep the same anonymous mix in the read-only and editable journeys.
function unnamed(client_id: string, granted: string[]): GrantedConsent {
  return { ...consent, client_id, display_name: null, granted, status: granted.length ? 'current' : 'inactive' };
}
const anonymous = [
  unnamed('archived-mobile', []),
  unnamed('account-tools', ['account:manage', 'account:update', 'organization:membership']),
  unnamed('access-console', ['access:grant', 'gate:any', 'gate:vault']),
  unnamed('reader-web', ['openid']),
];
const readOnlyAccess = inventory(() => anonymous.map((app) => ({ ...app, reducible: false })));
const bookClub = {
  ...consent,
  client_id: 'app-322d80a7-e56a-4090-a028-f9376eb1983f',
  display_name: 'Book club',
  granted: ['openid'],
};
const editable = [
  consent,
  {
    ...consent,
    client_id: 'reader-library',
    granted: [
      'openid',
      'offline_access',
      'library_entry:list',
      'library_entry:read',
      'library_entry:update',
      'progress_session:list',
      'progress_session:read',
      'progress_session:create',
      'progress_session:update',
      'subject:read',
      'archive:read',
      'archive:write',
    ],
  },
  ...anonymous,
  bookClub,
  {
    ...consent,
    client_id: 'book-club-catalogue',
    display_name: 'Book club',
    granted: ['subject:read', 'archive:read', 'archive:write'],
  },
];
// A full bounded page followed by the same adverse comparison, including a failed first transition.
const firstPage = [
  'Atlas Reader',
  'Bookmark Studio',
  'Chapter notes',
  'Cloud shelf',
  'Daybreak',
  'Edition Index',
  'Fieldwork',
  'Garden journal',
  'Horizon',
  'Inkstone',
  'Journal',
  'Keeper',
  'Leaflet',
  'Margin',
  'Northbound',
  'Open shelves',
  'Paper trail',
  'Quill',
  'Reading list',
  'Shelf planner',
].map((display_name, index) => ({
  ...consent,
  display_name,
  client_id: 'a-' + display_name.toLowerCase().replaceAll(' ', '-'),
  granted: index % 2 ? ['collection:read'] : ['library_entry:read', 'progress_session:read'],
}));
function EditableApps({ paged = false }: { paged?: boolean }) {
  const preview = useMemo(() => {
    let rows = paged ? [...firstPage, ...editable] : editable;
    let failNext = paged;
    const source: InventorySource = async (view, cursor) => {
      if (view === 'clients') return { kind: 'ready', rows: [], next: null } as InventoryPage<typeof view>;
      if (cursor && failNext) {
        failNext = false;
        return { kind: 'unavailable' } as const;
      }
      const start = cursor ? 20 : 0;
      return {
        kind: 'ready',
        rows: rows.slice(start, start + 20),
        next: !cursor && paged ? 'second-page' : null,
      } as InventoryPage<typeof view>;
    };
    return {
      source,
      grants: rows,
      update(client: string, retained: string[]) {
        rows = rows.map((row) =>
          row.client_id === client
            ? { ...row, granted: retained, status: retained.length ? 'current' : 'inactive' }
            : row,
        );
      },
    };
  }, [paged]);
  return (
    <AuthStory grants={preview.grants} onConsent={preview.update}>
      <SecurityPage initial={initial} identitySource={identitySource} inventorySource={preview.source} />
    </AuthStory>
  );
}

// Enter like the Account link without adding a history step inside the composed preview.
function enterConnections() {
  const previous = window.location.href;
  window.history.replaceState(window.history.state, '', '#connections');
  return () => window.history.replaceState(window.history.state, '', previous);
}

export const ReviewUnnamedApplications = {
  name: 'Review app access or disconnect sign-in',
  beforeEach: enterConnections,
  render: () => <EditableApps />,
};

export const UnnamedApplications = {
  name: 'Inspect unnamed apps, read-only',
  beforeEach: enterConnections,
  render: () => (
    <AuthStory>
      <SecurityPage initial={initial} identitySource={identitySource} inventorySource={readOnlyAccess} />
    </AuthStory>
  ),
};

export const FullPage = {
  name: 'Full page and retry before review',
  beforeEach: enterConnections,
  render: () => <EditableApps paged />,
};

async function expectAuthPage(canvas: HTMLElement, heading = m.auth_security_heading()) {
  const main = await waitFor(() => canvas.querySelector('main'));
  if (canvas.querySelectorAll('main, [role="main"]').length !== 1)
    throw new Error('Consent pages must have exactly one main landmark');
  const headings = canvas.querySelectorAll('h1');
  if (headings.length !== 1 || !main.contains(headings[0]!) || headings[0]?.textContent !== heading)
    throw new Error('Consent pages must have their localized page heading inside main');
}

async function selectSubset(canvas: HTMLElement) {
  await expectAuthPage(canvas);
  (await waitFor(() => button(canvas, m.auth_inventory_review_named({ name: 'Reading companion' })))).click();
  await waitFor(() => canvas.querySelector('[data-review-scope]'));
  if (button(canvas, m.auth_inventory_review_removal())) throw new Error('Unchanged selection cannot be submitted');
  await waitFor(() => canvas.textContent?.includes(m.auth_permission_description_subject_read()));
  (
    await waitFor(() =>
      [...canvas.querySelectorAll('button')].find(
        (entry) => entry.getAttribute('aria-label') === permissionRemovalLabel('offline_access'),
      ),
    )
  ).click();
  (await waitFor(() => button(canvas, m.auth_inventory_review_removal()))).click();
  await waitFor(() => canvas.textContent?.includes(m.auth_inventory_reduce_confirm()));
  const fieldset = canvas.querySelector('#inventory-consents-heading')?.parentElement?.querySelector('fieldset');
  if (!fieldset?.textContent?.includes('offline_access'))
    throw new Error('Confirmation must show exact removed permission');
  if (fieldset.querySelector('input[type="checkbox"]')) throw new Error('No grant or restore checkbox is allowed');
}

export const SubsetReduction = {
  name: 'Reducing permissions ends the session',
  tags: ['!dev', 'interaction'],
  render: () => (
    <AuthStory>
      <SecurityPage initial={initial} identitySource={identitySource} inventorySource={current} />
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await selectSubset(canvasElement);
    (await waitFor(() => button(canvasElement, m.auth_inventory_reduce()))).click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_connected_operation_acknowledged()));
    await waitFor(() => canvasElement.querySelector('a[href="/login"]'));
    if (
      canvasElement.querySelector('#inventory-consents-heading') ||
      canvasElement.textContent?.includes('Security key')
    )
      throw new Error('Acknowledgement must retire the previous security page');
  },
};
export const UnknownResponse = {
  name: 'Check grants after an unknown response',
  render: () => (
    <AuthStory mode="unknown">
      <SecurityPage initial={initial} identitySource={identitySource} inventorySource={current} />
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await selectSubset(canvasElement);
    (await waitFor(() => button(canvasElement, m.auth_inventory_reduce()))).click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_inventory_unknown()));
    if (canvasElement.textContent?.includes(m.auth_connected_operation_acknowledged()))
      throw new Error('Unknown cannot confirm reduction');
    if (button(canvasElement, m.auth_inventory_reduce())) throw new Error('Unknown cannot replay the old draft');
    (await waitFor(() => button(canvasElement, m.auth_connected_review_current()))).click();
    await waitFor(() => canvasElement.textContent?.includes('Reading companion'));
    await waitFor(() => canvasElement.textContent?.includes(m.auth_connected_operation_unknown()));
  },
};
export const PendingOnConfirmation = {
  name: 'Removal already pending',
  render: () => {
    let reads = 0;
    const source = inventory(() => [{ ...consent, pending_reduction: ++reads > 1 }]);
    return (
      <AuthStory>
        <SecurityPage initial={initial} identitySource={identitySource} inventorySource={source} />
      </AuthStory>
    );
  },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await selectSubset(canvasElement);
    (await waitFor(() => button(canvasElement, m.auth_inventory_reduce()))).click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_inventory_consent_pending()));
    if (button(canvasElement, m.auth_inventory_reduce()) || canvasElement.querySelector('[data-review-client]'))
      throw new Error('A pending reduction must be read-only');
  },
};
export const StaleReviewRequiresFreshDecision = {
  name: 'Review changed permissions again',
  render: () => {
    let reads = 0;
    const source = inventory(() => [
      {
        ...consent,
        granted: reads++ < 2 ? consent.granted : [...consent.granted, 'account:read'],
      },
    ]);
    return (
      <AuthStory mode="refused">
        <SecurityPage initial={initial} identitySource={identitySource} inventorySource={source} />
      </AuthStory>
    );
  },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await selectSubset(canvasElement);
    (await waitFor(() => button(canvasElement, m.auth_inventory_reduce()))).click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_consent_stale_review()));

    await waitFor(() => canvasElement.textContent?.includes(m.auth_connected_operation_refused()));
    if (!button(canvasElement, m.auth_inventory_review_named({ name: 'Reading companion' })))
      throw new Error('The updated grant must be available for a fresh decision');
    button(canvasElement, m.auth_inventory_review_named({ name: 'Reading companion' }))!.click();
    await waitFor(() => canvasElement.textContent?.includes('account:read'));
  },
};
const restricted = inventory(() => [
  { ...consent, reducible: false },
  { ...consent, client_id: 'pending', pending_reduction: true },
  { ...consent, client_id: 'inactive', status: 'inactive', granted: [] },
  { ...consent, client_id: 'unavailable', status: 'unavailable', granted: [], reducible: false },
]);
export const Restricted = {
  render: () => (
    <AuthStory>
      <AuthPage heading={m.auth_security_heading()}>
        <SecurityInventory source={restricted} />
      </AuthPage>
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expectAuthPage(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_inventory_consent_pending()));
    if (canvasElement.querySelector('[data-review-client]')) throw new Error('Restricted grants are read-only');
  },
};
const relatedClients = [bookClub, { ...bookClub, client_id: 'app-322d80a7-e56a-4090-a018-f9376eb1983f' }];
export const DeletionPreflight = {
  render: () => (
    <AuthStory>
      <AuthPage heading={m.auth_account_delete_heading()}>
        <SecurityInventory
          preflight
          source={inventory(() => [
            ...relatedClients,
            {
              ...consent,
              granted: ['openid', '<unknown:permission>', `subject:read:${'unfamiliar_'.repeat(10)}`],
            },
          ])}
        />
      </AuthPage>
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expectAuthPage(canvasElement, m.auth_account_delete_heading());
    await waitFor(() =>
      [...canvasElement.querySelectorAll('code')].some((code) => code.textContent === '<unknown:permission>'),
    );
    await waitFor(() => canvasElement.textContent?.includes(m.auth_connected_unrecognized_granted()));
    const ids = relatedClients.map((app) => app.client_id);
    const rows = [...canvasElement.querySelectorAll('li')].filter(
      (item) => item.querySelector('h3')?.textContent === bookClub.display_name,
    );
    const section = rows[0]?.closest('details');
    if (section && !section.open) section.querySelector('summary')?.click();
    if (!ids.every((id, index) => rows[index]?.querySelector('code')?.textContent === shortenIdentifier(id, ids)))
      throw new Error('Same-name clients with identical grants must be distinguishable before deletion.');
    if (canvasElement.querySelector('unknown\\:permission')) throw new Error('Unknown tokens must render as text');
    if (
      button(canvasElement, m.auth_inventory_review_named({ name: 'Reading companion' })) ||
      button(canvasElement, m.auth_inventory_remove_named({ name: 'Reading companion' }))
    )
      throw new Error('Deletion preflight must remain read-only');
  },
};
export const Loading = {
  render: () => (
    <AuthStory>
      <AuthPage heading={m.auth_security_heading()}>
        <SecurityInventory source={preparingInventory} />
      </AuthPage>
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expectAuthPage(canvasElement);
  },
};
export const Unavailable = {
  render: () => (
    <AuthStory>
      <AuthPage heading={m.auth_security_heading()}>
        <SecurityInventory source={unavailableInventory} />
      </AuthPage>
    </AuthStory>
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expectAuthPage(canvasElement);
  },
};
