import {validateDeck,schedule,studyQueue,parseTable,rowsToCards,parseList,parsePasted,toCsv,toTabText,cleanImage,cleanDrawField,LIBRARY_IMAGE} from './flashcards-core.js';
// Knox's own drawing (a math picture or an icon tile), shown when a card has no photo.
const drawSvg=c=>cleanImage(c).image?'':(globalThis.KnoxDraw?.svg(c?.draw)||'');
const drawHtml=(c,cls)=>{const svg=drawSvg(c);return svg?`<div class="${cls} fc-draw">${svg}</div>`:'';};
// A math drawing shows the card's numbers: change them and the drawing goes.
const numbersIn=c=>[c?.front,c?.back].join(' ').match(/\d+(\.\d+)?/g)?.join(',')||'';
const panel=document.createElement('section'); panel.id='flashcardsPanel'; panel.hidden=true;
panel.setAttribute('aria-label','Flashcards'); document.querySelector('#chatAndInput').append(panel);
// Backdrop layer (stays put; draws the Knox circles in CSS) + scrolling
// content layer on top.
const decor=document.createElement('div'); decor.className='fc-decor'; decor.setAttribute('aria-hidden','true');
const view=document.createElement('div'); view.className='fc-scroll';
// Toast floats over the top of the panel (outside the scrolling layer), so it
// can fade away without shifting the page.
const toast=document.createElement('div'); toast.className='fc-toast'; toast.setAttribute('role','status');
let toastTimer=0;
const hideToast=()=>{clearTimeout(toastTimer);toast.classList.remove('show');};
toast.addEventListener('click',hideToast);
// Screen-reader-only announcements (e.g. the answer after a flip): read aloud,
// never shown — the visible toast is for real messages only.
const announcer=document.createElement('div'); announcer.className='fc-sr'; announcer.setAttribute('aria-live','polite');
const announce=t=>{announcer.textContent='';setTimeout(()=>{announcer.textContent=t;},50);};
panel.append(decor,view,toast,announcer);
let decks=[], identity='', session=null, editing=null, dirty=false;
let generationVersion=0;
// Bumped when the account changes or Flashcards closes, so a file still being read
// then (even if you switch back to the same account) is dropped.
let documentReadVersion=0;
const key=()=>`knox.flashcards.v1.${window.currentUser?.uid || 'guest'}`;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Deck stickers cycle through the same four colors as the topic chips.
const FLAVORS=['orange','green','blue','purple'], ICONS=['🧠','📚','💡','⭐'];
const FOX='/knox-logo-square.jpg?v=fox3';
// A deck keeps its color/emoji even when others are added, edited or deleted.
const flavorOf=id=>{let h=0;for(const ch of String(id))h=(h*31+ch.charCodeAt(0))>>>0;return h%4;};
let pendingMessage='';

function load(){ identity=key(); session=null; editing=null; dirty=false; try{const raw=JSON.parse(localStorage.getItem(identity)||'[]'); if(!Array.isArray(raw))throw Error(); decks=raw.filter(d=>{try{validateDeck(d);return typeof d.id==='string';}catch{return false;}});}catch{decks=[];pendingMessage='Saved decks could not be read. Import a backup to recover them.';} }
function save(next){try{stamp(decks,next);localStorage.setItem(identity,JSON.stringify(next));decks=next;schedulePush();return true;}catch(err){message(/quota/i.test(err?.name+' '+err?.message)?'Your browser’s storage for Knox is full. Remove some of your own uploaded pictures, or export and delete old decks, then try again.':'Your browser could not save. Export your decks before closing this page.');return false;}}

// ── Decks in the student's account (window.knoxDeckStore in app.html) ──
// This browser keeps the decks (fast, works offline). Every change is
// stamped and sent to the account a moment later, and opening Flashcards
// pulls the account's decks: the newer copy of each deck wins, so decks
// follow the student to any device. A deleted deck leaves a marker so
// other devices drop it too. Guests' decks stay on this device.
const SYNC_LIMIT=900000; // one deck record stays under Firestore's 1 MB
const IS_DATA_IMAGE=/^data:/;
const delKey=()=>identity+'.deleted';
const syncUid=()=>window.currentUser?.uid||'';
let syncTimer=0, syncWarned=false;
const dirtyIds=new Set();
function deletedMap(){try{return JSON.parse(localStorage.getItem(delKey())||'{}')||{};}catch{return {};}}
function setDeleted(m){try{localStorage.setItem(delKey(),JSON.stringify(m));}catch{}}
// Called by save(): stamp the decks that changed, remember the ones deleted.
function stamp(prev,next){
  const before=new Map(prev.map(d=>[d.id,JSON.stringify(d)])), now=Date.now();
  // createdAt keeps the deck list in the same order on every device.
  for(const d of next){if(!d.createdAt)d.createdAt=d.updatedAt||now;if(before.get(d.id)!==JSON.stringify(d)){d.updatedAt=now;dirtyIds.add(d.id);}before.delete(d.id);}
  if(before.size){const m=deletedMap();for(const id of before.keys()){m[id]=now;dirtyIds.add(id);}setDeleted(m);}
}
function schedulePush(){if(!syncUid()||!window.knoxDeckStore)return;clearTimeout(syncTimer);syncTimer=setTimeout(pushDecks,2000);}
// A deck too big for one record goes without the pictures uploaded from this
// device (each device keeps its own); if it's still too big it stays local.
function packDeck(d){
  let data=JSON.stringify(d);
  if(data.length>SYNC_LIMIT)data=JSON.stringify({...d,cards:d.cards.map(c=>{if(!IS_DATA_IMAGE.test(c.image||''))return c;const{image,imageCredit,...rest}=c;return{...rest,localImage:true};})});
  if(data.length>SYNC_LIMIT){if(!syncWarned){syncWarned=true;message(`“${d.title}” is too big to save to your account, so it stays on this device. Export it to keep a backup.`);}return null;}
  return{data,title:d.title.slice(0,100),updatedAt:d.updatedAt||Date.now()};
}
async function pushDecks(){
  const uid=syncUid();
  if(!uid||!window.knoxDeckStore||identity!==key()||!dirtyIds.size)return;
  const ids=[...dirtyIds];dirtyIds.clear();
  const del=deletedMap();
  for(const id of ids){
    try{
      const d=decks.find(x=>x.id===id);
      if(d){const value=packDeck(d);if(value)await window.knoxDeckStore.put(uid,id,value);}
      else if(del[id])await window.knoxDeckStore.put(uid,id,{deleted:true,updatedAt:del[id]});
    }catch{dirtyIds.add(id);} // offline or signed out: try again on the next change or visit
  }
}
// → true when this device's decks changed.
async function pullDecks(){
  const uid=syncUid(), mine=identity;
  if(!uid||!window.knoxDeckStore)return false;
  let remote;try{remote=await window.knoxDeckStore.list(uid);}catch{return false;}
  if(mine!==identity||uid!==syncUid())return false;
  const del=deletedMap(), next=decks.slice(), seen=new Set();
  let changed=false;
  for(const r of remote){
    seen.add(r.id);
    const i=next.findIndex(d=>d.id===r.id), local=next[i], localTime=local?.updatedAt||0;
    if(r.deleted){if(local&&localTime<=r.updatedAt){next.splice(i,1);changed=true;}continue;}
    if((del[r.id]||0)>=r.updatedAt)continue; // deleted on this device after that save
    if(local&&localTime>=r.updatedAt){if(localTime>r.updatedAt)dirtyIds.add(r.id);continue;}
    let deck;try{deck=JSON.parse(r.data);validateDeck(deck);if(deck.id!==r.id)throw Error();}catch{continue;}
    // Pictures uploaded on this device that the account copy left out: keep them.
    deck.cards=deck.cards.map(c=>{if(!c.localImage)return c;const{localImage,...rest}=c;const m=local?.cards.find(x=>x.front===c.front&&IS_DATA_IMAGE.test(x.image||''));return m?{...rest,image:m.image,...(m.imageCredit?{imageCredit:m.imageCredit}:{})}:rest;});
    if(i>=0)next[i]=deck;else next.push(deck);
    changed=true;
  }
  // Decks only on this device (made before syncing, or offline): send them up.
  for(const d of next)if(!seen.has(d.id)){if(!d.updatedAt)d.updatedAt=Date.now();dirtyIds.add(d.id);}
  if(changed){try{localStorage.setItem(identity,JSON.stringify(next));decks=next;}catch{changed=false;}}
  schedulePush();
  return changed;
}

// Messages show as a toast pinned to the top of the panel.
// Success messages fade after a few seconds, errors stay a little longer;
// clicking the message dismisses it right away.
function message(t,kind=''){clearTimeout(toastTimer);if(!t){hideToast();return;}toast.textContent=t;toast.className='fc-toast show'+(kind?' '+kind:'');toastTimer=setTimeout(hideToast,kind==='ok'?3500:6500);}
function btn(label,action,{cls='',attrs=''}={}){return `<button type="button" class="fc-btn ${cls}" data-action="${action}" ${attrs}>${label}</button>`;}
// Badge text with a Fall-mode variant (seasonal.css shows one or the other).
const badge=(normal,fall)=>`<span class="fc-badge"><span class="season-hide">${normal}</span><span class="season-only">${fall}</span></span>`;
// center: sit in the middle of the screen when the content is short (like the
// Ask Knox welcome screen); long content still starts at the top and scrolls.
// Which way-in screen this is (make → orange, create → green, import → blue),
// so its buttons wear that card's color; other screens are Flashcards green.
let nextWay='';
function frame(head,body,center=false){
  hideToast();
  // Between cards (and when flipping) the review keeps your place instead of
  // jumping back to the top, so the buttons stay where your eyes are.
  const studying=!!session&&!!view.querySelector('.fc-stage'), keep=view.scrollTop;
  panel.dataset.way=nextWay;nextWay='';
  view.innerHTML=`<div class="fc-wrap${center?' center':''}">${head?`<header class="fc-head">
    <div class="fc-badges">${head.badge||''}</div>
    <h1 class="fc-title" tabindex="-1">${head.title}</h1>${head.sub?`<p class="fc-sub">${head.sub}</p>`:''}</header>`:''}${body}</div>`;
  view.scrollTop=studying&&session&&view.querySelector('.fc-stage')?keep:0;
}

