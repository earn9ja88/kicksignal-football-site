const API = 'https://v3.football.api-sports.io';
function poisson(lambda, goals) { let p = Math.exp(-lambda); for (let i = 1; i <= goals; i++) p *= lambda / i; return p; }
function average(value) { const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : null; }
function rateLimited(detail) { const s = JSON.stringify(detail || '').toLowerCase(); return s.includes('ratelimit') || s.includes('too many requests') || s.includes('rate limit'); }
async function api(path, key, cache, origin, ttl) {
  const cacheKey = new Request(origin + '/_kickSignalProviderCache' + path);
  if (cache) { const saved = await cache.match(cacheKey); if (saved) return saved.json(); }
  const r = await fetch(API + path, { headers: { 'x-apisports-key': key } });
  const j = await r.json();
  const detail = j.errors && Object.keys(j.errors).length ? j.errors : j.message || r.status;
  if (!r.ok || (j.errors && Object.keys(j.errors).length)) {
    const limited = rateLimited(detail);
    const error = new Error(limited ? 'API-Football request limit reached. Wait about one minute before requesting more analysis.' : JSON.stringify(detail));
    error.rateLimited = limited; throw error;
  }
  if (cache) await cache.put(cacheKey, Response.json(j, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=' + ttl } }));
  return j;
}
export async function onRequestGet({ request, env }) {
  if (!env.API_FOOTBALL_KEY) return Response.json({ success: false, error: 'Football data is not connected. Add API_FOOTBALL_KEY in Cloudflare Pages settings.' }, { status: 503 });
  const url = new URL(request.url), id = url.searchParams.get('fixture');
  if (!id || !/^\d+$/.test(id)) return Response.json({ success: false, error: 'A valid fixture ID is required.' }, { status: 400 });
  const cache = globalThis.caches?.default, cacheKey = new Request(url.origin + '/api/correct-score?fixture=' + id);
  if (cache) { const saved = await cache.match(cacheKey); if (saved) return saved; }
  try {
    const fixturesData = await api('/fixtures?id=' + encodeURIComponent(id), env.API_FOOTBALL_KEY, cache, url.origin, 21600);
    const fixture = fixturesData.response?.[0];
    if (!fixture) return Response.json({ success: false, error: 'The provider could not find this fixture.' }, { status: 404 });
    if (fixture.fixture.status.short !== 'NS' && fixture.fixture.status.short !== 'TBD') return Response.json({ success: false, error: 'Correct-score forecasts are only available before kick-off.' }, { status: 409 });
    const leagueId = fixture.league.id, season = fixture.league.season, homeId = fixture.teams.home.id, awayId = fixture.teams.away.id;
    const query = team => '/teams/statistics?league=' + leagueId + '&season=' + season + '&team=' + team;
    const [homeData, awayData] = await Promise.all([
      api(query(homeId), env.API_FOOTBALL_KEY, cache, url.origin, 86400),
      api(query(awayId), env.API_FOOTBALL_KEY, cache, url.origin, 86400)
    ]);
    const homeStats = homeData.response, awayStats = awayData.response;
    if (!homeStats || !awayStats) return Response.json({ success: false, error: 'The provider has not supplied enough season statistics for both teams yet. No score has been guessed.' }, { status: 422 });
    const homeScored = average(homeStats.goals?.for?.average?.home), homeConceded = average(homeStats.goals?.against?.average?.home);
    const awayScored = average(awayStats.goals?.for?.average?.away), awayConceded = average(awayStats.goals?.against?.average?.away);
    if (homeScored === null || homeConceded === null || awayScored === null || awayConceded === null) return Response.json({ success: false, error: 'The provider has not supplied complete home/away goal averages. No score has been guessed.' }, { status: 422 });
    const homeLambda = Math.min(4.5, Math.max(0.15, (homeScored + awayConceded) / 2)), awayLambda = Math.min(4.5, Math.max(0.15, (awayScored + homeConceded) / 2));
    const scores = [];
    for (let h = 0; h <= 8; h++) for (let a = 0; a <= 8; a++) scores.push({ home: h, away: a, probability: poisson(homeLambda, h) * poisson(awayLambda, a) });
    scores.sort((a, b) => b.probability - a.probability);
    const top = scores.slice(0, 5).map((s, i) => ({ rank: i + 1, score: s.home + '-' + s.away, probability: Number((s.probability * 100).toFixed(2)) }));
    const response = Response.json({
      success: true, source: 'API-Football team statistics + Poisson score model', model: 'Independent Poisson',
      fixture: { id: Number(id), homeTeam: fixture.teams.home.name, awayTeam: fixture.teams.away.name, league: fixture.league.name, season },
      expectedGoals: { home: Number(homeLambda.toFixed(2)), away: Number(awayLambda.toFixed(2)) }, predictions: top,
      note: 'These are statistical probabilities based on season home/away scoring and concession averages. They are estimates, not guaranteed outcomes.'
    }, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=21600, stale-while-revalidate=3600' } });
    if (cache) await cache.put(cacheKey, response.clone());
    return response;
  } catch (error) {
    return Response.json({ success: false, error: error.message || 'Correct-score analysis could not be completed.', rateLimited: !!error.rateLimited }, { status: error.rateLimited ? 429 : 502, headers: { 'Cache-Control': 'no-store' } });
  }
}