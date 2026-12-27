// Recognize only one complete identifier. Never turn free text or an arbitrary
// pasted URL into a destination, or infer a Knowledge address from metadata.
export function externalPaper(value: string) {
  if (value.length > 320) return null;
  const doi = /^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)?(10\.\d{4,9}\/[a-z0-9._;():/-]+)$/i.exec(value)?.[1];
  if (doi && doi.length <= 256 && !doi.split('/').some((part) => !part || part === '.' || part === '..'))
    return 'https://doi.org/' + doi;

  const arxiv =
    /^(?:arxiv:\s*|https?:\/\/arxiv\.org\/(?:abs|pdf)\/)?(\d{2}(?:0[1-9]|1[0-2])\.\d{4,5}(?:v[1-9]\d{0,5})?)(?:\.pdf)?$/i.exec(
      value,
    )?.[1];
  return arxiv ? 'https://arxiv.org/abs/' + arxiv.toLowerCase() : null;
}
