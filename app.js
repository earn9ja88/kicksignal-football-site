const $=s=>document.querySelector(s);
let fixtures=[],mode='upcoming',picks=[],predictionCache={},oddsCache={},correctScoreCache={},predictionCooldownUntil=0,sportyBetCooldownUntil=0,correctScoreCooldownUntil=0;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateFmt=x=>new Date(x).toLocaleString('en-GB',{timeZone:'Africa/Lagos',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const todayLagos=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const liveStatuses=['1H','HT','2H','ET','BT','P','LIVE','INT'];
const isLive=f=>liveStatuses.includes(f.status);
const isFinished=f=>['FT','AET','PEN'].includes(f.status);
const kickoffPassed=f=>Number.isFinite(Date.parse(f.date))&&Date.parse(f.date)<=Date.now();
const isConfirmedUpcoming=f=>['NS','TBD'].includes(f.status)&&!kickoffPassed(f);
const needsStatusCheck=f=>['NS','TBD'].includes(f.status)&&kickoffPassed(f);
const combinedOdds=()=>picks.reduce((total,p)=>total*Number(p.odd),1);
const ticketBookmaker=()=>picks[0]?.bookmaker||'';
const allSameBookmaker=()=>picks.length>0&&picks.every(p=>p.bookmaker===ticketBookmaker());
function toast(s){$('#toast').textContent=s;$('#toast').style.display='block';setTimeout(()=>$('#toast').style.display='none',3500)}
async function getJSON(url){const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),20000);try{const r=await fetch(url,{signal:controller.signal});let j;try{j=await r.json()}catch(e){if(e.name==='AbortError')throw e;throw Error('The data provider returned an unreadable response.')}if(!r.ok||!j.success)throw Error(j.error||'Football data is unavailable');return j}catch(e){if(e.name==='AbortError')throw Error('The football data request timed out after 20 seconds. Check your connection and tap Refresh fixtures.');throw e}finally{clearTimeout(timer)}}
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
 if(mode==='upcoming')arr=arr.filter(f=>isConfirmedUpcoming(f)||needsStatusCheck(f));
 if(mode==='live')arr=arr.filter(f=>isLive(f));
 $('#list').innerHTML=arr.length?arr.map(f=>{
 const live=isLive(f),finished=isFinished(f),statusCheck=needsStatusCheck(f),upcoming=isConfirmedUpcoming(f),scoreAvailable=!live&&!finished&&!kickoffPassed(f);
 const state=live?(f.status+(f.elapsed!==null?' · '+f.elapsed+"'":'')):finished?'FULL TIME':statusCheck?'KICKOFF PASSED · STATUS UNCONFIRMED':upcoming?'UPCOMING':f.status;
 return '<article class="match-card"><div class="meta">'+esc(f.league)+' · '+esc(f.country)+' <span class="match-state">'+esc(state)+'</span></div><div class="match-row"><div class="club">'+(f.home.logo?'<img src="'+esc(f.home.logo)+'" alt="">':'')+'<b>'+esc(f.home.name)+'</b></div><div class="versus">'+(f.goals&&(f.goals.home!==null||f.goals.away!==null)?esc(f.goals.home)+' - '+esc(f.goals.away):'VS')+'</div><div class="club away">'+(f.away.logo?'<img src="'+esc(f.away.logo)+'" alt="">':'')+'<b>'+esc(f.away.name)+'</b></div></div><div class="match-foot"><span>'+dateFmt(f.date)+'</span><button class="insight" data-predict="'+f.id+'">Get real match prediction</button>'+(scoreAvailable?'<button class="insight score-insight" data-correct-score="'+f.id+'">AI correct scores</button>':'')+'</div><div class="odds-area">'+((finished||statusCheck||!upcoming)?'<small class="muted">'+(finished?'Match finished — pre-match odds are not loaded here.':statusCheck?'Scheduled kickoff has passed, but the provider still reports this fixture as not started. Odds are blocked until the match status is confirmed.':'Live or unconfirmed match — pre-match odds are not loaded here.')+'</small>':'<button class="insight" data-odds="'+f.id+'">Load real bookmaker odds</button><div class="odds-results" id="odds-'+f.id+'"></div>')+'</div><div class="prediction" id="pred-'+f.id+'"></div></article>'
 }).join(''):'<div class="empty">'+(mode==='upcoming'?'No upcoming fixtures published by the provider for this date. Try another date.':'No live matches are being reported by the provider right now.')+'</div>';
}
function renderTicket(){
 $('#pick-count').textContent=picks.length;
 $('#create-ticket').disabled=!picks.length||!allSameBookmaker()||picks.some(p=>!Number.isFinite(Number(p.odd))||Number(p.odd)<=1);
 $('#ticket-result').innerHTML='';
 const total=picks.length&&allSameBookmaker()?combinedOdds():null;
 $('#ticket-total').textContent=total===null?'—':total.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 $('#ticket-bookmaker').textContent=picks.length?(allSameBookmaker()?ticketBookmaker():'Mixed bookmakers — choose one bookmaker for a valid single-bookmaker accumulator'):'No bookmaker selected';
 $('#ticket-list').innerHTML=picks.length?picks.map((p,i)=>'<div class="choice"><div><b>'+esc(p.match)+'</b><small>'+esc(p.league)+' · '+esc(p.market)+' · '+esc(p.selection)+'</small><small class="pick-bookmaker">'+esc(p.bookmaker)+' · Decimal odds <b>'+esc(p.odd)+'</b></small></div><button data-remove="'+i+'">Remove</button></div>').join(''):'<div class="empty">No selections yet. Load real bookmaker odds on a fixture and tap a market to add it.</div>';
}
function predictionMarkup(p){
 const pred=p.predictions||{},pct=pred.percent||{},comparison=p.comparison||{},home=p.teams?.home||{},away=p.teams?.away||{};
 const pctLine=(label,v)=>v?'<div class="prob-row"><span>'+label+'</span><b>'+esc(v)+'</b></div>':'';
 const formLine=(team,label)=>{const f=team.last_5?.form;return f?'<p><b>'+label+' recent form:</b> '+esc(f)+'</p>':''};
 const stats=[];
 for(const k of ['form','att','def','poisson_distribution','h2h','goals','total']) if(comparison[k]?.home||comparison[k]?.away) stats.push('<p><b>'+esc(k.replaceAll('_',' '))+':</b> '+esc(comparison[k].home||'—')+' vs '+esc(comparison[k].away||'—')+'</p>');
 return '<div class="provider-label">API-FOOTBALL PROVIDER PREDICTION</div><h3>'+esc(pred.winner?.name||'No predicted winner supplied')+'</h3><p>'+esc(pred.advice||'The provider did not supply additional advice.')+'</p><div class="probabilities">'+pctLine('Home',pct.home)+pctLine('Draw',pct.draw)+pctLine('Away',pct.away)+'</div><p><b>Win or draw:</b> '+esc(pred.win_or_draw??'Not supplied')+' · <b>Goals estimate:</b> '+esc(pred.under_over??'Not supplied')+'</p>'+formLine(home,'Home')+formLine(away,'Away')+stats.join('')+'<small>Source: API-Football predictions endpoint. Values are provider estimates, not guaranteed results. No prediction is shown when the provider has none.</small>';
}
function oddsMarkup(bookmakers,fixtureId){
 return bookmakers.map(book=>'<section class="bookmaker-block"><h3>'+esc(book.name)+'</h3>'+book.bets.map(bet=>'<div class="odds-market"><p><b>'+esc(bet.name)+'</b></p><div class="market-grid">'+bet.values.map(v=>{
 const odd=Number(v.odd);
 if(!Number.isFinite(odd)||odd<=1)return '';
 return '<button class="market-pick" data-fixture="'+fixtureId+'" data-book="'+esc(book.name)+'" data-market="'+esc(bet.name)+'" data-selection="'+esc(v.value)+'" data-odd="'+esc(v.odd)+'"><small>'+esc(v.value)+'</small><b>'+esc(v.odd)+'</b><span>Add pick</span></button>';
 }).join('')+'</div></div>').join('')+'</section>').join('');
}
$('#list').addEventListener('click',async e=>{
 const oddButton=e.target.closest('[data-odds]');
 if(oddButton){
  const id=oddButton.dataset.odds,el=$('#odds-'+id),fixture=fixtures.find(f=>String(f.id)===String(id));if(!fixture||!isConfirmedUpcoming(fixture)){el.textContent='Pre-match odds blocked: kickoff has passed or match status is not confirmed.';return;}el.textContent='Loading genuine bookmaker odds from API-Football…';
  try{
   let j=oddsCache[id];if(!j){j=await getJSON('/api/odds?fixture='+encodeURIComponent(id));oddsCache[id]=j}
   if(!j.bookmakers?.length){el.textContent='No bookmaker odds are currently supplied for this fixture. No odds have been invented.';return}
   el.innerHTML='<p class="odds-source">Source: '+esc(j.source)+' · Prices shown as returned by the provider.</p>'+oddsMarkup(j.bookmakers,id);
   el.dataset.loaded='1';
  }catch(err){el.textContent='Odds unavailable: '+err.message}
  return;
 }
 const pick=e.target.closest('[data-fixture]');
 if(pick){
  const f=fixtures.find(x=>String(x.id)===pick.dataset.fixture);
  if(!f){toast('Fixture details are no longer available. Refresh fixtures.');return}if(!isConfirmedUpcoming(f)){toast('This match is no longer confirmed as upcoming. Refresh fixtures and check its live or finished status.');return}
  if(picks.some(p=>String(p.fixtureId)===String(pick.dataset.fixture))){toast('Only one selection per match is allowed in this accumulator.');return}
  if(picks.length&&ticketBookmaker()!==pick.dataset.book){toast('For one valid bookmaker accumulator, use the same bookmaker for every selection. Current bookmaker: '+ticketBookmaker()+'.');return}
  const odd=Number(pick.dataset.odd);
  if(!Number.isFinite(odd)||odd<=1){toast('This provider value is not a valid decimal odd.');return}
  picks.push({key:[pick.dataset.fixture,pick.dataset.book,pick.dataset.market,pick.dataset.selection].join('|'),fixtureId:pick.dataset.fixture,market:pick.dataset.market,selection:pick.dataset.selection,odd:String(pick.dataset.odd),bookmaker:pick.dataset.book,match:f.homeTeam+' vs '+f.awayTeam,homeTeam:f.homeTeam,awayTeam:f.awayTeam,matchDate:f.date,league:f.league});
  renderTicket();toast('Real bookmaker selection added.');return;
 }
 const scoreButton=e.target.closest('[data-correct-score]');
 if(scoreButton){
  const id=scoreButton.dataset.correctScore,el=$('#pred-'+id);
  if(el.dataset.scoreLoaded)return;
  if(Date.now()<correctScoreCooldownUntil){el.innerHTML='<p>For data-provider limits, wait '+Math.ceil((correctScoreCooldownUntil-Date.now())/1000)+' seconds before requesting another match.</p>';return}
  correctScoreCooldownUntil=Date.now()+12000;
  el.innerHTML='<div class="provider-label">KICKSIGNAL CORRECT-SCORE MODEL</div><p>Analysing real home and away scoring statistics…</p>';
  try{
   let j=correctScoreCache[id];if(!j){j=await getJSON('/api/correct-score?fixture='+encodeURIComponent(id));correctScoreCache[id]=j}
   const rows=(j.predictions||[]).map(x=>'<div class="score-pick"><span>#'+esc(x.rank)+'</span><b>'+esc(x.score)+'</b><strong>'+esc(x.probability)+'%</strong></div>').join('');
   el.innerHTML='<div class="provider-label">TOP 5 CORRECT-SCORE ESTIMATES</div><h3>'+esc(j.fixture.homeTeam)+' vs '+esc(j.fixture.awayTeam)+'</h3><div class="score-list">'+rows+'</div><div class="expected-goals"><span>Expected goals</span><b>'+esc(j.expectedGoals.home)+' – '+esc(j.expectedGoals.away)+'</b></div><small>Model: '+esc(j.model)+'. Source: '+esc(j.source)+'. Percentages are estimated probabilities for each exact score, not guarantees. The five probabilities do not add up to 100% because other scorelines remain possible.</small>';
   el.dataset.scoreLoaded='1';
  }catch(err){const message=err.message||'Correct-score analysis failed.';const limited=/rate.?limit|too many requests|request limit/i.test(message);if(limited){correctScoreCache[id]=null;correctScoreCooldownUntil=Date.now()+60000;el.innerHTML='<div class="provider-label">CORRECT-SCORE MODEL</div><p>API-Football has temporarily blocked this statistics request because its request limit has been reached. KickSignal will wait 60 seconds before allowing another attempt. If the limit continues after that, the API-Football subscription quota may need to reset or be upgraded.</p>';}else{el.innerHTML='<div class="provider-label">CORRECT-SCORE MODEL</div><p>'+esc(message)+'</p>';}}
  return;
 }
 const b=e.target.closest('[data-predict]');if(!b)return;
 const id=b.dataset.predict,el=$('#pred-'+id);if(el.dataset.loaded)return;
 
 if(Date.now()<predictionCooldownUntil){el.textContent='API-Football has temporarily limited prediction requests. Wait about '+Math.ceil((predictionCooldownUntil-Date.now())/1000)+' seconds before trying again.';return}
 el.textContent='Requesting the provider prediction and team comparison…';
 try{
  let j=predictionCache[id];if(!j){j=await getJSON('/api/predictions?fixture='+encodeURIComponent(id));predictionCache[id]=j}
  if(!j.predictions?.length){el.textContent='API-Football has not published a prediction for this fixture. No estimate has been invented.';el.dataset.loaded='1';return}
  el.innerHTML=predictionMarkup(j.predictions[0]);el.dataset.loaded='1';
 }catch(err){
  const message=err.message||'Provider request failed';
  if(message.toLowerCase().includes('ratelimit')||message.toLowerCase().includes('too many requests')||message.toLowerCase().includes('request limit')){
   predictionCooldownUntil=Date.now()+60000;
   predictionCache[id]={error:'API-Football has reached this subscription’s per-minute request limit. Wait about one minute, then try again. Successful forecasts are cached to reduce repeat requests.'};
   el.textContent=predictionCache[id].error;
  }else el.textContent='Prediction unavailable: '+message;
 }
});
$('#ticket-list').addEventListener('click',e=>{const b=e.target.closest('[data-remove]');if(!b)return;picks.splice(Number(b.dataset.remove),1);renderTicket()});
$('#create-ticket').onclick=async()=>{
 if(!picks.length)return;
 const button=$('#create-ticket');button.disabled=true;button.textContent='VALIDATING WITH SPORTYBET…';
 $('#ticket-result').innerHTML='<div class="ticket-code"><strong>Checking all selections directly against SportyBet…</strong><p>No code is created unless every match and market is validated.</p></div>';
 try{
  const response=await fetch('/api/sportybet-book',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({selections:picks.map(p=>({homeTeam:p.homeTeam,awayTeam:p.awayTeam,market:p.market,selection:p.selection,matchDate:p.matchDate}))})});
  let result;try{result=await response.json()}catch(e){throw Error('The booking service returned an unreadable response.')}
  if(!response.ok||!result.success){
   const details=(result.problems||[]).map(x=>'• '+x.error).join('<br>');
   $('#ticket-result').innerHTML='<div class="ticket-code"><small>SPORTYBET VALIDATION</small><strong>Booking code not created</strong><p>'+esc(result.error||'SportyBet could not validate these selections.')+'</p>'+(details?'<p>'+details+'</p>':'')+'<p>Refresh the odds and remove or replace unavailable selections. No fake code has been generated.</p></div>';return;
  }
  const url=result.shareURL||('https://www.sportybet.com/?shareCode='+encodeURIComponent(result.bookingCode)+'&c=ng');
  $('#ticket-result').innerHTML='<div class="ticket-code"><small>GENUINE SPORTYBET BOOKING CODE</small><strong style="font-size:30px;letter-spacing:3px">'+esc(result.bookingCode)+'</strong><p><b>Validated selections:</b> '+esc(result.confirmedSelections)+'</p><p>SportyBet returned this code. It reserves the betslip only; it does not place a wager.</p><button id="copy-sporty-code">Copy booking code</button> <button id="open-sportybet-code">Open betslip in SportyBet</button></div>';
  $('#copy-sporty-code').onclick=async()=>{try{await navigator.clipboard.writeText(result.bookingCode);toast('SportyBet booking code copied.')}catch(e){toast('Select and copy the code shown above.')}};
  $('#open-sportybet-code').onclick=()=>window.open(url,'_blank','noopener');toast('SportyBet returned a genuine booking code.');
 }catch(err){if(/rate.?limit|temporarily rate-limited/i.test(err.message))sportyBetCooldownUntil=Date.now()+10*60*1000;$('#ticket-result').innerHTML='<div class="ticket-code"><strong>Could not create the booking code</strong><p>'+esc(err.message)+'</p><p>Do not keep refreshing or retrying during the cooldown. The booking request is not automatically repeated.</p></div>'}
 finally{button.disabled=!picks.length;button.textContent='Create SportyBet booking code'}
};
$('#clear-ticket').onclick=()=>{picks=[];renderTicket()};
document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('active',x===b));load()}));
$('#refresh').onclick=load;$('#search').oninput=render;$('#date').onchange=()=>{mode='upcoming';document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('active',x.dataset.mode==='upcoming'));load()};
$('#date').value=todayLagos();load();renderTicket();
