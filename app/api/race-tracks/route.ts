import { NextRequest, NextResponse } from 'next/server';
import { parseFormData } from '@/app/api/request-validation';
import {
  validateRaceTrackRequest,
  validateRaceTrackRequestSize,
} from '@/app/api/race-tracks/validation';
import { requireImportTrackSecret } from '@/lib/auth/race-track-import';
import { revalidateEventPages } from '@/lib/cache/revalidation';
import { importRaceTrack } from '@/lib/services/race-tracks';
import { handleRouteError } from '@/lib/utils/handle-error';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    requireImportTrackSecret(request);
    validateRaceTrackRequestSize(request.headers);
    const formData = await parseFormData(request);
    const input = validateRaceTrackRequest(formData);
    const data = await importRaceTrack({
      eventSlug: input.eventSlug,
      raceName: input.raceName,
      raceId: input.raceId,
      mode: input.mode,
      bytes: new Uint8Array(await input.file.arrayBuffer()),
    });

    if (input.mode === 'apply') {
      revalidateEventPages(data.eventSlug, 'race-track-import');
    }

    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleRouteError(error);
  }
}
