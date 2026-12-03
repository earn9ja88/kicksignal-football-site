const API='https://v3.football.api-sports.io';
export async function onRequestGet({request,env}) {
 if(!env.API_FOOTBALL_KEY) return Response.json({success:false,error:'Add API_FOOTBALL_KEY in Cloudflare Pages settings.'},{status:503});
 const u=new URL(request.url), league=u.searchParams.get('league')||'39', season=u.searchParams.get('season')||String(new Date().getFullYear());
 try { const r=await fetch(API+'/standings?'+new URLSearchParams({league,season}),{headers:{'x-apisports-key':env.API_FOOTBALL_KEY}}); const j=await r.json(); if(!r.ok||j.errors&&Object.keys(j.errors).length) return Response.json({success:false,error:JSON.stringify(j.errors||j.message||r.status)},{status:502}); return Response.json({success:true,standings:j.response||[]},{headers:{'Cache-Control':'public, max-age=300'}}); } catch(e){return Response.json({success:false,error:e.message},{status:502});}
}
