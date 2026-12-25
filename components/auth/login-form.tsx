'use client';

import { useTranslations, useLocale } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PasswordLoginForm } from '@/components/auth/password-login-form';

export function LoginForm({
  className,
  ...props
}: React.ComponentPropsWithoutRef<'div'>) {
  const t = useTranslations('login');
  const locale = useLocale();
  const router = useRouter();

  const handleAuthenticated = async (): Promise<string | null> => {
    router.push(`/${locale}/org/perfil`);
    return null;
  };

  return (
    <PasswordLoginForm
      namespace="login"
      onAuthenticated={handleAuthenticated}
      passwordLabelRightContent={
        <Link
          href={`/${locale}/password-recovery`}
          className="text-sm text-gray-600 hover:text-gray-900 underline underline-offset-4"
        >
          {t('forgotPassword')}
        </Link>
      }
      footer={
        <div className="mt-4 text-center text-sm">
          {t('dontHaveAccount')}{' '}
          <Link href={`/${locale}/sign-up`} className="underline underline-offset-4">
            {t('signUp')}
          </Link>
        </div>
      }
      className={className}
      {...props}
    />
  );
}
