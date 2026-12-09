import { Button, InputNumber, Slider, Typography } from 'antd';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { SETTING_LIMITS } from '../../audio/silence';
import type { CutSettings } from '../../audio/types';
import { useSession } from '../../state/session';

const FIELDS: Array<{ key: keyof CutSettings; unit: 'db' | 's' }> = [
  { key: 'thresholdDb', unit: 'db' },
  { key: 'minSilenceSec', unit: 's' },
  { key: 'minTrackSec', unit: 's' },
];

function SettingRow({ field }: { field: (typeof FIELDS)[number] }) {
  const { t } = useTranslation();
  const id = useId();
  const value = useSession((s) => s.settings[field.key]);
  const setSetting = useSession((s) => s.setSetting);
  const { min, max, step } = SETTING_LIMITS[field.key];
  const label = t(`settings.${field.key}.label`);

  return (
    <div className="setting-row">
      <label htmlFor={id} className="setting-label">
        {label}
      </label>
      <Typography.Text type="secondary" className="setting-help" id={`${id}-help`}>
        {t(`settings.${field.key}.help`)}
      </Typography.Text>
      <Slider
        className="setting-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(v) => setSetting(field.key, v)}
        aria-label={label}
        tooltip={{ formatter: (v) => t(`settings.unit.${field.unit}`, { value: v }) }}
      />
      <InputNumber
        id={id}
        className="setting-input"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(v) => setSetting(field.key, v)}
        suffix={t(`settings.unitShort.${field.unit}`)}
        aria-describedby={`${id}-help`}
      />
    </div>
  );
}

export function CutSettingsPanel() {
  const { t } = useTranslation();
  const resetSettings = useSession((s) => s.resetSettings);
  return (
    <section className="cut-settings" aria-labelledby="cut-settings-title">
      <div className="section-head">
        <Typography.Title level={3} id="cut-settings-title">
          {t('settings.title')}
        </Typography.Title>
        <Button type="link" onClick={resetSettings}>
          {t('settings.reset')}
        </Button>
      </div>
      {FIELDS.map((f) => (
        <SettingRow key={f.key} field={f} />
      ))}
    </section>
  );
}
