import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Message } from '@arco-design/web-react';

const mocks = vi.hoisted(() => ({ fork: vi.fn(), copy: vi.fn() }));
vi.mock('@/renderer/hooks/chat/useForkConversation', () => ({ useForkConversation: () => mocks.fork }));
vi.mock('@/renderer/utils/ui/clipboard', () => ({ copyText: mocks.copy }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
import ConversationActions from '@/renderer/pages/conversation/components/ChatLayout/ConversationActions';

async function openMenu(forkCapability?: { at_turn: boolean }) {
  render(<ConversationActions conversationId='conversation-123' forkCapability={forkCapability} />);
  fireEvent.click(screen.getByRole('button', { name: 'conversation.actions.menu' }));
  await screen.findByText('conversation.actions.copySessionId');
}

describe('conversation menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Message, 'success').mockImplementation(() => undefined);
    vi.spyOn(Message, 'error').mockImplementation(() => undefined);
    mocks.copy.mockResolvedValue(undefined);
    mocks.fork.mockResolvedValue(undefined);
  });

  it('copies the AionUi conversation ID, without copying the title or a provider credential', async () => {
    await openMenu();
    fireEvent.click(screen.getByText('conversation.actions.copySessionId'));
    await waitFor(() => expect(mocks.copy).toHaveBeenCalledWith('conversation-123'));
  });

  it('reports clipboard failure', async () => {
    const error = vi.spyOn(Message, 'error');
    mocks.copy.mockRejectedValueOnce(new Error('clipboard unavailable'));
    await openMenu();
    fireEvent.click(screen.getByText('conversation.actions.copySessionId'));
    await waitFor(() => expect(error).toHaveBeenCalledWith('common.copyFailed'));
  });

  it('hides fork when the agent declares no capability', async () => {
    await openMenu();
    expect(screen.queryByText('conversation.actions.forkLatest')).not.toBeInTheDocument();
  });

  it.each([false, true])('forks the latest state when at_turn is %s', async (at_turn) => {
    await openMenu({ at_turn });
    fireEvent.click(screen.getByText('conversation.actions.forkLatest'));
    await waitFor(() => expect(mocks.fork).toHaveBeenCalledWith());
  });
});