// ── Make with Knox (AI-written decks) ───────────────────────────────────────
const makeOpts={request:'',count:10,style:'qa',difficulty:'mixed',upgrade:false,files:[],reading:false};
// Setting: let Knox add pictures to new decks automatically (remembered on this device).
const PICS_KEY='knox.flashcards.autoPictures';
const autoPictures=()=>{try{return localStorage.getItem(PICS_KEY)!=='off';}catch{return true;}};
const setAutoPictures=on=>{try{localStorage.setItem(PICS_KEY,on?'on':'off');}catch{}};
const EXAMPLES=[
  ['🍎','Sophomore · Newton’s laws','I’m a sophomore in physics learning Newton’s three laws of motion'],
  ['🧬','AP Bio · cell respiration','AP Biology: cellular respiration — glycolysis, Krebs cycle and the electron transport chain'],
  ['🏛️','8th grade · the Constitution','8th grade civics: the U.S. Constitution, the three branches and checks and balances'],
  ['🫀','Nursing · the heart','College nursing student: anatomy of the heart and the path of blood flow'],
];
const isPlus=()=>['super','max','plus'].includes(window.userPlan)||window.userComped===true;
const EVERYONE=true; // launched Nov 1: everyone can use Flashcards
// Making a deck with Knox: Knox Plus is unlimited (up to 20 cards); free
// accounts spend DECK_COST credits per deck, up to FREE_MAX cards (the server
// in api/generate-flashcards.js enforces both).
const DECK_COST=2, FREE_MAX=10;
// January: with the study bar a deck uses 10% of the Free bar (12% from photos
// or notes) — about 2% of Knox Plus's bar, which is 5 times bigger.
// Signed-out visitors see study-bar wording too, like the rest of the January app.
// A deck is 10% of the Free bar whatever its size, 12% from photos or notes (api/_bar.js); Plus has 5 bars' worth.
const guest=()=>!window.currentUser, onBar=()=>!!window._knoxBar||guest(), barCost=(notes=false)=>window._knoxBar?.tier==='plus'?'about 2% of your bar':notes?'12% of your bar':'10% of your bar';
// Knox's Board Game (January): a deck or a quiz counts as studying, like a question (board.js earned()).
const studyDay=(t=new Date())=>`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`, boardRoll=d=>{if(d?.boardRoll)window.knoxBoard?.earned?.(d);};
// Plan limits for decks Knox makes (match api/_plans.js): free 10 cards,
// Knox Plus 15, Mega Knox 40 plus difficulty and two more card styles.
const tierNow=()=>window.userTier||(isPlus()?'plus':'free');
const MAX_CARDS={free:10,plus:15,mega:40}, PHOTO_LIMIT={free:5,plus:5,mega:10}, DOC_CHARS={free:30000,plus:30000,mega:60000};
const tierTag=t=>t==='mega'?'<span class="fc-plus-tag mega">💎 Mega</span>':'<span class="fc-plus-tag">⚡ Plus</span>';
const canSee=()=>EVERYONE||isPlus();
const chip=(label,action,on,attrs='')=>`<button type="button" class="fc-chip${on?' on':''}" data-action="${action}" ${attrs}>${label}</button>`;
function makeView(){
  generationVersion++;stopQuiz();session=null;editing=null;dirty=false;importNote=null;
  const plus=isPlus(), tier=tierNow(), mega=tier==='mega';
  if(makeOpts.count>MAX_CARDS[tier])makeOpts.count=MAX_CARDS[tier];
  if(!mega){if(['fill','tf'].includes(makeOpts.style))makeOpts.style='qa';makeOpts.difficulty='mixed';}
  nextWay='make';frame({badge:'<span class="fc-badge">✨ Make with Knox</span>',title:'Tell Knox what <span class="accent">you’re studying.</span>',
    sub:'Say your grade or class and the topic. Knox writes the cards at your level — you can edit them before you save.'},
   `<div class="fc-topbar fc-make-top">${learnReturn&&learnReturn.uid===window.currentUser?.uid?btn('← Learn lesson','learn-return',{cls:'ghost'}):''}${btn('← Decks','back',{cls:'ghost'})}</div>
    <div class="fc-make">
      <label class="fc-field-label" for="fcMakeReq">What are you studying?</label>
      <textarea class="fc-textarea" id="fcMakeReq" rows="4" maxlength="4000" placeholder="I’m a sophomore in physics learning Newton’s laws of motion">${esc(makeOpts.request)}</textarea>
      <div class="fc-doc-row">${makeOpts.files.map((f,i)=>`<span class="fc-doc-chip">${f.kind==='photo'?'🖼️':'📄'} <span>${esc(f.name)}${f.truncated?' · first part':''}</span><button type="button" class="fc-doc-x" data-action="doc-clear" data-index="${i}" aria-label="Remove ${esc(f.name)}">✕</button></span>`).join('')}
        ${makeOpts.reading?btn('Reading file…','doc-pick',{cls:'small',attrs:'disabled'}):makeOpts.files.length<MAX_MAKE_FILES?btn(makeOpts.files.length?'+ Add another':'📎 Add your notes, slides or photos','doc-pick',{cls:'small'}):''}
        <input type="file" id="fcDocInput" accept="${MAKE_ACCEPT}" multiple hidden></div>
      <p class="fc-doc-hint">PDF, Word, PowerPoint, text files or photos of your notes (up to ${PHOTO_LIMIT[tier]}) — or drag them here.</p>
      <div class="fc-examples">${EXAMPLES.map(([ic,label,text])=>chip(`${ic} ${label}`,'make-example',false,`data-text="${esc(text)}"`)).join('')}</div>
      <div class="fc-make-opts">
        <div><span class="fc-field-label">How many cards?</span><div class="fc-chips">${[10,15,20,30,40].map(n=>n>MAX_CARDS[tier]?chip(`${n} ${tierTag(n>MAX_CARDS.plus?'mega':'plus')}`,'upgrade',false,`title="${n>MAX_CARDS.plus?'Mega Knox makes decks up to 40 cards':'Knox Plus makes decks up to 15 cards'}"`):chip(String(n),'make-count',makeOpts.count===n,`data-count="${n}"`)).join('')}</div></div>
        <div><span class="fc-field-label">Card style</span><div class="fc-chips">${chip('Question → answer','make-style',makeOpts.style==='qa','data-style="qa"')}${chip('Term → definition','make-style',makeOpts.style==='term','data-style="term"')}${[['fill','Fill in the blank'],['tf','True or false']].map(([id,label])=>mega?chip(label,'make-style',makeOpts.style===id,`data-style="${id}"`):chip(`${label} ${tierTag('mega')}`,'upgrade',false,'title="Mega Knox: more card styles"')).join('')}</div></div>
        <div><span class="fc-field-label">Difficulty</span><div class="fc-chips">${[['mixed','Mixed'],['easy','Easy'],['medium','Medium'],['hard','Hard']].map(([id,label])=>mega||id==='mixed'?chip(label,'make-difficulty',makeOpts.difficulty===id,`data-difficulty="${id}"`):chip(`${label} ${tierTag('mega')}`,'upgrade',false,'title="Mega Knox: choose the difficulty"')).join('')}</div></div>
      </div>
      <label class="fc-switch"><input type="checkbox" id="fcAutoPics"${autoPictures()?' checked':''}><span class="fc-switch-track" aria-hidden="true"></span><span><b>Add pictures automatically</b><small>Every card gets a picture: a real photo or diagram, a drawing Knox makes for math, or one of Knox’s icons. You can always change or remove a picture.</small></span></label>
      ${makeOpts.upgrade?`<div class="fc-upsell">${mega?'⚡':'💎'} <span>${tier==='plus'?'<b>Mega Knox</b> makes decks up to 40 cards, with difficulty, more card styles and up to 10 photos.':'Make more and bigger decks with <b>Knox Plus</b> (40 a day, up to 15 cards each) or <b>Mega Knox</b> (100 a day, up to 40 cards, fully customizable).'}</span>${btn('See the plans','upgrade',{cls:'small'})}</div>`:''}
      <div class="fc-toolbar" style="margin-top:20px">${btn(onBar()&&!mega?`✨ Make my deck · ${barCost(makeOpts.files.length>0)}`:plus?'✨ Make my deck':`✨ Make my deck · ${DECK_COST} credits`,'make-go',{cls:'primary'})}</div>
      <p class="fc-cost">${mega?'💎 Mega Knox — up to 100 AI decks a day, up to 40 cards each, any style and difficulty.':onBar()?(plus?'⚡ Knox Plus — up to 15 cards each. A deck uses about 2% of your study bar.':`Uses 10% of your study bar (12% from photos or notes) · up to ${FREE_MAX} cards · <b>Mega Knox</b> has no bar — try it free for 3 days.`):plus?'⚡ Knox Plus — up to 40 AI decks a day, up to 15 cards each.':`Uses ${DECK_COST} of your daily credits · up to ${FREE_MAX} cards · <b>Knox Plus</b> makes up to 40 decks a day.`}</p>
      <p class="fc-note" style="margin-top:14px">Knox can make mistakes — read the cards over before you study them.</p>
    </div>`,true);
  panel.querySelector('#fcMakeReq')?.focus();
}
// "Try a sample deck": Knox writes a brand-new deck on a random school topic —
// random size, card style and pictures on or off — and saves it right away.
const SAMPLE_TOPICS=['Middle school science: the planets of the solar system','High school biology: parts of the cell and what they do','U.S. history: the American Revolution','World geography: capital cities of Europe','Spanish 1: common everyday verbs','Chemistry: the first 20 elements of the periodic table','Art history: famous paintings and who painted them','Human anatomy: the major bones of the body','Earth science: rocks, minerals and the rock cycle','Physics: Newton’s three laws of motion','Literature: Shakespeare’s most famous plays','Music: instruments of the orchestra','Ancient Egypt: pharaohs, pyramids and daily life','Biology: how animals are classified','Geometry: shapes, angles and area formulas','Economics: supply, demand and markets','Computer science: basic programming ideas','Earth science: weather and climate','World history: key events of World War II','Greek mythology: the Olympian gods','Human body: the major organs and what they do','History of science: famous inventors and their inventions','Marine biology: animals of the ocean','Earth science: volcanoes and earthquakes','U.S. government: the three branches and checks and balances','French 1: greetings and everyday phrases','Paleontology: famous dinosaurs','Space exploration: famous missions and astronauts','Health: nutrition and the food groups','Ecology: ecosystems and food chains','World landmarks: famous buildings and where they are','Algebra 1: key vocabulary and rules'];
const pick=list=>list[Math.floor(Math.random()*list.length)];
async function sampleDeck(){
  const user=window.currentUser;
  if(!user?.getIdToken){message('Sign in to try a sample deck.');window.openAuthModal?.();return;}
  const owner=key(),version=++generationVersion;
  const options={request:pick(SAMPLE_TOPICS),count:pick([10,15,20]),style:pick(['qa','term']),pictures:Math.random()<0.5,localDay:studyDay()};
  nextWay='make';frame(null,`<div class="fc-loading"><img src="${FOX}" alt=""><h2>Knox is picking a surprise deck…</h2><p class="fc-sub">A random topic, ${options.count} cards${options.pictures?', with pictures':''}. This takes a few seconds.</p><div class="fc-dots"><span></span><span></span><span></span></div><div class="fc-toolbar" style="margin-top:18px">${btn('Cancel','back',{cls:'ghost small'})}</div></div>`,true);
  let data={},ok=false;
  try{
    const token=await user.getIdToken();
    if(version!==generationVersion||owner!==key())return;
    const r=await fetch('/api/generate-flashcards',{method:'POST',signal:AbortSignal.timeout(60000),headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(options)});
    data=await r.json().catch(()=>({}));ok=r.ok;
  }catch{data={error:'Couldn’t reach Knox. Check your connection and try again.'};}
  if(version!==generationVersion||owner!==key())return;
  if(!ok||!Array.isArray(data.cards)){home();message(data.error||'Knox couldn’t make a sample deck. Please try again.');return;}
  let deck;
  try{
    const cards=data.cards.map(c=>({front:c.front,back:c.back,...cleanImage(c),...(cleanImage(c).image?{}:cleanDrawField(c)),...(typeof c.imageTopic==='string'&&c.imageTopic.trim()?{imageTopic:c.imageTopic.trim().slice(0,120)}:{})}));
    const valid=validateDeck({title:data.title||'Sample deck',cards});
    deck={id:crypto.randomUUID(),title:valid.title,cards:valid.cards.map((c,i)=>({...c,...(cards[i].imageTopic?{imageTopic:cards[i].imageTopic}:{})}))};
  }catch{home();message('Knox couldn’t make a sample deck. Please try again.');return;}
  window.updateUsageIndicator?.();boardRoll(data);
  if(save([...decks,deck])){home();message(`Sample deck added: ${deck.title} · ${deck.cards.length} cards. Try Review due!`,'ok');}
}
async function makeDeck(){
  const request=(panel.querySelector('#fcMakeReq')?.value||'').trim();
  makeOpts.request=request;makeOpts.upgrade=false;
  if(makeOpts.reading){message('Still reading your file — one moment.');return;}
  if(request.length<3&&!makeOpts.files.length){message('Tell Knox what you’re studying, or add your notes, slides or photos.');panel.querySelector('#fcMakeReq')?.focus();return;}
  const user=window.currentUser;
  if(!user?.getIdToken){message('Sign in to make decks with Knox.');window.openAuthModal?.();return;}
  const owner=key(), version=++generationVersion;
  const texts=makeOpts.files.filter(f=>f.kind==='text'),photos=makeOpts.files.filter(f=>f.kind==='photo');
  if(photos.length>PHOTO_LIMIT[tierNow()]){message(`Your current plan allows ${PHOTO_LIMIT[tierNow()]} photos. Remove some photos before making this deck.`);return;}
  const options={request,count:makeOpts.count,style:makeOpts.style,difficulty:makeOpts.difficulty,pictures:autoPictures(),localDay:studyDay(),
    ...(texts.length?{document:{name:texts.map(f=>f.name).join(', ').slice(0,200),text:(texts.length===1?texts[0].text:texts.map(f=>`— ${f.name} —\n${f.text}`).join('\n\n')).slice(0,DOC_CHARS[tierNow()])}}:{}),
    ...(photos.length?{images:photos.map(({type,data})=>({type,data}))}:{})};
  nextWay='make';frame(null,`<div class="fc-loading"><img src="${FOX}" alt=""><h2>Knox is writing your cards…</h2><p class="fc-sub">${photos.length||texts.length?'Reading your notes — this can take up to a minute.':'This usually takes 10–30 seconds.'}</p><div class="fc-dots"><span></span><span></span><span></span></div><div class="fc-toolbar" style="margin-top:18px">${btn('Cancel','make-cancel',{cls:'ghost small'})}</div></div>`,true);
  let data={},ok=false;
  try{
    const token=await user.getIdToken();
    if(version!==generationVersion||owner!==key())return;
    const r=await fetch('/api/generate-flashcards',{method:'POST',signal:AbortSignal.timeout(60000),headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(options)});
    data=await r.json().catch(()=>({}));ok=r.ok;
  }catch{data={error:'Couldn’t reach Knox. Check your connection and try again.'};}
  if(version!==generationVersion||owner!==key())return;
  if(!ok||!Array.isArray(data.cards)){makeOpts.upgrade=!!data.upgrade;makeView();if(data.care&&window.knoxCare){window.knoxCare.open(data.care);return;}message(data.error||'Knox couldn’t make that deck. Please try again.');return;}
  window.updateUsageIndicator?.(); // the sidebar's credits reflect the deck
  boardRoll(data);
  editing={id:crypto.randomUUID(),title:data.title||'My Knox deck',cards:data.cards.map(c=>({front:c.front,back:c.back,...cleanImage(c),...(cleanImage(c).image?{}:cleanDrawField(c)),...(typeof c.imageTopic==='string'&&c.imageTopic.trim()?{imageTopic:c.imageTopic.trim().slice(0,120)}:{})}))};
  renderEditor();dirty=true;makeOpts.request='';makeOpts.files=[];
  const left=data.bar?` Your study bar is at ${data.bar.pct}%.`:typeof data.creditsLeft==='number'?` You have ${data.creditsLeft} credit${data.creditsLeft===1?'':'s'} left.`:'';
  message(`Knox made ${editing.cards.length} card${editing.cards.length===1?'':'s'}. Read them over, change anything you like, then save!${left}`,'ok');
}

