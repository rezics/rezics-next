import {
  EXPORT_PAGE_RECORD_BYTES,
  EXPORT_PAGE_ROWS,
  EXPORT_ROW_BYTES,
  EXPORT_STREAM_BYTES,
  EXPORT_STREAM_RECORDS,
  artifactFilename,
  encodedBytes,
  encodedRecordBytes,
  isExportRecord,
  EXPORT_SECTIONS,
  type ExportArtifact,
  type ExportManifest,
  type ExportRecord,
  type ExportSection,
} from './contract';

export type AssemblyFailure = { kind: 'limit' | 'invalid' };
type SectionCount = { rows: number; recordBytes: number };
type ExportChunk = { records: ExportRecord[]; lengths: Uint32Array };
type SectionIndex = { ranges: Uint32Array; used: number };

/** Stores bounded pages once and serializes the full artifact only after verified completion. */
export class ExportAssembly {
  private chunks: ExportChunk[] = [];
  private records = 0;
  private bytes = 0;
  private lastPageBytes = 0;
  private bound = false;
  private sectionTotals = new Map<string, SectionCount>();
  private artifact: ExportArtifact | null = null;
  private preview = new Map<ExportSection, SectionIndex>();

  bind(): void {
    this.bound = true;
    if (this.sectionTotals.size === 0) {
      for (const section of EXPORT_SECTIONS) this.sectionTotals.set(section, { rows: 0, recordBytes: 0 });
    }
  }

  addPage(records: readonly ExportRecord[]): AssemblyFailure | null {
    if (this.artifact || !this.bound) return { kind: 'invalid' };
    if (records.length > EXPORT_PAGE_ROWS) return { kind: 'limit' };

    let pageBytes = 0;
    const pageTotals = new Map<string, SectionCount>();
    const lengths = new Uint32Array(records.length);
    for (const [index, record] of records.entries()) {
      if (!isExportRecord(record) || !this.sectionTotals.has(record.section) || !validRecord(record))
        return { kind: 'invalid' };
      const recordBytes = encodedRecordBytes(record);
      if (recordBytes > EXPORT_ROW_BYTES) return { kind: 'limit' };
      lengths[index] = recordBytes;
      pageBytes += recordBytes;
      const sectionTotal = pageTotals.get(record.section) ?? { rows: 0, recordBytes: 0 };
      sectionTotal.rows += 1;
      sectionTotal.recordBytes += recordBytes;
      pageTotals.set(record.section, sectionTotal);
    }

    if (pageBytes > EXPORT_PAGE_RECORD_BYTES) return { kind: 'limit' };
    if (this.records + records.length > EXPORT_STREAM_RECORDS) return { kind: 'limit' };
    if (this.bytes + pageBytes > EXPORT_STREAM_BYTES) return { kind: 'limit' };

    if (records.length > 0) this.chunks.push({ records: [...records], lengths });
    this.records += records.length;
    this.bytes += pageBytes;
    this.lastPageBytes = pageBytes;
    for (const [section, added] of pageTotals) {
      const total = this.sectionTotals.get(section)!;
      total.rows += added.rows;
      total.recordBytes += added.recordBytes;
    }
    return null;
  }

