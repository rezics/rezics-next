import { gamePackVersion } from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { FileArchive, FileCheck2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { packGames, type GamePackApi, type PackComparison, type PackGame } from '../shared/game-pack';
import { Failure, Pending, useAction } from './actions';
import { formatSize } from './file-size';
import { useGameText } from './game-text';

function Comparison({ review }: { review: PackComparison }) {
  const t = useGameText();
  const { pack, license } = review;
  const game = packGames[pack.game];
  const source = {
    order: t('Order', '订单', '訂單'),
    claim: t('Retained claim', '保留的权益', '保留的權益'),
    period: t('Subscription period ending', '订阅期截止', '訂閱期截止'),
  }[review.source];
  const rights = [
    [t('Commercial use', '商用', '商用'), license.commercial],
    [t('Modification', '修改', '修改'), license.modify],
    [t('Redistribution', '再分发', '再發行'), license.redistribute],
    [t('Training', '训练', '訓練'), license.training],
  ] as const;
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid min-w-0 content-start gap-1">
          <h3>{t('Shop receipt', '商店收据', '商店收據')}</h3>
          <p>
            <bdi>{review.title}</bdi> · <bdi>{review.version}</bdi>
          </p>
          <p className="muted">
            {t('ZIP verified', 'ZIP 已核验', 'ZIP 已驗證')} · {source}{' '}
            {review.endsAt && <time dateTime={review.endsAt}>{review.endsAt}</time>}
          </p>
          {review.requires.length > 0 && (
            <p>
              {t('Requires', '依赖', '相依項目')} · {review.requires.join(', ')}
            </p>
          )}
        </div>
        <div className="grid min-w-0 content-start gap-1">
          <h3>
            {game.name} {pack.gameVersion}
          </h3>
          <p>
            <bdi>{pack.title}</bdi> · <bdi>{pack.version}</bdi> · {formatSize(pack.size)}
          </p>
          <p className="muted">
            <bdi>
              {game.folder}/{pack.name}
            </bdi>
          </p>
        </div>
      </div>
      <NativeDisclosure
        label={t('Offer, release and ZIP checksum', '商品、版本和 ZIP 校验值', '商品、版本與 ZIP 校驗值')}
      >
        <div className="grid min-w-0 gap-1 pt-2">
          <p>
            {review.id} · <code className="select-all">{review.targetId}</code>
          </p>
          <p>
            SHA-256 · <code className="select-all">{pack.sha256}</code>
          </p>
        </div>
      </NativeDisclosure>
      <div className="grid gap-2 border-y py-4">
        <h3>
          <bdi>{license.name}</bdi> · {t('Seats', '席位', '席次')} {license.seats}
        </h3>
        <p className="whitespace-pre-wrap">
          <bdi>{license.terms}</bdi>
        </p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {rights.map(([label, allowed]) => (
            <li key={label}>
              {label} · {allowed ? t('Yes', '是', '是') : t('No', '否', '否')}
            </li>
          ))}
          <li>
            {license.attribution
              ? t('Credit required', '须署名', '須署名')
              : t('Credit optional', '可选署名', '可選署名')}
          </li>
        </ul>
      </div>
      <p className="muted">
        {t(
          'This local receipt cannot verify current access. Check the shop if your order or subscription changed.',
          '本地收据无法验证当前权限。订单或订阅有变更时，请前往商店核对。',
          '本機收據無法驗證目前權限。訂單或訂閱有變更時，請前往商店核對。',
        )}
      </p>
    </>
  );
}

