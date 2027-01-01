import { createKernelClient, listPrivateFiles } from '@rezics/client';
import {
  isApplicationDataKey,
  isApplicationDataValue,
  type ApplicationDataRecord,
  type ApplicationDataValues,
} from '@rezics/client';
import type { GameLibrary, Instance, PlayerCollection } from '@rezics/launcher-contract';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type {
  CloudApi,
  Collection,
  Journal,
  Profile,
  ProfileChoice,
  ProfileIndex,
  ProfileReview,
  ProfileSelection,
} from '../shared/profiles-cloud';
import { nativeSaveScope } from '@rezics/launcher-core';
import { privateSaveKind } from '../shared/saves-cloud';
import type { CloudContext } from './cloud-context';
import { readBindings, writeBindings, type Binding } from './profile-bindings';
import { profileModFiles, reviewMods } from './profile-mods';

class ReviewError extends Error {}
const changed = 'The local or private copy changed. Review both copies again.';
const instanceIdPattern = /^game-[a-zA-Z0-9_-]{1,115}$/u;

function selectionFor(input: ProfileSelection): ProfileSelection {
  if (!input || typeof input !== 'object') throw new ReviewError(changed);
  const { kind, id } = input;
  const fresh = kind === 'profile' && id === '' && input.draft;
  if (!fresh && !isApplicationDataKey({ kind, id })) throw new ReviewError(changed);
  if (kind === 'collection') return { kind, id };
  const { instanceId } = input;
  if (typeof instanceId !== 'string' || !instanceIdPattern.test(instanceId)) throw new ReviewError(changed);
  if (kind === 'profile') {
    if (input.draft === undefined) return { kind, instanceId, id };
    const { label, edition, patch } = input.draft;
    if (![label, edition, patch].every((item) => typeof item === 'string' && item.length <= 80))
      throw new ReviewError('Enter a label, edition and patch of at most 80 characters each.');
    return {
      kind,
      instanceId,
      id,
      draft: { label: label.trim(), edition: edition.trim(), patch: patch.trim() },
    };
  }
  if (kind === 'journal' && typeof input.notes === 'boolean' && typeof input.routes === 'boolean')
    return { kind, id, instanceId, notes: input.notes, routes: input.routes };
  if (kind === 'mods' && typeof input.loader === 'string' && input.loader.length <= 150)
    return { kind, id, instanceId, loader: input.loader };
  throw new ReviewError(changed);
}

function compatible(profile: Profile, game: Instance) {
  return (
    profile.kind === game.kind &&
    (!profile.subjectId || !game.subjectId || profile.subjectId.toLowerCase() === game.subjectId.toLowerCase())
  );
}

function portableCollection(library: GameLibrary, links: Binding[], id: string): Collection | null {
  const local = library.collections.find((item) => item.id === 'collection-' + id);
  if (!local) return null;
  if (local.mode === 'dynamic') {
    const value = { title: local.title, mode: local.mode, filter: local.filter };
    if (!isApplicationDataValue('collection', value))
      throw new ReviewError('Check the collection title and filters for paths.');
    return value;
  }
  const profiles = new Map(links.map((link) => [link.instanceId, link.profileId]));
  const members = local.members.map((instance) => profiles.get(instance));
  if (members.some((member) => !member))
    throw new ReviewError('Link every local member before transferring this collection.');
  return { title: local.title, mode: local.mode, members: members as string[] };
}

function installedCollection(
  library: GameLibrary,
  links: Binding[],
  id: string,
  remote: Collection,
): PlayerCollection | null {
  if (remote.mode === 'dynamic') return { id: 'collection-' + id, ...remote };
  const installed = new Set(library.instances.map((row) => row.id));
  const games = new Map(links.map((link) => [link.profileId, link.instanceId]));
  const members = remote.members.map((profileId) => games.get(profileId));
  if (members.some((instance) => !instance || !installed.has(instance))) return null;
  return { id: 'collection-' + id, ...remote, members: members as string[] };
}

type Action = () => Promise<unknown>;
type Actions = Partial<Record<Exclude<ProfileChoice, 'collect'>, Action>> & {
  collect?: () => Promise<{ job: string }>;
};
type Plan = { review: ProfileReview; proof: unknown; actions: Actions };

