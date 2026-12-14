'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { createConversation } from '@/lib/api/conversations';
import { Button } from '@/components/ui/button';
import { ErrorMessage } from '@/components/ui/error-message';
import type { Conversation } from '@/types/conversation.types';

export function ConversationList({ conversations, selectedId, basePath }: {
  conversations: Conversation[];
  selectedId?: string;
  basePath: string;
}) {
  const t = useTranslations('admin.weather');
  const router = useRouter();
  const [creating, startCreating] = useTransition();
  const [failed, setFailed] = useState(false);
  const href = (id: string) => `${basePath}?chat=${id}`;

  function newChat() {
    setFailed(false);
    startCreating(async () => {
      try {
        const chat = await createConversation();
        router.push(href(chat.id));
      } catch {
        setFailed(true);
      }
    });
  }

  return (
    <aside className="flex shrink-0 flex-col gap-3 lg:w-56 lg:border-r lg:border-gray-100 lg:pr-4">
      <Button type="button" variant="secondary" isLoading={creating} onClick={newChat} className="justify-start">
        <Plus className="size-4" />
        {t('newChat')}
      </Button>
      {failed ? <ErrorMessage message={t('createChatFailed')} showRetry={false} variant="compact" /> : null}
      {conversations.length > 0 ? (
        <nav aria-label={t('chatHistory')} className="max-h-36 overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
          <ul className="space-y-1">
            {conversations.map(chat => (
              <li key={chat.id}>
                <Link
                  href={href(chat.id)}
                  aria-current={chat.id === selectedId ? 'page' : undefined}
                  className="block cursor-pointer truncate rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 aria-[current=page]:bg-gray-100 aria-[current=page]:text-gray-950"
                >
                  {chat.title ?? t('untitledChat')}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </aside>
  );
}
