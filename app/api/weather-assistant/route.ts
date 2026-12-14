import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { parseJsonBody } from '@/app/api/request-validation';
import { sendWeatherMessage } from '@/lib/services/weather-conversations';
import { handleRouteError } from '@/lib/utils/handle-error';
import { parseInput } from './validation';

export const maxDuration = 60;

export async function POST(request: Request): Promise<NextResponse> {
  let response: NextResponse;
  try {
    const user = await requireAdmin();
    const input = parseInput(await parseJsonBody(request));
    const data = await sendWeatherMessage(user.id, input, request.signal);
    response = NextResponse.json({ success: true, data }, { status: data.status === 'pending' ? 202 : 200 });
  } catch (error) {
    response = handleRouteError(error);
  }
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
