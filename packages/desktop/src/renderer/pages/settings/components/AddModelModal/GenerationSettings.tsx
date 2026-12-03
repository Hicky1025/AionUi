import type { ModelGenerationSettings } from '@/common/config/storage';
import { Alert, Collapse, Input, InputNumber, Select, Slider } from '@arco-design/web-react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { GenerationResult } from './parseGeneration';

type Props = {
  value: ModelGenerationSettings;
  onChange: (value: ModelGenerationSettings) => void;
  templateText: string;
  onTemplateChange: (text: string) => void;
  error?: GenerationResult['error'];
};

export default function GenerationSettings({ value, onChange, templateText, onTemplateChange, error }: Props) {
  const { t } = useTranslation();
  const optionalBoolean = (key: 'enable_thinking' | 'clear_thinking') => (
    <Select
      aria-label={t(`settings.generation.${key}`)}
      value={value[key] === undefined ? 'unset' : String(value[key])}
      onChange={(choice: string) => onChange({ ...value, [key]: choice === 'unset' ? undefined : choice === 'true' })}
      options={[
        { value: 'unset', label: t('settings.generation.unset') },
        { value: 'true', label: t('settings.generation.on') },
        { value: 'false', label: t('settings.generation.off') },
      ]}
    />
  );
  return (
    <Collapse>
      <Collapse.Item name='generation' header={t('settings.generation.title')}>
        <div className='flex flex-col gap-16px'>
          <div className='text-12px text-t-secondary'>{t('settings.generation.help')}</div>
          {(['temperature', 'top_p', 'top_k', 'presence_penalty'] as const).map((key) => {
            const min = key === 'presence_penalty' ? -2 : 0;
            const max = key === 'top_p' ? 1 : key === 'top_k' ? 4294967295 : 2;
            return (
              <div key={key} className='space-y-8px'>
                <div>{t(`settings.generation.${key}`)}</div>
                <InputNumber
                  aria-label={t(`settings.generation.${key}`)}
                  value={value[key]}
                  min={min}
                  max={max}
                  precision={key === 'top_k' ? 0 : 2}
                  placeholder={t('settings.generation.unset')}
                  onChange={(number) => onChange({ ...value, [key]: typeof number === 'number' ? number : undefined })}
                />
                {key !== 'top_k' && value[key] !== undefined && (
                  <Slider
                    min={min}
                    max={max}
                    step={0.01}
                    value={value[key]}
                    onChange={(number) => {
                      if (typeof number === 'number') onChange({ ...value, [key]: number });
                    }}
                  />
                )}
              </div>
            );
          })}
          <div className='space-y-8px'>
            <div>{t('settings.generation.effort')}</div>
            <Select
              value={value.reasoning_effort ?? 'unset'}
              aria-label={t('settings.generation.effort')}
              onChange={(choice: string) =>
                onChange({
                  ...value,
                  reasoning_effort:
                    choice === 'unset' ? undefined : (choice as ModelGenerationSettings['reasoning_effort']),
                })
              }
              options={[
                { value: 'unset', label: t('settings.generation.unset') },
                ...(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const).map((effort) => ({
                  value: effort,
                  label: t(`settings.generation.level.${effort}`),
                })),
              ]}
            />
          </div>
          <div className='space-y-8px'>
            <div>{t('settings.generation.enable_thinking')}</div>
            {optionalBoolean('enable_thinking')}
          </div>
          {value.enable_thinking !== undefined && (
            <div className='space-y-8px'>
              <div>{t('settings.generation.location')}</div>
              <Select
                value={value.thinking_location ?? 'chat_template'}
                onChange={(choice) => onChange({ ...value, thinking_location: choice })}
                options={(['chat_template', 'top_level', 'thinking_object'] as const).map((location) => ({
                  value: location,
                  label: t(`settings.generation.wire.${location}`),
                }))}
              />
            </div>
          )}
          <div className='space-y-8px'>
            <div>{t('settings.generation.clear_thinking')}</div>
            {optionalBoolean('clear_thinking')}
          </div>
          <div className='space-y-8px'>
            <div>{t('settings.generation.template')}</div>
            <Input.TextArea
              aria-label={t('settings.generation.template')}
              value={templateText}
              onChange={onTemplateChange}
              autoSize={{ minRows: 3, maxRows: 8 }}
            />
          </div>
          {error && <Alert type='error' content={t(`settings.generation.errors.${error}`)} />}
        </div>
      </Collapse.Item>
    </Collapse>
  );
}