const way=(action,flavor,icon,title,text)=>`<button type="button" class="fc-way" data-action="${action}" data-flavor="${flavor}"><span class="fc-way-icon" aria-hidden="true">${icon}</span><b>${title}</b><span>${text}</span></button>`;
function home(query=''){
  generationVersion++;stopQuiz();
  session=null; editing=null; dirty=false; importNote=null;
  frame({badge:badge('🗂️ Knox Flashcards','🍂 Cozy fall study session'),title:'Practice makes<br><span class="accent">knowing.</span>',
    sub:'Build a deck, try to recall each answer before you flip, and Knox brings back the tricky cards more often.'},
   `<div class="fc-ways${decks.length?' has-decks':''}">
      ${way('make','orange','✨','Make with Knox','Knox writes the cards for you — from a topic, your notes, slides or photos.')}
      ${way('create','green','✏️','Create your own','Type your own cards, add pictures, or paste a list.')}
      ${way('import','blue','📥','Import cards','Bring in cards you’ve already made — from Excel, Google Sheets, another study app or a Knox backup.')}
    </div>
    <div class="fc-toolbar fc-toolbar-quiet">${btn('🌍 Community decks','cm-home',{cls:'small primary fc-cm-entry'})}${btn(guest()?'Sign in to try a sample deck':isPlus()&&!onBar()||tierNow()==='mega'?'Try a sample deck':onBar()?`Try a sample deck · ${barCost()}`:`Try a sample deck · ${DECK_COST} credits`,'sample',{cls:'ghost small'})}${btn('Export all','export-all',{cls:'ghost small',attrs:decks.length?'':'disabled'})}</div>
    <p class="fc-sync-note">${window.currentUser?'☁️ Your decks save to your account, so they follow you to any device.':'Sign in to keep your decks on every device.'}</p>
    ${decks.length?`<div class="fc-search-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input class="fc-search" id="fcSearch" type="search" aria-label="Find a deck" placeholder="Find a deck…" value="${esc(query)}"></div>`:'<div style="height:14px"></div>'}
    <div class="fc-grid" id="fcDecks"></div>
    <p class="fc-note">${window.currentUser?'This browser keeps an offline copy. Account sync resumes when you’re online. Export makes an extra backup.':'Guest decks stay in this browser. Export a backup before clearing browser data.'}</p>`,true);
  renderDecks(query);
  if(pendingMessage){message(pendingMessage);pendingMessage='';}
}
function renderDecks(query){
  const grid=panel.querySelector('#fcDecks');
  const results=[...decks].sort((a,b)=>(b.createdAt||b.updatedAt||0)-(a.createdAt||a.updatedAt||0)) /* newest deck first */.map(d=>[d,flavorOf(d.id)]).filter(([d])=>d.title.toLowerCase().includes(query.toLowerCase()));
  if(!results.length){
    grid.style.display='block';
    grid.innerHTML=decks.length
      ?`<div class="fc-empty"><h2>No matching decks</h2><p class="fc-sub">Try a different word, or clear the search.</p></div>`
      :`<div class="fc-empty fc-empty-start"><img src="${FOX}" alt=""><div><h2>Your next “I know this!” starts here.</h2><p class="fc-sub">Pick a way to make your first deck above, or try the sample to see how studying works.</p></div></div>`;
    return;
  }
  grid.style.display='';
  grid.innerHTML=results.map(([d,i])=>{
    const due=d.cards.filter(c=>!c.due||c.due<=Date.now()).length;
    return `<article class="fc-deck" data-flavor="${FLAVORS[i%4]}">
      <div class="fc-deck-top"><div class="fc-deck-icon" aria-hidden="true">${ICONS[i%4]}</div>
        <div style="min-width:0"><h2 class="fc-deck-name" title="${esc(d.title)}">${esc(d.title)}</h2>
        <div class="fc-pills"><span class="fc-pill">${d.cards.length} card${d.cards.length===1?'':'s'}</span>${due?`<span class="fc-pill due">${due} due</span>`:'<span class="fc-pill done">✓ Caught up</span>'}</div></div></div>
      <div class="fc-deck-actions">${btn('Review due','due',{cls:'primary small',attrs:`data-id="${esc(d.id)}" ${due?'':'disabled'}`})}${btn('Practice all','practice',{cls:'small',attrs:`data-id="${esc(d.id)}"`})}${btn('❓ Quiz me'+(quizReady(d)?'<span class="fc-ready-tag">Ready</span>':''),'quiz',{cls:'small fc-quiz-btn',attrs:`data-id="${esc(d.id)}"${quizReady(d)?' aria-label="Quiz me, ready"':''}`})}</div>
      <div class="fc-deck-more">${btn('Edit','edit',{cls:'ghost small',attrs:`data-id="${esc(d.id)}"`})}${btn('Share','share',{cls:'ghost small',attrs:`data-id="${esc(d.id)}"`})}${btn('Export','export',{cls:'ghost small',attrs:`data-id="${esc(d.id)}"`})}${btn('Delete','delete',{cls:'ghost small danger',attrs:`data-id="${esc(d.id)}"`})}</div>
    </article>`;}).join('');
}

function editor(deck){generationVersion++;stopQuiz();importNote=null;editing=deck?structuredClone(deck):{id:crypto.randomUUID(),title:'',cards:[{front:'',back:''}]};dirty=false;renderEditor();}
// One card row. Only the first card shows example text — repeating it on every
// blank card made new cards look like copies of card 1.
function imageTile(c,i){
  const pic=cleanImage(c).image, drawn=!pic&&drawSvg(c);
  return pic
    ?`<div class="fc-img-tile has-pic" title="${esc(c.imageCredit||'Your picture')}"><button type="button" class="fc-img-open" data-action="pic-open" data-index="${i}" aria-label="Change the picture on card ${i+1}"><img src="${esc(c.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'"></button><button type="button" class="fc-img-del" data-action="pic-remove" data-index="${i}" aria-label="Remove the picture from card ${i+1}">🗑</button></div>`
    :drawn?`<div class="fc-img-tile has-pic" title="Drawn by Knox"><button type="button" class="fc-img-open" data-action="pic-open" data-index="${i}" aria-label="Change the picture on card ${i+1}">${drawHtml(c,'fc-tile-draw')}</button><button type="button" class="fc-img-del" data-action="pic-remove" data-index="${i}" aria-label="Remove the picture from card ${i+1}">🗑</button></div>`
    :`<button type="button" class="fc-img-tile" data-action="pic-open" data-index="${i}" aria-label="Add a picture to card ${i+1}"><span aria-hidden="true">🖼️</span>Image</button>`;
}
function cardRow(c,i){
  const ex=i===0, tile=imageTile(c,i), pic=cleanImage(c).image;
  return `<div class="fc-row">
      <div class="fc-row-head"><span class="fc-num">${i+1}</span>${btn('Remove','remove',{cls:'ghost small danger',attrs:`data-index="${i}" aria-label="Remove card ${i+1}"`})}</div>
      <div class="fc-row-body">${tile}
      <div class="fc-fields"><div><label class="fc-field-label" for="fcFront${i}">Question / term</label><textarea class="fc-textarea" id="fcFront${i}" data-field="front" data-index="${i}" maxlength="2000"${ex?' placeholder="What is photosynthesis?"':''}>${esc(c.front)}</textarea></div>
      <div><label class="fc-field-label" for="fcBack${i}">Answer / definition</label><textarea class="fc-textarea" id="fcBack${i}" data-field="back" data-index="${i}" maxlength="4000"${ex?' placeholder="How plants turn light, water and CO₂ into sugar and oxygen."':''}>${esc(c.back)}</textarea></div></div></div>
      ${pic?`<p class="fc-pic-credit">${c.imageCredit?esc(c.imageCredit):'Your picture'} · shows with the answer</p>`:drawSvg(c)?`<p class="fc-pic-credit">Drawn by Knox · shows with the answer</p>`:''}
      ${picker&&picker.index===i?pickerHtml():''}
    </div>`;
}
// ── Picture picker: search free Wikimedia Commons images for
// what you typed, or upload your own. Every Commons file is freely licensed;
// its creator and license are saved as the credit.
let picker=null; // {index, query, results, loading, error}
const pickerCache=new Map();
function pickerHtml(){
  const p=picker, res=p.results||[];
  return `<div class="fc-picker" role="region" aria-label="Choose a picture">
    <div class="fc-picker-bar"><input class="fc-input" id="fcPicSearch" type="search" placeholder="Search pictures…" value="${esc(p.query)}" aria-label="Search pictures">${btn('Search','pic-search',{cls:'small'})}${btn('Upload your own','pic-add',{cls:'small',attrs:`data-index="${p.index}"`})}${btn('Close','pic-close',{cls:'ghost small'})}</div>
    ${p.loading?'<p class="fc-picker-note">Finding pictures…</p>'
      :p.error?`<p class="fc-picker-note">${esc(p.error)}</p>`
      :res.length?`<div class="fc-picker-grid">${res.map((r,k)=>`<button type="button" class="fc-picker-item" data-action="pic-pick" data-k="${k}" title="${esc(r.credit)}"><img src="${esc(r.thumb)}" alt="${esc(r.title)}" loading="lazy" referrerpolicy="no-referrer"></button>`).join('')}</div><p class="fc-picker-note">Free pictures from Wikimedia Commons — the creator is credited on your card.</p>`
      :p.query?'<p class="fc-picker-note">No pictures found. Try a simpler word, or upload your own.</p>':'<p class="fc-picker-note">Type what you want a picture of.</p>'}
  </div>`;
}
// Understand the card instead of searching its exact words. The topic is what
// the student typed, else the Wikipedia article Knox chose when it wrote the
// card, else a guess from the card's key words. Pictures come from that
// article first (its main picture, then its photos and diagrams — on-topic and
// freely licensed on Commons), then a wider Wikimedia Commons search.
const PIC_STOP=new Set('a an the of is are was were be been to in on at for by with and or what which who whom whose where when why how does do did can could would should will name called define definition explain describe example examples main basic type types kind kinds part parts known as its it this that these those your you i my me we our their they from into about than then there here also not no yes true false most more less many much one two three four five six seven eight nine ten first second third process function role purpose meaning term help helps use used make made give gives different between each other some'.split(' '));
const picWords=t=>[...new Set(String(t||'').toLowerCase().replace(/[^\p{L}\p{N}\s'-]/gu,' ').split(/\s+/).filter(w=>w.length>2&&!PIC_STOP.has(w)))];
const shortPhrase=t=>{const w=picWords(t);return w.length&&w.length<=3?w.join(' '):'';};
const wikiJson=url=>fetch(url,{signal:AbortSignal.timeout(8000)}).then(r=>r.ok?r.json():{});
const stripHtml=t=>String(t||'').replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();
const NOT_A_PICTURE=/logo|icon|symbol|flag|bandera|coat[ _]of[ _]arms|great[ _]seal|question[ _]book|wiki(quote|source|species|books|versity|data|tionary|news)|commons-|padlock|edit-|ambox|portal|disambig|stub|pencil|nuvola|crystal[ _]clear|gnome|oojs|increase|decrease|steady|loudspeaker|sound|audio|\.(ogg|oga|webm|pdf|tif)|lock-|protection|map[ _]marker|location[ _]map|blank[ _]map|signature|folder|text-x|document-|emblem/i;
// Just the creator's name: drop uploader notes, labels and stray symbols.
const cleanArtist=s => String(s || '').replace(/^\s*file:.*?\.(?:jpe?g|png|svg|gif|tiff?|webp)\s*:\s*/i, '').replace(/&amp;?/g, '&').replace(/&quot;?/g, '"').replace(/&#0?39;?/g, "'").replace(/^\s*(.{3,}?)\s*\1\s*$/, '$1').replace(/^unknown( author)?$/i, '').replace(/\s+\.\s.*$|(?<=\p{L}{3})\.\s.*$/u, '').replace(/\b(when using|this image|derivative work|if you use|please credit|cited as)\b.*$/i, '').replace(/^(original|author|photo|image|by|user|w|en|commons)\s*:\s*/i, '').replace(/[^\p{L}\p{N}\s.,:'’&()\/-]/gu, '').replace(/[\s.,;:-]+$/, '').trim().slice(0, 60);
const picCredit=m=>['Wikimedia Commons',cleanArtist(stripHtml(m?.Artist?.value)),stripHtml(m?.LicenseShortName?.value).slice(0,40)].filter(Boolean).join(' · ');
const fileName=t=>stripHtml(t).replace(/^File:/,'').replace(/\.[a-z]+$/i,'');
const W='https://en.wikipedia.org/w/api.php?format=json&origin=*&action=query&redirects=1';
const C='https://commons.wikimedia.org/w/api.php?format=json&origin=*&action=query';
// Rank an article's pictures for a card: main picture and files whose names
// share the card's words first; animal pictures only if the card mentions them.
const ANIMALS=/\b(insects?|bugs?|beetles?|ants?|bees?|spiders?|crabs?|lobsters?|shrimps?|mammoths?|elephants?|dinosaurs?|dogs?|cats?|horses?|cows?|cattle|pigs?|sheep|goats?|birds?|chickens?|ducks?|fish|sharks?|whales?|dolphins?|frogs?|toads?|snakes?|lizards?|turtles?|monkeys?|apes?|gorillas?|chimpanzees?|mice|mouse|rats?|rabbits?|bats?|deer|bears?|lions?|tigers?|wolf|wolves|octopus|squid|worms?|snails?|krill|fly|flies|hawks?|eagles?|owls?|bison|mantis|shrimp)\b/;
const stem=w=>w.length>4?w.replace(/(ing|es|ed|s)$/,''):w;
const FILLER=new Set('the and for with from that this what which who whom how why when where are was were did does has have had its into about than then their there these those your you can could would should will not but all any each other some such only also more most very just one two three four five six seven eight nine ten first second third part parts type types kind main called name known used use make made give gives between during after before over under view english version file'.split(' '));
const nameWords=t=>[...new Set(String(t||'').replace(/^File:/,'').replace(/\.[a-z0-9]+$/i,'').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().split(/[^a-z]+/).filter(w=>w.length>2&&!FILLER.has(w)))];
function rankPictures(list,card,typed){
  const text=[typed,card?.front,card?.back,card?.imageTopic].join(' ').toLowerCase();
  const words=new Set(nameWords(text).flatMap(w=>[w,stem(w)]));
  return list.map((p,i)=>{const n=nameWords(p.file),a=n.join(' ').match(ANIMALS);return {p,i,skip:a&&!text.includes(a[1].replace(/s$/,'')),score:(p.main?1.5:0)+n.filter(w=>words.has(w)||words.has(stem(w))).length};})
    .filter(x=>!x.skip).sort((a,b)=>b.score-a.score||a.i-b.i).map(x=>x.p);
}
async function articlePictures(title){
  const [lead,images]=await Promise.all([
    wikiJson(`${W}&prop=pageimages&piprop=name&titles=${encodeURIComponent(title)}`),
    wikiJson(`${W}&generator=images&gimlimit=40&prop=imageinfo&iiprop=url%7Cextmetadata%7Csize&iiurlwidth=480&titles=${encodeURIComponent(title)}`)]);
  const main='File:'+String(Object.values(lead.query?.pages||{})[0]?.pageimage||'').replace(/_/g,' ');
  let all=Object.values(images.query?.pages||{});
  // Files come back A–Z: on a long article the main picture can be past the first 40.
  if(main!=='File:'&&!all.some(p=>p.title===main))all=[...Object.values((await wikiJson(`${W}&prop=imageinfo&iiprop=url%7Cextmetadata%7Csize&iiurlwidth=480&titles=${encodeURIComponent(main)}`)).query?.pages||{}),...all];
  return all
    .filter(p=>p.imagerepository==='shared'&&!NOT_A_PICTURE.test(p.title)&&!/\.(stl|webm|ogv|mid)$/i.test(p.title)&&(p.imageinfo?.[0]?.width||0)>=150)
    .sort((a,b)=>(b.title===main)-(a.title===main))
    .map(p=>({thumb:String(p.imageinfo[0].thumburl).replace(/\?.*$/,''),title:fileName(p.title),file:p.title,main:p.title===main,credit:picCredit(p.imageinfo[0].extmetadata)}));
}
async function findPictures(typed,card){
  const front=String(card?.front||''), isQuestion=/\?\s*$/.test(front)||/^(what|which|who|where|when|why|how|name|define|list|explain|describe)\b/i.test(front.trim());
  const topicText=typed||card?.imageTopic||(!isQuestion&&shortPhrase(front))||shortPhrase(card?.back)||picWords(front).slice(0,4).join(' ')||picWords(card?.back).slice(0,4).join(' ');
  if(!topicText)return {label:'',results:[]};
  // Knox's chosen article is used as is; anything else goes through Wikipedia's search.
  let titles=[];
  if(!typed&&card?.imageTopic)titles=[card.imageTopic];
  else{
    const context=!typed&&isQuestion&&topicText!==shortPhrase(front)?picWords(front).filter(w=>!topicText.toLowerCase().includes(w)).slice(0,3).join(' '):'';
    titles=((await wikiJson(`${W}&list=search&srlimit=3&srnamespace=0&srsearch=${encodeURIComponent((topicText+' '+context).trim())}`)).query?.search||[]).map(r=>r.title);
  }
  const fromArticles=rankPictures((await Promise.all(titles.slice(0,2).map(t=>articlePictures(t).catch(()=>[])))).flat(),card,typed);
  // Not enough from the articles: fill up with a Commons search.
  let fromCommons=[];
  if(fromArticles.length<8){
    const q=typed||(topicText.split(' ').length<=3?topicText:titles[0])||topicText;
    const commons=await wikiJson(`${C}&generator=search&gsrnamespace=6&gsrlimit=16&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=480&gsrsearch=${encodeURIComponent(q+' filetype:bitmap|drawing')}`).catch(()=>({}));
    fromCommons=Object.values(commons.query?.pages||{}).filter(p=>!NOT_A_PICTURE.test(p.title)).sort((a,b)=>a.index-b.index).map(p=>{const ii=p.imageinfo?.[0]||{};return {thumb:String(ii.thumburl||'').replace(/\?.*$/,''),title:fileName(p.title),credit:picCredit(ii.extmetadata)};});
  }
  const seen=new Set();
  return {label:typed||titles[0]||topicText,results:[...fromArticles,...fromCommons].filter(r=>cleanImage({image:r.thumb}).image&&!seen.has(r.thumb)&&seen.add(r.thumb)).slice(0,12)};
}
async function searchPictures(typed){
  if(!picker)return;
  const card=editing?.cards[picker.index];
  const key=typed?'t:'+typed.trim():'c:'+(card?.imageTopic||'')+'|'+(card?.front||'')+'|'+(card?.back||'');
  picker.error='';
  if(typed!==null&&!typed.trim()){picker.query='';picker.results=[];renderRows();return;}
  if(pickerCache.has(key)){Object.assign(picker,pickerCache.get(key));renderRows();return;}
  picker.loading=true;renderRows();
  const want=picker;
  try{
    const {label,results}=await findPictures(typed?typed.trim():'',card);
    pickerCache.set(key,{query:label,results});
    if(picker!==want)return;
    picker.query=label;picker.results=results;
  }catch{if(picker===want)picker.error='Couldn’t reach Wikimedia right now. Try again, or upload your own picture.';}
  if(picker===want){picker.loading=false;renderRows();}
}
// Redraw just the card list (keeps your scroll position, unlike renderEditor).
function renderRows(){
  panel.querySelector('#fcRows').innerHTML=editing.cards.map(cardRow).join('');
  const n=editing.cards.length;panel.querySelector('#fcCount').textContent=`${n} card${n===1?'':'s'}`;
}
function renderEditor(){
  picker=null; // a fresh editor (or reload) starts with the picture picker closed
  const n=editing.cards.length;
  nextWay='create';frame({badge:badge('✏️ Deck editor','🍂 Deck editor'),title:'Make it <span class="accent">memorable.</span>',
    sub:'One clear question per card, one focused answer. Short cards are easier to remember.'},
   `<div class="fc-topbar">${btn('← Decks','back',{cls:'ghost'})}<div class="fc-topbar-right"><span class="fc-pill" id="fcCount">${n} card${n===1?'':'s'}</span>${btn('Save','save',{cls:'primary small'})}</div></div>
    <div class="fc-deck-title-field"><label class="fc-field-label" for="fcTitle">Deck title</label><input class="fc-input" id="fcTitle" maxlength="100" value="${esc(editing.title)}" placeholder="Biology · Cell structures"></div>
    <div id="fcRows">${editing.cards.map(cardRow).join('')}</div>
    <input type="file" id="fcPicInput" accept="image/*" hidden>
    <div class="fc-add-row">${btn('+ Add card','add')}</div>
    <details class="fc-bulk"><summary>Paste a list of cards</summary><p>One card per line: the question, then the answer, separated by a <b>Tab</b>, “ - ” or “: ”. Copying two columns from Google Sheets or Excel works. This adds cards to the deck — it doesn't write answers for you.</p><label class="fc-field-label" for="fcBulk">Your cards</label><textarea class="fc-textarea" id="fcBulk" placeholder="Mitosis - cell division&#10;Osmosis - water moving across a membrane"></textarea><div style="margin-top:10px">${btn('Add pasted cards','bulk',{cls:'small'})}</div></details>
    <div class="fc-savebar">${btn('Cancel','back')}${btn('Save deck','save',{cls:'primary'})}</div>`);
}

function start(id,due){generationVersion++;const deck=decks.find(d=>d.id===id);const queue=studyQueue(deck.cards,due);if(!queue.length){home();message('You’re all caught up! Use Practice all to review ahead.','ok');return;}session={id,queue,flipped:false,reviewed:0,again:0,total:queue.length,retry:new Set()};study();}
function controls(){
  const s=session;
  return s.flipped
    ?`<div class="fc-grades">${btn('<span><span class="k">1</span>Again</span><small>See it again soon</small>','again',{cls:'fc-grade again'})}${btn('<span><span class="k">2</span>Good</span><small>Got it</small>','good',{cls:'fc-grade good'})}${btn('<span><span class="k">3</span>Easy</span><small>Knew it cold</small>','easy',{cls:'fc-grade easy'})}</div>`
    :btn('Reveal answer','flip',{cls:'primary fc-reveal'});
}

// Fill-in-the-blank cards: the back shows the sentence with the blank filled
// in (the answer highlighted), then the short reason — instead of a bare
// "2. One glucose…" that reads like a numbered list.
const BLANK=/_{3,}/;
function fillBack(c){
  const plain=`<p class="fc-face-text" id="fcAnswerText">${esc(c.back)}</p>`;
  if(!BLANK.test(c.front||''))return plain;
  const m=String(c.back||'').match(/^\s*(.+?)(?:[.!]\s+|\s+[—–-]\s+|$)([\s\S]*)$/);
  const ans=m&&m[1].trim().replace(/[.!]$/,'');
  if(!ans||ans.length>80)return plain;
  const [before,...after]=String(c.front).split(BLANK);
  return `<p class="fc-face-text" id="fcAnswerText">${esc(before)}<mark class="fc-fill">${esc(ans)}</mark>${esc(after.join('_____'))}</p>${m[2].trim()?`<p class="fc-fill-why">${esc(m[2].trim())}</p>`:''}`;
}

function study(){
  const s=session,d=decks.find(d=>d.id===s.id);
  if(!s.queue.length){
    const gotIt=s.reviewed-s.again;
    if(s.reviewed&&!s.doneSound){s.doneSound=true;window.knoxSound?.play('deck');}
    frame(null,`<div class="fc-done"><img src="${FOX}" alt=""><h1 class="fc-title" tabindex="-1">Session <span class="accent">complete!</span> 🎉</h1>
      <p class="fc-sub">Nice work on <b>${esc(d.title)}</b>. Your schedule is saved — Knox will bring cards back when they’re due.</p>
      <div class="fc-stats"><div class="fc-stat orange"><b>${s.reviewed}</b><span>Reviews</span></div><div class="fc-stat green"><b>${gotIt}</b><span>Got it</span></div><div class="fc-stat red"><b>${s.again}</b><span>Again</span></div></div>
      <div class="fc-toolbar">${btn('Back to decks','back',{cls:'primary'})}${btn('Practice again','practice',{attrs:`data-id="${esc(d.id)}"`})}</div></div>`,true);
    return;
  }
  const c=d.cards[s.queue[0]],retry=s.retry.has(s.queue[0]);
  const pct=Math.round(s.reviewed/(s.reviewed+s.queue.length)*100);
  frame(null,`<div class="fc-topbar fc-study-top">${btn('← Finish','back',{cls:'ghost'})}<span class="fc-pill">${esc(d.title)}</span></div>
    <div class="fc-progress"><div class="fc-progress-text"><span>${s.reviewed} reviewed</span><span>${s.queue.length} to go</span></div><div class="fc-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div></div>
    <div class="fc-stage"><button type="button" class="fc-card${s.flipped?' is-flipped':''}" data-action="flip" aria-label="${s.flipped?'Show question':'Reveal answer'}" aria-describedby="${s.flipped?'fcAnswerText':'fcQuestionText'}"><div class="fc-card-inner">
      <div class="fc-face front" aria-hidden="${s.flipped}"><span class="fc-face-label${retry?' retry':''}">${retry?'↻ Try again':'Question'}</span><p class="fc-face-text" id="fcQuestionText">${esc(c.front)}</p><span class="fc-face-hint">Think of the answer, then tap to flip · Space</span></div>
      <div class="fc-face back" aria-hidden="${!s.flipped}"><span class="fc-face-label">Answer</span>${fillBack(c)}${cleanImage(c).image?`<img class="fc-card-img" src="${esc(c.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="if(this.dataset.retried){this.nextElementSibling?.remove();this.remove()}else{this.dataset.retried=1;const u=this.src;setTimeout(()=>{this.src=u+(u.includes('?')?'&':'?')+'retry=1'},1500)}">${c.imageCredit?`<span class="fc-img-credit">${esc(c.imageCredit)}</span>`:''}`:drawHtml(c,'fc-card-img')}<span class="fc-face-hint">How did you do? Tap to see the question again</span></div>
    </div></button></div>
    <div class="fc-controls" id="fcControls">${controls()}</div>
    <p class="fc-tip">Again brings the card back in a few cards. Good and Easy schedule it for another day.</p>`,true);
  evenCards(d);
}
// Every card in a session is as tall as the deck's tallest side, so the card
// and the buttons under it stay put from one card to the next. Measured once
// per session (and again if the width changes) on hidden copies of each side.
function evenCards(d){
  const card=panel.querySelector('.fc-card'),s=session;if(!card||!s)return;
  const w=card.offsetWidth;
  if(s.evenWidth!==w){
    const box=document.createElement('div');
    box.setAttribute('aria-hidden','true');
    box.style.cssText='position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;width:'+w+'px';
    box.innerHTML=d.cards.map(c=>`<div class="fc-face"><span class="fc-face-label">↻ Try again</span><p class="fc-face-text">${esc(c.front)}</p><span class="fc-face-hint">Think of the answer, then tap to flip · Space</span></div><div class="fc-face"><span class="fc-face-label">Answer</span>${fillBack(c).replace(' id="fcAnswerText"','')}${cleanImage(c).image||drawSvg(c)?`<span class="fc-card-img${cleanImage(c).image?'':' fc-draw'}" style="display:block"></span>${c.imageCredit?`<span class="fc-img-credit">${esc(c.imageCredit)}</span>`:''}`:''}<span class="fc-face-hint">How did you do? Tap to see the question again</span></div>`).join('');
    card.parentElement.append(box);
    s.evenHeight=Math.max(0,...[...box.children].map(f=>f.offsetHeight));s.evenWidth=w;
    box.remove();
  }
  for(const f of card.querySelectorAll('.fc-face'))f.style.minHeight=s.evenHeight+'px';
}
window.addEventListener('resize',()=>{if(session&&!panel.hidden&&panel.querySelector('.fc-card'))evenCards(decks.find(d=>d.id===session.id));});
// Flip in place so the card animates instead of being redrawn.
function flip(){
  session.flipped=!session.flipped;
  window.knoxSound?.play('flip');
  const card=panel.querySelector('.fc-card');
  card.classList.toggle('is-flipped',session.flipped);
  card.setAttribute('aria-label',session.flipped?'Show question':'Reveal answer');
  card.setAttribute('aria-describedby',session.flipped?'fcAnswerText':'fcQuestionText');
  card.querySelector('.front').setAttribute('aria-hidden',String(session.flipped));
  card.querySelector('.back').setAttribute('aria-hidden',String(!session.flipped));
  announce(session.flipped?'Answer: '+decks.find(d=>d.id===session.id).cards[session.queue[0]].back:'Question shown');
  panel.querySelector('#fcControls').innerHTML=controls();
  panel.querySelector('#fcControls button')?.focus({preventScroll:true});
}

// ── Quiz me (Dec 1): multiple choice and a matching game ────────────────────
// Quizzes never change the Review due schedule. Multiple choice uses wrong
// answers Knox writes (api/generate-flashcards.js, quiz), kept on each card as
// `wrong` so the next quiz is instant; editing a card clears them. Without
// them (a guest, offline, or the daily limit) the choices are the deck's own
// other answers. Match: up to 6 pairs against the clock, best time per deck.
let quiz=null, quizFor=null, quizCount=10, quizTimer=0;
const MATCH_PAIRS=6, QUIZ_CHUNK=25;
const isTF=c=>/^\s*(true|false)\s*(?:[.!,:;—–-]|$)/i.test(c.back||''); // a True/False card (not "True north…")
// Is this deck's multiple-choice quiz made yet? (user, Dec 13: people couldn't tell.) Knox writes
// the wrong answers once per card and keeps them on the card, so a made quiz is instant and free.
const quizNeed=d=>d.cards.filter(c=>!isTF(c)&&!(Array.isArray(c.wrong)&&c.wrong.length>=3)).length;
const quizReady=d=>!!window.currentUser&&d.cards.length>0&&quizNeed(d)===0;
function quizStatus(d){
  if(!window.currentUser||!d)return '';
  const need=quizNeed(d),total=d.cards.filter(c=>!isTF(c)).length;
  // Its own strip along the bottom of the card (user, Dec 15: "there needs to be an easier way to
  // know, or an area for this"): a word to look for on the left, what it means after it.
  const tag=(cls,word,text)=>`<i class="fc-quiz-status ${cls}"><span class="fc-qs-word">${word}</span><span>${text}</span></i>`;
  if(!need)return tag('ready','✓ Ready','Free to play, starts right away');
  // No study bar (Mega, or the bar hasn't loaded): no cost to show (preview, Dec 13: "new ones use free").
  const b=window._knoxBar,cost=!b?'':b.tier==='plus'?'under 1% of your bar':`about ${3*Math.ceil(Math.min(need,quizCount)/QUIZ_CHUNK)}% of your bar`;
  return need===total?tag('new','Not made yet',`Knox makes it once${cost?` (${cost})`:''}`)
    :tag('new',`Made for ${total-need} of ${total}`,cost?`New ones use ${cost}`:'Knox makes the rest once');
}
// The answer as a choice: True/False, the word that fills the blank, or the whole back.
function shortAnswer(c){
  if(isTF(c))return /^\s*true/i.test(c.back)?'True':'False';
  if(BLANK.test(c.front||'')){const m=String(c.back||'').match(/^\s*(.+?)(?:[.!]\s+|\s+[—–-]\s+|$)/);const a=m&&m[1].trim().replace(/[.!]$/,'');if(a&&a.length<=80)return a;}
  return String(c.back||'').trim();
}
const shuffle=list=>{const a=[...list];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
const quizDeck=()=>decks.find(d=>d.id===(quiz?.id||quizFor));
const matchable=d=>{const seen=new Set();return d.cards.map((c,i)=>i).filter(i=>{const c=d.cards[i],a=shortAnswer(c).toLowerCase();return !isTF(c)&&a&&!seen.has(a)&&seen.add(a);});};
const bestKey=id=>`knox.flashcards.matchBest.${window.currentUser?.uid||'guest'}.${id}`;
const fmtTime=ms=>{const s=Math.max(0,Math.round(ms/1000));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
function stopQuiz(){quiz=null;if(quizTimer)clearInterval(quizTimer);quizTimer=0;}

function quizMenu(id){
  generationVersion++;stopQuiz();session=null;editing=null;dirty=false;quizFor=id;
  const d=quizDeck();if(!d){home();return;}
  const canMc=d.cards.length>=4||!!window.currentUser, canMatch=matchable(d).length>=3, n=d.cards.length;
  const choice=(action,flavor,icon,title,text,ok,why,status='')=>`<button type="button" class="fc-way" data-action="${action}" data-flavor="${flavor}"${ok?'':' disabled'}><span class="fc-way-icon" aria-hidden="true">${icon}</span><b>${title}</b><span class="fc-way-text">${ok?text:why}</span>${ok?status:''}</button>`;
  frame({badge:'<span class="fc-badge">❓ Quiz me</span>',title:`Quiz me on <span class="accent">${esc(d.title)}</span>`,
    sub:'Pick a game. Quizzes are just for practice: your Review due schedule stays the same.'},
   `<div class="fc-topbar">${btn('← Decks','back',{cls:'ghost'})}</div>
    <div class="fc-ways fc-quiz-ways">
      ${choice('quiz-mc','orange','🔤','Multiple choice','Pick the right answer out of four. Knox writes believable wrong answers, so you really have to know it.',canMc,'Add at least 4 cards, or sign in so Knox can write the choices.',quizStatus(d))}
      ${choice('quiz-match','blue','🧩','Match','Match each question to its answer as fast as you can. Beat your best time!',canMatch,'Match needs at least 3 cards with different answers.')}
    </div>
    ${canMc&&n>5?`<div class="fc-quiz-count"><span class="fc-field-label">Multiple choice questions</span><div class="fc-chips">${[5,10,20].filter(k=>k<n).map(k=>chip(String(k),'quiz-count',quizCount===k,`data-count="${k}"`)).join('')}${chip(`All ${n}`,'quiz-count',quizCount>=n,`data-count="${n}"`)}</div></div>`:''}`,true);
  panel.querySelector('.fc-title')?.focus();
}

// Fill in missing wrong answers: from Knox when signed in, else from the deck.
async function quizChoicesFor(d,idx){
  const need=idx.filter(i=>!isTF(d.cards[i])&&!(Array.isArray(d.cards[i].wrong)&&d.cards[i].wrong.length>=3));
  const got=new Map();let note='';
  const user=window.currentUser;
  if(need.length&&user?.getIdToken){
    const owner=key(),version=generationVersion;
    nextWay='make';frame(null,`<div class="fc-loading"><img src="${FOX}" alt=""><h2>Knox is writing your answer choices…</h2><p class="fc-sub">Believable wrong answers take a few seconds. Next time this deck is instant.</p><div class="fc-dots"><span></span><span></span><span></span></div><div class="fc-toolbar" style="margin-top:18px">${btn('Cancel','quiz-menu',{cls:'ghost small'})}</div></div>`,true);
    try{
      const token=await user.getIdToken();
      const chunks=[];for(let k=0;k<need.length;k+=QUIZ_CHUNK)chunks.push(need.slice(k,k+QUIZ_CHUNK));
      await Promise.all(chunks.map(async(part,n)=>{
        const r=await fetch('/api/generate-flashcards',{method:'POST',signal:AbortSignal.timeout(50000),headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
          body:JSON.stringify({localDay:studyDay(),quiz:{title:d.title,board:n===0,cards:part.map(i=>({front:d.cards[i].front,back:shortAnswer(d.cards[i])}))}})});
        const j=await r.json().catch(()=>({}));boardRoll(j);
        if(!r.ok||!Array.isArray(j.choices)){note=j.error||note;return;}
        part.forEach((i,k)=>{const w=j.choices[k];if(Array.isArray(w)&&w.length>=3)got.set(i,w.slice(0,3).map(String));});
      }));
    }catch{note='Couldn’t reach Knox, so this quiz uses your other cards’ answers.';}
    if(version!==generationVersion||owner!==key())return null; // cancelled or signed out
    if(got.size){const next=structuredClone(decks),nd=next.find(x=>x.id===d.id);if(nd){for(const [i,w] of got)if(nd.cards[i])nd.cards[i].wrong=w;save(next);}}
  }
  return {got,note:got.size<need.length?(note||'Some choices use your other cards’ answers.'):''};
}
async function quizStart(id){
  const d=decks.find(x=>x.id===id);if(!d)return home();
  quizFor=id;const count=Math.min(quizCount,d.cards.length);
  const idx=shuffle(d.cards.map((_,i)=>i)).slice(0,count);
  const r=await quizChoicesFor(d,idx);if(!r)return;
  const fresh=decks.find(x=>x.id===id)||d;
  const answers=fresh.cards.map(shortAnswer);
  const items=idx.map(i=>{
    const c=fresh.cards[i],right=answers[i];
    let wrong=isTF(c)?[right==='True'?'False':'True']:(r.got.get(i)||(Array.isArray(c.wrong)&&c.wrong.length>=3?c.wrong:null));
    if(!wrong){ // closest-length answers from the rest of the deck
      const pool=[...new Set(answers.filter((a,k)=>k!==i&&a.toLowerCase()!==right.toLowerCase()&&!isTF(fresh.cards[k])))];
      wrong=shuffle(pool.sort((a,b)=>Math.abs(a.length-right.length)-Math.abs(b.length-right.length)).slice(0,6)).slice(0,3);
      if(/^\p{Lu}/u.test(right))wrong=wrong.map(a=>a.charAt(0).toUpperCase()+a.slice(1)); // "cytoplasm" next to "Nucleus" would give it away
    }
    return {i,q:c.front,right,options:isTF(c)?['True','False']:shuffle([right,...wrong.slice(0,3)]),picked:null};
  }).filter(x=>x.options.length>=2);
  if(!items.length){quizMenu(id);message('Add a few more cards with different answers to play multiple choice.');return;}
  stopQuiz();quiz={id,mode:'mc',items,at:0,right:0};quizQuestion();
  if(r.note)message(r.note);
}
function quizQuestion(){
  const d=quizDeck(),it=quiz.items[quiz.at],n=quiz.items.length,pct=Math.round(quiz.at/n*100);
  frame(null,`<div class="fc-topbar fc-study-top">${btn('← Finish','quiz-menu',{cls:'ghost'})}<span class="fc-pill">${esc(d.title)}</span></div>
    <div class="fc-progress"><div class="fc-progress-text"><span>Question ${quiz.at+1} of ${n}</span><span>${quiz.right} right</span></div><div class="fc-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div></div>
    <div class="fc-quiz-q"><span class="fc-face-label">Question</span><p class="fc-face-text" id="fcQuizQ">${esc(it.q)}</p></div>
    <div class="fc-quiz-opts${it.options.length===2?' two':''}" role="group" aria-labelledby="fcQuizQ">${it.options.map((o,k)=>`<button type="button" class="fc-opt" data-action="quiz-pick" data-k="${k}"><span class="k" aria-hidden="true">${k+1}</span><span class="fc-opt-text">${esc(o)}</span></button>`).join('')}</div>
    <div class="fc-quiz-after" id="fcQuizAfter" aria-live="polite"></div>
    <p class="fc-tip">Press 1–${it.options.length} to answer, Enter for the next question.</p>`,true);
}
// "The answer is 3:15." — but a full-sentence answer reads "The answer: In the matrix, …" with
// no second period (it showed "…2 NADH.." and "The answer is In the…", user, Dec 10).
const answerLine=a=>{const t=String(a).trim();return /[.!?…]["”')\]]*$/.test(t)?`The answer: <b>${esc(t)}</b>`:`The answer is <b>${esc(t)}</b>.`;};
function quizPick(k){
  const it=quiz.items[quiz.at];if(it.picked!==null)return;
  it.picked=k;const ok=it.options[k]===it.right;if(ok)quiz.right++;
  const tally=panel.querySelector('.fc-progress-text span:last-child');if(tally)tally.textContent=quiz.right+' right'; // the count goes up right away
  panel.querySelectorAll('.fc-opt').forEach((b,j)=>{b.disabled=true;b.classList.toggle('right',it.options[j]===it.right);b.classList.toggle('wrong',j===k&&!ok);});
  const c=quizDeck()?.cards[it.i],last=quiz.at===quiz.items.length-1;
  const pic=c&&cleanImage(c).image?`<img class="fc-quiz-img" src="${esc(c.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="if(this.nextElementSibling)this.nextElementSibling.hidden=false;this.remove()"><span hidden>${drawHtml({...c,image:'',draw:c.draw||{type:'icon',icon:'bulb',text:'Review this card'}},'fc-quiz-img')}</span>`:c?drawHtml(c,'fc-quiz-img'):'';
  const why=c&&!ok&&shortAnswer(c)!==String(c.back).trim()?`<p class="fc-fill-why">${esc(c.back)}</p>`:'';
  panel.querySelector('#fcQuizAfter').innerHTML=`<div class="fc-quiz-feedback ${ok?'ok':'no'}"><b>${ok?pick(['✓ Nice!','✓ You got it!','✓ Correct!']):'✗ Not quite'}</b>${ok?'':`<span>${answerLine(it.right)}</span>`}${why}${pic}</div>${btn(last?'See my score':'Next question','quiz-next',{cls:'primary fc-reveal'})}`;
  panel.querySelector('[data-action="quiz-next"]')?.focus({preventScroll:true});
  // Down to the "Press 1–4" hint under the button, so the button and the hint both show (user, Dec 10).
  const after=panel.querySelector('#fcQuizAfter'),hint=after.nextElementSibling?.classList.contains('fc-tip')?after.nextElementSibling:after;
  hint.scrollIntoView({block:'nearest',behavior:document.documentElement.classList.contains('knox-reduce-motion')?'auto':'smooth'});
}
function quizNext(){
  if(quiz.items[quiz.at].picked===null)return;
  if(++quiz.at<quiz.items.length){quizQuestion();return;}
  const d=quizDeck(),n=quiz.items.length,missed=quiz.items.filter(x=>x.options[x.picked]!==x.right),score=Math.round(quiz.right/n*100);
  if(n>=3)window.knoxFlameFest?.studied();
  frame(null,`<div class="fc-done"><img src="${FOX}" alt=""><h1 class="fc-title" tabindex="-1">${score>=90?'Quiz <span class="accent">crushed!</span> 🏆':score>=70?'Nice <span class="accent">work!</span> 🎉':'Quiz <span class="accent">done!</span>'}</h1>
    <p class="fc-sub">${score>=90?`You really know <b>${esc(d.title)}</b>.`:missed.length?'Study the ones you missed, then try again.':''}</p>
    <div class="fc-stats"><div class="fc-stat orange"><b>${score}%</b><span>Score</span></div><div class="fc-stat green"><b>${quiz.right}</b><span>Right</span></div><div class="fc-stat red"><b>${missed.length}</b><span>Missed</span></div></div>
    ${missed.length?`<div class="fc-missed"><span class="fc-field-label">To study</span>${missed.map(x=>`<div class="fc-missed-row"><b>${esc(x.q)}</b><span>${esc(x.right)}</span></div>`).join('')}</div>`:''}
    <div class="fc-toolbar">${missed.length?btn('Study the missed ones','quiz-study',{cls:'primary'}):''}${btn('Quiz again','quiz-mc',{cls:missed.length?'':'primary'})}${btn('Back to decks','back')}</div></div>`,true);
  quiz.missed=missed.map(x=>x.i);quiz.done=true;
  panel.querySelector('.fc-title')?.focus();
}
// The cards you missed, as a normal study session (this one does update the schedule).
function quizStudy(){
  const id=quiz.id,q=shuffle(quiz.missed||[]);stopQuiz();if(!q.length){home();return;}
  generationVersion++;session={id,queue:q,flipped:false,reviewed:0,again:0,total:q.length,retry:new Set()};study();
}

function matchStart(id){
  const d=decks.find(x=>x.id===id);if(!d)return home();
  const picked=shuffle(matchable(d)).slice(0,MATCH_PAIRS);
  stopQuiz();quizFor=id;
  quiz={id,mode:'match',pairs:picked.map(i=>({i,left:d.cards[i].front,right:shortAnswer(d.cards[i])})),lefts:shuffle(picked.map((_,k)=>k)),rights:shuffle(picked.map((_,k)=>k)),sel:null,done:new Set(),mistakes:0,startedAt:Date.now()};
  matchView();
  quizTimer=setInterval(()=>{const t=panel.querySelector('#fcMatchTime');if(!quiz||quiz.mode!=='match'||!t||quiz.finished){clearInterval(quizTimer);return;}t.textContent=fmtTime(Date.now()-quiz.startedAt);},500);
}
function matchView(){
  const d=quizDeck(),n=quiz.pairs.length,pct=Math.round(quiz.done.size/n*100);
  const tile=(side,k)=>{const p=quiz.pairs[k],done=quiz.done.has(k),sel=quiz.sel&&quiz.sel.side===side&&quiz.sel.k===k;
    return `<button type="button" class="fc-match${side==='r'?' ans':''}${done?' matched':''}${sel?' sel':''}" data-action="match-pick" data-side="${side}" data-k="${k}" aria-pressed="${sel}"${done?' disabled':''}>${esc(side==='l'?p.left:p.right)}</button>`;};
  frame(null,`<div class="fc-topbar fc-study-top">${btn('← Finish','quiz-menu',{cls:'ghost'})}<span class="fc-pill">${esc(d.title)}</span></div>
    <div class="fc-progress"><div class="fc-progress-text"><span>⏱ <span id="fcMatchTime">${fmtTime(Date.now()-quiz.startedAt)}</span></span><span>${quiz.done.size} of ${n} matched${quiz.mistakes?` · ${quiz.mistakes} miss${quiz.mistakes===1?'':'es'}`:''}</span></div><div class="fc-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div></div>
    <div class="fc-match-grid"><div class="fc-match-col"><span class="fc-field-label">Questions</span>${quiz.lefts.map(k=>tile('l',k)).join('')}</div><div class="fc-match-col"><span class="fc-field-label">Answers</span>${quiz.rights.map(k=>tile('r',k)).join('')}</div></div>
    <p class="fc-tip">Tap a question, then its answer.</p>`,true);
}
function matchPick(side,k){
  if(!quiz||quiz.mode!=='match'||quiz.done.has(k)||quiz.busy)return;
  const s=quiz.sel;
  if(!s||s.side===side){quiz.sel=s&&s.side===side&&s.k===k?null:{side,k};matchView();return;}
  quiz.sel=null;
  if(s.k===k){quiz.done.add(k);if(quiz.done.size===quiz.pairs.length){matchDone();return;}matchView();announce('Matched!');return;}
  quiz.mistakes++;quiz.busy=true;matchView();
  const a=panel.querySelector(`.fc-match[data-side="${s.side}"][data-k="${s.k}"]`),b=panel.querySelector(`.fc-match[data-side="${side}"][data-k="${k}"]`);
  a?.classList.add('miss');b?.classList.add('miss');announce('Not a match');
  setTimeout(()=>{if(!quiz||quiz.mode!=='match')return;quiz.busy=false;a?.classList.remove('miss');b?.classList.remove('miss');},600);
}
function matchDone(){
  quiz.finished=true;clearInterval(quizTimer);
  const ms=Date.now()-quiz.startedAt,d=quizDeck();
  let best=0;try{best=+localStorage.getItem(bestKey(d.id))||0;}catch{}
  const newBest=!best||ms<best;
  if(newBest)try{localStorage.setItem(bestKey(d.id),String(ms));}catch{}
  if(quiz.pairs.length>=3)window.knoxFlameFest?.studied();
  frame(null,`<div class="fc-done"><img src="${FOX}" alt=""><h1 class="fc-title" tabindex="-1">${newBest&&best?'New <span class="accent">best time!</span> 🏆':'All <span class="accent">matched!</span> 🎉'}</h1>
    <p class="fc-sub">${best&&!newBest?`Your best on this deck is ${fmtTime(best)}.`:'Play again with new cards from this deck.'}</p>
    <div class="fc-stats"><div class="fc-stat orange"><b>${fmtTime(ms)}</b><span>Time</span></div><div class="fc-stat green"><b>${quiz.pairs.length}</b><span>Matched</span></div><div class="fc-stat red"><b>${quiz.mistakes}</b><span>Misses</span></div></div>
    <div class="fc-toolbar">${btn('Play again','quiz-match',{cls:'primary'})}${btn('Other games','quiz-menu')}${btn('Back to decks','back')}</div></div>`,true);
  panel.querySelector('.fc-title')?.focus();
}

// Knox-style confirm dialog (the browser's built-in dialog can't be styled).
// Resolves true for the main action, false for cancel / Esc / backdrop.
function knoxConfirm({title,body,ok='OK',cancel='Cancel',danger=false}){
  return new Promise(resolve=>{
    const prev=document.activeElement;
    const wrap=document.createElement('div');
    wrap.className='fc-modal';wrap.setAttribute('role','dialog');wrap.setAttribute('aria-modal','true');wrap.setAttribute('aria-labelledby','fcModalTitle');wrap.setAttribute('aria-describedby','fcModalBody');
    wrap.innerHTML=`<div class="fc-modal-card"><img src="${FOX}" alt=""><h2 id="fcModalTitle">${esc(title)}</h2><p id="fcModalBody">${esc(body)}</p>
      <div class="fc-modal-actions"><button type="button" class="fc-btn" data-r="0">${esc(cancel)}</button><button type="button" class="fc-btn ${danger?'danger-solid':'primary'}" data-r="1">${esc(ok)}</button></div></div>`;
    const buttons=()=>[...wrap.querySelectorAll('button')];
    const onKey=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();done(false);}
      else if(e.key==='Tab'){const [a,b]=buttons();if(e.shiftKey&&document.activeElement===a){e.preventDefault();b.focus();}else if(!e.shiftKey&&document.activeElement===b){e.preventDefault();a.focus();}}
      else e.stopImmediatePropagation(); // keep study shortcuts (Space, 1–3) out while it's open
    };
    const done=v=>{wrap.remove();document.removeEventListener('keydown',onKey,true);prev?.focus?.({preventScroll:true});resolve(v);};
    wrap.addEventListener('click',e=>{const r=e.target.closest('[data-r]');if(r)done(r.dataset.r==='1');else if(e.target===wrap)done(false);});
    document.addEventListener('keydown',onKey,true);
    document.body.append(wrap);
    wrap.querySelector('[data-r="0"]').focus();
  });
}
const confirmLeave=()=>knoxConfirm({title:'Leave without saving?',body:'Your deck has changes that aren’t saved yet. If you leave now, they’ll be lost.',ok:'Leave',cancel:'Keep editing',danger:true});

