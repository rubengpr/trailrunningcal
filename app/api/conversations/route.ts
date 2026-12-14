import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { createConversation } from '@/lib/db/conversations';
import { handleRouteError } from '@/lib/utils/handle-error';

export async function POST(): Promise<NextResponse> {
  let response: NextResponse;
  try {
    const user = await requireAdmin();
    const data = await createConversation(user.id);
    response = NextResponse.json({ success: true, data }, { status: 201 });
  } catch (error) {
    response = handleRouteError(error);
  }
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
