import { thunderstoreSelection, type Instance, type ThunderstoreProfile } from '@rezics/launcher-contract';
import type { ManualModStatus } from '@rezics/launcher-core';
import type { ManualModApi } from '../../shared/manual-mods';
import type { PlayReview, SavedProfile, ThunderstoreApi } from '../../shared/thunderstore';
import { manualModFixture } from './manual-mods';

const loader = 'BepInEx-BepInExPack-5.4.2100';
const map = 'Soundings-ChartTable-1.7.2';
const tide = 'Outpost-TideTimes-2.0.3';
const fog = 'NavigationTools-FogSignals-1.1.0';
const radar = 'Lookout-NightRadar-0.8.2';
const community = 'harbor-pilot';
const sha = 'e017c9cd'.repeat(8);
const config = 'BepInEx/config/ChartTable.cfg';
const configText = '[ChartTable]\nDistance = NauticalMiles';
const byPin = new Map([
  [loader, []],
  [map, [loader]],
  [tide, [map]],
  [fog, [loader]],
  [radar, [loader]],
]);
const destination = 'D:/Games/Harbor Pilot/';
function example(key: ThunderstoreProfile, roots: string[], settings: string[] = []): SavedProfile {
  const all = new Set(roots);
  for (const pin of all) for (const dependency of byPin.get(pin) ?? []) all.add(dependency);
  const pins = [...all];
  const packages = pins.map((pin, index) => ({
    pin,
    bytes: 258106 + index,
    sha256: String(index + 1) + sha.slice(1),
    dependencies: byPin.get(pin) ?? [],
    loaderRoot: pin === loader ? 'BepInExPack' : undefined,
  }));
  const files = packages.flatMap(({ pin, sha256, bytes }) =>
    (pin === loader
      ? ['BepInEx/core/BepInEx.dll', 'winhttp.dll', 'doorstop_config.ini', 'start_game_bepinex.sh']
      : [
          'BepInEx/plugins/' + pin.split('-').slice(0, 2).join('-') + '/' + pin.split('-')[1] + '.dll',
          ...(pin === map ? [config] : []),
          ...(pin === radar
            ? Array.from(
                { length: 36 },
                (_, index) =>
                  'BepInEx/plugins/Lookout-NightRadar/Overlays/Coastal-traffic-approach-sector-' +
                  String(index + 1).padStart(2, '0') +
                  '.bundle',
              )
            : []),
        ]
    ).map((path) => ({
      pin,
      sha256,
      path,
      bytes: path === config ? configText.length : bytes,
      action: path === config ? ('seed' as const) : ('install' as const),
    })),
  );
  return {
    ...key,
    directory: 'D:/REZICS Library/thunderstore/' + key.community + '/' + key.profile,
    overlaySha256: sha,
    files,
    portable: {
      profileName: key.profile,
      community: key.community,
      roots,
      packages,
      pins,
      sha256: sha,
      bytes: 1580,
      recipe: 'rezics.thunderstore.bepinex/1',
      inputSha256: sha,
      outputSha256: sha,
      config: settings.map((path) => ({ path, bytes: configText.length, sha256: sha })),
    },
  };
}

