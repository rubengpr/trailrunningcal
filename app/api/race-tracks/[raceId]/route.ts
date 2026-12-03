import { NextRequest, NextResponse } from 'next/server';
import { parseFormData, parseUuidParam } from '@/app/api/request-validation';
import {
  validateAdminRaceTrackRequest,
  validateRaceTrackRequestSize,
} from '@/app/api/race-tracks/validation';
import { requireAdmin } from '@/lib/auth';
import { revalidateEventPages } from '@/lib/cache/revalidation';
import { saveRaceTrack } from '@/lib/services/race-tracks';
import { handleRouteError } from '@/lib/utils/handle-error';

export const runtime = 'nodejs';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ raceId: string }> },
) {
  try {
    await requireAdmin();
    validateRaceTrackRequestSize(request.headers);

    const { raceId: rawRaceId } = await params;
    const raceId = parseUuidParam(rawRaceId, 'race id');
    const formData = await parseFormData(request);

    const { file } = validateAdminRaceTrackRequest(formData);
    const data = await saveRaceTrack({
      raceId,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });

    revalidateEventPages(data.eventSlug, 'race-track-save');

    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleRouteError(error);
  }
}
