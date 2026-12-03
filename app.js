const $=s=>document.querySelector(s);
let fixtures=[],mode='upcoming',picks=[],predictionCache={},oddsCache={},predictionCooldownUntil=0;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateFmt=x=>new Date(x).toLocaleString('en-GB',{timeZone:'Africa/Lagos',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const todayLagos=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function toast(s){$('#toast').textContent=s;$('#toast').style.display='block';setTimeout(()=>$('#toast').style.display='none',3500)}
async function getJSON(url){const r=await fetch(url);const j=await r.json();if(!r.ok||!j.success)throw Error(j.error||'Football data is unavailable');return j}
async function load(){
 $('#status').textContent='CHECKING';$('#list').innerHTML='<div class="empty">Loading real fixtures from API-Football…</div>';
 try{
  const date=$('#date').value||todayLagos();
  const url=mode==='live'?'/api/fixtures?live=true':'/api/fixtures?date='+encodeURIComponent(date);
  const j=await getJSON(url);fixtures=j.fixtures||[];
  $('#status').textContent='CONNECTED';$('#status').style.color='#55d6a2';
  $('#count').textContent=fixtures.length;$('#count-label').textContent=mode==='live'?'LIVE MATCHES':'FIXTURES ON SELECTED DATE';
  $('#updated').textContent='Source: '+j.source+' · Updated '+new Date(j.updatedAt).toLocaleTimeString('en-GB')+' · Lagos time';
  render();
 }catch(e){$('#status').textContent='NOT CONNECTED';$('#status').style.color='#ff8f8f';$('#count').textContent='—';$('#list').innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}
function render(){
 const q=$('#search').value.toLowerCase();
 let arr=fixtures.filter(f=>(f.homeTeam+' '+f.awayTeam+' '+f.league+' '+f.country).toLowerCase().includes(q));
 if(mode==='upcoming')arr=arr.filter(f=>['NS','TBD'].includes(f.status));
 if(mode==='live')arr=arr.filter(f=>['1H','HT','2H','ET','BT','P','LIVE','INT'].includes(f.status));
 $('#list').innerHTML=arr.length?arr.map(f=>{
 const live=['1H','HT','2H','ET','BT','P','LIVE','INT'].includes(f.status);
 const finished=['FT','AET','PEN'].includes(f.status);
 const state=live?(f.status+(f.elapsed!==null?' · '+f.elapsed+"'":'')):finished?'FULL TIME':f.status==='NS'?'UPCOMING':f.status;
 
 return '<article class="match-card"><div class="meta">'+esc(f.league)+' · '+esc(f.country)+' <span class="match-state">'+esc(state)+'</span></div><div class="match-row"><div class="club">'+(f.home.logo?'<img src="'+esc(f.home.logo)+'" alt="">':'')+'<b>'+esc(f.home.name)+'</b></div><div class="versus">'+(f.goals&&(f.goals.home!==null||f.goals.away!==null)?esc(f.goals.home)+' - '+esc(f.goals.away):'VS')+'</div><div class="club away">'+(f.away.logo?'<img src="'+esc(f.away.logo)+'" alt="">':'')+'<b>'+esc(f.away.name)+'</b></div></div><div class="match-foot"><span>'+dateFmt(f.date)+'</span><button class="insight" data-predict="'+f.id+'">Get real match prediction</button></div><div class="odds-area">'+(finished?'':'<button class="insight" data-odds="'+f.id+'">Load real bookmaker odds</button><div class="odds-results" id="odds-'+f.id+'"></div>')+'</div><div class="prediction" id="pred-'+f.id+'"></div></article>'
 }).join(''):'<div class="empty">'+(mode==='upcoming'?'No upcoming fixtures published by the provider for this date. Try another date.':'No live matches are being reported by the provider right now.')+'</div>';
}
function addPick(fixtureId,market,selection){
 const f=fixtures.find(x=>String(x.id)===String(fixtureId));if(!f)return;
 const key=[fixtureId,market,selection].join('|');
 if(picks.some(p=>p.key===key)){toast('That selection is already on your ticket.');return}
 picks.push({key,fixtureId,market,selection,match:f.homeTeam+' vs '+f.awayTeam,league:f.league});renderTicket();toast('Selection added to your ticket.');
}
function renderTicket(){
 $('#pick-count').textContent=picks.length;$('#create-ticket').disabled=!picks.length;$('#ticket-result').innerHTML='';
 $('#ticket-list').innerHTML=picks.length?picks.map((p,i)=>'<div class="choice"><div><b>'+esc(p.match)+'</b><small>'+esc(p.league)+' · '+esc(p.market)+' · '+esc(p.selection)+'</small></div><button data-remove="'+i+'">Remove</button></div>').join(''):'<div class="empty">No selections yet. Add picks from the fixtures above.</div>';
}
function predictionMarkup(p){
 const pred=p.predictions||{},pct=pred.percent||{},teams=p.teams||{},comparison=p.comparison||{},home=p.teams?.home||{},away=p.teams?.away||{};
 const pctLine=(label,v)=>v?'<div class="prob-row"><span>'+label+'</span><b>'+esc(v)+'</b></div>':'';
 const formLine=(team,label)=>{const f=team.last_5?.form;return f?'<p><b>'+label+' recent form:</b> '+esc(f)+'</p>':''};
 const stats=[];
 for(const k of ['form','att','def','poisson_distribution','h2h','goals','total',' ವೇ']) if(comparison[k]?.home||comparison[k]?.away) stats.push('<p><b>'+esc(k.replaceAll('_',' '))+':</b> '+esc(comparison[k].home||'—')+' vs '+esc(comparison[k].away||'—')+'</p>');
 return '<div class="provider-label">API-FOOTBALL PROVIDER PREDICTION</div><h3>'+esc(pred.winner?.name||'No predicted winner supplied')+'</h3><p>'+esc(pred.advice||'The provider did not supply additional advice.')+'</p><div class="probabilities">'+pctLine('Home',pct.home)+pctLine('Draw',pct.draw)+pctLine('Away',pct.away)+'</div><p><b>Win or draw:</b> '+esc(pred.win_or_draw??'Not supplied')+' · <b>Goals estimate:</b> '+esc(pred.under_over??'Not supplied')+'</p>'+formLine(home,'Home')+formLine(away,'Away')+stats.join('')+'<small>Source: API-Football predictions endpoint. Values are provider estimates, not guaranteed results. No prediction is shown when the provider has none.</small>';
}
$('#list').addEventListener('click',async e=>{
 const oddButton=e.target.closest('[data-odds]');
 if(oddButton){const id=oddButton.dataset.odds,el=$('#odds-'+id);el.textContent='Loading bookmaker odds from API-Football…';try{let j=oddsCache[id];if(!j){j=await getJSON('/api/odds?fixture='+encodeURIComponent(id));oddsCache[id]=j}if(!j.bookmakers?.length){el.textContent='No bookmaker odds are currently supplied for this fixture by API-Football. No odds have been invented.';return}el.innerHTML=j.bookmakers.map(book=>'<h3>'+esc(book.name)+'</h3>'+book.bets.map(bet=>'<p><b>'+esc(bet.name)+'</b></p><div class="market-grid">'+bet.values.map(v=>'<button class="market-pick" data-book="'+esc(book.name)+'" data-fixture="'+id+'" data-market="'+esc(bet.name)+'" data-selection="'+esc(v.value)+'" data-odd="'+esc(v.odd)+'"><small>'+esc(v.value)+'</small><b>'+esc(v.odd)+'</b></button>').join('')+'</div>').join('')).join('');el.dataset.loaded='1'}catch(err){el.textContent='Odds unavailable: '+err.message}return}
 const pick=e.target.closest('[data-fixture]');
 if(pick){const f=fixtures.find(x=>String(x.id)===pick.dataset.fixture);const key=[pick.dataset.fixture,pick.dataset.market,pick.dataset.selection].join('|');if(picks.some(p=>p.key===key)){toast('Already added.');return}picks.push({key,fixtureId:pick.dataset.fixture,market:pick.dataset.market,selection:pick.dataset.selection,odd:pick.dataset.odd,bookmaker:pick.dataset.book,match:f.homeTeam+' vs '+f.awayTeam,league:f.league});renderTicket();toast('Real odds selection added.');return}
 const b=e.target.closest('[data-predict]');if(!b)return;
 const id=b.dataset.predict,el=$('#pred-'+id);if(el.dataset.loaded)return;
 if(predictionCache[id]?.error){el.textContent=predictionCache[id].error;return}
 if(Date.now()<predictionCooldownUntil){el.textContent='API-Football has temporarily limited prediction requests for this subscription. Please wait about '+Math.ceil((predictionCooldownUntil-Date.now())/1000)+' seconds before trying again.';return}
 el.textContent='Requesting the provider prediction and team comparison…';
 try{
  let j=predictionCache[id];if(!j){j=await getJSON('/api/predictions?fixture='+encodeURIComponent(id));predictionCache[id]=j}
  if(!j.predictions?.length){el.textContent='API-Football has not published a prediction for this fixture. No estimate has been invented.';el.dataset.loaded='1';return}
  el.innerHTML=predictionMarkup(j.predictions[0]);el.dataset.loaded='1';
 }catch(err){
  const message=err.message||'Provider request failed';
  if(message.toLowerCase().includes('ratelimit')||message.toLowerCase().includes('too many requests')||message.toLowerCase().includes('request limit')){
   predictionCooldownUntil=Date.now()+60000;
   predictionCache[id]={error:'API-Football has reached this subscription’s per-minute request limit. Wait about one minute, then try again. Successful forecasts are now cached to reduce repeat requests.'};
   el.textContent=predictionCache[id].error;
  } else el.textContent='Prediction unavailable: '+message;
 }
});
$('#ticket-list').addEventListener('click',e=>{const b=e.target.closest('[data-remove]');if(!b)return;picks.splice(Number(b.dataset.remove),1);renderTicket()});
$('#create-ticket').onclick=()=>{
 if(!picks.length)return;
 const ref='KS-'+Date.now().toString(36).toUpperCase();
 const lines=picks.map((p,i)=>(i+1)+'. '+p.match+' | '+p.market+': '+p.selection).join('\n');
 $('#ticket-result').innerHTML='<div class="ticket-code"><small>KICKSIGNAL TICKET REFERENCE</small><strong>'+ref+'</strong><p>This is a KickSignal reference, not a SportyBet booking code.</p><button id="copy-ticket">Copy selections</button></div>';
 $('#copy-ticket').onclick=async()=>{try{await navigator.clipboard.writeText('KickSignal '+ref+'\n'+lines);toast('Selections copied.')}catch(e){toast('Copy is unavailable in this browser.')}};
};
$('#clear-ticket').onclick=()=>{picks=[];renderTicket()};
document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('active',x===b));load()}));
$('#refresh').onclick=load;$('#search').oninput=render;$('#date').onchange=()=>{mode='upcoming';document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('active',x.dataset.mode==='upcoming'));load()};
$('#date').value=todayLagos();load();renderTicket();
