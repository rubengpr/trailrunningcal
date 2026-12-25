'use client';

import { createClient } from '@/lib/supabase/client';
import { AuthForm } from '@/components/auth/auth-form';
import { FormCard } from '@/components/ui/form-card';
import { FormInput } from '@/components/ui/form-input';
import {
  validateEmail,
  validatePassword,
} from '@/lib/auth/validation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { ReactNode } from 'react';

interface PasswordLoginFormProps extends React.ComponentPropsWithoutRef<'div'> {
  namespace: 'login' | 'admin.login';
  onAuthenticated: () => Promise<string | null>;
  passwordLabelRightContent?: ReactNode;
  footer?: ReactNode;
}

export function PasswordLoginForm({
  namespace,
  onAuthenticated,
  passwordLabelRightContent,
  footer,
  className,
  ...props
}: PasswordLoginFormProps): React.ReactElement {
  const t = useTranslations(namespace);
  const authError = useTranslations('auth.errors');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError(null);

    const validatedEmail = validateEmail(email, authError);
    const validatedPassword = validatePassword(password, authError, {
      requireStrength: false,
    });
    setEmailError(validatedEmail ?? '');
    setPasswordError(validatedPassword ?? '');

    if (validatedEmail || validatedPassword) return;

    setIsLoading(true);
    try {
      const { error: signInError } = await createClient().auth.signInWithPassword({
        email,
        password,
      });
      if (signInError) throw signInError;

      const authenticationError = await onAuthenticated();
      if (authenticationError) setError(authenticationError);
    } catch (caughtError: unknown) {
      if (caughtError instanceof Error) {
        if (
          caughtError.message.includes('Invalid login credentials') ||
          caughtError.message.includes('Email not confirmed')
        ) {
          setError(t('errors.invalidCredentials'));
        } else if (
          caughtError.message === 'Failed to fetch' ||
          caughtError.message.toLowerCase().includes('fetch failed')
        ) {
          setError(authError('connectionError'));
        } else {
          setError(authError('general'));
        }
      } else {
        setError(authError('general'));
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={`flex flex-col gap-6${className ? ` ${className}` : ''}`} {...props}>
      <FormCard title={t('title')} description={t('description')}>
        <AuthForm
          onSubmit={handleSubmit}
          error={error}
          submitLabel={t('submit')}
          loadingLabel={t('loggingIn')}
          isLoading={isLoading}
          footer={footer}
        >
          <FormInput
            id="email"
            label={t('email')}
            type="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setEmailError('');
              setError(null);
            }}
            error={emailError}
          />
          <FormInput
            id="password"
            label={t('password')}
            type="password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setPasswordError('');
              setError(null);
            }}
            error={passwordError}
            showPasswordToggle
            labelRightContent={passwordLabelRightContent}
          />
        </AuthForm>
      </FormCard>
    </div>
  );
}
