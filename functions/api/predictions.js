const API='https://v3.football.api-sports.io';
export async function onRequestGet({request,env}) {
 if(!env.API_FOOTBALL_KEY) return Response.json({success:false,error:'Add API_FOOTBALL_KEY in Cloudflare Pages settings.'},{status:503});
 const url=new URL(request.url);
 const id=url.searchParams.get('fixture');
 if(!id||!/^[0-9]+$/.test(id)) return Response.json({success:false,error:'A valid fixture ID is required.'},{status:400});
 const cacheKey=new Request(url.origin+'/api/predictions?fixture='+encodeURIComponent(id));
 try {
  // Reuse successful provider forecasts at the edge to avoid spending the
  // subscription's per-minute quota every time visitors open the same match.
  const cache=globalThis.caches?.default;
  if(cache) {
   const saved=await cache.match(cacheKey);
   if(saved) return saved;
  }
  const r=await fetch(API+'/predictions?fixture='+encodeURIComponent(id),{headers:{'x-apisports-key':env.API_FOOTBALL_KEY}});
  const j=await r.json();
  if(!r.ok||(j.errors&&Object.keys(j.errors).length)) {
   const detail=j.errors||j.message||r.status;
   const rateLimited=JSON.stringify(detail).toLowerCase().includes('ratelimit')||JSON.stringify(detail).toLowerCase().includes('too many requests');
   return Response.json({success:false,error:rateLimited?'API-Football request limit reached for this subscription. Please wait before requesting more predictions.':JSON.stringify(detail),rateLimited},{status:rateLimited?429:502,headers:{'Cache-Control':'no-store'}});
  }
  const response=Response.json({success:true,source:'API-Football',predictions:j.response||[]},{headers:{'Cache-Control':'public, max-age=0, s-maxage=21600, stale-while-revalidate=3600'}});
  if(cache) await cache.put(cacheKey,response.clone());
  return response;
 } catch(e) {
  return Response.json({success:false,error:'Prediction request failed: '+e.message},{status:502});
 }
}
