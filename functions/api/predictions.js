const API='https://v3.football.api-sports.io';
export async function onRequestGet({request,env}) {
 if(!env.API_FOOTBALL_KEY) return Response.json({success:false,error:'Add API_FOOTBALL_KEY in Cloudflare Pages settings.'},{status:503});
 const id=new URL(request.url).searchParams.get('fixture');
 if(!id||!/^\d+$/.test(id)) return Response.json({success:false,error:'A valid fixture ID is required.'},{status:400});
 try { const r=await fetch(API+'/predictions?fixture='+encodeURIComponent(id),{headers:{'x-apisports-key':env.API_FOOTBALL_KEY}}); const j=await r.json(); if(!r.ok||j.errors&&Object.keys(j.errors).length) return Response.json({success:false,error:JSON.stringify(j.errors||j.message||r.status)},{status:502}); return Response.json({success:true,predictions:j.response||[]},{headers:{'Cache-Control':'public, max-age=3600'}}); } catch(e){return Response.json({success:false,error:e.message},{status:502});}
}
