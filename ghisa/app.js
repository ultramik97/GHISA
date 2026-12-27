{
const $=s=>document.querySelector(s), app=$('#app'), player=$('#player');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const IC={find:'M11 4a7 7 0 100 14 7 7 0 000-14zM16.2 16.2L21 21',x:'M6 6l12 12M18 6L6 18',back:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',up:'M6 15l6-6 6 6',down:'M6 9l6 6 6-6',plus:'M12 5v14M5 12h14',minus:'M5 12h14',check:'M5 12.5l4.5 4.5L19 7.5',warn:'M12 4L2.5 20h19L12 4zM12 10v4M12 17v.01',
 bar:'M2 12h20M6 7v10M18 7v10M3.5 9.5v5M20.5 9.5v5',list:'M8 6h12M8 12h12M8 18h12M4 6v.01M4 12v.01M4 18v.01',clock:'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7.5V12l3 2',gear:'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',edit:'M4 20l1-4L16 5l3 3L8 19l-4 1z',skip:'M5 5l9 7-9 7zM18 5v14'};
const ic=k=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[k]}"/></svg>`;
const ls={get(k,d){try{return JSON.parse(localStorage.getItem('ghisa.'+k))??d}catch{return d}},set(k,v){try{v==null?localStorage.removeItem('ghisa.'+k):localStorage.setItem('ghisa.'+k,JSON.stringify(v))}catch{}}};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const today=()=>iso(Date.now());
const iso=t=>{const d=new Date(t);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const daysAgo=d=>Math.round((new Date(today()+'T12:00')-new Date(d+'T12:00'))/864e5);
const fd=(d,y=1)=>d?new Date(d+'T12:00').toLocaleDateString('it-IT',{day:'numeric',month:'short',...(y?{year:'numeric'}:{})}):'senza data';
const num=v=>{const n=parseFloat(String(v).replace(',','.'));return isFinite(n)?n:0};
const nf=n=>String(Math.round(n*100)/100).replace('.',',');
const mmss=s=>{s=Math.max(0,Math.round(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const gname=g=>(GROUPS.find(x=>x[0]===g)||[0,'Altro'])[1];

/* ---------- archivio: database della pagina oppure memoria del telefono ---------- */
const COL=['ex','wo','log'], DATA={ex:new Map,wo:new Map,log:new Map};
let cloud=null, idb=null, warnMsg='', ready=false;
const out=ls.get('outbox',{}); // scritture non ancora confermate dal database
const chain={};
function openIdb(){return new Promise((ok,no)=>{const r=indexedDB.open('ghisa',1);r.onupgradeneeded=()=>COL.forEach(c=>r.result.createObjectStore(c,{keyPath:'id'}));r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
const idbReq=(c,mode,f)=>new Promise((ok,no)=>{const t=idb.transaction(c,mode),q=f(t.objectStore(c));t.oncomplete=()=>ok(q.result);t.onerror=()=>no(t.error)});
function push(c,id){
 const k=c+'/'+id, job=out[k]; if(!job||!cloud)return;
 chain[k]=(chain[k]||Promise.resolve()).then(async()=>{
  const j=out[k]; if(!j)return;
  try{ const ref=cloud.doc(k); j.v?await ref.set(j.v):await ref.delete(); if(out[k]===j){delete out[k];ls.set('outbox',out)} }
  catch(e){ if(e&&e.code==='invalid_argument'){delete out[k];ls.set('outbox',out)} toast(e&&e.code==='quota_exceeded'?'Archivio pieno: esporta e cancella qualcosa.':'Non ancora sincronizzato: riprovo appena torna la rete.'); }
 });
}
function save(c,doc){ DATA[c].set(doc.id,doc); write(c,doc.id,doc) }
function remove(c,id){ DATA[c].delete(id); write(c,id,null) }
function write(c,id,v){
 if(window.GHISA_CLOUD&&!idb){ out[c+'/'+id]={v:v&&JSON.parse(JSON.stringify(v))}; ls.set('outbox',out); push(c,id) }
 else if(idb) idbReq(c,'readwrite',s=>v?s.put(JSON.parse(JSON.stringify(v))):s.delete(id)).catch(()=>toast('Salvataggio non riuscito: controlla lo spazio libero.'));
}
function overlay(c){ for(const k in out){const[a,id]=k.split('/'); if(a===c) out[k].v?DATA[c].set(id,out[k].v):DATA[c].delete(id)} }
async function boot(){
 if(window.GHISA_CLOUD){
  const t=setTimeout(()=>{ if(!ready){warnMsg='Il database non risponde ancora. Quello che registri viene conservato qui e inviato dopo.';ready=true;COL.forEach(overlay);render()} },10000);
  cloud=window.claude&&await window.claude.use('db').catch(()=>null);
  if(!cloud){ clearTimeout(t); await local(); warnMsg='Database non disponibile: accedi al tuo account Claude. Per ora i dati restano solo in questo browser.'; done(); return }
  const got=new Set;
  COL.forEach(c=>cloud.collection(c).onSnapshot(s=>{
   DATA[c]=new Map(s.docs.map(d=>[d.id,clean(c,{...d.data(),id:d.id})])); overlay(c); got.add(c);
   if(got.size===3&&(!s.metadata.fromCache||ready)){clearTimeout(t); const first=!ready; ready=true; if(!s.metadata.fromCache)warnMsg=''; if(first)done(); else soft()}
  },()=>{clearTimeout(t);warnMsg='Connessione al database persa: ricarica la pagina.';if(!ready)done();else soft()}));
  for(const k in out){const i=k.indexOf('/');push(k.slice(0,i),k.slice(i+1))}
  addEventListener('online',()=>{for(const k in out){const i=k.indexOf('/');push(k.slice(0,i),k.slice(i+1))}});
 } else { await local(); done() }
}
async function local(){
 try{ idb=await openIdb(); for(const c of COL)(await idbReq(c,'readonly',s=>s.getAll())).forEach(d=>DATA[c].set(d.id,clean(c,d))); navigator.storage?.persist?.() }
 catch{ warnMsg='Questo browser non permette di salvare i dati. Esci dalla navigazione in incognito.' }
}
function done(){ready=true;render();if(SES)drawPlayer()}
const soft=()=>{ if(!/INPUT|SELECT/.test(document.activeElement?.tagName)&&!['edit','pick','log','exform'].includes(nav.v)) render() };

/* ---------- esercizi, storico, calcoli ---------- */
function exs(){ const m=new Map(LIB.map(e=>[e.id,{...e}])); for(const[id,d]of DATA.ex){const{...o}=d;m.set(id,{how:'',tips:[],errs:[],kit:'X',group:'petto',...(m.get(id)||{}),...o})} return m }
const ex=id=>exs().get(id)||{id,name:'Esercizio eliminato',group:'',kit:'X',tips:[],errs:[],how:''};
const logsOf=id=>[...DATA.log.values()].filter(l=>l.ex===id&&l.sets?.length).sort(byDate);
const clean=(c,d)=>c==='log'?{...d,sets:(Array.isArray(d.sets)?d.sets:[]).map(x=>({k:num(x.k),r:num(x.r),...(x.s?{s:num(x.s)}:{})}))}:c==='wo'?{...d,name:String(d.name||''),items:(Array.isArray(d.items)?d.items:[]).map(i=>({ex:String(i.ex),sets:Math.min(4,num(i.sets)||3),reps:num(i.reps)||10,rest:Math.min(3,num(i.rest)||3),warm:!!i.warm}))}:d;
const byDate=(a,b)=>(b.d||'').localeCompare(a.d||'')||(b.ts||0)-(a.ts||0);
const e1=(k,r)=>k*(1+Math.min(r,30)/30);
const best=l=>l.sets.reduce((a,b)=>b.k>a.k||(b.k===a.k&&b.r>a.r)?b:a);
const lastLog=(id,skip)=>logsOf(id).find(l=>l.id!==skip);
const timed=e=>e.kit==='T';
const inc=(e,k=99)=>k<15?(e.kit==='M'?1:.5):e.kit==='M'?2:2.5;
const down=(k,s)=>Math.floor(k/s+1e-6)*s;
function txt(e,s){ if(!s)return'—'; if(timed(e))return s.r+' s'; if(!s.k)return e.kit==='P'?'corpo × '+s.r:s.r+' rip.'; return nf(s.k)+' kg × '+s.r }
function nset(l){if(l.src==='notion'&&!l.ns)return'serie non indicate';const n=esc(l.ns||l.sets.length);return n+(n==='1'?' serie':' serie')}
// Carico per il numero di ripetizioni scelto (formula di Epley, arrotondato per difetto)
function suggest(id,reps,sets,skip){
 const e=ex(id), l=lastLog(id,skip); if(!l||timed(e))return{k:0,why:''};
 const b=best(l); if(!b.k)return{k:0,why:''};
 if(b.r===reps){
  const full=l.src!=='notion'&&l.sets.length>=sets&&l.sets.every(s=>s.k>=b.k&&s.r>=reps);
  return full?{k:b.k+inc(e,b.k),why:`Hai chiuso tutte le serie con ${nf(b.k)} kg: prova ${nf(b.k+inc(e,b.k))} kg.`}:{k:b.k,why:''};
 }
 const k=down(e1(b.k,b.r)/(1+reps/30),inc(e,b.k));
 return{k,why:`Stima per ${reps} ripetizioni, partendo da ${txt(e,b)}.`};
}
function warmups(e,k){ // una sola serie: 60% sui fondamentali, 50% sugli altri
 if(!k||timed(e))return[]; const s=inc(e,k), p=e.big?.6:.5; return[{k:Math.max(s,Math.round(k*p/s)*s),r:e.big?8:10,w:1}] }

/* ---------- avvisi ---------- */
let ac,lock,sw;
const setg=()=>({sound:true,...ls.get('set',{})});
function unlock(){ try{ac=ac||new(window.AudioContext||window.webkitAudioContext)();ac.resume()}catch{} }
function beep(n=2,f=880){ if(!setg().sound||!ac)return; try{for(let i=0;i<n;i++){const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime+i*.28;o.frequency.value=f;o.type='square';g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.25,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.2);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+.22)}}catch{} }
const canNotify=()=>!window.GHISA_CLOUD&&'Notification'in window;
function alertMe(title,body,f){ beep(3,f); try{navigator.vibrate?.([250,120,250])}catch{}
 if(canNotify()&&Notification.permission==='granted'&&sw) sw.showNotification(title,{body,tag:'ghisa',renotify:true,icon:'icon-192.png',vibrate:[250,120,250]}).catch(()=>{}) }
async function awake(){ try{ if(!lock||lock.released) lock=await navigator.wakeLock?.request('screen') }catch{} }
document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&SES){awake();ac?.resume?.();tick()} });
function toast(m){ document.querySelectorAll('.toast').forEach(t=>t.remove()); const t=document.createElement('div');t.className='toast';t.textContent=m;$('#live').append(t);setTimeout(()=>t.remove(),4200) }

/* ---------- navigazione ---------- */
let nav={v:'home'}, stack=[], draft=ls.get('draft',null), form=null, q='', filt='miei', ask='';
const go=(v,o={})=>{stack.push(nav);nav={v,...o};ask='';render();scrollTo(0,0)};
const back=()=>{nav=stack.pop()||{v:'home'};ask='';render();scrollTo(0,0)};
const TABS=[['home','Allena','bar'],['ex','Esercizi','list'],['hist','Storico','clock'],['set','Dati','gear']];
const tabs=()=>`<nav class="nav" aria-label="Sezioni"><div>${TABS.map(t=>`<button data-a="tab" data-v="${t[0]}" ${nav.v===t[0]?'aria-current="page"':''}>${ic(t[2])}${t[1]}</button>`).join('')}</div></nav>`;
const bar=(t,extra='')=>`<div class="bar"><div><button class="ib" data-a="back" aria-label="Indietro">${ic('back')}</button><h2>${esc(t)}</h2>${extra}</div></div>`;
const stepper=(id,v,lab,st)=>`<div class="step"><button data-a="st" data-t="${id}" data-d="${-st}" aria-label="Meno ${lab}">${ic('minus')}</button><input id="${id}" inputmode="decimal" autocomplete="off" aria-label="${lab}" value="${esc(nf(num(v)))}"><button data-a="st" data-t="${id}" data-d="${st}" aria-label="Più ${lab}">${ic('plus')}</button></div>`;
const seg=(a,cur,opts,i='')=>`<div class="seg">${opts.map(o=>`<button data-a="${a}" data-i="${i}" data-v="${o[0]}" aria-pressed="${cur==o[0]}" aria-label="${o[2]||o[1]}">${o[1]}</button>`).join('')}</div>`;

const IOS=/iPhone|iPad|iPod/.test(navigator.userAgent), PHONE=IOS||/Android/.test(navigator.userAgent);
const installed=()=>navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
const hint=()=>window.GHISA_CLOUD||!PHONE||installed()?'':`<div class="note"><h3>Installa Ghisa prima di usarla</h3><p class="sm" style="margin-top:4px">${IOS?'Tocca Condividi, poi Aggiungi alla schermata Home. Apri l’app dalla nuova icona e importa i dati lì: sull’iPhone la sua memoria è separata da quella del browser.':'Apri il menu con i tre puntini e scegli Installa app o Aggiungi a schermata Home. Poi aprila dall’icona.'}</p></div>`;
const V={
home(){
 const ws=[...DATA.wo.values()].sort((a,b)=>(a.used||0)-(b.used||0)||(b.ts||0)-(a.ts||0)), logs=[...DATA.log.values()], E=exs(), top=ws[0];
 const lastG=GROUPS.map(g=>[g[1],logs.filter(l=>E.get(l.ex)?.group===g[0]&&l.d).map(l=>l.d).sort().pop()]).filter(x=>x[1]).sort((a,b)=>a[1].localeCompare(b[1]));
 const info=w=>`${[...new Set(w.items.map(i=>gname(E.get(i.ex)?.group)))].join(', ')} · ${w.items.length} eserciz${w.items.length===1?'io':'i'}`;
 const row=w=>`<li class="it"><span><b>${esc(w.name)}</b><span class="dim sm">${info(w)}</span></span><button class="ib" data-a="editw" data-id="${esc(w.id)}" aria-label="Modifica ${esc(w.name)}">${ic('edit')}</button><button class="btn red" data-a="start" data-id="${esc(w.id)}">Inizia</button></li>`;
 return `<div class="head"><div>${top?`<div style="display:flex;gap:8px;align-items:flex-start"><h1 style="flex:1">${esc(top.name)}</h1><button class="ib" style="margin:-4px -10px 0 0" data-a="editw" data-id="${esc(top.id)}" aria-label="Modifica ${esc(top.name)}">${ic('edit')}</button></div><p>${info(top)}. ${top.used?'Ultima volta '+(['oggi','ieri'][daysAgo(iso(top.used))]||daysAgo(iso(top.used))+' giorni fa'):'Mai fatto finora'}.</p>
 <button class="btn white full" style="margin-top:18px;min-height:64px;font-size:20px;border-radius:16px" data-a="start" data-id="${esc(top.id)}">Inizia</button>`:`<h1>Crea il tuo primo allenamento</h1><p>Scegli gli esercizi, da 1 a 4 serie e la pausa. Poi lo salvi e lo riusi.</p>
 <button class="btn white full" style="margin-top:18px;min-height:64px;font-size:20px;border-radius:16px" data-a="new">${ic('plus')}Nuovo allenamento</button>`}</div></div><div class="wrap">
 ${warnMsg?`<p class="note" role="status">${esc(warnMsg)}</p>`:''}
 ${hint()}${!DATA.ex.size&&!DATA.log.size?`<div class="note"><h3>Hai già un file di dati?</h3><p class="sm" style="margin:4px 0 12px">Importalo per ritrovare esercizi, carichi e storico.</p><button class="btn full" data-a="imp">Importa i dati</button></div>`:''}
 ${top?`<section>${ws.length>1?`<h2>Altri allenamenti</h2><ul class="list" style="margin-bottom:16px">${ws.slice(1).map(row).join('')}</ul>`:''}<button class="btn line full" data-a="new">${ic('plus')}Nuovo allenamento</button></section>`:''}
 ${lastG.length?`<section><h2>Da quanto non alleni</h2><ul class="ago n">${lastG.map(g=>{const n=daysAgo(g[1]);return`<li><span class="dim">${g[0]}</span><b>${n<=0?'oggi':n===1?'ieri':n+' giorni'}</b></li>`}).join('')}</ul></section>`:''}</div>${tabs()}`},
ex(){return `<div class="wrap" style="padding-top:calc(20px + var(--safe-t))"><div style="display:flex;gap:12px;align-items:center"><h1 style="flex:1">Esercizi</h1><button class="btn" data-a="newex">${ic('plus')}Nuovo</button></div>${finder(0)}</div>${tabs()}`},
pick(){return bar('Aggiungi esercizi',`<button class="btn line" style="min-height:44px;padding:0 14px" data-a="newex">Nuovo</button>`)+`<div class="wrap">${finder(1)}</div><div class="foot"><div><button class="btn red full" data-a="back">Fatto, ${draft.items.length} scelt${draft.items.length===1?'o':'i'}</button></div></div>`},
edit(){const E=exs();return bar(DATA.wo.has(draft.id)?'Modifica allenamento':'Nuovo allenamento')+`<div class="wrap">
 <label class="f"><span>Nome</span><input id="wname" maxlength="60" placeholder="Es. Petto e tricipiti" value="${esc(draft.name)}"></label>
 <section style="margin-top:20px">${draft.items.length?`<p class="dim sm" style="padding-bottom:12px">Carico e ripetizioni li scegli quando inizi ogni esercizio.</p>`:`<p class="dim" style="padding:8px 0 16px">Aggiungi gli esercizi: trovi già i tuoi, divisi per gruppo muscolare.</p>`}
 ${draft.items.map((it,i)=>{const e=E.get(it.ex)||ex(it.ex);return`<div class="ed"><div class="top"><h3>${esc(e.name)}</h3><button class="ib" data-a="mv" data-i="${i}" data-d="-1" ${i?'':'disabled'} aria-label="Sposta su ${esc(e.name)}">${ic('up')}</button><button class="ib" data-a="mv" data-i="${i}" data-d="1" ${i<draft.items.length-1?'':'disabled'} aria-label="Sposta giù ${esc(e.name)}">${ic('down')}</button><button class="ib" data-a="rmi" data-i="${i}" aria-label="Togli ${esc(e.name)}">${ic('x')}</button></div>
 <div class="grid"><span>Serie</span>${seg('isets',it.sets,[1,2,3,4].map(n=>[n,n,n+' serie']),i)}<span>Pausa</span>${seg('irest',it.rest,[1,2,3].map(n=>[n,n+' min']),i)}</div></div>`}).join('')}
 <button class="btn line full" style="margin-top:${draft.items.length?16:0}px" data-a="pick">${ic('plus')}Aggiungi esercizi</button></section>
 ${DATA.wo.has(draft.id)?`<section><button class="btn del full" data-a="delw">${ask==='delw'?'Tocca ancora per eliminare':'Elimina allenamento'}</button></section>`:''}</div>
 ${draft.items.length?`<div class="foot"><div class="row2" style="flex-wrap:nowrap"><button class="btn line" style="flex:1" data-a="savew">Salva</button><button class="btn red" style="flex:1.4" data-a="savestart">Salva e inizia</button></div></div>`:''}`},
exd(){const e=ex(nav.id),L=logsOf(e.id),dated=L.filter(l=>l.d),last=L[0];
 const top=L.length?L.map(best).reduce((a,b)=>timed(e)?(b.r>a.r?b:a):(b.k>a.k||(b.k===a.k&&b.r>a.r)?b:a)):null;
 const rec=new Map;L.forEach(l=>{const b=best(l);const k=b.r;if(!rec.has(k)||rec.get(k).b.k<b.k)rec.set(k,{b,l})});
 return bar(e.name,`<button class="ib" data-a="editex" aria-label="Modifica esercizio">${ic('edit')}</button>`)+`<div class="wrap"><p class="dim" style="padding-top:12px">${gname(e.group)} · ${KITS[e.kit]}${e.alias?` · su Notion: ${esc(e.alias)}`:''}</p>
 ${last?`<p class="load n" style="margin-top:12px">${txt(e,best(last))}</p><p class="dim">Ultimo carico, ${nset(last)}, ${fd(last.d)}${top&&(top.k!==best(last).k||top.r!==best(last).r)?`<br>Massimo: ${txt(e,top)}`:''}</p>`:`<p class="load" style="margin-top:12px">Nessun carico</p><p class="dim">Registra il primo oppure inizia una serie.</p>`}
 <div class="row2" style="margin-top:16px"><button class="btn red" data-a="quick">Inizia ora</button><button class="btn line" data-a="addlog">Registra carico</button></div>
 ${dated.length>1?`<section><h2>Andamento</h2><svg id="chart" width="100%" height="190" role="img" aria-label="Andamento dei carichi nel tempo"></svg></section>`:''}
 ${rec.size&&!timed(e)?`<section><h2>Massimo per ripetizioni</h2><table><thead><tr><th>Ripetizioni</th><th>Carico</th><th>Serie</th><th>Quando</th></tr></thead><tbody class="n">${[...rec].sort((a,b)=>a[0]-b[0]).map(([r,x])=>`<tr><td>${r}</td><td><b>${x.b.k?nf(x.b.k)+' kg':'corpo'}</b></td><td>${x.l.src==='notion'&&!x.l.ns?'–':esc(x.l.ns||x.l.sets.length)}</td><td>${fd(x.l.d)}</td></tr>`).join('')}</tbody></table></section>`:''}
 ${L.length?`<section><h2>Storico</h2><ul class="list">${L.map(l=>logRow(l,e,fd(l.d))).join('')}</ul></section>`:''}
 ${tech(e)}</div>`},
hist(){const E=exs(),by=new Map;[...DATA.log.values()].filter(l=>l.sets?.length).sort(byDate).forEach(l=>{const k=l.d||'';by.has(k)||by.set(k,[]);by.get(k).push(l)});
 return `<div class="wrap" style="padding-top:calc(20px + var(--safe-t))"><h1>Storico</h1>${by.size?[...by].map(([d,ls_])=>{const w=[...new Set(ls_.map(l=>l.wo).filter(Boolean))].join(', ');const vol=ls_.filter(l=>l.src!=='notion').reduce((s,l)=>s+l.sets.reduce((a,x)=>a+x.k*x.r,0),0);return`<section><h2>${d?new Date(d+'T12:00').toLocaleDateString('it-IT',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):'Senza data'}</h2>${w||vol?`<p class="dim sm" style="margin-bottom:8px">${esc(w)}${w&&vol?' · ':''}${vol?nf(vol)+' kg sollevati in totale':''}</p>`:''}<ul class="list">${ls_.map(l=>logRow(l,E.get(l.ex)||ex(l.ex))).join('')}</ul></section>`}).join(''):`<p class="dim" style="margin-top:16px">Qui trovi ogni seduta, giorno per giorno. Finisci la prima serie e comparirà da sola.</p>`}</div>${tabs()}`},
log(){const e=ex(form.ex);return bar(DATA.log.has(form.id)?'Modifica carico':'Registra carico')+`<div class="wrap"><p style="padding-top:16px"><b>${esc(e.name)}</b></p>
 <label class="f"><span>Data</span><input type="date" id="ldate" value="${esc(form.d||'')}"></label>
 <section style="margin-top:20px">${form.sets.map((s,i)=>`<div class="ed"><div class="top"><h3>${form.ns&&form.sets.length===1?'Serie: '+esc(form.ns):'Serie '+(i+1)}${s.s?` · ${s.s} s`:''}</h3>${form.sets.length>1?`<button class="ib" data-a="rms" data-i="${i}" aria-label="Togli serie ${i+1}">${ic('x')}</button>`:''}</div><div class="duo">${timed(e)?'':`<div><span>Carico, kg</span>${stepper('lk-'+i,s.k,'chili',inc(e,s.k||99))}</div>`}<div><span>${timed(e)?'Secondi':'Ripetizioni'}</span>${stepper('lr-'+i,s.r,timed(e)?'secondi':'ripetizioni',1)}</div></div></div>`).join('')}
 ${form.sets.length<4?`<button class="btn line full" data-a="adds">${ic('plus')}Aggiungi serie</button>`:''}</section>
 ${DATA.log.has(form.id)?`<section><button class="btn del full" data-a="dell">${ask==='dell'?'Tocca ancora per eliminare':'Elimina'}</button></section>`:''}</div><div class="foot"><div><button class="btn red full" data-a="savel">Salva</button></div></div>`},
exform(){const n=!DATA.ex.has(form.id)&&!LIB.some(l=>l.id===form.id);return bar(n?'Nuovo esercizio':'Modifica esercizio')+`<div class="wrap">
 <label class="f"><span>Nome</span><input id="xname" maxlength="60" value="${esc(form.name)}"></label>
 <label class="f"><span>Gruppo muscolare</span><select id="xgroup">${GROUPS.map(g=>`<option value="${g[0]}" ${g[0]===form.group?'selected':''}>${g[1]}</option>`).join('')}</select></label>
 <label class="f"><span>Tipo</span><select id="xkit">${Object.entries(KITS).map(k=>`<option value="${k[0]}" ${k[0]===form.kit?'selected':''}>${k[1]}</option>`).join('')}</select></label>
 <label class="f"><span>Promemoria a inizio serie (facoltativo)</span><input id="xtip" maxlength="120" placeholder="Es. sedile al 4, gomiti stretti" value="${esc(form.memo||'')}"></label>
 <label class="ck" style="margin-top:12px"><input type="checkbox" id="xmine" ${form.mine?'checked':''}>Mostra tra i miei esercizi</label>
 ${form.custom&&!n?`<section><button class="btn del full" data-a="delx">${ask==='delx'?'Tocca ancora: elimina anche lo storico':'Elimina esercizio'}</button></section>`:''}</div><div class="foot"><div><button class="btn red full" data-a="savex">Salva</button></div></div>`},
set(){const s=setg(),p=canNotify()?Notification.permission:'no';return `<div class="wrap" style="padding-top:calc(20px + var(--safe-t))"><h1>Dati e avvisi</h1>
 <section><h2>Copia di sicurezza</h2><p class="dim" style="margin-bottom:12px">${idb?'I dati sono solo in questo browser. Esporta ogni tanto: se cambi telefono li recuperi da qui.':'I dati sono salvati nel database della pagina. Puoi comunque tenerne una copia.'}</p>
 <div class="row2"><button class="btn" data-a="exp">Esporta backup</button><button class="btn line" data-a="exptxt">Esporta testo</button></div>
 <button class="btn line full" style="margin-top:8px" data-a="imp">Importa backup</button>
 ${ls.get('bk')?`<p class="dim sm" style="margin-top:8px">Ultimo backup: ${fd(ls.get('bk'))}</p>`:''}</section>
 <section><h2>Avvisi</h2><label class="ck"><input type="checkbox" id="snd" ${s.sound?'checked':''}>Suono a fine serie e fine recupero</label>
 <p class="dim" style="margin:8px 0 12px">${p==='granted'?'Notifiche attive.':p==='no'?window.GHISA_CLOUD?'In questa versione l’avviso è a schermo, con suono. Le notifiche ci sono nella versione installabile.':IOS?'Per le notifiche aggiungi l’app alla schermata Home e aprila dall’icona. Serve iOS 16.4 o successivo.':'Questo browser non supporta le notifiche: l’avviso è a schermo, con suono.':p==='denied'?'Notifiche bloccate: riattivale nelle impostazioni del telefono.':'Attiva le notifiche per l’avviso dopo un minuto di serie.'} Tieni l’app aperta: a schermo bloccato il telefono può sospendere il timer.</p>
 <div class="row2">${p==='default'?`<button class="btn red" data-a="perm">Attiva notifiche</button>`:''}<button class="btn line" data-a="test">Prova avviso</button></div></section>
 <section><h2>Come calcola i carichi</h2><p>Riscaldamento: una serie da 8 al 60% del carico di lavoro sui fondamentali, da 10 al 50% sugli altri.</p><p style="margin-top:8px">Se cambi ripetizioni, il carico è una stima con la formula di Epley, arrotondata per difetto. Correggilo in base a come ti senti.</p></section>
 <section><h2>Fonti sulla tecnica</h2><ul class="list">${SOURCES.map(x=>`<li><a class="it" style="min-height:48px;color:inherit" href="${x[1]}" target="_blank" rel="noopener"><span>${x[0]}</span>${ic('next')}</a></li>`).join('')}</ul><p class="dim sm" style="margin-top:12px">Sono indicazioni generali: con dolore o infortuni fermati e chiedi a un professionista.</p></section></div>${tabs()}`}
};
function logRow(l,e,label){const s=l.sets, main=l.src==='notion'||s.length===1?txt(e,best(l)):s.map(x=>txt(e,x).replace(' kg','')).join(' · ')+(s[0].k?' kg':'');
 return `<li><button class="it" data-a="edl" data-id="${esc(l.id)}"><span><b class="n">${label?main:esc(e.name)}</b><span class="dim sm n">${label?label+' · '+nset(l)+(l.wo?' · '+esc(l.wo):''):main+' · '+nset(l)}</span></span>${ic('next')}</button></li>`}
const tech=e=>`${e.how?`<section><h2>Come si fa</h2><p>${esc(e.how)}</p></section>`:''}${e.tips.length||e.memo?`<section><h2>Da ricordare</h2><ul class="tips">${[e.memo,...e.tips].filter(Boolean).map(t=>`<li>${ic('check')}${esc(t)}</li>`).join('')}</ul></section>`:''}${e.errs.length?`<section><h2>Errori comuni</h2><ul class="tips">${e.errs.map(t=>`<li>${ic('warn')}${esc(t)}</li>`).join('')}</ul></section>`:''}`;
const finder=p=>`<div class="srch">${ic('find')}<input id="q" type="search" enterkeyhint="search" autocomplete="off" aria-label="Cerca un esercizio" placeholder="Nome o gruppo muscolare" value="${esc(q)}"></div><div class="stick"><div class="chips">${[['miei','I miei'],['tutti','Tutti'],...GROUPS].map(c=>`<button class="chip" data-a="filt" data-v="${c[0]}" aria-pressed="${filt===c[0]}">${c[1]}</button>`).join('')}</div></div><div id="res">${results(p)}</div>`;
function results(p){
 const n=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''), E=[...exs().values()], used=new Set([...DATA.log.values()].map(l=>l.ex));
 let L=E.filter(e=>q?n(e.name+' '+(e.alias||'')+' '+gname(e.group)).includes(n(q.trim())):filt==='tutti'||(filt==='miei'?e.mine||used.has(e.id):e.group===filt));
 if(!L.length)return`<p class="dim" style="padding:12px 0">${q?'Nessun esercizio trovato.':filt==='miei'?'Ancora nessuno. Guarda in Tutti, importa i tuoi dati o creane uno nuovo.':'Nessun esercizio in questo gruppo.'}</p>`;
 return GROUPS.map(g=>{const a=L.filter(e=>e.group===g[0]).sort((x,y)=>(y.mine?1:0)-(x.mine?1:0)||x.name.localeCompare(y.name));if(!a.length)return'';return`<section style="margin-top:16px"><h2>${g[1]}</h2><ul class="list">${a.map(e=>{const l=p?null:lastLog(e.id),on=p===2?SES.items.some(i=>i.ex===e.id&&!i.done):p&&draft.items.some(i=>i.ex===e.id);return`<li><button class="it ${on?'on':''}" data-a="${p===2?'plibadd':p?'tog':'openx'}" data-id="${esc(e.id)}" ${p?`aria-pressed="${on}"`:''}><span><b>${esc(e.name)}</b>${e.alias&&e.alias.toLowerCase()!==e.name.toLowerCase()?`<span class="dim sm">${esc(e.alias)}</span>`:''}</span>${l?`<span class="v n">${timed(e)?best(l).r+' s':best(l).k?nf(best(l).k)+' kg':'corpo'}<small>${timed(e)?'':'× '+best(l).r+' · '}${fd(l.d,0)}</small></span>`:''}${p?`<span class="tick">${ic('check')}</span>`:''}</button></li>`}).join('')}</ul></section>`}).join('')}
function render(){ if(!ready)return; if((nav.v==='edit'||nav.v==='pick')&&!draft||(nav.v==='log'||nav.v==='exform')&&!form)nav={v:'home'}; app.innerHTML=V[nav.v](); if(nav.v==='exd')chart() }
function chart(){const s=$('#chart');if(!s)return;const e=ex(nav.id),P=logsOf(e.id).filter(l=>l.d).reverse().map(l=>({t:+new Date(l.d+'T12:00'),y:timed(e)||!best(l).k?best(l).r:best(l).k,b:best(l),d:l.d}));
 const W=s.clientWidth,H=190,ys=P.map(p=>p.y),lo=Math.min(...ys),hi=Math.max(...ys),pad=(hi-lo)*.15||1,x0=P[0].t,x1=P[P.length-1].t;
 const X=t=>28+(x1===x0?.5:(t-x0)/(x1-x0))*(W-68),Y=y=>H-40-(y-lo+pad)/(hi-lo+2*pad)*(H-76);
 const xs=x1===x0?P.map((_,i)=>28+i/(P.length-1||1)*(W-68)):P.map(p=>X(p.t));let lx=-99;
 s.innerHTML=`<line x1="0" x2="${W}" y1="${H-30}" y2="${H-30}" stroke="var(--line)"/><polyline fill="none" stroke="var(--red)" stroke-width="3" stroke-linejoin="round" points="${P.map((p,i)=>xs[i]+','+Y(p.y)).join(' ')}"/>`+P.map((p,i)=>{const show=i===P.length-1||(xs[i]-lx>62&&xs[P.length-1]-xs[i]>62);if(show)lx=xs[i];return`<circle cx="${xs[i]}" cy="${Y(p.y)}" r="5" fill="var(--red)"/>${show?`<text x="${xs[i]}" y="${Y(p.y)-12}" text-anchor="middle" fill="var(--ink)" font-weight="700" font-size="14">${nf(p.y)}</text><text x="${xs[i]}" y="${H-10}" text-anchor="${i===P.length-1?'end':'middle'}" dx="${i===P.length-1?28:0}" fill="var(--dim)" font-size="13">${fd(p.d,0)}</text>`:''}`}).join('')}
const obs=new ResizeObserver(()=>{if(nav.v==='exd')chart()});obs.observe(document.body);

/* ---------- editor ---------- */
const newItem=id=>{const e=ex(id),r=timed(e)?45:10;return{ex:id,sets:3,reps:r,rest:3,warm:!!e.big}};
const keep=()=>ls.set('draft',draft);
function field(id,v){ // aggiorna lo stato dai campi
 let m; if(id==='wname'){draft.name=v;keep()} else if(m=id.match(/^reps-(\d+)$/)){draft.items[m[1]].reps=Math.max(1,Math.round(num(v)));keep()}
 else if(m=id.match(/^l([kr])-(\d+)$/)){form.sets[m[2]][m[1]]=Math.max(0,m[1]==='r'?Math.round(num(v)):num(v))}
 else if(id==='ldate')form.d=v||null; else if(id==='xname')form.name=v; else if(id==='xgroup')form.group=v; else if(id==='xkit')form.kit=v; else if(id==='xtip')form.memo=v;
 else if(id==='pk'||id==='pr')setPlayerValue(id,v);
}
addEventListener('input',e=>{const t=e.target;if(t.id==='q'){q=t.value;$('#res').innerHTML=results(SES?.lib?2:nav.v==='pick'?1:0);return}
 if(t.type==='checkbox'){const m=t.id.match(/^warm-(\d+)$/);if(m){draft.items[m[1]].warm=t.checked;keep()}else if(t.id==='snd')ls.set('set',{...setg(),sound:t.checked});else if(t.id==='xmine')form.mine=t.checked;else if(t.id==='pwarm'){cur().it.warm=t.checked;keepS()}return} field(t.id,t.value)});
addEventListener('focusin',e=>{if(e.target.closest?.('.step,.big'))e.target.select?.()});

addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')e.target.blur()});
// con la tastiera aperta la seduta occupa solo lo spazio visibile
if(window.visualViewport){const vv=visualViewport,f=()=>{const k=innerHeight-vv.height>120&&vv.scale<1.05,st=document.documentElement.style;k?(st.setProperty('--vvh',vv.height+'px'),st.setProperty('--vvt',vv.offsetTop+'px')):(st.removeProperty('--vvh'),st.removeProperty('--vvt'))};vv.addEventListener('resize',f);vv.addEventListener('scroll',f)}

/* ---------- azioni ---------- */
const A={
 tab(b){stack=[];nav={v:b.dataset.v};q='';ask='';render();scrollTo(0,0)}, back(){back()},
 new(){draft={id:uid(),name:'',items:[],ts:Date.now()};keep();go('edit')},
 editw(b){draft=JSON.parse(JSON.stringify(DATA.wo.get(b.dataset.id)));keep();go('edit')},
 pick(){filt='miei';q='';go('pick')}, filt(b){filt=b.dataset.v;q='';SES?.lib?drawPlayer():render()},
 tog(b){const id=b.dataset.id,i=draft.items.findIndex(x=>x.ex===id);i<0?draft.items.push(newItem(id)):draft.items.splice(i,1);keep();const y=scrollY,c=$('.chips').scrollLeft;render();$('.chips').scrollLeft=c;scrollTo(0,y)},
 isets(b){draft.items[b.dataset.i].sets=+b.dataset.v;keep();press(b)}, irest(b){draft.items[b.dataset.i].rest=+b.dataset.v;keep();press(b)},
 mv(b){const i=+b.dataset.i,j=i+ +b.dataset.d;[draft.items[i],draft.items[j]]=[draft.items[j],draft.items[i]];keep();render()},
 rmi(b){draft.items.splice(b.dataset.i,1);keep();render()},
 savew(){storeW();stack=[];nav={v:'home'};render();scrollTo(0,0);toast('Allenamento salvato')},
 savestart(){const w=storeW();stack=[];nav={v:'home'};render();begin(w)},
 delw(){if(ask!=='delw'){ask='delw';render();return}remove('wo',draft.id);draft=null;keep();stack=[];nav={v:'home'};render()},
 start(b){begin(DATA.wo.get(b.dataset.id))}, quick(){begin({name:'',items:[newItem(nav.id)]})},
 openx(b){go('exd',{id:b.dataset.id})},
 newex(){form={id:'x-'+uid(),name:q,group:GROUPS.some(g=>g[0]===filt)?filt:'petto',kit:'X',custom:true,mine:true};go('exform')},
 editex(){const e=ex(nav.id);form={id:e.id,name:e.name,group:e.group,kit:e.kit,memo:e.memo||'',mine:!!e.mine,custom:!!e.custom,alias:e.alias||''};go('exform')},
 savex(){if(!form.name.trim())return toast('Scrivi il nome dell’esercizio');const isNew=form.custom&&!DATA.ex.has(form.id);save('ex',{...form,name:form.name.trim()});q='';if(isNew&&stack.at(-1)?.v==='pick')draft.items.push(newItem(form.id)),keep();back()},
 delx(){if(ask!=='delx'){ask='delx';render();return}logsOf(form.id).forEach(l=>remove('log',l.id));for(const w of DATA.wo.values())if(w.items.some(i=>i.ex===form.id))save('wo',{...w,items:w.items.filter(i=>i.ex!==form.id)});remove('ex',form.id);stack=[];nav={v:'ex'};render()},
 addlog(){const l=lastLog(nav.id),b=l?best(l):{k:0,r:10};form={id:uid(),ex:nav.id,d:today(),ts:Date.now(),sets:[{k:b.k,r:b.r}]};go('log')},
 edl(b){form=JSON.parse(JSON.stringify(DATA.log.get(b.dataset.id)));go('log')},
 adds(){form.sets.push({k:form.sets.at(-1).k,r:form.sets.at(-1).r});delete form.ns;render()}, rms(b){form.sets.splice(b.dataset.i,1);render()},
 savel(){save('log',form);back();toast('Carico salvato')}, dell(){if(ask!=='dell'){ask='dell';render();return}remove('log',form.id);back()},
 st(b){const i=$('#'+b.dataset.t);i.value=nf(Math.max(0,num(i.value)+ +b.dataset.d));field(i.id,i.value)},
 exp(){out_('ghisa-backup.json',JSON.stringify({app:'ghisa',v:1,quando:today(),ex:[...DATA.ex.values()],wo:[...DATA.wo.values()],log:[...DATA.log.values()]},null,1))},
 exptxt(){const E=exs();out_('ghisa-carichi.txt','Carichi aggiornati al '+fd(today())+'\n'+GROUPS.map(g=>{const a=[...E.values()].filter(e=>e.group===g[0]&&logsOf(e.id).length);return a.length?'\n'+g[1].toUpperCase()+'\n'+a.map(e=>e.name+'\n'+logsOf(e.id).map(l=>'  '+fd(l.d)+': '+(l.src==='notion'?txt(e,best(l))+', '+nset(l):l.sets.map(s=>txt(e,s)).join(', '))).join('\n')).join('\n'):''}).filter(Boolean).join('\n'))},
 imp(){const i=document.createElement('input');i.type='file';i.accept='.json,application/json';i.hidden=true;document.body.append(i);i.onchange=async()=>{i.remove();try{const d=JSON.parse(await i.files[0].text());if(d.app!=='ghisa')throw 0;let n=0;COL.forEach(c=>(d[c]||[]).forEach(x=>{if(x&&typeof x.id==='string'&&/^[\w.~:@+-]+$/.test(x.id)){save(c,clean(c,x));n++}}));render();toast(n+' elementi importati')}catch{toast('File non valido: scegli un backup .json di Ghisa.')}};i.click()},
 async perm(){try{await Notification.requestPermission()}catch{}render()},
 test(){unlock();alertMe('Hai finito la serie?','È passato un minuto. Tocca per far partire il recupero.');toast('Hai finito la serie?')}
};
const press=b=>b.parentNode.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));
function storeW(){const w={...draft,name:draft.name.trim()||[...new Set(draft.items.map(i=>gname(ex(i.ex).group)))].join(' e ')};save('wo',w);draft=null;keep();return w}
async function out_(name,data){
 try{ if(window.GHISA_CLOUD){const d=await window.claude.use('downloads');if(!d)throw{code:'unavailable'};await d.save({filename:name,data})}
  else{const f=new File([data],name,{type:name.endsWith('txt')?'text/plain':'application/json'});
   if(/iPhone|iPad|Android/.test(navigator.userAgent)&&navigator.canShare?.({files:[f]}))await navigator.share({files:[f]});
   else{const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}}
  if(name.endsWith('json')){ls.set('bk',today());render()} toast('File esportato') }
 catch(e){ if(e?.name!=='AbortError'&&e?.code!=='declined')toast('Non riesco a creare il file in questa finestra.') } }
addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b||b.disabled)return;(A[b.dataset.a]||P[b.dataset.a])?.(b)});

/* ---------- seduta ---------- */
let SES=ls.get('ses',null), timer;
if(SES)SES.items.forEach(x=>{x.done??=x.res.length>=x.sets;x.wu??=[];x.w??=0;x.sl??=x.res.map((_,i)=>i)});
// Varianti gia' fatte: serie x ripetizioni con il carico piu' recente
function variants(id,skip){
 const e=ex(id),V=[]; for(const l of logsOf(id)){ if(l.id===skip)continue; const b=best(l),known=l.src!=='notion'||l.ns,m=String(l.ns||l.sets.length).match(/\d+/g)||[],lo=known?Math.min(4,+m[0]):0,hi=known?Math.min(4,+(m[1]||m[0])):0;
  if(V.some(v=>v.r===b.r&&(!known||!v.lo||lo<=v.hi&&hi>=v.lo)))continue; V.push({r:b.r,k:b.k,lo,hi,d:l.d}); if(V.length===4)break } return V }
const fits=(v,it)=>v.r===it.reps&&(!v.lo||it.sets>=v.lo&&it.sets<=v.hi);
const keepS=()=>ls.set('ses',SES);
const mk=i=>({...i,logId:uid(),res:[],sl:[],wu:[],w:0,done:false});
function begin(w){ if(!w?.items.length)return; unlock();
 if(w.id){w={...w,used:Date.now()};save('wo',w)}
 SES={id:uid(),wo:w.name||'',t:Date.now(),items:w.items.map(mk),i:0}; q=''; setup(0);
 if(canNotify()&&Notification.permission==='default')Notification.requestPermission().catch(()=>{}); }
