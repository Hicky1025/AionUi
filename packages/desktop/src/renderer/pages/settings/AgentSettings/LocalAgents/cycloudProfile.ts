/** Mirror the backend endpoint allowlist before accepting a credential. */
export function isCycloudEndpoint(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'genai.mlplatform.apis.platform.cycloud.jp' &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.search &&
      !url.hash &&
      ['', '/v1', '/v1/chat/completions', '/v1/messages', '/v1/responses'].includes(url.pathname.replace(/\/+$/, ''))
    );
  } catch {
    return false;
  }
}

/** Empty means use the CLI default; zero, fractions and oversized values fail. */
export function parseCycloudContext(raw: string): number | undefined {
  if (!raw.trim()) return undefined;
  const value = Number(raw);
  if (!/^\d+$/.test(raw.trim()) || !Number.isSafeInteger(value) || value < 1 || value > 1048576) {
    throw new Error('invalid_context');
  }
  return value;
}
