import type { TForkCapability } from '@/common/chat/forkConversation';
import { useForkConversation } from '@/renderer/hooks/chat/useForkConversation';
import { copyText } from '@/renderer/utils/ui/clipboard';
import ForkBranchIcon from '@/renderer/components/base/ForkBranchIcon';
import { Button, Dropdown, Menu, Message } from '@arco-design/web-react';
import { Copy, MoreOne } from '@icon-park/react';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Actions for the AionUi conversation ID, independent of provider session IDs. */
export default function ConversationActions({
  conversationId,
  forkCapability,
}: {
  conversationId: string;
  forkCapability?: TForkCapability;
}) {
  const { t } = useTranslation();
  const fork = useForkConversation(conversationId);
  const [forking, setForking] = useState(false);

  const handleAction = async (key: string) => {
    if (key === 'copy') {
      try {
        await copyText(conversationId);
        Message.success(t('common.copySuccess'));
      } catch {
        Message.error(t('common.copyFailed'));
      }
    } else if (key === 'fork') {
      setForking(true);
      try {
        await fork();
      } finally {
        setForking(false);
      }
    }
  };

  return (
    <Dropdown
      trigger='click'
      position='br'
      droplist={
        <Menu onClickMenuItem={(key) => void handleAction(key)}>
          <Menu.Item key='copy'>
            <span className='flex items-center gap-8px'>
              <Copy size={14} />
              {t('conversation.actions.copySessionId')}
            </span>
          </Menu.Item>
          {forkCapability && (
            <Menu.Item key='fork' disabled={forking}>
              <span className='flex items-center gap-8px'>
                <ForkBranchIcon size={14} />
                {t('conversation.actions.forkLatest')}
              </span>
            </Menu.Item>
          )}
        </Menu>
      }
    >
      <Button
        type='text'
        size='small'
        aria-label={t('conversation.actions.menu')}
        loading={forking}
        icon={<MoreOne size={18} />}
      />
    </Dropdown>
  );
}
