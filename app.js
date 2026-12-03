const $=s=>document.querySelector(s);
let fixtures=[],mode='upcoming',picks=[];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateFmt=x=>new Date(x).toLocaleString('en-GB',{timeZone:'Africa/Lagos',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
function toast(s){$('#toast').textContent=s;$('#toast').style.display='block';setTimeout(()=>$('#toast').style.display='none',3500)}
async function getJSON(url){const r=await fetch(url);const j=await r.json();if(!r.ok||!j.success)throw Error(j.error||'Football data is unavailable');return j}
async function load(){
 $('#status').textContent='CHECKING';$('#list').innerHTML='<div class="empty">Loading fixtures…</div>';
 try{const j=await getJSON('/api/fixtures'+(mode==='live'?'?live=true':''));fixtures=j.fixtures||[];$('#status').textContent='CONNECTED';$('#status').style.color='#55d6a2';$('#count').textContent=fixtures.length;$('#count-label').textContent=mode==='live'?'LIVE MATCHES':'FIXTURES AVAILABLE';$('#updated').textContent='Source: '+j.source+' · Updated '+new Date(j.updatedAt).toLocaleTimeString('en-GB');render()}
 catch(e){$('#status').textContent='NOT CONNECTED';$('#status').style.color='#ff8f8f';$('#count').textContent='—';$('#list').innerHTML='<div class="empty">'+esc(e.message)+'<br><br>Football fixtures need the API_FOOTBALL_KEY secret configured in the Cloudflare Production environment.</div>'}
}
function render(){
 const q=$('#search').value.toLowerCase(),d=$('#date').value;
 let arr=fixtures.filter(f=>(f.homeTeam+' '+f.awayTeam+' '+f.league+' '+f.country).toLowerCase().includes(q));
 if(d)arr=arr.filter(f=>new Date(f.timestamp).toLocaleDateString('en-CA',{timeZone:'Africa/Lagos'})===d);
 $('#list').innerHTML=arr.length?arr.map(f=>{
 const live=['1H','HT','2H','ET','BT','P','LIVE'].includes(f.status);
 const markets=[['1X2','Home win'],['1X2','Draw'],['1X2','Away win'],['Double chance','Home or draw'],['Double chance','Away or draw'],['Goals','Over 1.5'],['Goals','Over 2.5'],['Goals','Under 2.5'],['BTTS','Yes'],['BTTS','No']];
 return '<article class="match-card"><div class="meta">'+esc(f.league)+' · '+esc(f.country)+' <span class="match-state">'+(live?esc(f.status)+(f.elapsed!==null?' · '+f.elapsed+"'":''):'')+'</span></div><div class="match-row"><div class="club">'+(f.home.logo?'<img src="'+esc(f.home.logo)+'" alt="">':'')+'<b>'+esc(f.home.name)+'</b></div><div class="versus">'+(f.goals&&(f.goals.home!==null||f.goals.away!==null)?esc(f.goals.home)+' - '+esc(f.goals.away):'VS')+'</div><div class="club away">'+(f.away.logo?'<img src="'+esc(f.away.logo)+'" alt="">':'')+'<b>'+esc(f.away.name)+'</b></div></div><div class="match-foot"><span>'+dateFmt(f.date)+'</span><button class="insight" data-predict="'+f.id+'">View match analysis</button></div><div class="market-grid">'+markets.map(m=>'<button class="market-pick" data-fixture="'+f.id+'" data-market="'+esc(m[0])+'" data-selection="'+esc(m[1])+'"><small>'+esc(m[0])+'</small>'+esc(m[1])+'</button>').join('')+'</div><div class="prediction" id="pred-'+f.id+'"></div></article>'
 }).join(''):'<div class="empty">No fixtures found for this selection.</div>';
}
function addPick(fixtureId,market,selection){
 const f=fixtures.find(x=>String(x.id)===String(fixtureId));if(!f)return;
 const key=[fixtureId,market,selection].join('|');
 if(picks.some(p=>p.key===key)){toast('That selection is already on your ticket.');return}
 picks.push({key,fixtureId,market,selection,match:f.homeTeam+' vs '+f.awayTeam,league:f.league});
 renderTicket();toast('Selection added to your ticket.');
}
function renderTicket(){
 $('#pick-count').textContent=picks.length;$('#create-ticket').disabled=!picks.length;$('#ticket-result').innerHTML='';
 $('#ticket-list').innerHTML=picks.length?picks.map((p,i)=>'<div class="choice"><div><b>'+esc(p.match)+'</b><small>'+esc(p.league)+' · '+esc(p.market)+' · '+esc(p.selection)+'</small></div><button data-remove="'+i+'">Remove</button></div>').join(''):'<div class="empty">No selections yet. Add picks from the fixtures above.</div>';
}
$('#list').addEventListener('click',async e=>{
 const pick=e.target.closest('[data-fixture]');
 if(pick){addPick(pick.dataset.fixture,pick.dataset.market,pick.dataset.selection);return}
 const b=e.target.closest('[data-predict]');if(!b)return;
 const id=b.dataset.predict,el=$('#pred-'+id);if(el.dataset.loaded)return;
 el.textContent='Loading provider analysis…';
 try{const j=await getJSON('/api/predictions?fixture='+encodeURIComponent(id));
 if(!j.predictions.length){el.textContent='No provider prediction is available for this match.';return}
 const p=j.predictions[0],pred=p.predictions||{},pct=pred.percent||{};
 el.innerHTML='<b>Provider analysis</b><p>Estimated winner: '+esc(pred.winner?.name||'Not available')+'</p><p>Home: '+esc(pct.home||'N/A')+' · Draw: '+esc(pct.draw||'N/A')+' · Away: '+esc(pct.away||'N/A')+'</p><p>'+esc(pred.advice||'No additional analysis supplied.')+'</p><small>Provider estimates only; not guaranteed outcomes.</small>';el.dataset.loaded='1'
 }catch(err){el.textContent=err.message}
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
$('#refresh').onclick=load;$('#search').oninput=render;$('#date').onchange=render;load();renderTicket();
