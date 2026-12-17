import type { OpenRouterServiceResult } from '@/lib/integrations/openrouter/agents';
import { isValidIsoDate } from '@/lib/utils/date';

const FALLBACK_EMPTY_MESSAGE =
  'No se encontró un evento de trail válido en el contenido proporcionado.';

const PAST_RACES_MESSAGE =
  'Las carreras encontradas tienen fechas pasadas y no se pueden importar.';
const NO_LATER_RACES_MESSAGE =
  'No se encontraron carreras fechadas después de la última edición registrada.';

export function filterRaceDates(
  result: OpenRouterServiceResult,
  latestRaceDate?: string | null,
): OpenRouterServiceResult {
  const todayStr = new Date().toISOString().split('T')[0];
  const historicalCutoff = latestRaceDate && latestRaceDate < todayStr
    ? latestRaceDate
    : null;
  const races = historicalCutoff
    ? result.races.filter(({ date }) => date !== null && isValidIsoDate(date) && date > historicalCutoff)
    : result.races.filter(({ date }) => date === null || date >= todayStr);
  let errorMessage: string | null = null;
  if (races.length === 0) {
    errorMessage =
      result.races.length > 0
        ? (historicalCutoff ? NO_LATER_RACES_MESSAGE : PAST_RACES_MESSAGE)
        : (result.errorMessage ?? FALLBACK_EMPTY_MESSAGE);
  }
  return {
    ...result,
    races,
    errorMessage,
    rawModelOutput: JSON.stringify({
      event: result.event,
      races,
      errorMessage,
    }),
  };
}
