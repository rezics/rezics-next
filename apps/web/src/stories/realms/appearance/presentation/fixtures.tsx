import type {
  RealmAppearanceAdapter,
  RealmAppearanceSnapshot,
  RealmAppearanceSelection,
  RealmAppearanceChoice,
} from '../../../../community/realm-presentation';
import { createKernelClient } from '@rezics/client';
import { coverSrc } from '../../../../media/cover-src';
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

export const imageLink = coverSrc(imageId, 'webp', 320);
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
