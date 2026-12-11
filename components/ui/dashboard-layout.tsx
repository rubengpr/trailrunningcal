import type { ReactNode } from 'react';
import { Sidebar } from '@/components/ui/sidebar';
import type { NavItem } from '@/components/ui/sidebar';

interface DashboardLayoutProps {
  navItems: NavItem[];
  children: ReactNode;
  fullHeight?: boolean;
}

export function DashboardLayout({ navItems, children, fullHeight = false }: DashboardLayoutProps) {
  return (
    <div className={`flex flex-col md:flex-row${fullHeight ? ' min-h-dvh md:h-dvh md:overflow-hidden' : ''}`}>
      <Sidebar navItems={navItems} />
      <div className={`flex w-full flex-col p-6${fullHeight ? ' min-h-0 min-w-0 flex-1' : ''}`}>
        {children}
      </div>
    </div>
  );
}
