'use client';

import { useTranslations, useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { hasAdminAccess } from '@/lib/api/me';
import { PasswordLoginForm } from '@/components/auth/password-login-form';

export function AdminLoginForm({
  className,
  ...props
}: React.ComponentPropsWithoutRef<'div'>) {
  const t = useTranslations('admin.login');
  const locale = useLocale();
  const router = useRouter();

  const handleAuthenticated = async (): Promise<string | null> => {
    if (await hasAdminAccess()) {
      router.push(`/${locale}/admin/eventos/activos`);
      return null;
    }
    return t('errors.notAdmin');
  };

  return (
    <PasswordLoginForm
      namespace="admin.login"
      onAuthenticated={handleAuthenticated}
      className={className}
      {...props}
    />
  );
}
