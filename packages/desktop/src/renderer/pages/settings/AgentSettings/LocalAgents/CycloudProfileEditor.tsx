import React, { useState } from 'react';
import { Alert, Button, Input, Message, Select, Switch, Typography } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import { ipcBridge } from '@/common';
import { parseError } from '@/common/utils';
import { useProvidersQuery } from '@/renderer/hooks/agent/useModelProviderList';
import type { ManagedAgent } from '@/renderer/utils/model/agentTypes';
import { isCycloudEndpoint, parseCycloudContext } from './cycloudProfile';

type Props = {
  agent: ManagedAgent | null;
  onSaved: () => Promise<void>;
  onCancel: () => void;
};

const DEFAULT_URL = 'https://genai.mlplatform.apis.platform.cycloud.jp';
const DEFAULT_MODEL = 'GLM-5.3-Flash-NVFP4';

const CycloudProfileEditor: React.FC<Props> = ({ agent, onSaved, onCancel }) => {
  const { t } = useTranslation();
  const { data: providers, error: providerError, isLoading, mutate } = useProvidersQuery();
  const profile = agent?.agent_source_info?.claude_cycloud;
  const [providerId, setProviderId] = useState<string | undefined>(profile?.provider_id);
  const [name, setName] = useState(agent?.name ?? t('settings.claudeCycloud.title'));
  const [command, setCommand] = useState(agent?.command ?? 'claude');
  const [model, setModel] = useState(profile?.model ?? DEFAULT_MODEL);
  const [context, setContext] = useState(profile?.context_limit?.toString() ?? '');
  const [webSearch, setWebSearch] = useState(profile ? !profile.disable_web_search : false);
  const [url, setUrl] = useState(DEFAULT_URL);
  const [apiKey, setApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const candidates = (providers ?? []).filter((p) => p.enabled !== false && isCycloudEndpoint(p.base_url));
  const selected = candidates.find((p) => p.id === providerId);

  const save = async () => {
    let contextLimit: number | undefined;
    try {
      contextLimit = parseCycloudContext(context);
    } catch {
      Message.error(t('settings.claudeCycloud.invalidContext'));
      return;
    }
    if ((!providerId && (!isCycloudEndpoint(url) || !apiKey.trim())) || (providerId && !selected)) {
      Message.error(t('settings.claudeCycloud.invalidConnection'));
      return;
    }
    setSaving(true);
    try {
      let id = providerId;
      if (!id) {
        const provider = await ipcBridge.mode.createProvider.invoke({
          name: t('settings.claudeCycloud.title'),
          platform: 'new-api',
          base_url: url.trim(),
          api_key: apiKey.trim(),
          models: [model.trim()],
          enabled: true,
        });
        id = provider.id;
        // Preserve a successfully-created provider if the CLI check fails, so
        // retrying doesn't duplicate connections or require retyping a secret.
        setProviderId(id);
        setApiKey('');
        await mutate();
      } else if (apiKey.trim()) {
        await ipcBridge.mode.updateProvider.invoke({ id, api_key: apiKey.trim() });
        setApiKey('');
        await mutate();
      }
      const body = {
        name: name.trim(),
        command: command.trim(),
        icon: agent?.icon ?? '/api/assets/logos/brand/cycloud.png',
        claude_cycloud: {
          provider_id: id,
          model: model.trim(),
          context_limit: contextLimit,
          disable_web_search: !webSearch,
        },
      };
      if (agent) await ipcBridge.acpConversation.updateCustomAgent.invoke({ id: agent.id, ...body });
      else await ipcBridge.acpConversation.createCustomAgent.invoke(body);
      await onSaved();
    } catch (error) {
      Message.error(parseError(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className='flex flex-col gap-12px' data-testid='claude-cycloud-editor'>
      <Alert type='info' content={t('settings.claudeCycloud.description')} />
      {providerError && <Alert type='error' content={t('settings.claudeCycloud.invalidConnection')} />}
      <label>
        <Typography.Text>{t('settings.agentDisplayName')}</Typography.Text>
        <Input value={name} onChange={setName} data-testid='cycloud-name' />
      </label>
      <label>
        <Typography.Text>{t('settings.claudeCycloud.connection')}</Typography.Text>
        <Select
          value={providerId ?? ''}
          loading={isLoading}
          data-testid='cycloud-provider'
          onChange={(id: string) => {
            setProviderId(id || undefined);
            setApiKey('');
          }}
          options={[
            { label: t('settings.claudeCycloud.newConnection'), value: '' },
            ...candidates.map((p) => ({ label: p.name, value: p.id })),
          ]}
        />
      </label>
      <label>
        <Typography.Text>{t('settings.baseUrl')}</Typography.Text>
        <Input
          value={selected?.base_url ?? url}
          disabled={Boolean(providerId)}
          onChange={setUrl}
          data-testid='cycloud-url'
        />
      </label>
      <label>
        <Typography.Text>{t('settings.apiKey')}</Typography.Text>
        <Input.Password value={apiKey} onChange={setApiKey} autoComplete='new-password' data-testid='cycloud-api-key' />
        <Typography.Text className='block text-12px text-t-tertiary'>
          {t('settings.claudeCycloud.keyHelp')}
        </Typography.Text>
      </label>
      <label>
        <Typography.Text>{t('settings.claudeCycloud.model')}</Typography.Text>
        <Input value={model} onChange={setModel} data-testid='cycloud-model' />
      </label>
      <label>
        <Typography.Text>{t('settings.commandLabel')}</Typography.Text>
        <Input value={command} onChange={setCommand} data-testid='cycloud-command' />
      </label>
      <label>
        <Typography.Text>{t('settings.claudeCycloud.context')}</Typography.Text>
        <Input value={context} onChange={setContext} data-testid='cycloud-context' />
        <Typography.Text className='block text-12px text-t-tertiary'>
          {t('settings.claudeCycloud.contextHelp')}
        </Typography.Text>
      </label>
      <div className='flex items-center justify-between gap-12px'>
        <Typography.Text>{t('settings.claudeCycloud.webSearch')}</Typography.Text>
        <Switch checked={webSearch} onChange={setWebSearch} data-testid='cycloud-web-search' />
      </div>
      <div className='flex justify-end gap-8px'>
        <Button onClick={onCancel} disabled={saving}>
          {t('common.cancel')}
        </Button>
        <Button
          type='primary'
          loading={saving}
          onClick={() => void save()}
          data-testid='cycloud-save'
          disabled={
            isLoading ||
            Boolean(providerError) ||
            !name.trim() ||
            !command.trim() ||
            !model.trim() ||
            /\s/.test(model.trim())
          }
        >
          {t('common.save')}
        </Button>
      </div>
    </div>
  );
};

export default CycloudProfileEditor;
