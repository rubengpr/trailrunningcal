import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { AdminLayout } from '@/components/admin/admin-layout';
import { ConversationList } from '@/components/admin/conversation-list';
import WeatherForm from '@/components/admin/weather-form';
import { isAdminEmail } from '@/lib/auth';
import { getConversationMessages, listConversations } from '@/lib/db/conversations';
import { createClient } from '@/lib/supabase/server';

export default async function WeatherPage({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ chat?: string | string[] }>;
}) {
  const [{ locale }, { chat }] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || !isAdminEmail(user.email)) redirect(`/${locale}/admin/login`);

  const conversations = await listConversations(user.id);
  const selected = chat === undefined ? conversations[0] : conversations.find(conversation => conversation.id === chat);
  if (chat !== undefined && !selected) notFound();
  const t = await getTranslations('admin.weather');
  const messages = selected ? await getConversationMessages(selected.id) : [];

  return (
    <AdminLayout fullHeight>
      <div className="flex min-h-0 flex-1 flex-col gap-6 lg:flex-row">
        <ConversationList conversations={conversations} selectedId={selected?.id} basePath={`/${locale}/admin/weather`} />
        <section className="mx-auto flex min-h-0 min-w-0 w-full max-w-xl flex-1 flex-col md:max-w-3xl">
          {selected ? (
            <WeatherForm key={selected.id} conversationId={selected.id} messages={messages} />
          ) : (
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
              <p className="text-sm text-gray-600">{t('noChats')}</p>
            </div>
          )}
        </section>
      </div>
    </AdminLayout>
  );
}
