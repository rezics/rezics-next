/** The byte identity belongs to the file. Locations are ordered delivery choices for those exact bytes. */
export type PublishedArtifact = {
  url: string;
  mirrors?: string[] | undefined;
  size: number;
  sha256: string;
};
