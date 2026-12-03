const BASE = 'https://www.sportybet.com';

export async function onRequestPost({ request }) {
  try {
    const body = await request.json();

    if (!Array.isArray(body.selections) ||
        !body.selections.length ||
        body.selections.length > 20) {
      return Response.json(
        { success: false, error: 'Select 1 to 20 outcomes.' },
        { status: 400 }
      );
    }

    for (const s of body.selections) {
      if (!s.eventId || !s.marketId || !s.outcomeId) {
        return Response.json(
          { success: false, error: 'Selection is missing SportyBet IDs.' },
          { status: 400 }
        );
      }
    }

    const url = new URL(BASE + '/api/ng/factsCenter/pcUpcomingEvents');
    url.search = new URLSearchParams({
      sportId: 'sr:sport:1',
      marketId: '1,18,10,29,11,26,36,14,60100',
      pageSize: '100',
      pageNum: '1',
      todayGames: 'false',
      timeline: '720',
      _t: String(Date.now())
    });

    const check = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'Current-Country': 'NG'
      }
    });

    if (!check.ok) {
      return Response.json(
        { success: false, error: 'Could not refresh live SportyBet data; no code created.' },
        { status: 502 }
      );
    }

    const data = await check.json();

    if (data.bizCode !== 10000) {
      return Response.json(
        { success: false, error: 'Live validation failed; no code created.' },
        { status: 502 }
      );
    }

    const events = (data.data?.tournaments || [])
      .flatMap(t => t.events || []);

    for (const s of body.selections) {
      const event = events.find(e =>
        e.eventId === s.eventId &&
        Number(e.estimateStartTime) > Date.now() &&
        String(e.matchStatus) === '0'
      );

      if (!event) {
        return Response.json(
          { success: false, error: 'A selected match is no longer upcoming. Refresh; no code created.' },
          { status: 409 }
        );
      }

      const market = (event.markets || []).find(m =>
        String(m.id) === String(s.marketId) &&
        (!s.specifier || String(m.specifier || '') === String(s.specifier))
      );

      const outcome = market && (market.outcomes || []).find(o =>
        String(o.id) === String(s.outcomeId) &&
        o.isActive &&
        Number(o.odds) > 1
      );

      if (!outcome) {
        return Response.json(
          { success: false, error: 'A selected outcome is no longer available. Refresh; no code created.' },
          { status: 409 }
        );
      }

      if (s.odds && Math.abs(Number(outcome.odds) - Number(s.odds)) > 0.001) {
        return Response.json(
          { success: false, error: 'Odds changed. Refresh and select again; no code created.' },
          { status: 409 }
        );
      }
    }

    const response = await fetch(BASE + '/api/ng/orders/share', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Current-Country': 'NG'
      },
      body: JSON.stringify({
        selections: body.selections.map(s => ({
          eventId: s.eventId,
          marketId: s.marketId,
          specifier: s.specifier || '',
          outcomeId: s.outcomeId
        }))
      })
    });

    if (!response.ok) {
      return Response.json(
        { success: false, error: 'SportyBet share endpoint HTTP ' + response.status },
        { status: 502 }
      );
    }

    const result = await response.json();
    const dataResult = result.data || {};

    if (result.bizCode !== 10000 || !dataResult.shareCode) {
      return Response.json(
        { success: false, error: 'SportyBet did not return a real booking code.' },
        { status: 502 }
      );
    }

    const combined = (dataResult.outcomes || [])
      .reduce((total, item) => total * Number(item.odds || 1), 1);

    return Response.json({
      success: true,
      bookingCode: dataResult.shareCode,
      shareURL: dataResult.shareURL || 'https://www.sportybet.com/ng/',
      expiresAt: dataResult.deadline,
      combinedOdds: combined > 1 ? combined.toFixed(2) : null
    }, {
      headers: { 'Cache-Control': 'no-store' }
    });

  } catch (error) {
    return Response.json(
      { success: false, error: 'Booking request failed: ' + error.message },
      { status: 502 }
    );
  }
         }
