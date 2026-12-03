import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fork: vi.fn(),
  latest: vi.fn(),
  ensure: vi.fn(),
  navigate: vi.fn(),
  emit: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));
vi.mock('@/common', () => ({
  ipcBridge: {
    conversation: { fork: { invoke: mocks.fork }, ensureRuntime: { invoke: mocks.ensure } },
    database: { getConversationMessages: { invoke: mocks.latest } },
  },
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@arco-design/web-react', () => ({ Message: { error: mocks.error, info: mocks.info } }));
vi.mock('@/renderer/utils/emitter', () => ({ emitter: { emit: mocks.emit } }));

import { useForkConversation } from '@/renderer/hooks/chat/useForkConversation';

describe('fork conversation actions', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.fork.mockResolvedValue({ id: 'child' });
    mocks.latest.mockResolvedValue({ items: [{ id: 'persisted-tail' }] });
    mocks.ensure.mockResolvedValue({});
  });

  it('uses the persisted latest message and navigates into an independent session', async () => {
    const { result } = renderHook(() => useForkConversation('parent'));
    await act(() => result.current());
    expect(mocks.latest).toHaveBeenCalledWith({ conversation_id: 'parent', limit: 1 });
    expect(mocks.fork).toHaveBeenCalledWith({ conversation_id: 'parent', message_id: 'persisted-tail' });
    expect(mocks.ensure).toHaveBeenCalledWith({ conversation_id: 'child' });
    expect(mocks.navigate).toHaveBeenCalledWith('/conversation/child');
  });

  it('uses the chosen message without substituting the tail', async () => {
    const { result } = renderHook(() => useForkConversation('parent'));
    await act(() => result.current('earlier-message'));
    expect(mocks.latest).not.toHaveBeenCalled();
    expect(mocks.fork).toHaveBeenCalledWith({ conversation_id: 'parent', message_id: 'earlier-message' });
  });

  it('does not create an empty branch', async () => {
    mocks.latest.mockResolvedValue({ items: [] });
    const { result } = renderHook(() => useForkConversation('parent'));
    await act(() => result.current());
    expect(mocks.info).toHaveBeenCalledWith('messages.fork.errorEmpty');
    expect(mocks.fork).not.toHaveBeenCalled();
  });

  it('reports an active-turn rejection without navigating', async () => {
    mocks.fork.mockRejectedValue(new Error('FORK_TURN_IN_FLIGHT'));
    const { result } = renderHook(() => useForkConversation('parent'));
    await act(() => result.current('message'));
    expect(mocks.error).toHaveBeenCalledWith('messages.fork.errorTurnInFlight');
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('reports a materialization failure instead of silently claiming success', async () => {
    mocks.ensure.mockRejectedValue(new Error('parent session missing'));
    const { result } = renderHook(() => useForkConversation('parent'));
    await act(() => result.current('message'));
    expect(mocks.error).toHaveBeenCalledWith('messages.fork.errorRuntime');
    expect(mocks.fork).toHaveBeenCalledTimes(1);
  });

  it('prevents duplicate forks while materialization is pending and releases the lock afterwards', async () => {
    let resolve!: () => void;
    mocks.ensure.mockImplementationOnce(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        })
    );
    const { result } = renderHook(() => useForkConversation('parent'));
    const first = result.current('message');
    await waitFor(() => expect(mocks.ensure).toHaveBeenCalledOnce());
    await result.current('message');
    expect(mocks.fork).toHaveBeenCalledOnce();
    resolve();
    await first;
    await result.current('message');
    expect(mocks.fork).toHaveBeenCalledTimes(2);
  });
});
