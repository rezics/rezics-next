import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { TriangleAlert } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import type { DesktopApi, DesktopWorldPreview, WorldImportSource } from '../shared/desktop';
import { Failure, Pending, useAction } from './actions';
import { useGameText } from './game-text';

const numbers = new Intl.NumberFormat();

export function MinecraftWorldTransfers({
  api,
  instanceId,
  worldId,
  locked,
  imported,
}: {
  api: Pick<
    DesktopApi,
    | 'previewMinecraftWorld'
    | 'cancelMinecraftWorldTransfer'
    | 'discardMinecraftWorldPreview'
    | 'importMinecraftWorld'
    | 'exportMinecraftWorldArchive'
  >;
  instanceId: string;
  worldId: string | undefined;
  locked: boolean;
  imported: (id: string) => void;
}) {
  const t = useGameText();
  const id = useId();
  const [preview, setPreview] = useState<DesktopWorldPreview | null>(null);
  const [name, setName] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  const [transfer, setTransfer] = useState<{ id: string; cancelling: boolean }>();
  const action = useAction();
  const disabled = locked || action.pending;
  const token = preview?.token;
  const versionRisk = preview?.versionRisk;
  const canImport = !disabled && (!versionRisk || confirmed) && Boolean(name.trim());
  useEffect(
    () => () => {
      if (token) void api.discardMinecraftWorldPreview(token).catch(() => {});
    },
    [api, token],
  );

  function transferWorld(work: (attemptId: string) => Promise<void>) {
    void action.run(async () => {
      const attemptId = crypto.randomUUID();
      setMessage('');
      setTransfer({ id: attemptId, cancelling: false });
      try {
        await work(attemptId);
      } finally {
        setTransfer(undefined);
      }
    });
  }

  function cancelTransfer() {
    if (!transfer || transfer.cancelling) return;
    const { id } = transfer;
    setTransfer({ id, cancelling: true });
    void api.cancelMinecraftWorldTransfer(id).catch(() => {
      setTransfer((current) => (current?.id === id ? { id, cancelling: false } : current));
      setMessage(t('Could not request cancellation.', '无法请求取消传输。', '無法要求取消傳輸。'));
    });
  }

  function choose(kind: WorldImportSource) {
    transferWorld(async (attemptId) => {
      const selected = await api.previewMinecraftWorld(instanceId, kind, attemptId);
      setConfirmed(false);
      setPreview(selected);
      if (selected) setName(selected.world.name);
    });
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview || !canImport) return;
    transferWorld(async (attemptId) => {
      const result = await api.importMinecraftWorld(preview.token, name.trim(), confirmed, attemptId);
      if (!result) {
        setMessage(t('World import cancelled.', '已取消导入世界。', '已取消匯入世界。'));
        return;
      }
      imported(result.id);
      setPreview(null);
      setMessage(t(`Imported ${result.name}.`, `已导入世界“${result.name}”。`, `已匯入世界「${result.name}」。`));
    });
  }

  return (
    <section className="stack" aria-labelledby={id}>
      <h3 id={id} className="text-sm font-semibold">
        {t('World transfer', '世界传输', '世界傳輸')}
      </h3>
      <div className="actions">
        <Button variant="outline" disabled={disabled} onClick={() => choose('folder')}>
          {t('Preview world folder', '预览世界文件夹', '預覽世界資料夾')}
        </Button>
        <Button variant="outline" disabled={disabled} onClick={() => choose('zip')}>
          {t('Preview world ZIP', '预览世界 ZIP 文件', '預覽世界 ZIP 檔案')}
        </Button>
        <Button
          variant="outline"
          disabled={disabled || !worldId}
          onClick={() => {
            if (!worldId) return;
            transferWorld(async (attemptId) => {
              const path = await api.exportMinecraftWorldArchive(instanceId, worldId, attemptId);
              if (path) setMessage(t('World exported to ', '世界已导出至 ', '世界已匯出至 ') + path);
            });
          }}
        >
          {t('Export selected world', '导出所选世界', '匯出所選世界')}
        </Button>
      </div>
      {!worldId && (
        <p className="muted">
          {t('Choose a world above to export it.', '请在上方选择要导出的世界。', '請在上方選取要匯出的世界。')}
        </p>
      )}
      {preview && (
        <form className="stack" onSubmit={confirm}>
          <p className="muted">
            {numbers.format(preview.world.files)} {t(preview.world.files === 1 ? 'file' : 'files', '个文件', '個檔案')}{' '}
            · {numbers.format(preview.world.bytes)} {t(preview.world.bytes === 1 ? 'byte' : 'bytes', '字节', '位元組')}
            {!versionRisk && preview.world.minecraftVersion && ` · Minecraft ${preview.world.minecraftVersion}`}
          </p>
          {versionRisk && (
            <Alert>
              <TriangleAlert aria-hidden="true" />
              <AlertTitle>
                {t('World saved in Minecraft', '世界保存时使用的版本为 Minecraft', '儲存世界時使用的版本為 Minecraft')}{' '}
                {versionRisk.worldVersion}
              </AlertTitle>
              <AlertDescription id={id + '-version-risk'}>
                {t(
                  `Opening this copy in Minecraft ${versionRisk.targetVersion} can damage it.`,
                  `用 Minecraft ${versionRisk.targetVersion} 打开此副本可能会损坏它。`,
                  `用 Minecraft ${versionRisk.targetVersion} 開啟此副本可能會導致副本損壞。`,
                )}
              </AlertDescription>
            </Alert>
          )}
          <Field>
            <FieldLabel htmlFor={id + '-folder'}>
              {t('World folder name', '世界文件夹名称', '世界資料夾名稱')}
            </FieldLabel>
            <Input
              id={id + '-folder'}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={120}
              disabled={disabled}
            />
          </Field>
          {versionRisk && (
            <Field orientation="horizontal">
              <Checkbox
                id={id + '-confirm-version'}
                checked={confirmed}
                onCheckedChange={setConfirmed}
                disabled={disabled}
                aria-describedby={id + '-version-risk'}
              />
              <FieldLabel htmlFor={id + '-confirm-version'}>
                {t('Import a copy anyway', '仍要导入副本', '仍要匯入副本')}
              </FieldLabel>
            </Field>
          )}
          <div className="actions">
            <Button type="submit" disabled={!canImport}>
              {t('Import world', '导入世界', '匯入世界')}
            </Button>
            <Button type="button" variant="ghost" disabled={action.pending} onClick={() => setPreview(null)}>
              {t('Cancel preview', '取消预览', '取消預覽')}
            </Button>
          </div>
        </form>
      )}
      {transfer && (
        <div className="actions">
          <Pending>
            {transfer.cancelling
              ? t('Cancelling the world transfer…', '正在取消世界传输…', '正在取消世界傳輸…')
              : t('Working on the world transfer…', '正在传输世界…', '正在傳輸世界…')}
          </Pending>
          <Button type="button" variant="outline" disabled={transfer.cancelling} onClick={cancelTransfer}>
            {t('Cancel transfer', '取消传输', '取消傳輸')}
          </Button>
        </div>
      )}
      <Failure error={action.error} />
      {message && (
        <p role="status" className="[overflow-wrap:anywhere]">
          {message}
        </p>
      )}
    </section>
  );
}
