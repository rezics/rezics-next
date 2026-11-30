import type { MediaImportRequest } from '@rezics/definitions/media-import';
export type DocumentImagePresentation = Readonly<{
    id: string;
    containerId: string;
    digest: string;
    width: number;
    height: number;
    variants: readonly {
        format: 'avif' | 'webp';
        width: number;
        height: number;
    }[];
    placeholder: {
        thumbhash: string;
        color: string;
    } | null;
    focalPoint: {
        x: number;
        y: number;
    } | null;
    credit: MediaImportRequest['credit'] | null;
}>;
