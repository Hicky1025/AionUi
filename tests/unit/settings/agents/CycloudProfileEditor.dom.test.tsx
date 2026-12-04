import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import CycloudProfileEditor, {
  cycloudKindOf,
} from '@/renderer/pages/settings/AgentSettings/LocalAgents/CycloudProfileEditor';
import {
  parseCycloudContext,
  isCycloudEndpoint,
} from '@/renderer/pages/settings/AgentSettings/LocalAgents/cycloudProfile';
import type { ManagedAgent } from '@/renderer/utils/model/agentTypes';

const api = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  createProvider: vi.fn(),
  updateProvider: vi.fn(),
  mutate: vi.fn(),
  error: vi.fn(),
}));
vi.mock('@arco-design/web-react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@arco-design/web-react')>()),
  Message: { error: api.error },
}));
vi.mock('@/common', () => ({
  ipcBridge: {
    acpConversation: { createCustomAgent: { invoke: api.create }, updateCustomAgent: { invoke: api.update } },
    mode: { createProvider: { invoke: api.createProvider }, updateProvider: { invoke: api.updateProvider } },
  },
}));
vi.mock('@/common/utils', () => ({ parseError: (e: unknown) => String(e) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/renderer/hooks/agent/useModelProviderList', () => ({
  useProvidersQuery: () => ({
    data: [{ id: 'p', name: 'GenAI', base_url: 'https://genai.mlplatform.apis.platform.cycloud.jp/v1', enabled: true }],
    mutate: api.mutate,
    isLoading: false,
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  api.create.mockResolvedValue({});
  api.update.mockResolvedValue({});
});
afterEach(cleanup);
const agent = {
  id: 'custom-glm',
  name: 'GLM profile',
  command: 'claude',
  backend: 'claude',
  agent_source_info: {
    claude_cycloud: {
      provider_id: 'p',
      model: 'GLM-5.3-Flash-NVFP4',
      context_limit: 1048576,
      disable_web_search: true,
    },
  },
} as ManagedAgent;

describe('CyCloud profile editor', () => {
  it('preserves an existing encrypted credential when the key is blank', async () => {
    const saved = vi.fn().mockResolvedValue(undefined);
    render(<CycloudProfileEditor agent={agent} onSaved={saved} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByTestId('cycloud-save'));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(api.updateProvider).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'custom-glm',
        claude_cycloud: {
          provider_id: 'p',
          model: 'GLM-5.3-Flash-NVFP4',
          context_limit: 1048576,
          disable_web_search: true,
        },
      })
    );
  });

  it('blocks an invalid context before saving credentials or an agent', async () => {
    render(<CycloudProfileEditor agent={agent} onSaved={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByTestId('cycloud-context'), { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('cycloud-save'));
    expect(api.error).toHaveBeenCalledWith('settings.claudeCycloud.invalidContext');
    expect(api.update).not.toHaveBeenCalled();
    expect(api.updateProvider).not.toHaveBeenCalled();
  });

  it('creates an encrypted provider before registering a new Claude profile', async () => {
    api.createProvider.mockResolvedValue({ id: 'new-provider' });
    render(<CycloudProfileEditor agent={null} onSaved={vi.fn().mockResolvedValue(undefined)} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByTestId('cycloud-api-key'), { target: { value: 'test-key' } });
    fireEvent.click(screen.getByTestId('cycloud-save'));
    await waitFor(() => expect(api.create).toHaveBeenCalledOnce());
    expect(api.createProvider).toHaveBeenCalledWith(expect.objectContaining({ api_key: 'test-key' }));
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({ claude_cycloud: expect.objectContaining({ provider_id: 'new-provider' }) })
    );
  });
});

const codexAgent = {
  id: 'custom-codex-glm',
  name: 'Codex GLM profile',
  command: 'codex',
  backend: 'codex',
  agent_source_info: {
    codex_cycloud: {
      provider_id: 'p',
      model: 'GLM-5.3-Flash-NVFP4',
      web_search: true,
      inherit_codex_login: true,
    },
  },
} as ManagedAgent;

describe('Codex CyCloud profile editor', () => {
  it('shows Codex-specific settings and keeps the stored credential when the key is blank', async () => {
    const saved = vi.fn().mockResolvedValue(undefined);
    render(<CycloudProfileEditor kind='codex' agent={codexAgent} onSaved={saved} onCancel={vi.fn()} />);
    expect(screen.getByTestId('codex-cycloud-editor')).toBeTruthy();
    expect(screen.getByTestId('cycloud-inherit-login')).toBeTruthy();
    fireEvent.click(screen.getByTestId('cycloud-save'));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(api.updateProvider).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'custom-codex-glm',
        codex_cycloud: {
          provider_id: 'p',
          model: 'GLM-5.3-Flash-NVFP4',
          context_limit: undefined,
          web_search: true,
          inherit_codex_login: true,
        },
      })
    );
    expect(api.update.mock.calls[0][0]).not.toHaveProperty('claude_cycloud');
  });

  it('registers a new Codex profile with web search and login inheritance on by default', async () => {
    api.createProvider.mockResolvedValue({ id: 'new-provider' });
    render(
      <CycloudProfileEditor
        kind='codex'
        agent={null}
        onSaved={vi.fn().mockResolvedValue(undefined)}
        onCancel={vi.fn()}
      />
    );
    fireEvent.change(screen.getByTestId('cycloud-api-key'), { target: { value: 'test-key' } });
    fireEvent.click(screen.getByTestId('cycloud-save'));
    await waitFor(() => expect(api.create).toHaveBeenCalledOnce());
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({
        command: 'codex',
        codex_cycloud: expect.objectContaining({
          provider_id: 'new-provider',
          web_search: true,
          inherit_codex_login: true,
        }),
      })
    );
  });

  it('can turn off login inheritance', async () => {
    render(
      <CycloudProfileEditor
        kind='codex'
        agent={codexAgent}
        onSaved={vi.fn().mockResolvedValue(undefined)}
        onCancel={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('cycloud-inherit-login'));
    fireEvent.click(screen.getByTestId('cycloud-save'));
    await waitFor(() => expect(api.update).toHaveBeenCalledOnce());
    expect(api.update.mock.calls[0][0].codex_cycloud.inherit_codex_login).toBe(false);
  });

  it('classifies stored profiles by kind', () => {
    expect(cycloudKindOf(agent)).toBe('claude');
    expect(cycloudKindOf(codexAgent)).toBe('codex');
    expect(cycloudKindOf(null)).toBeUndefined();
  });
});

describe('CyCloud profile validation', () => {
  it('rejects other origins and paths before accepting credentials', () => {
    expect(isCycloudEndpoint('https://genai.mlplatform.apis.platform.cycloud.jp/v1/')).toBe(true);
    expect(isCycloudEndpoint('https://example.com/v1')).toBe(false);
    expect(isCycloudEndpoint('https://genai.mlplatform.apis.platform.cycloud.jp/other')).toBe(false);
  });
  it('accepts an empty default and rejects fractions or oversized context', () => {
    expect(parseCycloudContext('')).toBeUndefined();
    expect(() => parseCycloudContext('1.5')).toThrow('invalid_context');
    expect(() => parseCycloudContext('1048577')).toThrow('invalid_context');
  });
});