  finalize(manifest: ExportManifest): ExportArtifact | AssemblyFailure {
    if (this.artifact) return this.artifact;
    if (!this.bound || manifest.rows !== this.records || manifest.recordBytes !== this.bytes)
      return { kind: 'invalid' };

    for (const section of manifest.sections) {
      const actual = this.sectionTotals.get(section);
      const declared = manifest.sectionTotals[section];
      if (!actual || declared.rows !== actual.rows || declared.recordBytes !== actual.recordBytes)
        return { kind: 'invalid' };
    }

    const records = this.chunks.flatMap((chunk) => chunk.records);
    if (records.length !== this.records) return { kind: 'invalid' };
    // JSON.stringify and TextEncoder each make one bounded whole-artifact copy at finalization.
    const serialized = JSON.stringify({ manifest, records });
    const bytes = new TextEncoder().encode(serialized);
    const manifestBytes = encodedBytes(manifest);
    if (bytes.byteLength > EXPORT_STREAM_BYTES + manifestBytes + records.length + 64) return { kind: 'limit' };

    // Index exact record bytes from the lengths already checked during admission.
    let offset = '{"manifest":'.length + manifestBytes + ',"records":['.length;
    const expectedBytes = offset + this.bytes + Math.max(0, this.records - 1) + 2;
    if (expectedBytes !== bytes.byteLength) return { kind: 'invalid' };
    for (const section of manifest.sections) {
      this.preview.set(section, { ranges: new Uint32Array(manifest.sectionTotals[section].rows * 2), used: 0 });
    }
    for (const chunk of this.chunks) {
      for (const [index, record] of chunk.records.entries()) {
        const entry = this.preview.get(record.section)!;
        const length = chunk.lengths[index]!;
        entry.ranges[entry.used++] = offset;
        entry.ranges[entry.used++] = offset + length;
        offset += length + 1;
      }
    }

    this.artifact = {
      filename: artifactFilename(manifest.exportId),
      mediaType: 'application/json',
      bytes,
    };
    this.chunks = [];
    this.lastPageBytes = 0;
    return this.artifact;
  }

  current(): ExportArtifact | null {
    return this.artifact;
  }

  chunksView(): readonly ExportRecord[][] {
    return this.chunks.map((chunk) => chunk.records);
  }

  previewRecord(section: ExportSection, row: number): ExportRecord | null {
    const ranges = this.preview.get(section)?.ranges;
    if (!this.artifact || !ranges || !Number.isSafeInteger(row) || row < 0 || row >= ranges.length / 2) return null;
    const bytes = this.artifact.bytes.subarray(ranges[row * 2]!, ranges[row * 2 + 1]!);
    try {
      const record = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as ExportRecord | null;
      return record?.section === section ? record : null;
    } catch {
      return null;
    }
  }

  retainedIndexBytes(): number {
    return this.records * Uint32Array.BYTES_PER_ELEMENT * (this.artifact ? 2 : 1);
  }

  recordCount(): number {
    return this.records;
  }

  recordBytes(): number {
    return this.bytes;
  }

  retainedRecordBytes(): number {
    return this.artifact ? 0 : this.bytes;
  }

  retainedPageBytes(): number {
    return this.artifact ? 0 : this.lastPageBytes;
  }

  clear(): void {
    this.chunks = [];
    this.records = 0;
    this.bytes = 0;
    this.lastPageBytes = 0;
    this.bound = false;
    this.sectionTotals.clear();
    this.artifact = null;
    this.preview.clear();
  }
}

function validRecord(record: ExportRecord): boolean {
  if (record.section !== 'journals') return true;
  const journal = record.journal;
  if (!journal || typeof journal !== 'object' || Array.isArray(journal)) return false;
  const value = journal as Record<string, unknown>;
  const assessment = value.assessment;
  if (!assessment || typeof assessment !== 'object' || Array.isArray(assessment)) return false;
  const details = assessment as Record<string, unknown>;
  const units = details.units;
  return (
    Object.keys(details).length === 2 &&
    Object.hasOwn(details, 'meaningRevision') &&
    Object.hasOwn(details, 'units') &&
    details.meaningRevision === 1 &&
    (units === null || (typeof units === 'number' && Number.isInteger(units) && units >= 0 && units <= 20))
  );
}

export function deliverLocalFile(file: ExportArtifact): boolean {
  const copy = new Uint8Array(file.bytes.byteLength);
  copy.set(file.bytes);
  const blob = new Blob([copy.buffer as ArrayBuffer], { type: file.mediaType });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = file.filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return true;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function parseAssembledArtifact(
  bytes: Uint8Array,
): { manifest: ExportManifest; records: ExportRecord[] } | null {
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const body = value as { manifest?: ExportManifest; records?: ExportRecord[] };
    if (!body.manifest || !Array.isArray(body.records)) return null;
    return { manifest: body.manifest, records: body.records };
  } catch {
    return null;
  }
}
