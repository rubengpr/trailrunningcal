import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ErrorMessage } from '@/components/ui/error-message';
import type { ConversationMessage } from '@/types/conversation.types';

type Message = Pick<ConversationMessage, 'role' | 'content' | 'status' | 'toolCalls'>;

export default function WeatherMessage({ message }: { message: Message }) {
  const t = useTranslations('admin.weather');

  return (
    <li className="flex flex-col gap-3">
      <p className={message.role === 'user'
        ? 'max-w-[85%] self-end whitespace-pre-wrap wrap-break-word rounded-2xl rounded-br-sm bg-gray-100 px-4 py-2 text-gray-900'
        : 'whitespace-pre-wrap wrap-break-word text-gray-800'}>
        {message.content}
      </p>
      {message.toolCalls.length > 0 && <WeatherToolCalls calls={message.toolCalls} />}
      {message.status === 'failed' && (
        <ErrorMessage message={t('requestFailed')} showRetry={false} variant="compact" />
      )}
    </li>
  );
}

function WeatherToolCalls({ calls }: { calls: Message['toolCalls'] }) {
  const t = useTranslations('admin.weather');

  return (
    <details className="group/tool-count min-w-0 text-sm text-gray-700">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded px-1 py-1 text-gray-600 hover:text-gray-900 [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 -rotate-90 group-open/tool-count:rotate-0" />
        {t('tool.count', { count: calls.length })}
      </summary>
      <ul className="mt-1 divide-y divide-gray-200 pl-6">
        {calls.map(({ name, input, result, durationMs }, toolIndex) => (
          <li key={toolIndex} className="py-2">
            <details className="group/tool">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 rounded px-1 hover:text-gray-900 [&::-webkit-details-marker]:hidden">
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 -rotate-90 group-open/tool:rotate-0" />
                <code>{name}</code>
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-gray-600 tabular-nums">
                  {t('error' in result ? 'tool.failedDuration' : 'tool.duration', { duration: durationMs })}
                </span>
              </summary>
              <dl className="mt-2 grid gap-2">
                <dt className="font-medium">{t('tool.input')}</dt>
                <dd><pre className="whitespace-pre-wrap wrap-break-word rounded-lg bg-gray-50 p-2 text-xs">{JSON.stringify(input, null, 2)}</pre></dd>
                <dt className="font-medium">{t('tool.result')}</dt>
                <dd>
                  {'error' in result ? (
                    <p>{t(`tool.errors.${result.error}`)}</p>
                  ) : (
                    <pre className="whitespace-pre-wrap wrap-break-word rounded-lg bg-gray-50 p-2 text-xs">{JSON.stringify(result, null, 2)}</pre>
                  )}
                </dd>
              </dl>
            </details>
          </li>
        ))}
      </ul>
    </details>
  );
}