export function modProfiles(
  instance: (id: string) => Instance,
  changed: () => void,
  scenario: 'ready' | 'recovery' | 'empty',
): ThunderstoreApi & ManualModApi {
  const jobs: ManualModStatus[] = [];
  const profiles =
    scenario === 'empty'
      ? []
      : [
          example({ community, profile: 'coastal-routes' }, [tide, fog, radar]),
          example({ community, profile: 'night-shift' }, [radar, fog]),
          example({ community: 'apricot-orchard', profile: 'co-op' }, [map]),
        ];
  const shared = example({ community, profile: 'co-op' }, [tide], [config]);
  let incoming = shared;
  let saved: SavedProfile | undefined;
  let review: PlayReview | undefined;
  let recovery = scenario === 'recovery';
  const find = (key: ThunderstoreProfile) =>
    profiles.find((p) => key.profile === p.profile && key.community === p.community)!;
  if (profiles.length)
    instance('game-harbor').modProfile = {
      community,
      profile: profiles[0]!.profile,
      roots: [tide, fog],
      enabled: 4,
      revision: sha,
    };
  const choices = new Map<string, Map<SavedProfile, string[]>>();
  const initial = profiles.length ? instance('game-harbor').modProfile : undefined;
  if (initial) choices.set('game-harbor', new Map([[find(initial), initial.roots]]));
  let picks = 0;
  return {
    ...manualModFixture(jobs),
    listThunderstoreProfiles: async () => profiles.map(({ profile, community }) => ({ profile, community })),
    hasThunderstoreRecovery: async () => recovery,
    readThunderstoreProfile: async (id, key) => {
      const profile = find(key);
      const previousRoots = choices.get(id)?.get(profile);
      return structuredClone({ ...profile, ...(previousRoots && { previousRoots }) });
    },
    checkThunderstoreProfile: async (_, key) => {
      const profile = find(key);
      const privateFiles = profile.overlaySha256 !== profile.portable.outputSha256;
      const rebuildable =
        !privateFiles &&
        profile.portable.pins.every((pin) =>
          jobs.some(({ items }) => items.some((item) => item.id === pin && item.status === 'available')),
        );
      return {
        directory: profile.directory,
        overlaySha256: profile.overlaySha256,
        available: true,
        rebuildable,
        externallyConditioned: true,
        unavailable: rebuildable
          ? []
          : [
              {
                scope: 'rebuild',
                reason: privateFiles
                  ? 'The portable profile excludes private settings used in this installation.'
                  : 'The original ZIPs are missing.',
              },
            ],
      };
    },
    async chooseThunderstorePackages() {
      const pins = picks++ === 0 ? [tide, loader] : [map];
      return pins.map((pin) => {
        const [namespace, name, version] = pin.split('-');
        return {
          name: name!,
          namespace: namespace!,
          version: version!,
          ticket: pin,
          filename: pin + '.zip',
          bytes: 214523,
          dependencies: byPin.get(pin)!,
          sha256: 1 + [...byPin.keys()].indexOf(pin) + sha.slice(1),
          loaderRoots: pin === loader ? ['BepInExPack'] : [],
        };
      });
    },
    chooseThunderstoreShare: async () => {
      incoming = shared;
      return { ...incoming.portable, ticket: 'share' };
    },
    copyThunderstoreProfile: async (_, key) => {
      incoming = find(key);
      return { ...incoming.portable, ticket: 'share' };
    },
    readThunderstoreConfig: async () => configText,
    async openThunderstorePackage() {
      throw new Error('External links are disabled in this preview.');
    },
    async collectThunderstorePackages() {
      const job =
        (incoming === shared ? 'ff' : profiles.indexOf(incoming).toString(16).padStart(2, '0')) + sha.slice(2);
      if (!jobs.some((entry) => entry.job === job))
        jobs.push({
          job,
          state: 'waiting',
          items: incoming.portable.packages.map(({ pin, bytes, sha256 }) => ({
            id: pin,
            filename: pin + '.zip',
            digest: sha256,
            size: bytes,
            algorithm: 'sha256',
            page:
              'https://thunderstore.io/c/' + incoming.community + '/p/' + pin.split('-').slice(0, 2).join('/') + '/',
            status: pin === incoming.portable.pins[0] ? 'missing' : 'available',
          })),
        });
      return job;
    },
    async previewThunderstoreProfile(_, draft) {
      const key = { community: draft.community, profile: draft.profile };
      saved = example(key, 'share' in draft ? incoming.portable.roots : draft.roots, draft.exportConfig);
      const { portable, files } = saved;
      const matchesLocal = !('share' in draft) || draft.importConfig.every((path) => draft.exportConfig.includes(path));
      if (!matchesLocal) saved.overlaySha256 = '2' + sha.slice(1);
      return {
        ...key,
        directory: saved.directory,
        files: files.map((file) => ({ ...file, source: file.path })),
        revision: sha,
        roots: portable.roots,
        copyConfigFrom: undefined,
        imported: 'share' in draft ? incoming.portable : undefined,
        matchesImported: 'share' in draft ? draft.importConfig.length === incoming.portable.config.length : undefined,
        overlaySha256: saved.overlaySha256,
        packages: portable.packages.map((pkg) => ({ ...pkg, pinned: true })),
        portable: {
          ...portable,
          config: draft.exportConfig,
          matchesLocal,
        },
      };
    },
    async saveThunderstoreProfile() {
      if (!saved) throw new Error('Review the profile first.');
      profiles.push(saved);
      return { community: saved.community, profile: saved.profile };
    },
    exportThunderstoreProfile: async () => true,
    async previewThunderstorePlay(id, input) {
      const game = instance(id);
      const profile = input && find(input);
      const { selected } = thunderstoreSelection(profile?.portable.packages ?? [], input?.roots ?? []);
      const current = game.modProfile;
      const existing =
        !!input &&
        !!current &&
        input.community === current.community &&
        input.profile === current.profile &&
        input.roots.join() === current.roots.join();
      const selection = input
        ? { ...input, enabled: selected.size, revision: existing ? current.revision : crypto.randomUUID() }
        : null;
      review = {
        game: game.name,
        instanceId: id,
        current,
        selection,
        executable: destination + 'HarborPilot.exe',
        runtime: input ? 'D:/REZICS Library/instances/game-harbor/.rezics-bepinex-' + sha : undefined,
        existing,
        packages: profile?.portable.packages.filter((pkg) => selected.has(pkg.pin)) ?? [],
        files: profile?.files.filter((file) => file.pin && selected.has(file.pin) && !file.path.endsWith('.sh')) ?? [],
        skipped: input ? ['start_game_bepinex.sh'] : [],
        revision: crypto.randomUUID(),
      };
      return review;
    },
    async selectThunderstoreProfile(id, revision) {
      const game = instance(id);
      if (
        !review ||
        review.instanceId !== id ||
        review.revision !== revision ||
        review.current?.revision !== game.modProfile?.revision
      )
        throw new Error('The game, selection or profile changed. Review the setup again in Mod profiles.');
      if (review.selection) {
        game.modProfile = review.selection;
        const saved = find(review.selection);
        const selected = choices.get(id) ?? new Map<SavedProfile, string[]>();
        if (review.selection.enabled < saved.portable.pins.length) selected.set(saved, review.selection.roots);
        else selected.delete(saved);
        choices.set(id, selected);
      } else delete game.modProfile;
      review = undefined;
      changed();
      return structuredClone(game);
    },
    recoverThunderstore: async () => {
      recovery = false;
      return true;
    },
    async discardThunderstoreDraft(_, reviewOnly) {
      saved = undefined;
      if (!reviewOnly) {
        picks = 0;
        review = undefined;
      }
    },
  };
}