function planner(ctx: CloudContext, account: string, signal: AbortSignal, fetcher: typeof fetch) {
  async function publish<K extends keyof ApplicationDataValues>(
    base: ApplicationDataRecord<K>,
    value: ApplicationDataValues[K] | null,
  ) {
    signal.throwIfAborted();
    await ctx.sync.enqueue(account, base, value).catch(() => {
      throw new ReviewError('Could not queue this change. Check pending changes and review the current cloud copy.');
    });
    await ctx.sync.flush(account, { kind: base.kind, id: base.id }).catch(() => {
      throw new ReviewError('Upload was not confirmed. Check Sync for a pending change or conflict before retrying.');
    });
    signal.throwIfAborted();
  }

  return async (selection: ProfileSelection, key: string): Promise<Plan> => {
    // Only a new profile omits its ID. Main assigns its UUID once, before review.
    const id = selection.id || key;
    const links = await readBindings(ctx.dataDir, ctx.catalogUrl, account);
    const actions: Actions = {};
    const warnings: string[] = [];
    const common = (base: ApplicationDataRecord & { writable: boolean }) => {
      if (!base.writable) warnings.push('Cloud access is read-only.');
      if (base.kind !== 'profile' && base.writable && base.value) actions.remove = () => publish(base, null);
      return { id, key, revision: base.revision, warnings, choices: Object.keys(actions) as ProfileChoice[] };
    };

    if (selection.kind === 'collection') {
      const library = await ctx.core.library.list();
      if (library.issue) throw new ReviewError('Recover the local collections first.');
      const base = await ctx.sync.read(account, { kind: 'collection', id });
      const local = portableCollection(library, links, id);
      const remote = base.value;
      const members = new Set([
        ...(local?.mode === 'manual' ? local.members : []),
        ...(remote?.mode === 'manual' ? remote.members : []),
      ]);
      const known = new Map<string, number>();
      if (members.size) {
        for (const row of (await ctx.sync.snapshot(account)).items) {
          if (row.kind === 'profile' && members.has(row.id) && row.value) known.set(row.id, row.revision);
        }
      }
      if (local && base.writable) {
        if (local.mode === 'manual' && local.members.some((member) => !known.has(member)))
          warnings.push('Reconnect members whose cloud profiles were deleted before saving.');
        else if (isApplicationDataValue('collection', local)) actions.push = () => publish(base, local);
        else warnings.push('Check the portable name, filter and member limit before uploading.');
      }
      if (remote) {
        const next = installedCollection(library, links, id, remote);
        if (next && (remote.mode === 'dynamic' || remote.members.every((member) => known.has(member))))
          actions.pull = () => ctx.core.library.importCollection(next, library.revision, signal);
        else warnings.push('Link all cloud members to active installations before importing.');
      }
      return {
        review: { ...common(base), kind: 'collection', local, remote },
        proof: [base.generation, links, library.revision, known],
        actions,
      };
    }

    const { instanceId } = selection;
    const game = (await ctx.core.listInstances()).find((row) => row.id === instanceId);
    const current = links.find((row) => row.instanceId === instanceId);
    const owner = links.find((row) => row.profileId === id);
    const header = await ctx.sync.read(account, { kind: 'profile', id });
    const profile = header.value;
    const proof = [links, header.generation, header.revision, game?.name, game?.kind, game?.subjectId];
    if (selection.kind === 'profile') {
      const bind = () =>
        writeBindings(ctx.dataDir, ctx.catalogUrl, account, [...links, { instanceId, profileId: id }], signal);
      const unbind = () =>
        writeBindings(
          ctx.dataDir,
          ctx.catalogUrl,
          account,
          links.filter((row) => row !== current),
          signal,
        );
      if (current?.profileId === id) actions.unlink = unbind;
      else if (owner || current) warnings.push('Disconnect the previous link first.');
      else if (game && profile && compatible(profile, game)) actions.link = bind;
      if (game && profile && !compatible(profile, game)) warnings.push('The game type or linked Subject differs.');
      let local: Profile | null = null;
      if (selection.draft && game) {
        const draft = { ...selection.draft, kind: game.kind, subjectId: game.subjectId ?? null };
        if (!isApplicationDataValue('profile', draft))
          throw new ReviewError('Enter a portable label, edition and patch without paths or links.');
        local = draft;
        // A namespace clear can leave the original installation linked to the missing profile.
        const recover = !!selection.id && !profile && ((!owner && !current) || current?.profileId === id);
        if (recover) {
          const access = await ctx.authorize(['private_file:read']);
          if (access.accountId !== account) throw new ReviewError(changed);
          const client = createKernelClient(new URL(ctx.catalogUrl).origin, {
            fetch: access.signedFetch(fetcher),
          });
          const { snapshots } = await listPrivateFiles(client, account, access.signal);
          const expected = privateSaveKind(game);
          if (
            !expected ||
            !snapshots.some(
              (item) =>
                item.profileId === id &&
                item.kind === expected &&
                item.nativeScope === nativeSaveScope(game.openSource),
            )
          )
            throw new ReviewError('Choose an available backup for this game type and save format.');
          warnings.push(
            'This will recreate the profile for the selected backup and link this installation. Check the edition before restoring any saves.',
          );
        }
        if (
          header.writable &&
          (recover ||
            (!selection.id && !profile && !current && !owner && !header.revision) ||
            (current?.profileId === id && profile && compatible(profile, game)))
        ) {
          actions.push = async () => {
            await publish(header, draft);
            if (!current) await bind();
          };
        }
      }
      if (!game && !actions.unlink) throw new ReviewError(changed);
      if (profile && header.writable) {
        const { items } = await ctx.sync.snapshot(account);
        const hasChildren = items.some(
          (row) =>
            row.value &&
            ((row.id === id && (row.kind === 'journal' || row.kind === 'mods')) ||
              (row.kind === 'collection' &&
                isApplicationDataValue('collection', row.value) &&
                row.value.mode === 'manual' &&
                row.value.members.includes(id))),
        );
        if (hasChildren) warnings.push('Keep this profile while a cloud journal, mod list or collection uses it.');
        else warnings.push('Cloud saves keep this ID after profile deletion. Review them separately first.');
        if (!hasChildren && (!owner || owner === current)) {
          actions.remove = async () => {
            await publish(header, null);
            if (current === owner && current) await unbind();
          };
        }
      }
      const info = common(header);
      return {
        review: { ...info, kind: 'profile', local, remote: profile, target: game?.name ?? 'Unavailable installation' },
        proof,
        actions,
      };
    }

    if (!game || current?.profileId !== id || !profile || !compatible(profile, game))
      throw new ReviewError('Link this installation to a matching portable profile first.');
    if (selection.kind === 'journal') {
      if (game.kind !== 'visual-novel') throw new ReviewError('Choose a visual novel.');
      const { notes, routes } = selection;
      const journal = await ctx.core.visualNovelJournal.read(instanceId);
      const base = await ctx.sync.read(account, { kind: 'journal', id });
      const remote = base.value;
      const local: Journal = {
        status: journal.status,
        rating: journal.rating,
        routes: journal.routes,
        notes: journal.notes,
      };
      const project = (entry: Journal): Journal => ({
        ...entry,
        routes: routes ? entry.routes : [],
        notes: notes ? entry.notes : null,
      });
      if (base.writable) {
        const next: Journal = {
          ...local,
          routes: routes ? local.routes : (remote?.routes ?? []),
          notes: notes ? local.notes : (remote?.notes ?? null),
        };
        const path = /(?:[a-z]:[\\/]|\\\\|(?:^|\s)(?:\/|~\/|\.\.?[\\/]))/iu;
        if (
          isApplicationDataValue('journal', next) &&
          !(notes && path.test(journal.notes)) &&
          !(routes && journal.routes.some(({ name }) => path.test(name)))
        )
          actions.push = () => publish(base, next);
        else warnings.push('Check route and note lengths and remove private paths before transferring.');
      }
      if (remote)
        actions.pull = () =>
          ctx.core.visualNovelJournal.update(
            instanceId,
            {
              ...remote,
              routes: routes ? remote.routes : journal.routes,
              notes: notes && remote.notes !== null ? remote.notes : journal.notes,
            },
            journal.revision,
          );
      return {
        review: {
          ...common(base),
          kind: 'journal',
          profile,
          routes,
          notes,
          local: project(local),
          remote: remote && project(remote),
        },
        proof: [...proof, journal.revision, base.generation],
        actions,
      };
    }
    const base = await ctx.sync.read(account, { kind: 'mods', id });
    const remote = base.value;
    const result = await reviewMods(ctx.core, game, selection.loader, remote, signal);
    const { local, step } = result;
    warnings.push(...result.warnings);
    const files = remote && profileModFiles(local, remote);
    const requirements = files?.requirements ?? [];
    if (files?.blocked) warnings.push(files.blocked);
    if (requirements.length) actions.collect = () => ctx.core.manualMods.begin(requirements, signal);
    if (base.writable && local) actions.push = () => publish(base, local);
    if (step) actions.adjust = step.apply;
    return {
      review: {
        ...common(base),
        kind: 'mods',
        profile,
        local,
        remote,
        adjustment: step?.text ?? null,
        requested: requirements.length,
      },
      proof: [...proof, base.generation, result.revision, step?.revision],
      actions,
    };
  };
}

