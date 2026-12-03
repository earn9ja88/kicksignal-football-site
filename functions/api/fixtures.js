const API = 'https://v3.football.api-sports.io';

export async function onRequestGet({ request, env }) {
  if (!env.API_FOOTBALL_KEY) {
    return Response.json({
      success: false,
      error: 'Football data is not connected yet. Add API_FOOTBALL_KEY in Cloudflare Pages → Settings → Variables and Secrets.'
    }, { status: 503 });
  }

  const url = new URL(request.url);
  const live = url.searchParams.get('live') === 'true';
  const date = url.searchParams.get('date');
  const params = new URLSearchParams();
  params.set('timezone', 'Africa/Lagos');

  if (live) {
    params.set('live', 'all');
  } else if (date && /^\\d{4}-\\d{2}-\\d{2}$/.test(date)) {
    params.set('date', date);
  } else {
    // API-Football's "next" filter avoids ambiguous from/to date-range validation.
    params.set('next', '20');
  }

  try {
    const r = await fetch(API + '/fixtures?' + params.toString(), {
      headers: { 'x-apisports-key': env.API_FOOTBALL_KEY }
    });
    const data = await r.json();

    if (!r.ok || (data.errors && Object.keys(data.errors).length)) {
      return Response.json({
        success: false,
        error: 'Football data provider: ' + JSON.stringify(data.errors || data.message || r.status)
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

    return Response.json({
      success: true,
      source: 'API-Football',
      fixtures,
      results: data.results,
      updatedAt: new Date().toISOString()
    }, { headers: { 'Cache-Control': 'public, max-age=30' } });
  } catch (e) {
    return Response.json({
      success: false,
      error: 'Could not retrieve fixtures: ' + e.message
    }, { status: 502 });
  }
}
