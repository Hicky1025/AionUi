import { describe, it, expect } from 'vitest';
import { parseGenerationSettings } from '@/renderer/pages/settings/components/AddModelModal/parseGeneration';
import { updateModelSettings } from '@/common/utils/modelCapabilities';

describe('generation settings', () => {
  it('omits unset values and preserves explicit zero and false', () => {
    expect(parseGenerationSettings({}, '')).toEqual({ value: null });
    expect(parseGenerationSettings({ temperature: 0, enable_thinking: false }, '')).toEqual({
      value: { temperature: 0, enable_thinking: false },
    });
  });
  it('rejects malformed, non-object, duplicate and oversized template options', () => {
    for (const text of ['{', '[]', 'null', '{"enable_thinking":false}', JSON.stringify({ x: 'a'.repeat(16384) })]) {
      expect(parseGenerationSettings({}, text).error).toBeDefined();
    }
  });
  it('rejects invalid numeric values', () => {
    for (const settings of [
      { temperature: NaN },
      { temperature: 3 },
      { top_p: -1 },
      { top_k: 1.5 },
      { presence_penalty: 3 },
    ]) {
      expect(parseGenerationSettings(settings, '').error).toBe('invalidNumber');
    }
  });
  it('preserves generation settings during unrelated capability changes and removes them explicitly', () => {
    const current = { glm: { generation: { temperature: 0 } } };
    expect(updateModelSettings(current, ['glm'], 'auto', 'auto')).toEqual(current);
    expect(updateModelSettings(current, ['glm'], 'auto', 'auto', null)).toEqual({});
  });
});