function setup(i){ // schermata di scelta: varianti, serie, pausa, carico
 SES.i=i;SES.ed=null; const it=SES.items[i],V=variants(it.ex,it.logId); SES.last=null; SES.how=0; SES.lib=0;
 if(it.sl.length){SES.ph=SES.r1>Date.now()?'rest':'ready';SES.go=1}
 else{ if(!it.set){const v=V.find(v=>v.lo<=it.sets&&v.hi>=it.sets&&v.lo)||V[0];if(v){it.reps=v.r;it.k=v.k}else it.k=0;it.set=1} it.wu=[];it.w=0;SES.ph='setup' }
 keepS();awake();drawPlayer() }
const left=()=>SES.items.map((x,i)=>[x,i]).filter(x=>!x[0].done);
const cur=()=>{const it=SES.items[SES.i],e=ex(it.ex),warm=it.w<it.wu.length;return{it,e,warm,step:warm?it.wu[it.w]:{k:it.k,r:it.reps},n:it.sl.length}};
const lim=()=>{const{it,e}=cur();return timed(e)?it.reps:60};
function logNow(it){const id=it.logId;if(!it.res.length){if(DATA.log.has(id))remove('log',id);return}save('log',{id,ex:it.ex,d:SES.day||(SES.day=today()),ts:SES.t+SES.items.indexOf(it),wo:SES.wo,sets:it.res.map(r=>({k:r.k,r:r.r,s:r.s}))})}
function setPlayerValue(id,v){const f=id==='pk'?'k':'r',x=Math.max(0,f==='r'?Math.round(num(v)):num(v)),L=SES.last;
 if(SES.ph==='setup'){const{it,e}=cur();if(f==='k')it.k=x;else{it.reps=Math.max(1,x);const v=variants(it.ex,it.logId).find(v=>v.r===it.reps);it.est=0;if(!timed(e)){const z=v?v.k:suggest(it.ex,it.reps,it.sets,it.logId).k;if(z){it.k=z;it.est=v?0:1;const i=$('#pk');if(i)i.value=nf(z)}}}syncSetup()}
 else if(SES.ph==='ready'&&SES.ed==null){const{it,warm,e}=cur();if(f==='k'){if(warm)it.wu[it.w].k=x;else{it.k=x;it.kt=1}}else if(warm)it.wu[it.w].r=x;else it.reps=Math.max(1,x);redrawStrip()}
 else if(L){const it=SES.items[L.i];it.res[L.n][f]=x;if(f==='k'&&L.i===SES.i&&SES.ed==null)it.k=x;redrawStrip();clearTimeout(setPlayerValue.t);setPlayerValue.t=setTimeout(()=>SES&&logNow(it),500)} keepS()}
