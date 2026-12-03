import type { ModelGenerationSettings } from '@/common/config/storage';

export type GenerationResult =
  | { value: ModelGenerationSettings | null; error?: never }
  | { value?: never; error: 'invalidNumber' | 'invalidJson' | 'duplicateKeys' | 'tooLarge' };

/** Parse optional template JSON without allowing it to overwrite ordinary request fields. */
export function parseGenerationSettings(settings: ModelGenerationSettings, templateText: string): GenerationResult {
  for (const [value, min, max] of [
    [settings.temperature, 0, 2],
    [settings.top_p, 0, 1],
    [settings.presence_penalty, -2, 2],
  ] as const) {
    if (value !== undefined && (!Number.isFinite(value) || value < min || value > max))
      return { error: 'invalidNumber' };
  }
  if (
    settings.top_k !== undefined &&
    (!Number.isInteger(settings.top_k) || settings.top_k < 0 || settings.top_k > 4294967295)
  )
    return { error: 'invalidNumber' };
  const result = { ...settings };
  delete result.chat_template_kwargs;
  if (templateText.trim()) {
    let value: unknown;
    try {
      value = JSON.parse(templateText);
    } catch {
      return { error: 'invalidJson' };
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'invalidJson' };
    if (Object.hasOwn(value, 'enable_thinking') || Object.hasOwn(value, 'clear_thinking'))
      return { error: 'duplicateKeys' };
    if (new TextEncoder().encode(JSON.stringify(value)).length > 16384) return { error: 'tooLarge' };
    if (Object.keys(value).length) result.chat_template_kwargs = value as Record<string, unknown>;
  }
  if (result.enable_thinking === undefined) delete result.thinking_location;
  const entries = Object.entries(result).filter(([, value]) => value !== undefined);
  return { value: entries.length ? (Object.fromEntries(entries) as ModelGenerationSettings) : null };
}
