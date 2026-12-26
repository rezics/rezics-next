export type SourceRecordMetadataCommand = { source: string; external_id: string; metadata: SourceRecord; expected_metadata_revision: number | null; };
export type SourceRecord = { name: string; url: string; licence?: { id: string; url?: string; }; attribution?: string; };