function endSet(at){const{it,e,warm,step}=cur(),s=Math.max(1,Math.round((at-SES.t0)/1000));
 if(warm){it.w++;it.wd=1;SES.last=null}
 else{it.res.push({k:step.k,r:timed(e)?s:step.r,s});it.sl.push(it.res.length-1);SES.last={i:SES.i,n:it.res.length-1};logNow(it)}
 SES.ed=null;const more=it.sl.length<it.sets, rest=it.rest*60;
 SES.r0=at;SES.r1=at+rest*1000;SES.fired=0;SES.fix=0;
 if(more)SES.ph='rest';else{it.done=true;SES.ph=left().length?'next':'sum';beep(2,660)}
 keepS();drawPlayer() }
const P={
 pgo(){unlock();awake();if(SES.ph==='ready'){SES.ph='work';SES.go=0;SES.how=0;SES.t0=Date.now();SES.askAt=lim();SES.asked=0;keepS();drawPlayer()}},
 pend(){endSet(Date.now())}, pend0(){endSet(Math.min(Date.now(),SES.t0+SES.first*1000))},
 pmore(){SES.askAt=(Date.now()-SES.t0)/1000+30;SES.asked=0;keepS();drawPlayer()},
 pskip(){SES.ph='ready';SES.go=1;SES.last=null;SES.ed=null;keepS();drawPlayer()}, padd(){SES.r1+=30000;SES.fired=0;keepS();tick()},
 pcell(b){const{it}=cur(),j=+b.dataset.i;
  if(b.dataset.w){it.w=j;SES.ed=null;SES.last=null;SES.ph='ready';SES.go=1}
  else if(it.sl[j]>=0){SES.ed=it.sl[j];SES.last={i:SES.i,n:SES.ed}} // serie fatta: si corregge
  else{ if(j<it.sl.length){if(it.sl.slice(j).every(x=>x<0))it.sl.length=j;else return} while(it.sl.length<j)it.sl.push(-1);
   it.w=it.wu.length;SES.ed=null;SES.last=null;SES.ph='ready';SES.go=1 }
  keepS();drawPlayer()},
 pedok(){SES.ed=null;if(SES.ph==='ready')SES.last=null;keepS();drawPlayer()},
 pnowarm(){const{it}=cur();it.w=it.wu.length;keepS();drawPlayer()},
 pnext(){SES.ph='next';SES.go=0;SES.last=null;SES.fix=0;keepS();drawPlayer()},
 pgoto(b){setup(+b.dataset.i)}, pfix(){SES.fix=!SES.fix;drawPlayer()},
 pback(){setup(SES.i)},
 pvar(b){const{it}=cur(),v=variants(it.ex,it.logId)[b.dataset.i];it.reps=v.r;it.k=v.k;it.est=0;if(v.lo&&!(it.sets>=v.lo&&it.sets<=v.hi))it.sets=v.lo;keepS();drawPlayer()},
 psets(b){cur().it.sets=+b.dataset.v;keepS();press(b);syncSetup()}, prest(b){cur().it.rest=+b.dataset.v;keepS();press(b)},
 pok(){const{it,e}=cur();it.wu=it.warm?warmups(e,it.k):[];it.w=0;it.wd=0;SES.ph=SES.r1>Date.now()?'rest':'ready';SES.go=SES.r1?1:0;keepS();drawPlayer()},
 plib(){q='';filt='miei';SES.lib=1;drawPlayer()}, plibx(){SES.lib=0;drawPlayer()},
 plibadd(b){const id=b.dataset.id;let i=SES.items.findIndex(x=>x.ex===id&&!x.done);if(i<0){SES.items.push(mk(newItem(id)));i=SES.items.length-1}q='';SES.lib=0;setup(i)},
 phow(){SES.how=!SES.how;drawPlayer()},
 pexit(){SES.quit=!SES.quit;drawPlayer()}, pstop(){SES.quit=0;SES.ph='sum';keepS();drawPlayer()},
 pclose(){SES.items.forEach(it=>it.res.length&&logNow(it));SES=null;keepS();clearInterval(timer);lock?.release?.().catch(()=>{});player.innerHTML='';document.documentElement.classList.remove('lock');theme();render();scrollTo(0,0)}
};
const cell=(cls,e,r,j,w)=>{const d=cls.includes('d'),off=SES.ph==='work'&&!cur().warm,what=w?'Riscaldamento':'Serie '+(j+1);
 return`<li class="${cls}"><button data-a="pcell" data-i="${j}" ${w?'data-w="1"':''} ${off?'disabled':''} aria-label="${what}${d?', fatta':cls.includes('x')?', saltata':''}, ${txt(e,r)}"><span><b>${timed(e)?r.r+' s':r.k?nf(r.k):e.kit==='P'?'corpo':'–'}</b>${d?ic('check'):''}${cls.includes('x')?'saltata':timed(e)?(d?'':'serie'):'× '+r.r}</span></button></li>`};
