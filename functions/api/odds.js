const API='https://v3.football.api-sports.io';
export async function onRequestGet({request,env}) {
 if(!env.API_FOOTBALL_KEY) return Response.json({success:false,error:'Football data key is not configured.'},{status:503});
 const id=new URL(request.url).searchParams.get('fixture');
 if(!id||!/^\d+$/.test(id)) return Response.json({success:false,error:'A valid fixture ID is required.'},{status:400});
 try {
  const r=await fetch(API+'/odds?fixture='+encodeURIComponent(id),{headers:{'x-apisports-key':env.API_FOOTBALL_KEY}});
  const j=await r.json();
  if(!r.ok||(j.errors&&Object.keys(j.errors).length)) return Response.json({success:false,error:JSON.stringify(j.errors||j.message||r.status)},{status:502});
  const bookmakers=(j.response||[]).flatMap(item=>(item.bookmakers||[]).map(book=>({name:book.name,bets:(book.bets||[]).map(bet=>({name:bet.name,values:(bet.values||[]).map(v=>({value:v.value,odd:v.odd}))}))})));
  return Response.json({success:true,source:'API-Football',bookmakers,results:bookmakers.length},{headers:{'Cache-Control':'public, max-age=300'}});
 } catch(e) { return Response.json({success:false,error:'Odds request failed: '+e.message},{status:502}); }
}