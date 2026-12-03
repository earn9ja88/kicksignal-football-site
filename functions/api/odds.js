const API='https://v3.football.api-sports.io';
export async function onRequestGet({request,env}) {
 if(!env.API_FOOTBALL_KEY) return Response.json({success:false,error:'Football data key is not configured.'},{status:503});
 const url=new URL(request.url);
 const id=url.searchParams.get('fixture');
 if(!id||!/^[0-9]+$/.test(id)) return Response.json({success:false,error:'A valid fixture ID is required.'},{status:400});
 const cacheKey=new Request(url.origin+'/api/odds?fixture='+encodeURIComponent(id));
 const cache=globalThis.caches?.default;
 try {
  // Cache real odds briefly at the edge so repeat visitors do not consume
  // another provider request for the same fixture.
  if(cache) {
   const saved=await cache.match(cacheKey);
   if(saved) return saved;
  }
  const r=await fetch(API+'/odds?fixture='+encodeURIComponent(id),{headers:{'x-apisports-key':env.API_FOOTBALL_KEY}});
  const j=await r.json();
  if(!r.ok||(j.errors&&Object.keys(j.errors).length)) {
   const detail=j.errors||j.message||r.status;
   const rateLimited=JSON.stringify(detail).toLowerCase().includes('ratelimit')||JSON.stringify(detail).toLowerCase().includes('too many requests');
   return Response.json({success:false,error:rateLimited?'API-Football odds request limit reached. Wait before trying again.':JSON.stringify(detail),rateLimited},{status:rateLimited?429:502,headers:{'Cache-Control':'no-store'}});
  }
  const bookmakers=(j.response||[]).flatMap(item=>(item.bookmakers||[]).map(book=>({
   name:book.name,
   updatedAt:book.update||item.update||null,
   bets:(book.bets||[]).map(bet=>({
    name:bet.name,
    values:(bet.values||[]).map(v=>({value:v.value,odd:v.odd})).filter(v=>v.value!==null&&v.odd!==null)
   })).filter(bet=>bet.values.length)
  })).filter(book=>book.bets.length));
  const response=Response.json({success:true,source:'API-Football',fixture:id,bookmakers,results:bookmakers.length,providerResults:j.results||0},{headers:{'Cache-Control':'public, max-age=300'}});
  if(cache) await cache.put(cacheKey,response.clone());
  return response;
 } catch(e) {
  return Response.json({success:false,error:'Odds request failed: '+e.message},{status:502});
 }
}
