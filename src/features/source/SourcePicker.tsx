import { Button, Typography, Upload } from 'antd';
import { useTranslation } from 'react-i18next';
import { ACCEPTED_AUDIO, stripExtension } from '../../lib/fileName';
import { formatBytes } from '../../lib/format';
import { useSession } from '../../state/session';
import { TapeLine } from './TapeLine';

export function SourcePicker() {
  const { t, i18n } = useTranslation();
  const file = useSession((s) => s.file);
  const setFile = useSession((s) => s.setFile);

  const pick = (f: File) => {
    setFile(f);
    return false; // never upload: everything stays on the device
  };

  if (file) {
    return (
      <section className="source-chosen" aria-live="polite">
        <Typography.Title level={2}>{stripExtension(file.name)}</Typography.Title>
        <Typography.Text type="secondary">{formatBytes(file.size, i18n.language)}</Typography.Text>
        <Upload accept={ACCEPTED_AUDIO} showUploadList={false} beforeUpload={pick}>
          <Button>{t('source.change')}</Button>
        </Upload>
      </section>
    );
  }

  return (
    <Upload.Dragger
      className="source-drop"
      accept={ACCEPTED_AUDIO}
      multiple={false}
      showUploadList={false}
      beforeUpload={pick}
    >
      <TapeLine />
      <Typography.Title level={2} className="source-drop-title">
        {t('empty.title')}
      </Typography.Title>
      <Typography.Paragraph type="secondary">{t('empty.hint')}</Typography.Paragraph>
      <Button type="primary" tabIndex={-1}>
        {t('source.choose')}
      </Button>
    </Upload.Dragger>
  );
}
