import { redirect } from 'next/navigation';
import { AdminLayout } from '@/components/admin/admin-layout';
import WeatherForm from '@/components/admin/weather-form';
import { isAdminEmail } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

export default async function WeatherPage({ params }: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || !isAdminEmail(user.email)) redirect(`/${locale}/admin/login`);
  return (
    <AdminLayout fullHeight>
      <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col md:max-w-3xl"><WeatherForm key={user.id} userId={user.id} /></div>
    </AdminLayout>
  );
}
