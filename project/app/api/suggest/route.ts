import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get('query')?.trim();
  if (!query) {
    return NextResponse.json({ error: 'Missing query' }, { status: 400 });
  }

  const base = process.env.SUGGEST_SYSTEM_URL;
  if (!base) {
    return NextResponse.json({ error: 'SUGGEST_SYSTEM_URL is not configured' }, { status: 500 });
  }

  try {
    const url = new URL(base);
    url.searchParams.set('query', query);
    const res = await fetch(url, 
      { 
        cache: 'no-store',
        signal: AbortSignal.timeout(300000), // Timeout after 5 seconds
        next: { revalidate: 3600 },},
      );
    if (!res.ok) {
      return NextResponse.json({ error: `Suggest system returned ${res.status}` }, { status: 502 });
    }
    return NextResponse.json(await res.json());
  } catch {
    return NextResponse.json({ error: 'Could not reach suggest system' }, { status: 502 });
  }
}