export function GamePackInstaller({ api, instanceId, busy }: { api: GamePackApi; instanceId: string; busy: boolean }) {
  const t = useGameText();
  const [game, choose] = useState<PackGame>();
  const [version, setVersion] = useState('');
  const [review, setReview] = useState<PackComparison>();
  const [accepted, setAccepted] = useState(false);
  const [installed, setInstalled] = useState<PackComparison['pack']>();
  const action = useAction();
  const heading = useRef<HTMLHeadingElement>(null);
  const pending = useRef<string | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (pending.current) void api.finishGamePack(pending.current, false).catch(() => {});
    };
  }, [api]);
  useEffect(() => {
    if (review || installed) heading.current?.focus();
  }, [review, installed]);
  const disabled = busy || action.pending;
  const valid = !!game && gamePackVersion(game, version.trim());
  const inspect = () =>
    void action.run(async () => {
      if (!game) return;
      const comparison = await api.chooseGamePack(instanceId, game, version.trim());
      if (!comparison) return;
      if (!mounted.current) return api.finishGamePack(comparison.ticket, false);
      pending.current = comparison.ticket;
      setReview(comparison);
    });
  const finish = (confirm: boolean) =>
    void action.run(async () => {
      if (!review || (confirm && !accepted)) return;
      pending.current = undefined;
      try {
        if (await api.finishGamePack(review.ticket, confirm)) setInstalled(review.pack);
      } finally {
        setReview(undefined);
        setAccepted(false);
      }
    });
  const formats = [
    ['factorio', t('Locale mod', '语言模组', '語言模組')],
    ['mindustry', t('Data mod', '数据模组', '資料模組')],
    ['terraria', t('Resource pack', '资源包', '資源包')],
  ] as const;
  if (installed)
    return (
      <section className="grid min-w-0 gap-3 pt-3 text-sm wrap-anywhere">
        <h2 className="flex w-fit items-center gap-2" ref={heading} tabIndex={-1}>
          <FileCheck2 aria-hidden="true" size={19} />
          {t('Game pack installed', '游戏包已安装', '遊戲包已安裝')}
        </h2>
        <p role="status">
          <strong>
            <bdi>{installed.title}</bdi>
          </strong>{' '}
          · {installed.version} · {packGames[installed.game].name} {installed.gameVersion}
        </p>
        <p>
          <bdi>
            {packGames[installed.game].folder}/{installed.name}
          </bdi>
        </p>
        <p className="muted">
          {t(
            'Check activation in the game. Keep your original receipt and ZIP for reinstallation.',
            '请在游戏中检查是否启用。保留原始收据和 ZIP 文件以便重新安装。',
            '請在遊戲內檢查是否啟用。保留原始收據與 ZIP 檔以便重新安裝。',
          )}
        </p>
        <Button className="justify-self-start" variant="outline" onClick={() => setInstalled(undefined)}>
          {t('Choose another pack', '选择其他游戏包', '選取其他遊戲包')}
        </Button>
      </section>
    );
  return (
    <section className="grid max-w-3xl min-w-0 gap-4 pt-3 text-sm wrap-anywhere">
      <h2 className="flex w-fit items-center gap-2" ref={heading} tabIndex={-1}>
        {review ? <FileCheck2 aria-hidden="true" size={19} /> : <FileArchive aria-hidden="true" size={19} />}
        {review
          ? t('Review game pack', '核对游戏包', '核對遊戲包')
          : t('Install a local game pack', '安装本地游戏包', '安裝本機遊戲包')}
      </h2>
      {busy && (
        <p role="status">
          {t(
            'Close the game and wait for backups to finish.',
            '请关闭游戏并等待备份完成。',
            '請關閉遊戲並等待備份完成。',
          )}
        </p>
      )}
      {review ? (
        <>
          <Comparison review={review} />
          <label className="flex items-start gap-2 font-medium">
            <Checkbox className="mt-0.5" checked={accepted} disabled={disabled} onCheckedChange={setAccepted} />
            {t(
              'I have permission to install this release on this device.',
              '我有权在此设备上安装该版本。',
              '我有權在此裝置上安裝該版本。',
            )}
          </label>
          <div className="actions">
            <Button disabled={disabled || !accepted} onClick={() => finish(true)}>
              {t('Confirm destination…', '确认目标位置…', '確認目標位置…')}
            </Button>
            <Button variant="ghost" disabled={action.pending} onClick={() => finish(false)}>
              {t('Cancel', '取消', '取消')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">
            {t(
              'Close the game and other mod managers. Have the private JSON receipt and ZIP from the shop command ready.',
              '请关闭游戏和其他模组管理器，并准备好商店命令生成的私密 JSON 收据和 ZIP 文件。',
              '請關閉遊戲與其他模組管理器，並準備好商店指令產生的私人 JSON 收據和 ZIP 檔。',
            )}
          </p>
          <RadioGroup
            className="grid gap-2 sm:grid-cols-3"
            aria-label={t('Game format', '游戏格式', '遊戲格式')}
            disabled={disabled}
            value={game ?? null}
            onValueChange={(value) => {
              if (value) {
                choose(value);
                setVersion('');
              }
            }}
          >
            {formats.map(([id, label]) => (
              <label
                key={id}
                className="flex cursor-pointer items-center gap-3 rounded-md border p-3 has-aria-checked:border-primary has-aria-checked:bg-accent"
              >
                <RadioGroupItem value={id} />
                <span className="grid gap-1">
                  <strong>{packGames[id].name}</strong>
                  <span className="muted">{label}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
          <label className="grid gap-2 font-medium">
            {t('Installed game version', '已安装的游戏版本', '已安裝的遊戲版本')}
            <Input
              className="max-w-52"
              disabled={disabled || !game}
              value={version}
              maxLength={23}
              autoComplete="off"
              placeholder={game ? packGames[game].version : undefined}
              onChange={(event) => setVersion(event.currentTarget.value)}
            />
          </label>
          {game && version && !valid && (
            <p role="status">
              {t('Use an installed version such as', '请填写已安装的版本，例如', '請填寫已安裝的版本，例如')}{' '}
              {packGames[game].version}
            </p>
          )}
          {game && (
            <p>
              {t(
                'After the ZIP, select the parent folder of',
                '选择 ZIP 后，请选择此目录的上一级文件夹',
                '選取 ZIP 後，請選擇此目錄的上一層資料夾',
              )}{' '}
              <code>{packGames[game].folder}</code>.
            </p>
          )}
          <Button className="justify-self-start" disabled={disabled || !valid} onClick={inspect}>
            {t('Choose receipt and ZIP…', '选择收据和 ZIP…', '選取收據與 ZIP…')}
          </Button>
        </>
      )}
      {action.pending && <Pending>{t('Checking game pack…', '正在检查游戏包…', '正在檢查遊戲包…')}</Pending>}
      <Failure error={action.error} />
    </section>
  );
}
