import type { ZoneImage, ZoneImagePurpose } from '@rezics/composition';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { resumeZoneImageUpload, uploadZoneImage, UploadRefusal } from '../../../threads/upload';
import { zoneImageSrc } from '../../../zones/appearance';

type Upload = { file: File; key: string; mediaId?: string };

export function ZoneImageField({
  zone,
  purpose,
  value,
  saved,
  disabled,
  onUploading,
  onChange,
}: {
  zone: string;
  purpose: ZoneImagePurpose;
  value: string | undefined;
  saved: ZoneImage | undefined;
  disabled: boolean;
  onUploading: (uploading: boolean) => void;
  onChange: (id: string | undefined) => boolean;
}) {
  const id = useId();
  const avatar = purpose === 'zone-avatar';
  const label = avatar ? m.zone_editor_avatar() : m.zone_editor_header_artwork();
  const active = useRef<AbortController>(null);
  const [uploading, setUploading] = useState(false);
  const [failure, setFailure] = useState(false);
  const [retry, setRetry] = useState<Upload>();
  const [preview, setPreview] = useState<{ id: string; url: string }>();
  const image = preview?.id === value ? preview?.url : saved && saved.id === value ? zoneImageSrc(saved) : undefined;

  useEffect(() => () => active.current?.abort(), []);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );

  async function upload(input: Upload) {
    if (active.current || disabled) return;
    const controller = new AbortController();
    active.current = controller;
    setUploading(true);
    onUploading(true);
    setFailure(false);
    setRetry(undefined);
    try {
      const result = input.mediaId
        ? await resumeZoneImageUpload(input.mediaId, input.file, zone, controller.signal)
        : await uploadZoneImage(zone, purpose, input.file, controller.signal, input.key);
      if (controller.signal.aborted) return;
      if (onChange(result.id)) setPreview({ id: result.id, url: URL.createObjectURL(input.file) });
    } catch (error) {
      if (controller.signal.aborted) return;
      setFailure(true);
      if (error instanceof UploadRefusal && ['unavailable', 'rate-limited'].includes(error.reason)) {
        setRetry({ ...input, ...(error.mediaId ? { mediaId: error.mediaId } : {}) });
      }
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setUploading(false);
      onUploading(false);
    }
  }

  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {!avatar && <FieldDescription id={`${id}-description`}>{m.zone_editor_header_artwork_hint()}</FieldDescription>}
      {image &&
        (avatar ? (
          <Avatar size="lg" aria-hidden="true">
            <AvatarImage src={image} alt="" />
            <AvatarFallback />
          </Avatar>
        ) : (
          <img src={image} alt="" className="aspect-[5/2] w-48 max-w-full object-contain" />
        ))}
      <Input
        id={id}
        type="file"
        accept={avatar ? 'image/avif,image/gif,image/jpeg,image/png,image/webp' : 'image/png,image/webp'}
        disabled={disabled || uploading}
        aria-describedby={avatar ? undefined : `${id}-description`}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void upload({ file, key: crypto.randomUUID() });
        }}
      />
      {uploading && (
        <p role="status" className="text-sm">
          {m.zone_editor_image_uploading()}
        </p>
      )}
      {failure && (
        <p role="alert" className="text-sm">
          {m.zone_editor_image_failed()}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {retry && (
          <Button className="ui-control-sm" type="button" variant="outline" size="sm" disabled={disabled} onClick={() => void upload(retry)}>
            {m.zone_editor_retry()}
          </Button>
        )}
        {value && (
          <Button
            className="ui-control-sm"
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled || uploading}
            aria-label={`${m.zone_editor_image_clear()} · ${label}`}
            onClick={() => {
              if (!onChange(undefined)) return;
              setPreview(undefined);
              setRetry(undefined);
              setFailure(false);
            }}
          >
            {m.zone_editor_image_clear()}
          </Button>
        )}
      </div>
    </Field>
  );
}