async function boundary<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ReviewError) throw error;
    throw new Error(
      'Could not finish this review. Check account access, connectivity and the local installation, then retry.',
    );
  }
}

export function createCloud(ctx: CloudContext, fetcher: typeof fetch = fetch) {
  let pending:
    | { selection: ProfileSelection; account: string; signal: AbortSignal; review: ProfileReview; proof: unknown }
    | undefined;
  let applying = false;

  function active(account: string) {
    const current = ctx.currentAccount();
    if (!current || current.accountId !== account || current.signal.aborted) throw new ReviewError(changed);
    return current.signal;
  }

  const handlers: CloudApi = {
    listPortableProfiles(account, selected) {
      return boundary(async () => {
        const signal = active(account);
        if (selected !== null && (typeof selected !== 'string' || !instanceIdPattern.test(selected)))
          throw new ReviewError(changed);
        const links = await readBindings(ctx.dataDir, ctx.catalogUrl, account);
        const library = await ctx.core.library.list();
        const profiles: ProfileIndex['profiles'] = [];
        const groups = new Map<string, ProfileIndex['collections'][number]>();
        for (const row of library.collections) {
          const id = row.id.slice('collection-'.length);
          groups.set(id, { id, local: row.title, remote: null });
        }
        const { items } = await ctx.sync.snapshot(account);
        for (const { kind, id, value } of items) {
          if (kind === 'profile' && isApplicationDataValue('profile', value)) profiles.push({ id, value });
          if (kind === 'collection' && isApplicationDataValue('collection', value))
            groups.set(id, { id, local: groups.get(id)?.local ?? null, remote: value.title });
        }
        const game = library.instances.find((row) => row.id === selected);
        const nativeScope = nativeSaveScope(game?.openSource);
        const loaders =
          game?.kind === 'local'
            ? (await ctx.core.workbench.context(game.id)).loaders.map(({ id, title }) => ({ id, title }))
            : [];
        signal.throwIfAborted();
        return { profiles, collections: [...groups.values()], links, loaders, ...(nativeScope && { nativeScope }) };
      });
    },
    reviewPortableProfile(account, input) {
      return boundary(async () => {
        const signal = active(account);
        const selection = selectionFor(input);
        const { review, proof } = await planner(ctx, account, signal, fetcher)(selection, randomUUID());
        signal.throwIfAborted();
        pending = { selection, account, signal, review, proof };
        return review;
      });
    },
    applyPortableProfile(account, key, choice) {
      return boundary(async () => {
        const prior = pending;
        if (
          applying ||
          !prior ||
          prior.account !== account ||
          prior.signal.aborted ||
          prior.review.key !== key ||
          !prior.review.choices.includes(choice)
        )
          throw new ReviewError(changed);
        applying = true;
        pending = undefined;
        try {
          const signal = active(account);
          const plan = await planner(ctx, account, signal, fetcher)(prior.selection, key);
          if (!isDeepStrictEqual(plan.review, prior.review) || !isDeepStrictEqual(plan.proof, prior.proof))
            throw new ReviewError(changed);
          signal.throwIfAborted();
          if (choice === 'collect') {
            const { job } = await plan.actions.collect!();
            signal.throwIfAborted();
            return { job };
          }
          await plan.actions[choice]!();
          signal.throwIfAborted();
          ctx.changed();
          return choice === 'adjust'
            ? 'Applied one reviewed change. Compare again to continue.'
            : choice === 'remove'
              ? 'Cloud record removed. Local game data was kept.'
              : choice === 'push'
                ? 'Private cloud copy saved.'
                : 'Local changes saved.';
        } finally {
          applying = false;
        }
      });
    },
  };
  return {
    handlers,
    abandonRendererRequests() {
      pending = undefined;
    },
  };
}
