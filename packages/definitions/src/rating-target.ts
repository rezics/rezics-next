// Exact catalogue identities. CreativeWork inheritance alone also includes editions,
// arcs, chapters and game components. Unknown and unsupported types fail closed.
export function ratingTargetGrain(type: string | undefined): 'work' | 'release' | 'episode' | 'character' | undefined {
  switch (type) {
    case 'schema:Book':
    case 'schema:VideoGame':
    case 'wd:Q689445':
    case 'wd:Q209163':
    case 'schema:TVSeries':
    case 'schema:TVSeason':
    case 'schema:Movie':
    case 'rezics:CreativeAsset':
    case 'rezics:DocumentWork':
    case 'rezics:VideoWork':
    case 'schema:MusicAlbum':
    case 'schema:MusicComposition':
    case 'schema:MusicRecording':
    case 'schema:SoftwareApplication':
    case 'schema:Recipe':
      return 'work';
    case 'bf:Instance':
    case 'rezics:SoftwareRelease':
    case 'wd:Q20631656':
    case 'rezics:AnimeRelease':
    case 'rezics:GameEdition':
    case 'rezics:AssetVersion':
    case 'rezics:PackageRelease':
    case 'schema:MusicRelease':
      return 'release';
    case 'schema:Episode':
      return 'episode';
    case 'wd:Q95074':
      return 'character';
  }
}
