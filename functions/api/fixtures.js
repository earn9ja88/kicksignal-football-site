const BASE = 'https://www.sportybet.com';

export async function onRequestGet() {
  try {
    const u = new URL(BASE + '/api/ng/factsCenter/pcUpcomingEvents');

    u.search = new URLSearchParams({
      sportId: 'sr:sport:1',
      marketId: '1',
      pageSize: '100',
      pageNum: '1',
      todayGames: 'false',
      timeline: '720',
      _t: String(Date.now())
    });

    const r = await fetch(u, {
      headers: {
        Accept: 'application/json',
        'Current-Country': 'NG'
      }
    });

    if (!r.ok) {
      return Response.json(
        { success: false, error: 'SportyBet HTTP ' + r.status },
        { status: 502 }
      );
    }

    const j = await r.json();

    if (j.bizCode !== 10000) {
      return Response.json(
        { success: false, error: 'SportyBet source did not return success.' },
        { status: 502 }
      );
    }

    const fixtures = (j.data?.tournaments || [])
      .flatMap(t => (t.events || []).map(e => ({
        eventId: e.eventId,
        league: t.name || t.categoryName || 'Football',
        homeTeam: e.homeTeamName,
        awayTeam: e.awayTeamName,
        startTime: e.estimateStartTime,
        matchStatus: e.matchStatus,
        markets: (e.markets || []).map(m => ({
          marketId: String(m.id),
          marketName: m.desc,
          specifier: m.specifier || '',
          outcomes: (m.outcomes || []).map(o => ({
            outcomeId: String(o.id),
            outcomeName: o.desc,
            odds: o.odds,
            isActive: !!o.isActive
          }))
        }))
      })))
      .filter(f =>
        f.eventId &&
        f.homeTeam &&
        f.awayTeam &&
        Number(f.startTime) > Date.now() &&
        String(f.matchStatus) === '0'
      );

    return Response.json(
      {
        success: true,
        fixtures,
        source: 'SportyBet NG',
        fetchedAt: Date.now()
      },
      { headers: { 'Cache-Control': 'public, max-age=20' } }
    );

  } catch (e) {
    return Response.json(
      { success: false, error: 'Unable to reach SportyBet: ' + e.message },
      { status: 502 }
    );
  }
                           }
