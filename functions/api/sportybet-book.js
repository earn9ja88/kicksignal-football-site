const BASE='https://www.sportybet.com';
const HEADERS={Accept:'application/json, text/plain, */*','Content-Type':'application/json','Current-Country':'NG',Origin:BASE,Referer:BASE+'/ng/', 'User-Agent':'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36'};
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
function sameTeam(a,b){const x=norm(a),y=norm(b);return x===y||x.includes(y)||y.includes(x)}
function marketCandidates(name){
 const n=norm(name);
 if(/match winner|1x2|full time result|winner/.test(n))return ['1x2','match result','full time result'];
 if(/over.*under|total goals|goals over/.test(n))return ['over under','total goals','goals over under'];
 if(/both teams.*score|gg|btts/.test(n))return ['both teams to score','gg ng','both teams score'];
 if(/double chance/.test(n))return ['double chance'];
 return [n];
}
function outcomeMatches(wanted,desc){
 const a=norm(wanted),b=norm(desc);
 if(a===b)return true;
 const aliases={'home':['1','home','1x'],'draw':['x','draw'],'away':['2','away'],'over':['over'],'under':['under'],'yes':['yes'],'no':['no'],'1x':['1x','home or draw'],'12':['12','home or away'],'x2':['x2','draw or away']};
 return (aliases[a]||[]).includes(b);
}
async function getEvents(context){
 const cache=typeof caches!=='undefined'?caches.default:null;
 const cacheUrl=new URL('/__sportybet_events_ng.json',context.request.url);
 const cacheKey=new Request(cacheUrl.toString(),{method:'GET'});
 if(cache){const hit=await cache.match(cacheKey);if(hit){const cached=await hit.json();if(cached.error)throw new Error(cached.error);return cached.events||[]}}
 const url=BASE+'/api/ng/factsCenter/pcUpcomingEvents?sportId=sr%3Asport%3A1&marketId=1,18,10,29,11,26,36,14,60100&pageSize=100&pageNum=1&todayGames=false&timeline=720&_t='+Date.now();
 const r=await fetch(url,{headers:HEADERS,signal:AbortSignal.timeout(15000)});
 let j;try{j=await r.json()}catch(e){throw new Error('SportyBet returned an unreadable fixtures response.')}
 if(r.status===429||/rate.?limit|too many requests/i.test(JSON.stringify(j))){
  const message='SportyBet has temporarily rate-limited KickSignal. Please stop retrying and wait at least 15 minutes before trying again.';
  if(cache)await cache.put(cacheKey,new Response(JSON.stringify({error:message}),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=900'}}));
  throw new Error(message);
 }
 if(!r.ok||String(j.bizCode)!=='10000'||!j.data)throw new Error(j.message||'SportyBet fixture service did not return a successful response.');
 const events=(j.data.tournaments||[]).flatMap(t=>(t.events||[]).map(e=>({...e,tournamentName:t.name})));
 if(cache)await cache.put(cacheKey,new Response(JSON.stringify({events}),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=600'}}));
 return events;
}
export async function onRequestPost(context){\n const {request}=context;
 let body;try{body=await request.json()}catch{return Response.json({success:false,error:'Invalid request body.'},{status:400})}
 const picks=body.selections;
 if(!Array.isArray(picks)||picks.length<1||picks.length>20)return Response.json({success:false,error:'Choose between 1 and 20 selections.'},{status:400});
 try{
  const events=await getEvents(context),resolved=[],problems=[],seen=new Set();
  for(let i=0;i<picks.length;i++){
   const p=picks[i]||{},home=String(p.homeTeam||''),away=String(p.awayTeam||''),wantedMarket=String(p.market||''),wantedOutcome=String(p.selection||'');
   if(!home||!away||!wantedMarket||!wantedOutcome){problems.push({selection:i+1,error:'Missing team, market or outcome details.'});continue}
   const targetTime=Date.parse(p.matchDate||'');
   const event=events.filter(e=>sameTeam(e.homeTeamName,home)&&sameTeam(e.awayTeamName,away)).sort((a,b)=>Math.abs(Number(a.estimateStartTime)-targetTime)-Math.abs(Number(b.estimateStartTime)-targetTime))[0];
   if(event&&Number.isFinite(targetTime)&&Math.abs(Number(event.estimateStartTime)-targetTime)>6*60*60*1000){problems.push({selection:i+1,error:'SportyBet fixture time does not match the selected fixture: '+home+' vs '+away});continue}
   if(!event){problems.push({selection:i+1,error:'Fixture not found in SportyBet upcoming events: '+home+' vs '+away});continue}
   if(Number(event.estimateStartTime)<=Date.now()||String(event.matchStatus||'').toLowerCase()!=='not_started'){problems.push({selection:i+1,error:'Fixture has started or is no longer available: '+home+' vs '+away});continue}
   const aliases=marketCandidates(wantedMarket);
   const market=(event.markets||[]).find(m=>aliases.some(a=>norm(m.desc)===a||norm(m.desc).includes(a)||a.includes(norm(m.desc))));
   if(!market){problems.push({selection:i+1,error:'SportyBet does not currently offer a matching market ('+wantedMarket+') for '+home+' vs '+away});continue}
   const outcome=(market.outcomes||[]).find(o=>o.isActive!==false&&outcomeMatches(wantedOutcome,o.desc));
   if(!outcome){problems.push({selection:i+1,error:'Selection is not available on SportyBet: '+wantedOutcome+' ('+market.desc+')'});continue}
   const key=[event.eventId,market.id,market.specifier||'',outcome.id].join('|');
   if(seen.has(key)){problems.push({selection:i+1,error:'Duplicate selection.'});continue}
   seen.add(key);resolved.push({eventId:event.eventId,marketId:String(market.id),specifier:market.specifier||'',outcomeId:String(outcome.id)});
  }
  if(problems.length||resolved.length!==picks.length)return Response.json({success:false,code:'VALIDATION_FAILED',error:'SportyBet could not validate every selection. No booking code was created.',problems},{status:422});
  const r=await fetch(BASE+'/api/ng/orders/share',{method:'POST',headers:HEADERS,body:JSON.stringify({selections:resolved}),signal:AbortSignal.timeout(15000)});
  if(r.status===429){const message='SportyBet has temporarily rate-limited booking-code requests. Please wait at least 15 minutes before trying again.';const cache=typeof caches!=='undefined'?caches.default:null;if(cache){const key=new Request(new URL('/__sportybet_events_ng.json',context.request.url).toString(),{method:'GET'});await cache.put(key,new Response(JSON.stringify({error:message}),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=900'}}));}throw new Error(message)}
  let j;try{j=await r.json()}catch{throw new Error('SportyBet returned an unreadable booking response.')}
  const data=j.data||{},code=data.shareCode;
  if(!r.ok||String(j.bizCode)!=='10000'||!code)return Response.json({success:false,code:'NO_BOOKING_CODE',error:j.message||j.innerMsg||'SportyBet did not return a booking code. No code has been generated.'},{status:r.status>=400?r.status:502});
  return Response.json({success:true,source:'SportyBet Nigeria',bookingCode:String(code),shareURL:data.shareURL||('https://www.sportybet.com/?shareCode='+encodeURIComponent(code)+'&c=ng'),deadline:data.deadline||null,confirmedSelections:(data.outcomes||[]).length||resolved.length,unavailableOutcomes:data.unavailableOutcomes||[]},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return Response.json({success:false,error:'SportyBet connection failed: '+e.message},{status:502})}
}
