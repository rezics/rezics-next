import { ShortIdentifier, type ShortIdentifierProps } from '@rezics/ui/short-identifier';
import { useGameText } from './game-text';

/** Always copies the full local or remote identity, including when the displayed reference is shortened. */
export function Identifier(props: Omit<ShortIdentifierProps, 'labels'>) {
  const t = useGameText();
  const labels = {
    copy: t('Copy reference', '复制标识符', '複製識別碼'),
    copied: t('Copied', '已复制', '已複製'),
    failed: t('Copy this reference manually', '请手动复制此标识符', '請手動複製此識別碼'),
  };
  return <ShortIdentifier {...props} labels={labels} />;
}
