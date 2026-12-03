import { createRequire } from 'module';
import { mkdtempSync, readlinkSync, rmSync, symlinkSync } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEnvAwareName, isCustomBuild } from '@/common/config/appEnv';

const state = vi.hoisted(() => ({ packaged: true, home: '', data: '' }));
vi.mock('@/common', () => ({ ipcBridge: {} }));
vi.mock('@/common/platform', () => ({
  getPlatformServices: () => ({
    paths: {
      isPackaged: () => state.packaged,
      needsCliSafeSymlinks: () => true,
      getHomeDir: () => state.home,
      getDataDir: () => state.data,
    },
  }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  state.packaged = true;
});

describe('custom app profile isolation', () => {
  it.skipIf(process.platform === 'win32')(
    'never repoints production aliases from an isolated test launch',
    async () => {
      const temp = mkdtempSync(path.join(os.tmpdir(), 'aion-alias-test-'));
      state.home = temp;
      state.data = path.join(temp, 'test-profile');
      vi.stubEnv('AIONUI_CUSTOM_BUILD', '1');
      vi.stubEnv('AIONUI_E2E_TEST', '1');
      const alias = path.join(temp, '.aionui-custom');
      const configAlias = path.join(temp, '.aionui-config-custom');
      symlinkSync('/original-user-data', alias);
      symlinkSync('/original-user-config', configAlias);
      try {
        const { getDataPath, getConfigPath } = await import('@/process/utils/utils');
        expect(getDataPath()).toBe(path.join(state.data, 'aionui'));
        expect(getConfigPath()).toBe(path.join(state.data, 'config'));
        expect([readlinkSync(alias), readlinkSync(configAlias)]).toEqual([
          '/original-user-data',
          '/original-user-config',
        ]);
      } finally {
        rmSync(temp, { recursive: true, force: true });
      }
    }
  );
  it('replaces inherited protocol registrations in the packaged configuration', () => {
    const require = createRequire(import.meta.url);
    const config = require('../../../packages/desktop/electron-builder.custom.cjs');
    expect(config.protocols).toEqual([{ name: 'AionUi Custom Protocol', schemes: ['aionui-custom'] }]);
    expect(config.appId).toBe('com.hicky1025.aionui.custom');
    expect(config.publish).toBeNull();
  });

  it('uses distinct data and config aliases for custom releases', () => {
    vi.stubEnv('AIONUI_CUSTOM_BUILD', '1');
    expect(getEnvAwareName('.aionui')).toBe('.aionui-custom');
    expect(getEnvAwareName('.aionui-config')).toBe('.aionui-config-custom');
  });
  it('registers and parses only the custom deep-link scheme', async () => {
    vi.stubEnv('AIONUI_CUSTOM_BUILD', '1');
    vi.resetModules();
    const { PROTOCOL_SCHEME, parseDeepLinkUrl } = await import('@/process/utils/deepLink');
    expect(PROTOCOL_SCHEME).toBe('aionui-custom');
    expect(parseDeepLinkUrl('aionui://add-provider')).toBeNull();
    expect(parseDeepLinkUrl('aionui-custom://add-provider')?.action).toBe('add-provider');
  });

  it('preserves the official profile unless explicitly enabled', () => {
    vi.stubEnv('AIONUI_CUSTOM_BUILD', 'true');
    expect(isCustomBuild()).toBe(false);
    expect(getEnvAwareName('.aionui')).toBe('.aionui');
  });
  it('keeps custom development and second instances separate', () => {
    state.packaged = false;
    vi.stubEnv('AIONUI_CUSTOM_BUILD', '1');
    vi.stubEnv('AIONUI_MULTI_INSTANCE', '1');
    expect(getEnvAwareName('.aionui')).toBe('.aionui-custom-dev-2');
  });
});