const strip=()=>{const{it,e,n,warm}=cur();return`<ul class="sets n" aria-label="Serie, tocca per cambiare">${it.wu.map((w,i)=>cell('w'+(i===it.w?' c':it.wd?' d':i<it.w?' x':''),e,w,i,1)).join('')}${Array.from({length:it.sets},(_,i)=>{const z=it.sl[i],r=it.res[z];return cell((r?'d':z===-1?'x':i===n&&!warm?'c':'')+(r&&SES.ed===z?' e':''),e,r||{k:it.k,r:it.reps},i)}).join('')}</ul>`};
const syncSetup=()=>{const{it}=cur();player.querySelectorAll('.var').forEach((b,i)=>b.setAttribute('aria-pressed',fits(variants(it.ex,it.logId)[i],it)));const y=$('#why');if(y)y.textContent=whyText(it)};
const whyText=it=>{if(it.est)return'Carico stimato per '+it.reps+' ripetizioni: correggilo se serve.';const z=suggest(it.ex,it.reps,it.sets,it.logId);return z.k>it.k&&/chiuso/.test(z.why)?z.why:''};
const pill=()=>SES.r1>Date.now()?`<p class="pill n">Recupero <b id="clk">${mmss((SES.r1-Date.now())/1000)}</b></p>`:'';
const redrawStrip=()=>{const o=player.querySelector('.sets');if(o)o.outerHTML=strip()};
const bs=(id,v,lab,st)=>`<div><label for="${id}">${lab}</label><input id="${id}" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${esc(nf(num(v)))}"><div><button data-a="st" data-t="${id}" data-d="${-st}" aria-label="Meno, ${lab}">${ic('minus')}</button><button data-a="st" data-t="${id}" data-d="${st}" aria-label="Più, ${lab}">${ic('plus')}</button></div></div>`;
const duo=(k,r,e)=>`<div class="big ${timed(e)?'one':''}">${timed(e)?'':bs('pk',k,e.kit==='P'?'Zavorra, kg':'Carico, kg',inc(e,k||99))}${bs('pr',r,timed(e)?'Secondi':'Ripetizioni',timed(e)?5:1)}</div>`;
const PC={ready:'var(--bg)',go:'var(--yel)',ask:'var(--yel)',work:'var(--red)',rest:'var(--blue)'};
const theme=c=>{const m=document.querySelector('meta[name=theme-color]');if(m)m.content=c||'#c4122b'};
function drawPlayer(){
 if(!SES){player.innerHTML='';document.documentElement.classList.remove('lock');return} clearInterval(timer);
 const{it,e,warm,step,n}=cur(),ph=SES.ph,label=warm?'Riscaldamento':`Serie ${n+1} di ${it.sets}`;
 let body='',foot='',view=ph;
 if(SES.quit){view='ready';body=`<div style="margin:auto 0"><h1>Vuoi chiudere la seduta?</h1><p style="margin-top:10px">Le serie già fatte restano salvate.</p></div>`;foot=`<button class="btn red" data-a="pstop">Chiudi seduta</button><button class="btn line" data-a="pexit">Continua ad allenarti</button>`}
 else if(SES.lib){view='ready';body=`<h1 style="margin-top:4px">Scegli un esercizio</h1>${finder(2)}`;foot=`<button class="btn line" data-a="plibx">Indietro</button>`}
 else if(ph==='setup'){
  view='ready';const V=variants(it.ex,it.logId);
  body=`${pill()}<h1 style="margin-top:4px">${esc(e.name)}</h1>
  ${V.length?`<h3 style="margin-top:14px">${V.length>1?'Quale fai oggi?':'L’ultima volta'}</h3><div class="vars">${V.map((v,i)=>`<button class="var" data-a="pvar" data-i="${i}" aria-pressed="${fits(v,it)}"><span>${v.lo?(v.lo===v.hi?v.lo:v.lo+'–'+v.hi)+(v.hi===1?' serie':' serie')+(timed(e)?'':' da '+v.r):timed(e)?'Tenuta':v.r+' ripetizioni'}</span><b class="n">${timed(e)?v.r+' s':v.k?nf(v.k)+' kg':'corpo'}</b><small>${fd(v.d)}</small></button>`).join('')}</div>`:`<p style="margin-top:10px"><b>Prima volta.</b> Parti leggero e annota com’è andata.</p>`}
  <h3 style="margin-top:18px">${V.length?'Oppure scegli tu':'Imposta l’esercizio'}</h3>
  <div class="grid"><span>Serie</span>${seg('psets',it.sets,[1,2,3,4].map(n=>[n,n,n+' serie']))}<span>Pausa</span>${seg('prest',it.rest,[1,2,3].map(n=>[n,n+' min']))}</div>
  ${timed(e)?'':`<label class="ck" style="margin-top:4px"><input type="checkbox" id="pwarm" ${it.warm?'checked':''}>Serie di riscaldamento</label>`}
  <p id="why" style="font-weight:650">${esc(whyText(it))}</p>`;
  foot=`${duo(it.k,it.reps,e)}<button class="btn red" data-a="pok">Conferma</button>`}
 else if(ph==='next'){
  const run=SES.r1>Date.now(),L=SES.last,r=L&&it.res[L.n],Q=left(),E=exs(); view=run?'rest':'go';
  body=`<div class="lab"><span>${run?'Recupero':'Tocca a te'}</span></div>${run?`<p class="clock mid n" id="clk" role="timer">3:00</p>`:''}
  <h1 style="margin-top:${run?14:0}px">${it.done?esc(e.name)+': finito':'Cambia esercizio'}</h1>
  ${r?`<div class="lab"><span class="n">Ultima serie: ${txt(e,r)}</span><button class="lnk" style="align-self:center" data-a="pfix" aria-expanded="${!!SES.fix}">${SES.fix?'Chiudi':'Correggi'}</button></div>${SES.fix?duo(r.k,r.r,e):''}`:''}
  <h2 style="margin-top:18px">Cosa fai adesso?</h2><ul class="nx">${Q.map(([x,i])=>{const y=E.get(x.ex)||ex(x.ex);return`<li><button data-a="pgoto" data-i="${i}"><span><b>${esc(y.name)}</b>${gname(y.group)}${x.res.length?` · ${x.res.length} di ${x.sets} serie fatte`:''}</span>${ic('next')}</button></li>`}).join('')}</ul>`;
  foot=`<button class="btn line" data-a="plib">${ic('plus')}Altro esercizio</button>`}
 else if(ph==='ready'){
  view=SES.go?'go':'ready'; const l=lastLog(it.ex,it.logId),first=!it.w&&!n, old=l?.d?daysAgo(l.d):0;
  body=`<div class="lab"><span>${label}</span>${warm?`<button class="lnk" style="align-self:center" aria-label="Salta il riscaldamento" data-a="pnowarm">Salta</button>`:''}</div><h1>${esc(e.name)}</h1>${strip()}
  ${first||!warm&&!n?`<p style="margin-top:12px">${l?`<b>Ultima volta: <span class="n">${txt(e,best(l))}</span></b>, ${nset(l)}, ${old>90?old+' giorni fa. Se eri fermo, parti più leggero.':fd(l.d)}`:'<b>Prima volta.</b> Parti leggero e annota com’è andata.'}</p>`:''}
  ${it.why&&!n&&(first||!warm)?`<p style="margin-top:6px;font-weight:650" id="why">${esc(it.why)}</p>`:''}
  <ul class="tips" style="margin-top:10px">${[e.memo,...e.tips].filter(Boolean).slice(0,3).map(t=>`<li>${ic('check')}${esc(t)}</li>`).join('')}${e.errs[0]?`<li>${ic('warn')}<span><b>Errore comune:</b> ${esc(e.errs[n%e.errs.length])}</span></li>`:''}</ul>
  <button class="lnk" data-a="phow" aria-expanded="${!!SES.how}">${SES.how?'Nascondi esecuzione':'Come si fa'}</button>${n||it.w?'':`<button class="lnk" data-a="pback">Modifica serie e pausa</button>`}${SES.how?`<p>${esc(e.how||'Nessuna descrizione per questo esercizio.')}</p>`:''}`;
  if(SES.ed!=null){const r=it.res[SES.ed];foot=`<h3>Correggi la serie ${it.sl.indexOf(SES.ed)+1}</h3>${duo(r.k,r.r,e)}<button class="btn ink" data-a="pedok">Fatto</button>`}
  else foot=`${duo(step.k,step.r,e)}<button class="btn ${SES.go?'ink':'red'}" data-a="pgo">Inizia ${warm?'riscaldamento':'serie'}</button>`}
 else if(ph==='work'){
  if(SES.asked)view='ask'; const c=[e.memo,...e.tips].filter(Boolean);
  body=`<div class="lab"><span>${label}${SES.asked?'':' · '+esc(e.name)}</span></div><p class="now n">${SES.asked?'Hai finito la serie?':timed(e)?it.reps+' secondi':txt(e,step)}</p>${strip()}<p class="clock n" id="clk" role="timer">0:00</p><p class="cue">${SES.asked?'Fai partire il recupero, così non resti fermo.':esc(c[(it.w+n)%(c.length||1)]||'')}</p>`;
  foot=SES.asked?`<button class="btn xl ink" data-a="pend">Finita adesso</button><div class="row2" style="flex-wrap:nowrap"><button class="btn line s" style="flex:1;padding:0 8px" data-a="pend0">Finita al primo avviso</button><button class="btn line s" style="flex:1;padding:0 8px" data-a="pmore">Ancora 30 secondi</button></div>`:`<button class="btn white xl" data-a="pend">Serie finita</button>`}
 else if(ph==='rest'){
  const L=SES.last,p=L&&SES.items[L.i],pe=p&&ex(p.ex),r=p?.res[L.n];
  body=`<div class="lab"><span>Recupero</span></div><p class="clock n" id="clk" role="timer">3:00</p>
  <div style="margin:14px 0 auto"><p>Poi, ${label.toLowerCase()}</p><h2 style="font-size:22px">${esc(e.name)}</h2>${strip()}</div>`;
  foot=`${L?`<h3>${SES.ed!=null?'Correggi la serie '+(p.sl.indexOf(SES.ed)+1):`Serie fatta in ${r.s} s. Com’è andata?`}</h3>${duo(r.k,r.r,pe)}`:''}<div class="row2" style="flex-wrap:nowrap"><button class="btn line" style="flex:1" data-a="padd">+30 s</button><button class="btn white" style="flex:1.6" data-a="pskip">Sono pronto</button></div>`}
 else{
  view='ready';const did=SES.items.filter(i=>i.res.length),vol=did.reduce((s,i)=>s+i.res.reduce((a,r)=>a+r.k*r.r,0),0),L=SES.last,p=L&&SES.items[L.i],r=p?.res[L.n];
  body=`<h1 style="margin-top:8px">${did.length?'Seduta finita':'Nessuna serie registrata'}</h1>${did.length?`<p style="margin-top:8px">${Math.max(1,Math.round((Date.now()-SES.t)/60000))} minuti, ${did.reduce((s,i)=>s+i.res.length,0)} serie${vol?', '+nf(vol)+' kg in totale':''}.</p>`:''}
    <ul class="list" style="margin-top:20px">${did.map(i=>{const x=ex(i.ex),o=lastLog(i.ex,i.logId),b=best({sets:i.res}),ob=o&&best(o);const up=ob&&!timed(x)&&b.k>ob.k?`+${nf(b.k-ob.k)} kg`:ob&&b.k===ob.k&&b.r>ob.r?`+${b.r-ob.r}${timed(x)?' s':' rip.'}`:'';return`<li class="it"><span><b>${esc(x.name)}</b><span class="dim sm n">${i.res.map(r=>`${txt(x,r)} in ${r.s} s`).join(' · ')}</span></span>${up?`<span class="v n" style="color:var(--redt)">${up}<small>sull’ultima</small></span>`:''}</li>`}).join('')}</ul>`;
  foot=`${r?`<h3>Ultima serie, ${esc(ex(p.ex).name)}</h3>${duo(r.k,r.r,ex(p.ex))}`:''}<button class="btn red" data-a="pclose">${did.length?'Salva e chiudi':'Chiudi'}</button><button class="btn line s" data-a="plib">${ic('plus')}Aggiungi un altro esercizio</button>`}
 const had=player.querySelector('.pl')?.dataset.ph, mv=had!==view;
 document.documentElement.classList.add('lock'); theme({work:'#c4122b',rest:'#0f4cc4',go:'#ffc71f',ask:'#ffc71f'}[view]||getComputedStyle(document.body).backgroundColor);
 player.innerHTML=`<div class="under" style="background:${PC[had]||'transparent'}"></div><div class="pl ${mv?'in':''}" data-ph="${view}" role="dialog" aria-label="Seduta di allenamento"><div class="fill" id="fill"></div>
 ${ph==='sum'?`<div class="ptop" style="min-height:20px"></div>`:`<div class="ptop"><button class="ib" data-a="pexit" aria-label="Chiudi seduta">${ic('x')}</button><span>${ph==='next'?SES.items.filter(x=>x.done).length+' di '+SES.items.length+' esercizi fatti':'Esercizio '+(SES.items.filter(x=>x.done).length+1)+' di '+SES.items.length}</span>${(ph==='ready'||ph==='setup')&&!SES.quit&&!SES.lib?`<button class="lnk" style="align-self:center;padding:0 12px" data-a="pnext" aria-label="Cambia esercizio">Cambia</button>`:''}</div>`}
 <div class="pbody">${body}</div><div class="pfoot">${foot}</div></div>`;
 if(['work','rest','next','setup'].includes(ph)&&!SES.lib||SES.lib&&SES.r1>Date.now()){tick();timer=setInterval(tick,250)}
}
function tick(){
 if(SES&&!SES.quit&&(SES.ph==='next'||SES.ph==='setup'||SES.lib)&&SES.r1){const s=(SES.r1-Date.now())/1000,c=$('#clk'),f=$('#fill');
  if(s>0){if(c)c.textContent=mmss(Math.ceil(s));if(f&&SES.ph==='next'&&!SES.lib)f.style.transform=`scaleY(${Math.min(1,s*1000/(SES.r1-SES.r0))})`}
  else if(!SES.fired){SES.fired=1;keepS();alertMe('Recupero finito',SES.ph==='setup'?ex(SES.items[SES.i].ex).name:'Scegli il prossimo esercizio.',1175);if(!SES.lib&&document.activeElement?.tagName!=='INPUT')drawPlayer();else c?.parentNode.remove()}
  return} if(!SES||SES.quit)return; const c=$('#clk'),f=$('#fill'),now=Date.now();
 if(SES.ph==='work'){const s=(now-SES.t0)/1000,L=lim();if(c)c.textContent=mmss(Math.floor(s));if(f)f.style.transform=`scaleY(${SES.asked?0:Math.min(1,s/L)})`;
  if(s>=SES.askAt){SES.asked=(SES.asked||0)+1;if(SES.asked===1)SES.first=SES.askAt;SES.askAt=s+20;keepS();if(SES.asked<=6)alertMe(timed(cur().e)?'Obiettivo raggiunto':'Hai finito la serie?','Apri l’app e fai partire il recupero.');if(SES.asked===1)drawPlayer()}}
 else if(SES.ph==='rest'){const s=(SES.r1-now)/1000;if(c)c.textContent=mmss(Math.ceil(s));if(f)f.style.transform=`scaleY(${Math.max(0,Math.min(1,s*1000/(SES.r1-SES.r0)))})`;
  if(s<=0&&!SES.fired){SES.fired=1;const x=cur();alertMe('Recupero finito',x.e.name+': '+txt(x.e,x.step),1175);SES.ph='ready';SES.go=1;SES.last=null;keepS();drawPlayer()}}
}
if(!window.GHISA_CLOUD&&'serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').then(()=>navigator.serviceWorker.ready).then(r=>sw=r).catch(()=>{});
window.claude?.hot?.snapshot?.(()=>({nav,form,stack}));
{const h=window.claude?.hot,s=d=>{if(d?.nav){nav=d.nav;form=d.form;stack=d.stack||[];render()}};h?.ready?h.ready(s):s(h?.data)}
boot();
}
