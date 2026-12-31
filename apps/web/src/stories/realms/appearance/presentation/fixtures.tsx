import { variantPath } from '../../../../media/cover-src';
import type {
  RealmAppearanceAdapter,
  RealmAppearanceCommand,
  RealmAppearanceSnapshot,
  RealmAppearanceSelection,
  RealmAppearanceChoice,
} from '../../../../community/realm-presentation';
import { createKernelClient } from '@rezics/client';
import { prepareRealmRules } from '../../../../community/realm-rules-authoring/native';
import { readRealmAppearance } from '../../../../community/realm-presentation-native';
import {
  available,
  configured,
  image,
  bannerImage,
  imageId,
  revisionId,
  appearanceRecording,
} from '../../../../kernel/fake/community';
export { available, configured, image, bannerImage, imageId, revisionId } from '../../../../kernel/fake/community';

// The editor accepts a site reference. Only the resulting preview loads the external image.
export const imageLink = variantPath(imageId, 'webp', 320);
export const rulesLink = `/posts/${imageId}/revisions/${revisionId}`;

/** An exact revision fixture keeps the selection contract explicit and does not imply authored content. */
export function rulesSelectionFixture(
  choice: Extract<RealmAppearanceChoice, { kind: 'rules' }>,
): Extract<RealmAppearanceSelection, { kind: 'rules' }> {
  if (
    available.rules.state === 'available' &&
    choice.postId === available.rules.value.postId &&
    choice.revisionId === available.rules.value.revisionId
  )
    return { kind: 'rules', rules: available.rules.value };
  return {
    kind: 'rules',
    rules: {
      postId: choice.postId,
      revisionId: choice.revisionId,
      title: 'A thoughtful reading room',
      summary: 'Discuss the work, respect other readers, and mark spoilers.',
      sections: [
        {
          blockId: 'attacks',
          title: 'Respect other readers',
          description: 'Discuss the work without personal attacks.',
        },
        { blockId: 'titles', title: 'Mark spoilers', description: 'Keep plot details out of discussion titles.' },
        { blockId: 'replies', title: 'Mark spoilers', description: 'Hide spoilers in replies until the next meeting.' },
      ],
    },
  };
}

export function fixtureAdapter(snapshot = configured, pendingPreview = false): RealmAppearanceAdapter {
  function savedRules(reference: RealmAppearanceSnapshot['presentation']['rules']): RealmAppearanceSnapshot['rules'] {
    if (!reference) return { state: 'none', value: null };
    const current = snapshot.rules;
    if (
      current.state === 'available' &&
      current.value.postId === reference.postId &&
      current.value.revisionId === reference.revisionId
    )
      return current;
    const selected = rulesSelectionFixture({ kind: 'rules', realmId: snapshot.realmId, ...reference });
    return { state: 'available', value: selected.rules };
  }

  return {
    read: async () => ({ kind: 'ready', snapshot }),
    change: async (command) => ({
      kind: 'confirmed',
      snapshot: {
        ...snapshot,
        presentation: command.presentation,
        head: revisionId,
        avatar: command.presentation.avatarMediaId
          ? { state: 'available', value: image }
          : { state: 'none', value: null },
        banner: command.presentation.bannerMediaId
          ? { state: 'available', value: bannerImage }
          : { state: 'none', value: null },
        rules: savedRules(command.presentation.rules),
      },
    }),
    select: async (choice) =>
      choice.kind === 'image'
        ? pendingPreview
          ? { kind: 'image-reference', mediaId: choice.mediaId, realmId: choice.realmId, purpose: choice.purpose }
          : { kind: 'image', image: { ...(choice.purpose === 'realm-icon' ? image : bannerImage), id: choice.mediaId } }
        : rulesSelectionFixture(choice),
    upload: async (_realmId, slot) => ({ id: slot === 'avatar' ? imageId : bannerImage.id }),
    resume: async (id) => ({ id }),
  };
}

/** Other managers can change the banner and adopt a new revision of the same rules post between saves. */
export function concurrentAppearance(recurring: boolean) {
  const changes: RealmAppearanceSnapshot[] = (recurring ? ['5', '7'] : ['5']).map((suffix) => {
    const banner = { ...bannerImage, id: '0192f3a0-6c1e-7b2a-9d4e-9a2b3c4d000' + suffix };
    const rules = { postId: imageId, revisionId: '01a1a000-0000-7000-8000-00000000008' + suffix };
    return {
      ...available,
      head: '01a1a100-0000-7000-8000-00000000012' + suffix,
      banner: { state: 'available', value: banner },
      presentation: {
        ...available.presentation,
        bannerMediaId: banner.id,
        rules: recurring ? rules : available.presentation.rules,
      },
      rules: recurring
        ? {
            state: 'available',
            value: {
              ...rules,
              title: 'A thoughtful reading room',
              summary:
                suffix === '5'
                  ? 'Keep the ending out of discussion titles until Friday’s meeting.'
                  : 'Keep the ending out of titles and replies until Sunday’s meeting.',
              sections: [],
            },
          }
        : available.rules,
    };
  });
  let current = available;
  const commands: RealmAppearanceCommand[] = [];
  const adapter: RealmAppearanceAdapter = {
    ...fixtureAdapter(available),
    read: async () => ({ kind: 'ready', snapshot: current }),
    change: async (command) => {
      const next = changes[commands.length];
      commands.push(command);
      if (next) current = next;
      if (command.head !== current.head || commands.slice(0, -1).some((previous) => previous.key === command.key))
        return { kind: 'conflict' };
      const result = await fixtureAdapter(current).change(command);
      if (result.kind !== 'confirmed') return result;
      const rules = changes.find(
        (change) => change.presentation.rules?.revisionId === command.presentation.rules?.revisionId,
      );
      current = {
        ...result.snapshot,
        head: crypto.randomUUID(),
        banner:
          command.presentation.bannerMediaId === current.presentation.bannerMediaId
            ? current.banner
            : result.snapshot.banner,
        rules: rules?.rules ?? result.snapshot.rules,
      };
      return { kind: 'confirmed', snapshot: current };
    },
  };
  return { adapter, commands };
}

/** Exercise the same explicit native responses as the configured Storybook page host. */
function recordedClient(snapshot: RealmAppearanceSnapshot) {
  return createKernelClient('https://kernel.story', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const recording = await appearanceRecording(request, snapshot);
      if (!recording) throw new Error(`Unexpected story request ${request.method} ${new URL(request.url).pathname}`);
      const { status = 200, ...body } = recording;
      return Response.json(body, { status });
    }) as typeof fetch,
  });
}

export async function readFixtureAppearance(snapshot = available) {
  return readRealmAppearance(recordedClient(snapshot), 'Bearer recorded-story-token', snapshot.realmId);
}

/** Keep the recorded rules and their permissions bound to this visit's saved presentation. */
export function managerFixture(): RealmAppearanceAdapter {
  let current = available;
  return {
    ...fixtureAdapter(current),
    prepareRules: (realmId, signal) =>
      prepareRealmRules(recordedClient(current), 'Bearer recorded-story-token', realmId, signal),
    read: async () => ({ kind: 'ready', snapshot: current }),
    change: async (command) => {
      const result = await fixtureAdapter(current).change(command);
      if (result.kind === 'confirmed') current = result.snapshot;
      return result;
    },
  };
}
