'use client';

import type { ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Calendar, Trophy, CloudSun } from 'lucide-react';
import { DashboardLayout } from '@/components/ui/dashboard-layout';
import type { NavItem } from '@/components/ui/sidebar';

interface AdminLayoutProps {
  children: ReactNode;
  fullHeight?: boolean;
}

export function AdminLayout({ children, fullHeight }: AdminLayoutProps) {
  const locale = useLocale();
  const t = useTranslations('sidebar');

  const navItems: NavItem[] = [
    {
      href: `/${locale}/admin/weather`,
      label: t('weather'),
      icon: <CloudSun className="size-4" strokeWidth={1.5} />,
      match: 'prefix',
    },
    {
      href: `/${locale}`,
      label: t('calendar'),
      icon: <Calendar className="size-4" strokeWidth={1.5} />,
      match: 'exact',
    },
    {
      href: `/${locale}/admin/eventos`,
      label: t('events'),
      icon: <Trophy className="size-4" strokeWidth={1.5} />,
      match: 'prefix',
    },
  ];

  return <DashboardLayout navItems={navItems} fullHeight={fullHeight}>{children}</DashboardLayout>;
}
