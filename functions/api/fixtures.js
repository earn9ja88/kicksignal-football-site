const API = 'https://v3.football.api-sports.io';

function lagosDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return part('year') + '-' + part('month') + '-' + part('day');
}

export async function onRequestGet({ request, env }) {
  if (!env.API_FOOTBALL_KEY) {
    return Response.json({
      success: false,
      error: 'Football data is not connected yet. Add API_FOOTBALL_KEY in Cloudflare Pages → Settings → Variables and Secrets.'
    }, { status: 503 });
  }

  const url = new URL(request.url);
  const live = url.searchParams.get('live') === 'true';
  const requestedDate = url.searchParams.get('date');
  const validDate = requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate);
  const params = new URLSearchParams();
  params.set('timezone', 'Africa/Lagos');

  if (live) {
    params.set('live', 'all');
  } else {
    // API-Football Free does not allow the "next" filter. Request one
    // calendar day at a time using its supported date filter.
    params.set('date', validDate ? requestedDate : lagosDate());
  }

  // Share successful fixture responses at the Cloudflare edge so repeated
  // visits and refreshes do not spend another API-Football request.
  const cacheKey = new Request(
    url.origin + '/__kicksignal_cache/fixtures?' + params.toString(),
    { method: 'GET' }
  );
  const edgeCache = caches.default;

  try {
    const cached = await edgeCache.match(cacheKey);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set('X-KickSignal-Cache', 'HIT');
      return new Response(cached.body, { status: cached.status, headers });
    }

    const r = await fetch(API + '/fixtures?' + params.toString(), {
      headers: { 'x-apisports-key': env.API_FOOTBALL_KEY }
    });
    const data = await r.json();

    if (!r.ok || (data.errors && Object.keys(data.errors).length)) {
      return Response.json({
        success: false,
        error: 'Football data provider: ' + JSON.stringify(data.errors || data.message || r.status),
        requested: Object.fromEntries(params)
      }, { status: 502 });
    }

    const fixtures = (data.response || []).map(x => ({
      id: x.fixture.id,
      eventId: String(x.fixture.id),
      date: x.fixture.date,
      timestamp: Date.parse(x.fixture.date),
      startTime: Date.parse(x.fixture.date),
      status: x.fixture.status.short,
      matchStatus: x.fixture.status.short,
      elapsed: x.fixture.status.elapsed,
      venue: x.fixture.venue?.name || '',
      league: x.league.name,
      country: x.league.country,
      leagueLogo: x.league.logo,
      home: { name: x.teams.home.name, logo: x.teams.home.logo, id: x.teams.home.id },
      away: { name: x.teams.away.name, logo: x.teams.away.logo, id: x.teams.away.id },
      homeTeam: x.teams.home.name,
      awayTeam: x.teams.away.name,
      goals: x.goals,
      score: x.score,
      markets: []
    }));

    const response = Response.json({
      success: true,
      source: 'API-Football',
      fixtures,
      results: data.results,
      updatedAt: new Date().toISOString()
    }, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=90' } });

    // Cache only successful provider responses. Rate-limit and other errors
    // must remain visible so the site never disguises missing live data.
    await edgeCache.put(cacheKey, response.clone());
    return response;
  } catch (e) {
    return Response.json({
      success: false,
      error: 'Could not retrieve fixtures: ' + e.message
    }, { status: 502 });
  }
}
