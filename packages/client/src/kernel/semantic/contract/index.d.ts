export type CoverSummary = { media: string; width: number; height: number; placeholder: { thumbhash: string; color: string; }; variants: { format: 'avif' | 'webp'; width: number; }[]; focalPoint: { x: number; y: number; } | null; credit: ContentCoverCredit; };
export type ContentCoverCredit = { readonly rightsHolder: string; readonly via: Readonly<{ name: string; url: string; }>; readonly license: string; readonly obligations: ContentCoverObligation[]; };
export type ContentCoverObligation = 'cc:Attribution' | 'cc:Notice' | 'cc:ShareAlike' | 'cc:SourceCode';
