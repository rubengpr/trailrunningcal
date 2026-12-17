import { AdminEventsListPage } from '@/components/admin/admin-events-list-page';

export default function Page(props: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <AdminEventsListPage {...props} status="cancelled" />;
}