// Import: cards you already have (files or pasted). Notes and photos are
// Make with Knox's job — Import says so and offers to hand them over.
// Files Make with Knox can read (doc-extract.js).
const MAKE_ACCEPT='.pdf,application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation,.txt,.md,text/plain,image/*,.heic,.heif';
const IMPORT_ACCEPT='.json,application/json,.csv,text/csv,.tsv,.txt,text/plain,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MAX_MAKE_FILES=12; // photos (5, or 10 on Mega Knox) plus a few files — PHOTO_LIMIT / DOC_CHARS set the rest
let importNote=null; // {files} — notes or photos dropped on Import
function importView(){
  generationVersion++;session=null;editing=null;dirty=false;
  const row=(icon,title,types,text)=>`<div class="fc-format"><span class="fc-format-icon" aria-hidden="true">${icon}</span><div><b>${title}</b> <span class="fc-format-types">${types}</span><p>${text}</p></div></div>`;
  const note=importNote?.files?.length?`<div class="fc-import-note" role="status"><p>📝 <b>${esc(importNote.files.length===1?importNote.files[0].name:importNote.files.length+' files')}</b> ${importNote.files.length===1?'looks':'look'} like notes or photos, not finished cards. Import brings in cards you already have — Make with Knox turns notes into cards.</p><div class="fc-toolbar">${btn('✨ Make cards from '+(importNote.files.length===1?'it':'them'),'import-to-make',{cls:'primary small'})}${btn('Never mind','import-note-x',{cls:'ghost small'})}</div></div>`:'';
  nextWay='import';frame({badge:'<span class="fc-badge">📥 Import</span>',title:'Bring your <span class="accent">cards in.</span>',sub:'Already made cards somewhere else? Bring them here. Nothing is saved until you look it over.'},
   `<div class="fc-topbar fc-make-top">${btn('← Decks','back',{cls:'ghost'})}</div>
    <div class="fc-make">
      ${note}
      <button type="button" class="fc-dropzone" data-action="import-pick"><span class="fc-dropzone-icon" aria-hidden="true">📥</span><b>Drag a file here</b><span>or click to choose</span></button>
      <input type="file" id="fcImportInput" accept="${IMPORT_ACCEPT}" hidden>
      <span class="fc-field-label" style="margin-top:20px;display:block">Files that work</span>
      ${row('📊','Spreadsheet','.xlsx · .csv · .tsv','Excel or Google Sheets (File → Download → .csv): the question in the first column, the answer in the second.')}
      ${row('📋','Another study app','.txt','Export your cards as plain text from the app you used, then paste them below or choose the .txt file.')}
      ${row('🗂️','Knox backup','.json','A file you saved with Export — your decks come back exactly as they were.')}
      <label class="fc-field-label" for="fcPaste" style="margin-top:20px;display:block">Or paste your cards</label>
      <textarea class="fc-textarea" id="fcPaste" rows="5" placeholder="mitochondria	powerhouse of the cell&#10;osmosis - water moving across a membrane&#10;atom: the smallest unit of an element"></textarea>
      <p class="fc-doc-hint">One card per line — question, then answer, separated by a Tab, “ - ” or “: ”.</p>
      <div class="fc-toolbar" style="margin-top:12px">${btn('Use these cards','import-paste',{cls:'primary small'})}</div>
    </div>`,true);
}
const forMake=f=>window.knoxIsPhoto?.(f)||window.knoxIsDocument?.(f);
const openCards=(cards,name,kind)=>{
  generationVersion++;importNote=null;
  editing={id:crypto.randomUUID(),title:name.replace(/\.[^.]+$/,'').slice(0,100)||'Imported deck',cards};
  renderEditor();dirty=true;message(`Found ${cards.length} card${cards.length===1?'':'s'}${kind?' in your '+kind:''}. Look them over, then Save.`,'ok');
};
// Notes/photos on Import: explain, and let the student hand them to Make with Knox.
const notesOnImport=files=>{importNote={files};importView();};
async function importFiles(list){
  const files=[...(list||[])].filter(Boolean);
  if(!files.length)return;
  const cardFiles=files.filter(f=>!forMake(f)||/\.(txt|md|csv|tsv|json)$/i.test(f.name));
  if(!cardFiles.length){notesOnImport(files);return;}
  if(files.length>1)message('Import one file at a time — Knox used '+cardFiles[0].name+'.');
  await importFile(cardFiles[0]);
}
async function importFile(f){
  if(!f)return;
  const owner=identity,name=f.name.toLowerCase();
  if(/\.apkg$/.test(name))throw Error('For an Anki deck, use File → Export → “Notes in Plain Text” in Anki, then import that .txt file.');
  if(/\.xls$/.test(name))throw Error('That’s an old Excel file. Save it as .xlsx or .csv, then import it.');
  if(/\.(doc|ppt)$/.test(name))throw Error(`Old .${name.split('.').pop()} files aren’t supported — save it as .${name.endsWith('.doc')?'docx':'pptx'} or PDF and try again.`);
  if(/\.xlsx$/.test(name)||f.type==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'){
    const rows=await window.knoxReadSpreadsheet(f);
    if(owner!==key())return;
    openCards(rowsToCards(rows),f.name,'spreadsheet');return;
  }
  if(forMake(f)&&!/\.(txt|md|markdown|csv|tsv|json)$/.test(name)){notesOnImport([f]);return;}
  if(f.size>2000000)throw Error('Choose a file smaller than 2 MB.');
  const text=await f.text();
  if(owner!==key())return;
  if(/\.(txt|md|markdown)$/.test(name)){
    const cards=parseList(text);
    if(cards){openCards(cards,f.name,'list');return;}
    notesOnImport([f]);return; // notes, not a card list
  }
  if(name.endsWith('.json')||f.type==='application/json'){
    let raw;try{raw=JSON.parse(text);}catch{throw Error('That .json file isn’t a Knox backup.');}
    if(raw.version!==1||!Array.isArray(raw.decks)||raw.decks.length>100)throw Error('Choose a Knox flashcard export (up to 100 decks).');
    const incoming=raw.decks.map(d=>({...validateDeck(d),id:crypto.randomUUID()}));
    if(save([...decks,...incoming])){home();message(`Imported ${incoming.length} deck${incoming.length===1?'':'s'}. Study schedules start fresh.`,'ok');}
    return;
  }
  if(/\.(csv|tsv)$/.test(name)||/^text\//.test(f.type)){openCards(parseTable(text),f.name);return;}
  throw Error('Import takes spreadsheets (.xlsx, .csv), card lists (.txt) and Knox backups (.json).');
}
// Export: a Knox backup (moves decks between devices) or a spreadsheet.
let exportTarget=null;
function exportView(target){
  exportTarget=target;generationVersion++;
  session=null;editing=null;dirty=false;
  const what=target.length===1?`“${esc(target[0].title)}”`:`all ${target.length} decks`;
  frame({badge:'<span class="fc-badge">📤 Export</span>',title:'Take your <span class="accent">cards with you.</span>',sub:`Save ${what} as a file.`},
   `<div class="fc-topbar fc-make-top">${btn('← Decks','back',{cls:'ghost'})}</div>
    <div class="fc-make">
      <span class="fc-field-label">Choose a format</span>
      <button type="button" class="fc-format fc-format-btn" data-action="export-json"><span class="fc-format-icon" aria-hidden="true">🗂️</span><div><b>Knox backup</b> <span class="fc-format-types">.json</span><p>Best for moving decks to another device or browser. Import it back into Knox anytime.</p></div></button>
      <button type="button" class="fc-format fc-format-btn" data-action="export-csv"><span class="fc-format-icon" aria-hidden="true">📊</span><div><b>Spreadsheet</b> <span class="fc-format-types">.csv</span><p>Opens in Google Sheets and Excel. Study progress isn’t included.</p></div></button>
      <button type="button" class="fc-format fc-format-btn" data-action="export-text"><span class="fc-format-icon" aria-hidden="true">📋</span><div><b>Copy as text</b> <span class="fc-format-types">copy &amp; paste</span><p>Copies your cards, one per line — paste them into a doc, a spreadsheet or another study app.</p></div></button>
    </div>`,true);
}
function exportCsv(data){const blob=new Blob(['\uFEFF'+toCsv(data)],{type:'text/csv'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=(data.length===1?data[0].title.replace(/[^\w\- ]+/g,'').trim()||'knox-flashcards':'knox-flashcards')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

function exportData(data){const blob=new Blob([JSON.stringify({version:1,decks:data},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='knox-flashcards.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function open(){if(!canSee())return;if(dirty&&!(await confirmLeave()))return;window.closeCalc?.();window.closeNotes?.();window.closeSims?.();/* Notes, Simulations and Flashcards share the Binder: one shows at a time *//* calculator open: close it first, or it stays on top */if(identity!==key())load();document.body.classList.add('knox-flashcards');panel.hidden=false;document.querySelectorAll('.sidebar-quicknav-link').forEach(b=>b.classList.toggle('sidebar-nav-active',b.classList.contains('fc-nav')));window.closeMobileHistory?.();home();panel.querySelector('.fc-title')?.focus();
 // Bring in decks from the account; redraw the deck list if still on it.
 pullDecks().then(changed=>{if(changed&&!panel.hidden&&!session&&!editing&&panel.querySelector('.fc-ways'))home();});}
window.openFlashcards=open; // lets /app?open=flashcards reopen this section after a refresh
// Share a deck by link (knoxknowsapp.com/deck/<id>): anyone with it can see the deck, add it to their
// own decks, or open it in the iPhone app. Sharing the same deck again keeps the same link.
async function shareDeckRequest(user,body){
 const token=await user.getIdToken();
 if(window.currentUser?.uid!==user.uid)throw Error('Your account changed. Please try again.');
 const response=await fetch('/api/me?route=share-deck',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
 const data=await response.json().catch(()=>({}));
 if(window.currentUser?.uid!==user.uid)throw Error('Your account changed. Please try again.');
 if(!response.ok)throw Error(data.error||'The deck link couldn’t be updated. Please try again.');
 return data;
}
async function shareDeck(d,b){
 const user=window.currentUser;if(!user?.getIdToken){window.openAuthModal?.('signup');return;}
 const includePhotos=d.cards.some(c=>c.image?.startsWith('data:'));
 if(includePhotos&&!await knoxConfirm({title:'Share your uploaded photos?',body:'Anyone with the link can see and copy the cards and photos. You can turn off the link from Share at any time.',ok:'Share with photos',cancel:'Cancel'}))return;
 if(window.currentUser?.uid!==user.uid||identity!==key())return;
 const label=b.textContent;b.disabled=true;b.textContent='Sharing…';
 try{
  const cards=d.cards.map(c=>({front:c.front,back:c.back,...(c.image?{image:c.image}:{}),...(c.imageCredit?{imageCredit:c.imageCredit}:{})}));
  const data=await shareDeckRequest(user,{action:'share',deckId:d.id,title:d.title,cards,includePhotos});
  if(!data.url)throw Error('Knox couldn’t make a link. Please try again.');
  const url=/^(localhost|127\.0\.0\.1)$/.test(location.hostname)&&data.id?new URL('/deck/'+data.id,location.origin).href:data.url;
  if(navigator.share&&/iPhone|iPad|Android/i.test(navigator.userAgent)){try{await navigator.share({title:d.title,text:'Study my Knox Knows flashcards: '+d.title,url});}catch{}}
  else{const ok='Link copied! Anyone with it can add “'+d.title+'” to their decks.';await window.knoxCopyLink(url,()=>{if(window.currentUser?.uid===user.uid)message(ok,'ok');});}
 }catch(err){if(window.currentUser?.uid===user.uid)message(err.message||'The deck couldn’t be shared. Please try again.');}
 finally{b.disabled=false;b.textContent=label;}
}
async function stopSharing(id, user){
 if(user?.getIdToken)await shareDeckRequest(user,{action:'unshare',deckId:id});
}
// A deck someone shared by link (/deck/<id> → Add to my decks → /app?add_deck=<id>): your own copy.
window.addSharedDeck=async function(id){
 if(!/^[A-Za-z0-9]{12}$/.test(String(id||'')))return;
 if(identity!==key())load();
 let shared;
 try{const r=await fetch('/api/me?route=share-deck&id='+encodeURIComponent(id));const j=await r.json();if(!r.ok)throw Error(j.error||'That deck couldn’t be opened.');shared=j.deck;}
 catch(err){await open();message(err.message||'That deck couldn’t be opened.');return;}
 let clean;
 try{clean=validateDeck({title:shared.title,cards:shared.cards});}catch{await open();message('That deck couldn’t be added.');return;}
 const copy={id:crypto.randomUUID(),title:clean.title,cards:clean.cards};
 if(save([copy,...decks])){await open();message('“'+copy.title+'” is in your decks now.','ok');}
};
// The Binder (notes.js) switches to Notes: close, asking first if a deck has unsaved edits.
window.closeFlashcards=async()=>{if(dirty&&!(await confirmLeave()))return false;close();return true;};
// From a finished Learn lesson: open Make with Knox with the lesson filled in.
let learnReturn=null;
window.flashcardsMake=async (request,fromLearn=false)=>{
 if(!canSee())return false;
 const origin=fromLearn&&window.currentUser&&window._currentConversationId?{uid:window.currentUser.uid,id:window._currentConversationId}:null;
 const lessonUrl=new URL(location.href);lessonUrl.searchParams.set('open','learn');
 // The Back steps go in first, so the page's own section sync (app.html) sees
 // the address already says Flashcards and doesn't add another.
 const req=String(request||'').slice(0,4000);
 if(origin){
  history.replaceState({...history.state,knoxLearnLesson:origin},'',lessonUrl.pathname+lessonUrl.search+lessonUrl.hash);
  const next=new URL(lessonUrl);next.searchParams.set('open','flashcards');
  history.pushState({knoxLearnFlashcards:origin,request:req},'',next.pathname+next.search+next.hash);
 }
 await open();if(panel.hidden){if(origin)history.back();return false;}
 learnReturn=origin;makeOpts.request=req;
 makeView();return true;
};
async function returnToLesson(target){
 if(!target||target.uid!==window.currentUser?.uid)return;
 close();learnReturn=null;
 await window.openConversation?.(target.id);
}
const quietly=fn=>window.knoxQuietSection?window.knoxQuietSection(fn):fn(); // no new Back step while going back
window.addEventListener('popstate',async e=>{
 if(e.state?.knoxLearnLesson){
  if(dirty&&!(await confirmLeave())){history.forward();return;}
  await quietly(()=>returnToLesson(e.state.knoxLearnLesson));
 }
 else if(e.state?.knoxLearnFlashcards&&e.state.knoxLearnFlashcards.uid===window.currentUser?.uid){const s=e.state;/* a guest's Back used to land here (undefined === undefined) */await quietly(async()=>{await open();learnReturn=s.knoxLearnFlashcards;makeOpts.request=String(s.request||'').slice(0,4000);makeView();});}
});
if(window.__knoxOpenFlashcardsWhenReady){window.__knoxOpenFlashcardsWhenReady=false;open();}
function close(){generationVersion++;stopQuiz();documentReadVersion++;makeOpts.reading=false;document.body.classList.remove('knox-flashcards');panel.hidden=true;session=null;editing=null;dirty=false;}
// The sidebar's Flashcards button (sidebar-tools.js decides which 4 tools show).
const icon='<span class="sq-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="7" width="13" height="14" rx="2.5"/><path d="M8 3.5h10a2.5 2.5 0 0 1 2.5 2.5v11"/><path d="M7 12h6M7 16h4"/></svg></span>';
document.querySelectorAll('.sidebar-quicknav').forEach(nav=>{const b=document.createElement('button');b.className='sidebar-quicknav-link fc-nav';b.type='button';b.setAttribute('aria-label','Flashcards');b.innerHTML=icon+'<span class="sidebar-collapsible">Flashcards</span>';b.addEventListener('click',()=>{window.openBinder?window.openBinder('flashcards'):open();window.closeMobileHistory?.();});nav.append(b);});
// Visibility (see EVERYONE): if Flashcards is ever limited to Knox Plus again, the tab stays hidden until the plan is known to be Knox Plus,
// and closes if the account changes to one without Knox Plus (e.g. sign-out).
function syncAccess(){const ok=canSee();document.querySelectorAll('.fc-nav').forEach(b=>b.classList.toggle('fc-locked',!ok));if(!ok&&document.body.classList.contains('knox-flashcards'))close();}
syncAccess();
let accessTier=tierNow();
function refreshPlanAccess(){
 const tier=tierNow(),changed=tier!==accessTier;accessTier=tier;
 syncAccess();
 if(!changed)return;
 // Only rebuild the request form, never an editor or an in-flight generation.
 const field=panel.querySelector('#fcMakeReq');
 if(panel.hidden||!document.body.classList.contains('knox-flashcards')||!field)return;
 const focused=document.activeElement===field,start=field.selectionStart,end=field.selectionEnd,scroll=view.scrollTop;
 makeOpts.request=field.value;
 makeView();
 view.scrollTop=scroll;
 const next=panel.querySelector('#fcMakeReq');
 if(focused&&next){next.focus({preventScroll:true});next.setSelectionRange?.(start,end);}
 message('Your plan changed. These options and the generation cost now match your current plan.');
}
window.addEventListener('knox-plan-changed',refreshPlanAccess);
// Leaving Flashcards from the sidebar: ask first if a deck has unsaved edits,
// then replay the click so the sidebar does what was asked.
document.addEventListener('click',async e=>{if(!document.body.classList.contains('knox-flashcards'))return;const nav=e.target.closest('.sidebar-quicknav-link:not(.fc-nav),.sidebar-new-btn,.sidebar-history-item');if(!nav)return;if(!dirty){close();return;}e.preventDefault();e.stopImmediatePropagation();if(await confirmLeave()){close();nav.click();}},true);
// Notes for Make with Knox, read in the browser by doc-extract.js: PDF, Word,
// PowerPoint and text files become text; photos (and scanned PDFs) are shrunk
// JPEGs that Knox looks at directly.
async function takeFiles(list){
  const files=[...(list||[])].filter(Boolean);
  if(!files.length)return;
  makeOpts.request=(panel.querySelector('#fcMakeReq')?.value??makeOpts.request??'');
  makeOpts.reading=true;makeView();
  const owner=key(),version=++documentReadVersion,stale=()=>owner!==key()||version!==documentReadVersion;
  const addPhoto=(p,name)=>{
    if(makeOpts.files.filter(f=>f.kind==='photo').length>=PHOTO_LIMIT[tierNow()])throw Error(`Knox can use up to ${PHOTO_LIMIT[tierNow()]} photos per deck${tierNow()==='mega'?'':' — Mega Knox takes up to 10'}.`);
    makeOpts.files.push({kind:'photo',name:name||p.name,type:p.type,data:p.data});
  };
  try{
    for(const file of files){
      if(makeOpts.files.length>=MAX_MAKE_FILES){message(`That’s plenty for one deck — up to ${MAX_MAKE_FILES} files.`);break;}
      try{
        if(window.knoxIsPhoto?.(file)&&!window.knoxIsDocument?.(file)){const p=await window.knoxShrinkPhoto(file);if(stale())return;addPhoto(p);continue;}
        const doc=await window.knoxReadDocument(file);
        if(stale())return;
        if(doc.kind==='image'){addPhoto(await window.knoxShrinkPhoto(doc.file),doc.name+' (page 1)');continue;} // scanned PDF
        const used=makeOpts.files.reduce((n,f)=>n+(f.kind==='text'?f.text.length+f.name.length+8:0),0),room=DOC_CHARS[tierNow()]-used-doc.name.length-8;
        if(room<500)throw Error(`That’s a lot of reading for one deck — make this one, then another with ${doc.name}.`);
        makeOpts.files.push({kind:'text',name:doc.name,text:doc.text.slice(0,room),truncated:doc.truncated||doc.text.length>room});
      }catch(err){if(stale())return;message(err.message||'Knox couldn’t read that file.');}
    }
  }finally{if(!stale()){makeOpts.reading=false;if(panel.querySelector('#fcMakeReq'))makeView();}}
}
// Shrink a picked photo so decks stay small in browser storage (~60 KB each;
// a browser keeps about 5 MB for all of a student's decks).
async function shrinkPicture(file){
  if(!window.knoxIsPhoto?.(file)&&!/^image\//.test(file.type))throw Error('Choose a picture (JPEG, PNG, WEBP, GIF or HEIC).');
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();
    try{await new Promise((ok,bad)=>{img.onload=ok;img.onerror=bad;img.src=url;});}
    catch{throw Error(/\.hei[cf]$/i.test(file.name)?'This browser can’t open iPhone HEIC photos. Take a screenshot of it, or try Safari.':'Knox couldn’t open that picture. Try a JPEG or PNG.');}
    for(const edge of [560,420,320]){
      const k=Math.min(1,edge/Math.max(img.naturalWidth,img.naturalHeight));
      const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*k));canvas.height=Math.max(1,Math.round(img.naturalHeight*k));
      const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      for(const q of [0.78,0.66,0.55]){const data=canvas.toDataURL('image/jpeg',q);if(data.length<=90000)return data;}
    }
    throw Error('That picture is too detailed to store. Try a simpler or cropped picture.');
  }finally{URL.revokeObjectURL(url);}
}
panel.addEventListener('keydown',e=>{if(e.target.id==='fcPicSearch'&&e.key==='Enter'){e.preventDefault();searchPictures(e.target.value);}if(e.target.id==='fcPicSearch'&&e.key==='Escape'){picker=null;renderRows();}});
function useOwnPicture(f,i){
  const deck=editing;if(!f||!deck?.cards[i])return;
  shrinkPicture(f).then(data=>{if(editing!==deck||!deck.cards[i])return;deck.cards[i].image=data;delete deck.cards[i].imageCredit;delete deck.cards[i].draw;dirty=true;picker=null;renderRows();}).catch(err=>message(err.message||'Knox couldn’t use that picture.'));
}
panel.addEventListener('change',e=>{if(e.target.id==='fcPicInput'){const f=e.target.files[0],i=+e.target.dataset.index;e.target.value='';useOwnPicture(f,i);return;}
  if(e.target.id==='fcAutoPics'){setAutoPictures(e.target.checked);return;}
  if(e.target.id==='fcDocInput'){const fs=[...e.target.files];e.target.value='';takeFiles(fs);}
  if(e.target.id==='fcImportInput'){const fs=[...e.target.files];e.target.value='';importFiles(fs).catch(err=>message(err.message||'Knox couldn’t import that file.'));}});
// Files dropped anywhere while Flashcards is open: Make with Knox adds them
// as notes; any other screen imports them (never while editing a deck).
window.flashcardsTakeDrop=files=>{
  if(panel.hidden)return false;
  const list=[...files];
  if(panel.querySelector('#fcMakeReq')){takeFiles(list);return true;}
  if(panel.querySelector('.fc-loading')){message('Knox is still writing your cards — one moment.');return true;}
  // In the editor, a photo dropped while the picture picker is open goes on that card.
  if(editing){
    if(picker&&list.length===1&&window.knoxIsPhoto?.(list[0])){useOwnPicture(list[0],picker.index);return true;}
    message(picker?'Drop one picture to put it on this card.':'To add a picture, click Image on a card. To bring in more cards, save this deck and choose Import.');return true;
  }
  if(session){message('Finish this study session first, then drop your file on Decks.');return true;}
  if(!panel.querySelector('#fcImportInput'))importView();
  importFiles(list).catch(err=>message(err.message||'Knox couldn’t import that file.'));
  return true;
};
window.addEventListener('knox-auth-changed',()=>{generationVersion++;documentReadVersion++;Object.assign(makeOpts,{request:'',count:10,style:'qa',difficulty:'mixed',upgrade:false,files:[],reading:false});load();if(!panel.hidden)home();});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
panel.addEventListener('input',e=>{if(e.target.id==='fcSearch'){renderDecks(e.target.value);return;}if(e.target.id==='fcMakeReq'){makeOpts.request=e.target.value;return;}if(!editing)return;dirty=true;if(e.target.id==='fcTitle')editing.title=e.target.value;else if(e.target.dataset.field){const c=editing.cards[+e.target.dataset.index],was=numbersIn(c);c[e.target.dataset.field]=e.target.value;if(c.draw&&c.draw.type!=='icon'&&numbersIn(c)!==was){delete c.draw;const tile=panel.querySelector(`.fc-img-tile[data-index="${e.target.dataset.index}"], .fc-img-tile:has([data-index="${e.target.dataset.index}"])`);if(tile)tile.outerHTML=imageTile(c,+e.target.dataset.index);}c.due=0;c.interval=0;delete c.wrong;if(e.target.dataset.field==='front')delete c.imageTopic;}});
// ── Community decks (api/_deck-community.js): decks students publish for everyone.
// Authors are never shown; every deck is checked for school-friendly words, and
// Knox looks for wrong cards before it goes public ("Checked by Knox").
const CM_SUBJECTS=['Math','Biology','Chemistry','Physics','Earth Science','English','Spanish','French','Other Languages','US History','World History','Geography','Government','Economics','Psychology','Computer Science','Art & Music','Test Prep','Other'];
const CM_GRADES=['Elementary','Middle school','High school','College','Any'];
const cm={sort:'new',subject:'',grade:'',q:'',list:[],busy:false,err:'',deck:null,pub:null};
async function cmApi(method,body,query=''){
 const u=window.currentUser,headers={};if(u?.getIdToken)headers.Authorization='Bearer '+await u.getIdToken();if(body)headers['Content-Type']='application/json';
 const r=await fetch('/api/me?route=deck-community'+query,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
 const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error(j.error||'The Community is busy right now. Please try again.'),{status:r.status,data:j});return j;
}
async function cmLoad(){
 cm.busy=true;cm.err='';cmHome();
 try{cm.list=(await cmApi('GET',null,`&sort=${cm.sort}&subject=${encodeURIComponent(cm.subject)}&grade=${encodeURIComponent(cm.grade)}&q=${encodeURIComponent(cm.q)}`)).decks||[];}catch(e){cm.err=e.message;}
 cm.busy=false;if(panel.querySelector('.fc-cm'))cmHome();
}
function cmHome(){
 cm.deck=null;session=null;editing=null;
 const sorts=[['new','Newest'],['used','Most used'],['top','Most liked']];
 frame({badge:'<span class="fc-badge">🌍 Community decks</span>',title:'Decks from <span class="accent">everyone.</span>',sub:'Made by Knox students and checked for school-friendly words. Add any deck to yours in one tap.'},
  `<div class="fc-topbar fc-make-top">${btn('← Decks','back',{cls:'ghost'})}</div>
   <div class="fc-cm">
   <div class="fc-search-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input class="fc-search" id="fcCmSearch" type="search" aria-label="Search Community decks" placeholder="Search — e.g. cell parts, Spanish verbs…" value="${esc(cm.q)}"></div>
   <div class="fc-cm-filters">
     <div class="fc-chips">${sorts.map(([v,l])=>chip(l,'cm-sort',cm.sort===v,`data-v="${v}"`)).join('')}</div>
     <select class="fc-input fc-cm-select kx-select" data-kx="pill" id="fcCmSubject" aria-label="Subject"><option value="">All subjects</option>${CM_SUBJECTS.map(x=>`<option${x===cm.subject?' selected':''}>${esc(x)}</option>`).join('')}</select>
     <select class="fc-input fc-cm-select kx-select" data-kx="pill" id="fcCmGrade" aria-label="Grade"><option value="">Any grade</option>${CM_GRADES.filter(x=>x!=='Any').map(x=>`<option${x===cm.grade?' selected':''}>${esc(x)}</option>`).join('')}</select>
   </div>
   ${cm.err&&!cm.busy?`<div class="fc-empty"><h2>Community decks didn’t load</h2><p class="fc-sub">${esc(cm.err)}</p><div class="fc-toolbar">${btn('Try again','cm-retry',{cls:'primary small'})}</div></div>`
    :cm.list.length?`<div class="fc-grid">${cm.list.map((d,i)=>`<article class="fc-deck" data-flavor="${FLAVORS[i%4]}">
      <div class="fc-deck-top"><div class="fc-deck-icon" aria-hidden="true">${ICONS[i%4]}</div><div style="min-width:0"><h2 class="fc-deck-name" title="${esc(d.title)}">${esc(d.title)}</h2>
      <div class="fc-pills"><span class="fc-pill">${d.cardCount} cards</span><span class="fc-pill">${esc(d.subject)}</span>${d.checked?'<span class="fc-pill done">✓ Checked</span>':''}</div></div></div>
      <p class="fc-cm-desc">${esc(d.desc||d.preview?.join(' · ')||'')}</p>
      <div class="fc-deck-actions">${btn('Open','cm-open',{cls:'primary small',attrs:`data-id="${esc(d.id)}"`})}${btn('Add to my decks','cm-quick-add',{cls:'small',attrs:`data-id="${esc(d.id)}"`})}</div>
      <p class="fc-cm-meta">${esc(d.grade)}${d.mine?' · Yours':''} · ${d.adds} added · ♥ ${d.likes}</p></article>`).join('')}</div>`
    :`<div class="fc-empty"><h2>${cm.q||cm.subject||cm.grade?'No decks match that':'No decks here yet'}</h2><p class="fc-sub">${cm.q||cm.subject||cm.grade?'Try a different word, subject or grade.':'Be the first: open Share on one of your decks and pick Publish to Community.'}</p></div>`}
   <p class="fc-note">See something wrong or not school-friendly? Open the deck and press Report. 3 reports take a deck down until we check it.</p></div>`,true);
 if(!cm.busy&&!cm.err&&!cm.list.length&&!cm.loadedOnce){cm.loadedOnce=true;cmLoad();}
}
async function cmFetch(id){const {deck}=await cmApi('GET',null,'&id='+encodeURIComponent(id));return deck;}
async function cmOpen(id){
 try{cm.deck=await cmFetch(id);}catch(e){message(e.message);return;}
 const d=cm.deck;
 frame({badge:'<span class="fc-badge">🌍 Community deck</span>',title:esc(d.title),sub:`${d.cardCount} cards · ${esc(d.subject)} · ${esc(d.grade)}${d.desc?`<br>${esc(d.desc)}`:''}`},
  `<div class="fc-topbar fc-make-top">${btn('← Community','cm-home',{cls:'ghost'})}</div>
   <div class="fc-make fc-cm-view">
     <div class="fc-pills">${d.checked?'<span class="fc-pill done">✓ Checked by Knox</span>':''}<span class="fc-pill">${d.mine?'Your deck':'By a Knox student'}</span><span class="fc-pill">Added ${d.adds} time${d.adds===1?'':'s'}</span></div>
     <div class="fc-toolbar fc-cm-actions">${btn('＋ Add to my decks','cm-add',{cls:'primary'})}${btn('Study it now','cm-study')}</div>
     <span class="fc-field-label">The cards</span>
     <ol class="fc-cm-cards">${d.cards.slice(0,60).map((c,i)=>`<li data-n="${i+1}"><b>${esc(c.front)}</b><span>${esc(c.back)}</span></li>`).join('')}</ol>
     ${d.cards.length>60?`<p class="fc-note">…and ${d.cards.length-60} more cards.</p>`:''}
     <div class="fc-cm-foot">${btn(`♥ ${d.likes}`,'cm-like',{cls:'ghost small'+(d.liked?' on':'')})}${d.mine?btn('Take it down','cm-down',{cls:'ghost small danger'}):btn('Report','cm-report',{cls:'ghost small danger'})}</div>
   </div>`,true);
}
function cmAdd(d=cm.deck){
 if(!d)return null;
 let clean;try{clean=validateDeck({title:d.title,cards:d.cards});}catch{message('That deck couldn’t be added.');return null;}
 const copy={id:crypto.randomUUID(),title:clean.title,cards:clean.cards};
 if(!save([copy,...decks]))return null;
 cmApi('POST',{action:'add',id:d.id}).catch(()=>{});
 return copy;
}
function cmPublishView(deck,needsFix=null){
 if(cm.pub?.id!==deck.id)cm.pub={id:deck.id,subject:'',grade:'High school',desc:'',ok:false};
 const P=cm.pub;
 frame({badge:'<span class="fc-badge">🌍 Publish to Community</span>',title:`Share <span class="accent">${esc(deck.title)}</span> with everyone.`,sub:'Anyone can find it in Community decks and add it to theirs. Your name is never shown, and your own photos stay private.'},
  `<div class="fc-topbar fc-make-top">${btn('← Decks','back',{cls:'ghost'})}</div>
   <div class="fc-make">
   ${needsFix?`<div class="fc-cm-fix"><b>Knox found ${needsFix.length} card${needsFix.length===1?'':'s'} that look${needsFix.length===1?'s':''} wrong</b>
     <ol class="fc-cm-cards">${needsFix.map(w=>`<li data-n="${w.i+1}"><b>${esc(deck.cards[w.i]?.front||'')} → ${esc(deck.cards[w.i]?.back||'')}</b><span>${esc(w.reason)}</span></li>`).join('')}</ol>
     <div class="fc-toolbar">${btn('Fix my cards','edit',{cls:'primary small',attrs:`data-id="${esc(deck.id)}"`})}${btn('Publish anyway','cm-publish-go',{cls:'small',attrs:`data-id="${esc(deck.id)}" data-ignore="1"`})}</div>
     <p class="fc-note">Publishing anyway is fine if you’re sure — it just won’t get the “Checked by Knox” badge.</p></div>`:''}
   <span class="fc-field-label">Subject</span>
   <div class="fc-chips">${CM_SUBJECTS.map(x=>chip(esc(x),'cm-pub-subject',P.subject===x,`data-v="${esc(x)}"`)).join('')}</div>
   <span class="fc-field-label" style="margin-top:16px">Grade</span>
   <div class="fc-chips">${CM_GRADES.map(x=>chip(esc(x),'cm-pub-grade',P.grade===x,`data-v="${esc(x)}"`)).join('')}</div>
   <label class="fc-field-label" for="fcPubDesc" style="margin-top:16px">What’s it for? (optional)</label>
   <textarea class="fc-textarea" id="fcPubDesc" rows="2" maxlength="200" placeholder="e.g. Unit 3 vocab for 9th grade biology">${esc(P.desc)}</textarea>
   <label class="fc-switch"><input type="checkbox" id="fcPubOk"${P.ok?' checked':''}><span class="fc-switch-track" aria-hidden="true"></span><span><b>It’s school-friendly</b><small>No bad words, and no personal info — no names, links or phone numbers.</small></span></label>
   ${needsFix?'':`<div class="fc-toolbar" style="margin-top:20px">${btn('🌍 Publish','cm-publish-go',{cls:'primary',attrs:`data-id="${esc(deck.id)}"`})}</div>`}
   <p class="fc-cost">Knox checks the words and looks for wrong answers first, so this takes a few seconds · up to 10 decks a day.</p>
   </div>`,true);
}
async function cmPublish(b){
 const deck=decks.find(x=>x.id===b.dataset.id);if(!deck)return;
 if(!window.currentUser){window.openAuthModal?.('signup');return;}
 const P=cm.pub||{};P.desc=panel.querySelector('#fcPubDesc')?.value??P.desc??'';P.ok=panel.querySelector('#fcPubOk')?.checked??P.ok;
 const subject=P.subject||'',grade=P.grade||'Any',desc=P.desc;
 if(!subject){message('Pick a subject first.');return;}
 if(!b.dataset.ignore&&!P.ok){message('Turn on “It’s school-friendly” first.');return;}
 if(deck.cards.length<3){message('Add at least 3 cards before publishing.');return;}
 const label=b.textContent;b.disabled=true;b.textContent='Checking…';
 try{
  const cards=deck.cards.map(c=>({front:c.front,back:c.back,...(c.image&&LIBRARY_IMAGE.test(c.image)?{image:c.image,imageCredit:c.imageCredit}:{})}));
  const r=await cmApi('POST',{action:'publish',title:deck.title,subject,grade,desc,cards,ignoreFacts:!!b.dataset.ignore});
  cm.list=[];cm.loadedOnce=false;home();message(`“${deck.title}” is in Community decks${r.checked?' — checked by Knox ✓':''}.`,'ok');
 }catch(e){
  if(e.status===409&&e.data?.needsFix){cmPublishView(deck,e.data.needsFix);return;}
  message(e.message);b.disabled=false;b.textContent=label;
 }
}
// Clicking anywhere else closes a deck's Share menu.
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.fc-share-menu, [data-action="share"]'))panel.querySelectorAll('.fc-share-menu').forEach(m=>m.remove());},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')panel.querySelectorAll('.fc-share-menu').forEach(m=>m.remove());});
panel.addEventListener('change',e=>{if(e.target.id==='fcCmSubject'){cm.subject=e.target.value;cmLoad();}else if(e.target.id==='fcCmGrade'){cm.grade=e.target.value;cmLoad();}});
panel.addEventListener('keydown',e=>{if(e.target.id==='fcCmSearch'&&e.key==='Enter'){cm.q=e.target.value.trim().slice(0,60);cmLoad();}});
panel.addEventListener('click',async e=>{
 const b=e.target.closest('[data-action^="cm-"]');if(!b||b.disabled)return;const a=b.dataset.action;
 try{
 if(a==='cm-home'){cm.list.length?cmHome():(cm.loadedOnce=false,cmHome());}
 else if(a==='cm-sort'){cm.sort=b.dataset.v;cmLoad();}
 else if(a==='cm-open')await cmOpen(b.dataset.id);
 else if(a==='cm-add'){const c=cmAdd();if(c){home();message(`“${c.title}” is in your decks now.`,'ok');}}
 else if(a==='cm-study'){const c=cmAdd();if(c)start(c.id,false);}
 else if(a==='cm-like'){const r=await cmApi('POST',{action:'like',id:cm.deck.id});b.innerHTML=(window.KI?.fill||(x=>x))(`♥ ${r.likes}`);b.classList.toggle('on',r.liked);}
 else if(a==='cm-report'){if(!(await knoxConfirm({title:'Report this deck?',body:'Report it if something in it isn’t school-friendly or is badly wrong. 3 reports take it down until we check it.',ok:'Report',cancel:'Cancel',danger:true})))return;await cmApi('POST',{action:'report',id:cm.deck.id,reason:'student report'});b.textContent='Reported — thanks';b.disabled=true;}
 else if(a==='cm-down'){if(!(await knoxConfirm({title:'Take this deck down?',body:'It leaves Community decks. Your own copy stays in My decks.',ok:'Take down',cancel:'Keep it',danger:true})))return;await cmApi('POST',{action:'unpublish',id:cm.deck.id});cm.list=[];cm.loadedOnce=false;cmHome();}
 else if(a==='cm-publish'){const d=decks.find(x=>x.id===b.dataset.id);if(d)cmPublishView(d);}
 else if(a==='cm-pub-subject'||a==='cm-pub-grade'){const d=decks.find(x=>x.id===cm.pub?.id);if(!d)return;cm.pub.desc=panel.querySelector('#fcPubDesc')?.value??cm.pub.desc;cm.pub.ok=panel.querySelector('#fcPubOk')?.checked??cm.pub.ok;cm.pub[a==='cm-pub-subject'?'subject':'grade']=b.dataset.v;b.parentElement.querySelectorAll('.fc-chip').forEach(c=>c.classList.toggle('on',c===b));}
 else if(a==='cm-quick-add'){const d=await cmFetch(b.dataset.id);const c=cmAdd(d);if(c){b.textContent='Added ✓';b.disabled=true;message(`“${c.title}” is in your decks now.`,'ok');}}
 else if(a==='cm-retry'){cm.loadedOnce=false;cmLoad();}
 else if(a==='cm-publish-go')await cmPublish(b);
 }catch(err){if(err.status===401)window.openAuthModal?.('signup');else message(err.message);}
});
panel.addEventListener('click',async e=>{
 const b=e.target.closest('[data-action]');if(!b||b.disabled)return;const action=b.dataset.action,id=b.dataset.id;
 if(action==='learn-return'){if(!dirty||await confirmLeave()){dirty=false;if(history.state?.knoxLearnFlashcards)history.back();else await returnToLesson(learnReturn);}return;}
 if(identity!==key()){load();home();return;}
 try{
 if(action==='create')editor();
 if(action==='make')makeView();
 if(action==='doc-pick')panel.querySelector('#fcDocInput')?.click();
 if(action==='doc-clear'){makeOpts.request=panel.querySelector('#fcMakeReq')?.value??makeOpts.request;makeOpts.files.splice(+b.dataset.index,1);makeView();}
 if(action==='make-go'){b.disabled=true;try{await makeDeck();}finally{b.disabled=false;}}
 if(action==='make-example'){makeOpts.request=b.dataset.text;const t=panel.querySelector('#fcMakeReq');t.value=b.dataset.text;t.focus();}
 if(action==='make-count'||action==='make-style'||action==='make-difficulty'){if(action==='make-count')makeOpts.count=+b.dataset.count;else if(action==='make-style')makeOpts.style=b.dataset.style;else makeOpts.difficulty=b.dataset.difficulty;b.parentElement.querySelectorAll('.fc-chip').forEach(c=>c.classList.toggle('on',c===b));}
 if(action==='upgrade')window.goToPricing?.();
 if(action==='back'){if(!dirty||await knoxConfirm({title:'Discard your changes?',body:'You have edits that aren’t saved yet. If you go back now, they’ll be lost.',ok:'Discard',cancel:'Keep editing',danger:true}))home();}
 if(action==='edit')editor(decks.find(d=>d.id===id));
 if(action==='add'){if(editing.cards.length>=300)throw Error('Maximum 300 cards per deck.');editing.cards.push({front:'',back:''});dirty=true;const i=editing.cards.length-1;renderRows();const row=panel.querySelector('#fcRows').lastElementChild;row.classList.add('fc-row-new');row.scrollIntoView({behavior:document.documentElement.classList.contains('knox-reduce-motion')?'auto':'smooth',block:'center'});panel.querySelector(`#fcFront${i}`)?.focus({preventScroll:true});}
 if(action==='pic-add'){const input=panel.querySelector('#fcPicInput');input.dataset.index=b.dataset.index;input.click();}
 if(action==='pic-remove'){const c=editing.cards[+b.dataset.index];delete c.image;delete c.imageCredit;delete c.draw;dirty=true;if(picker?.index===+b.dataset.index)picker=null;renderRows();}
 if(action==='pic-open'){const i=+b.dataset.index,c=editing.cards[i];picker={index:i,query:'',results:[]};renderRows();panel.querySelector('#fcPicSearch')?.focus();if((c.front||c.back||'').trim())searchPictures(null);}
 if(action==='pic-search')searchPictures(panel.querySelector('#fcPicSearch')?.value||'');
 if(action==='pic-close'){picker=null;renderRows();}
 if(action==='pic-pick'&&picker){const r=picker.results[+b.dataset.k],c=editing.cards[picker.index];if(r&&c){c.image=r.thumb;c.imageCredit=r.credit.slice(0,200);delete c.draw;dirty=true;}picker=null;renderRows();}
 if(action==='remove'){picker=null;editing.cards.splice(+b.dataset.index,1);if(!editing.cards.length)editing.cards.push({front:'',back:''});dirty=true;renderRows();}
 if(action==='bulk'){const cards=parsePasted(panel.querySelector('#fcBulk').value);const existing=editing.cards.filter(c=>c.front.trim()||c.back.trim());validateDeck({title:editing.title||'Draft',cards:[...existing,...cards]});editing.cards=[...existing,...cards];dirty=true;renderEditor();message(`Added ${cards.length} card${cards.length===1?'':'s'}.`,'ok');}
 if(action==='save'){const before=editing.cards.length;editing.cards=editing.cards.filter(c=>c.front.trim()||c.back.trim());if(editing.cards.length&&editing.cards.length!==before)renderEditor();if(!editing.cards.length){editing.cards=[{front:'',back:''}];renderEditor();throw Error('Add at least one card with a question and an answer.');}const valid=validateDeck(editing);const next={...editing,title:valid.title,cards:editing.cards.map((c,i)=>({...valid.cards[i],...c,front:valid.cards[i].front,back:valid.cards[i].back}))};const exists=decks.some(d=>d.id===next.id);if(save(exists?decks.map(d=>d.id===next.id?next:d):[...decks,next])){home();message('Deck saved. Ready when you are!','ok');}}
 if(action==='delete'){
  const user=window.currentUser, owner=identity;
  if(!await knoxConfirm({title:'Delete this deck?',body:'This removes the deck and its study progress, and turns off any link you shared for it. Export first if you want a backup.',ok:'Delete deck',cancel:'Keep it',danger:true}))return;
  if(owner!==key())return;
  b.disabled=true;
  try{await stopSharing(id,user);if(owner===key()&&save(decks.filter(d=>d.id!==id)))home();}
  catch(err){if(owner===key())message(err.message||'Knox couldn’t turn off the shared link. Try again before deleting.');}
  finally{b.disabled=false;}
 }
 if(action==='export')exportView(decks.filter(d=>d.id===id));
 if(action==='share'){
  // A little menu: a link to send, or publish it to Community decks.
  const card=b.closest('.fc-deck'),open=card?.querySelector('.fc-share-menu');
  panel.querySelectorAll('.fc-share-menu').forEach(m=>m.remove());
  if(card&&!open){card.insertAdjacentHTML('beforeend',`<div class="fc-share-menu" role="menu">${btn('🔗 Copy a link','share-link',{cls:'ghost small',attrs:`data-id="${esc(id)}" role="menuitem"`})}${window.currentUser?btn('Stop sharing','share-stop',{cls:'ghost small',attrs:`data-id="${esc(id)}" role="menuitem"`}):''}${btn('🌍 Publish to Community','cm-publish',{cls:'ghost small',attrs:`data-id="${esc(id)}" role="menuitem"`})}</div>`);card.querySelector('.fc-share-menu .fc-btn')?.focus();}
 }
 if(action==='share-link'){panel.querySelectorAll('.fc-share-menu').forEach(m=>m.remove());const d=decks.find(x=>x.id===id);if(d)shareDeck(d,b);}
 if(action==='share-stop'){
  panel.querySelectorAll('.fc-share-menu').forEach(m=>m.remove());
  const user=window.currentUser;
  if(!user||!await knoxConfirm({title:'Stop sharing this deck?',body:'Anyone with the link will lose access. Copies already saved by others stay in their own decks.',ok:'Stop sharing',danger:true}))return;
  if(window.currentUser?.uid!==user.uid)return;
  await stopSharing(id,user);
  if(window.currentUser?.uid===user.uid)message('The shared link is off.','ok');
 }
 if(action==='export-all')exportView(decks);
 if(action==='export-json'&&exportTarget){exportData(exportTarget);message('Saved a Knox backup (.json).','ok');}
 if(action==='export-csv'&&exportTarget){exportCsv(exportTarget);message('Saved a spreadsheet (.csv).','ok');}
 if(action==='export-text'&&exportTarget){try{await navigator.clipboard.writeText(toTabText(exportTarget));message(`Copied ${exportTarget.reduce((n,d)=>n+d.cards.length,0)} cards — paste them anywhere.`,'ok');}catch{message('Your browser blocked copying. Use the Spreadsheet option instead.');}}
 if(action==='import-paste'){const cards=parsePasted(panel.querySelector('#fcPaste')?.value);openCards(cards,'Pasted cards');}
 if(action==='import-to-make'&&importNote){const files=importNote.files;importNote=null;makeView();await takeFiles(files);}
 if(action==='import-note-x'){importNote=null;importView();}
 if(action==='make-cancel'){generationVersion++;makeView();message('Stopped. Your request is still here.','ok');}
 if(action==='import-pick')panel.querySelector('#fcImportInput')?.click();
 if(action==='sample'){b.disabled=true;try{await sampleDeck();}finally{b.disabled=false;}}
 if(action==='due'||action==='practice')start(id,action==='due');
 if(action==='flip'&&session)flip();
 if(['again','good','easy'].includes(action)&&session?.flipped){const s=session,index=s.queue[0];const next=structuredClone(decks);const d=next.find(d=>d.id===s.id);d.cards[index]=schedule(d.cards[index],action);if(!save(next))return;s.queue.shift();if(action==='again'){s.queue.splice(Math.min(3,s.queue.length),0,index);s.retry.add(index);s.again++;if(s.queue.length>1)message('↻ Knox will bring this one back in a few cards.','ok');}else s.retry.delete(index);s.reviewed++;s.flipped=false;if(s.reviewed===5||(!s.queue.length&&s.reviewed>=3))window.knoxFlameFest?.studied();study();}
 if(action==='import')importView();
 if(action==='quiz')quizMenu(id);
 if(action==='quiz-menu'&&quizFor){quizMenu(quizFor);}
 if(action==='quiz-count'){quizCount=+b.dataset.count;b.parentElement.querySelectorAll('.fc-chip').forEach(c=>c.classList.toggle('on',c===b));const st=panel.querySelector('.fc-quiz-status');if(st)st.outerHTML=quizStatus(quizDeck());}
 if(action==='quiz-mc'&&quizFor){b.disabled=true;try{await quizStart(quizFor);}finally{b.disabled=false;}}
 if(action==='quiz-match'&&quizFor)matchStart(quizFor);
 if(action==='quiz-pick'&&quiz?.mode==='mc')quizPick(+b.dataset.k);
 if(action==='quiz-next'&&quiz?.mode==='mc')quizNext();
 if(action==='quiz-study'&&quiz)quizStudy();
 if(action==='match-pick')matchPick(b.dataset.side,+b.dataset.k);
 }catch(err){message(err.message);}
});
// Space flips, 1/2/3 grade — but never while typing. A focused button
// already turns Space into a click, so leave that to the browser.
document.addEventListener('keydown',e=>{if(e.target?.id==='fcMakeReq'&&e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();panel.querySelector('[data-action="make-go"]')?.click();return;}if(!panel.hidden&&(session||quiz)&&e.key==='Escape'){e.preventDefault();home();return;}if(!panel.hidden&&quiz?.mode==='mc'&&!quiz.done&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){const it=quiz.items[quiz.at],k=+e.key;if(it.picked===null&&k>=1&&k<=it.options.length){e.preventDefault();quizPick(k-1);return;}if(it.picked!==null&&e.key==='Enter'&&e.target.tagName!=='BUTTON'){e.preventDefault();quizNext();return;}}if(panel.hidden||!session||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.ctrlKey||e.metaKey||e.altKey)return;if(e.code==='Space'&&e.target.tagName==='BUTTON')return;const action=e.code==='Space'?'flip':({'1':'again','2':'good','3':'easy'}[e.key]);const b=action&&panel.querySelector(`[data-action="${action}"]`);if(b){e.preventDefault();b.click();}});
// Boxes grow with what you type (flashcards.css field-sizing); browsers without it get the same here.
if(!window.CSS?.supports?.('field-sizing','content')){const fit=t=>{t.style.height='auto';t.style.height=Math.min(t.scrollHeight+4,320)+'px';};for(const ev of ['input','focusin'])panel.addEventListener(ev,e=>{if(e.target.matches?.('.fc-textarea'))fit(e.target);});}
load();
