import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 1500;

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get('query')?.trim();
  if (!query) {
    return NextResponse.json({ error: 'Missing query' }, { status: 400 });
  }

  const base = process.env.SUGGEST_SYSTEM_URL?.trim();
  if (!base) {
    return NextResponse.json({ error: 'SUGGEST_SYSTEM_URL is not configured' }, { status: 500 });
  }

  const url = new URL(base);
  url.searchParams.set('query', query);
  console.log('[suggest] GET', url.toString());

  try {
    const res = await fetch(url, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(110_000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(`[suggest] upstream ${res.status}:`, body.slice(0, 500));
      return NextResponse.json(
        { error: `Suggest system returned ${res.status}`, detail: body.slice(0, 500) },
        { status: 502 }
      );
    }
    return NextResponse.json(await res.json());
  } catch (err) {
    // undici hides the real reason in err.cause (ECONNREFUSED, ENOTFOUND, etc.)
    const cause = (err as { cause?: { code?: string; message?: string } }).cause;
    console.error('[suggest] fetch failed:', cause?.code ?? cause?.message ?? err);
    return NextResponse.json(
      { error: 'Could not reach suggest system', detail: cause?.code ?? cause?.message ?? String(err) },
      { status: 502 }
    );
  }
}