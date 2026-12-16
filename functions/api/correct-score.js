const API = 'https://v3.football.api-sports.io';

function poisson(lambda, goals) {
  let p = Math.exp(-lambda);
  for (let i = 1; i <= goals; i++) p *= lambda / i;
  return p;
}

function average(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

async function api(path, key) {
  const r = await fetch(API + path, { headers: { 'x-apisports-key': key } });
  const j = await r.json();
  if (!r.ok || (j.errors && Object.keys(j.errors).length)) {
    throw new Error(JSON.stringify(j.errors || j.message || r.status));
  }
  return j.response || [];
}

export async function onRequestGet({ request, env }) {
  if (!env.API_FOOTBALL_KEY) {
    return Response.json({ success: false, error: 'Football data is not connected. Add API_FOOTBALL_KEY in Cloudflare Pages settings.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get('fixture');
  if (!id || !/^\d+$/.test(id)) {
    return Response.json({ success: false, error: 'A valid fixture ID is required.' }, { status: 400 });
  }

  const cacheKey = new Request(url.origin + '/api/correct-score?fixture=' + id);
  const cache = globalThis.caches?.default;
  if (cache) {
    const saved = await cache.match(cacheKey);
    if (saved) return saved;
  }

  try {
    const fixtures = await api('/fixtures?id=' + encodeURIComponent(id), env.API_FOOTBALL_KEY);
    const fixture = fixtures[0];
    if (!fixture) {
      return Response.json({ success: false, error: 'The provider could not find this fixture.' }, { status: 404 });
    }
    if (fixture.fixture.status.short !== 'NS' && fixture.fixture.status.short !== 'TBD') {
      return Response.json({ success: false, error: 'Correct-score forecasts are only available before kick-off.' }, { status: 409 });
    }

    const leagueId = fixture.league.id;
    const season = fixture.league.season;
    const homeId = fixture.teams.home.id;
    const awayId = fixture.teams.away.id;
    const query = team => '/teams/statistics?league=' + leagueId + '&season=' + season + '&team=' + team;
    const [homeRows, awayRows] = await Promise.all([
      api(query(homeId), env.API_FOOTBALL_KEY),
      api(query(awayId), env.API_FOOTBALL_KEY)
    ]);
    const homeStats = homeRows;
    const awayStats = awayRows;
    if (!homeStats || !awayStats) {
      return Response.json({ success: false, error: 'The provider has not supplied enough season statistics for both teams yet. No score has been guessed.' }, { status: 422 });
    }

    const homeScored = average(homeStats.goals?.for?.average?.home);
    const homeConceded = average(homeStats.goals?.against?.average?.home);
    const awayScored = average(awayStats.goals?.for?.average?.away);
    const awayConceded = average(awayStats.goals?.against?.average?.away);
    if (homeScored === null || homeConceded === null || awayScored === null || awayConceded === null) {
      return Response.json({ success: false, error: 'The provider has not supplied complete home/away goal averages. No score has been guessed.' }, { status: 422 });
    }

    // Blend each team's scoring rate with the opponent's matching home/away
    // concession rate. Independent Poisson probabilities rank exact scores.
    const homeLambda = Math.min(4.5, Math.max(0.15, (homeScored + awayConceded) / 2));
    const awayLambda = Math.min(4.5, Math.max(0.15, (awayScored + homeConceded) / 2));
    const scores = [];
    for (let h = 0; h <= 8; h++) {
      for (let a = 0; a <= 8; a++) {
        scores.push({ home: h, away: a, probability: poisson(homeLambda, h) * poisson(awayLambda, a) });
      }
    }
    scores.sort((a, b) => b.probability - a.probability);
    const top = scores.slice(0, 5).map((s, i) => ({
      rank: i + 1,
      score: s.home + '-' + s.away,
      probability: Number((s.probability * 100).toFixed(2))
    }));

    const response = Response.json({
      success: true,
      source: 'API-Football team statistics + Poisson score model',
      model: 'Independent Poisson',
      fixture: {
        id: Number(id),
        homeTeam: fixture.teams.home.name,
        awayTeam: fixture.teams.away.name,
        league: fixture.league.name,
        season
      },
      expectedGoals: {
        home: Number(homeLambda.toFixed(2)),
        away: Number(awayLambda.toFixed(2))
      },
      predictions: top,
      note: 'These are statistical probabilities based on season home/away scoring and concession averages. They are estimates, not guaranteed outcomes.'
    }, { headers: { 'Cache-Control': 'public, max-age=21600' } });

    if (cache) await cache.put(cacheKey, response.clone());
    return response;
  } catch (error) {
    return Response.json({
      success: false,
      error: 'Correct-score analysis could not be completed: ' + error.message
    }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
