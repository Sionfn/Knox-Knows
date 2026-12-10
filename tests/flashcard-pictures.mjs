import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import * as draw from '../api/_draw.js';
const source=readFileSync(new URL('../api/generate-flashcards.js',import.meta.url),'utf8');
const helper=source.slice(source.indexOf('const WIKI_HEADERS'),source.indexOf('export default async function handler'));
const file=(name,src,main=false)=>({name,src,main,credit:'Wikimedia Commons · Artist · CC BY 4.0'});
// commons: {search words: [[file name, src]]}; openverse: {query: [results]};
// unsafe: picture srcs moderation flags; moderation 'down' answers nothing.
function harness(articles={},{commons={},openverse={},unsafe=[],moderation='up'}={}){
 const calls=[],checked=[];let active=0,peak=0;
 const ctx={console,AbortSignal,...draw,LIMITS:{mega:{deckCards:40}},process:{env:{OPENAI_API_KEY:'test'}},fetch:async(raw,options={})=>{
  const u=new URL(raw);calls.push(u);peak=Math.max(peak,++active);await Promise.resolve();active--;
  if(u.hostname==='api.openai.com'){
   const src=JSON.parse(options.body).input[0].image_url.url;checked.push(src);
   if(moderation==='down')return {ok:false,json:async()=>({})};
   return {ok:true,json:async()=>({results:[{flagged:unsafe.includes(src),category_scores:{sexual:0.001}}]})};
  }
  if(u.hostname==='api.openverse.org')return {ok:true,json:async()=>({results:openverse[u.searchParams.get('q')]||[]})};
  if(u.hostname==='commons.wikimedia.org'){
   const q=u.searchParams.get('gsrsearch').replace(/ filetype:.*$/,'');
   const pages=Object.fromEntries((commons[q]||[]).map(([title,src,width=600,desc=''],i)=>[i,{title,index:i+1,imagerepository:'local',imageinfo:[{width,thumburl:src,extmetadata:{Artist:{value:'Searcher'},LicenseShortName:{value:'CC BY-SA 4.0'},ImageDescription:{value:desc}}}]}]));
   return {ok:true,json:async()=>({query:{pages}})};
  }
  const title=u.searchParams.get('titles');const a=articles[title]||{pictures:[]};
  const pages=Object.fromEntries(a.pictures.map((p,i)=>[i,{title:p.name,imagerepository:'shared',imageinfo:[{width:600,thumburl:p.src,extmetadata:{Artist:{value:'Artist'},LicenseShortName:{value:'CC BY 4.0'},...(p.tags?{Categories:{value:p.tags}}:{})}}]}]));
  return {ok:true,json:async()=>u.searchParams.has('list')?{query:{search:[]}}:u.searchParams.get('prop')==='pageimages'?{query:{pages:{1:{title,pageimage:a.pictures.find(p=>p.main)?.name.replace(/^File:/,'').replace(/ /g,'_')}}}}:{query:{pages}}};
 }};
 runInNewContext(helper,ctx);return {ctx,calls,checked,peak:()=>peak};
}
test('a picture is never on two cards: the second card searches Commons for its own, or stays blank',async()=>{
 const relevant=file('File:Chlorophyll absorption spectrum.svg','https://upload.wikimedia.org/chlorophyll.png',true);
 const articles={Chlorophyll:{pictures:[relevant,file('File:Research institute building.jpg','https://upload.wikimedia.org/building.jpg')]}};
 const deck=()=>[{front:'What makes a leaf green?',back:'Chlorophyll.',imageTitle:'Chlorophyll'},{front:'What does chlorophyll absorb?',back:'Light energy for photosynthesis.',imageTitle:'Chlorophyll'}];
 const h=harness(articles,{commons:{chlorophyll:[['File:Chlorophyll absorption spectrum.svg',relevant.src],['File:Chlorophyll light absorption leaf.png','https://upload.wikimedia.org/absorb.png']]}});
 const cards=deck();await h.ctx.addPictures(cards);
 assert.equal(cards[0].image,relevant.src);assert.equal(cards[1].image,'https://upload.wikimedia.org/absorb.png');
 assert.equal(cards[1].imageCredit,'Wikimedia Commons · Searcher · CC BY-SA 4.0');
 assert.equal(h.calls.filter(u=>u.searchParams.get('titles')==='Chlorophyll').length,2,'same article fetched once per deck');
 assert.deepEqual(h.checked,['https://upload.wikimedia.org/absorb.png'],'only searched pictures go through moderation');
 const none=harness(articles);const blank=deck();await none.ctx.addPictures(blank);
 assert.equal(blank[0].image,relevant.src);assert.equal(blank[1].image,undefined,'no repeat when nothing else fits');
});
test('visual backup articles fill missing primary pictures and internal suggestions are removed',async()=>{
 const h=harness({'Bone tissue':{pictures:[file('File:Bone tissue diagram.png','https://upload.wikimedia.org/bone.png',true)]}});
 const cards=[{front:'What does an osteocyte do?',back:'Maintains bone tissue.',imageTitle:'Missing specific title',imageAlternatives:['Missing backup','Bone tissue']}];
 await h.ctx.addPictures(cards);
 assert.equal(cards[0].image,'https://upload.wikimedia.org/bone.png');assert.equal(cards[0].imageTopic,'Bone tissue');
 assert.equal(cards[0].imageAlternatives,undefined);assert.equal(cards[0].imageTitle,undefined);
});
test('missing primary suggestions can start with a valid backup and unrelated animals remain excluded',async()=>{
 const h=harness({'Human eye':{pictures:[file('File:Krill eye.png','https://upload.wikimedia.org/krill.png',true),file('File:Human eye diagram.png','https://upload.wikimedia.org/human.png')]}});
 const cards=[{front:'What does the human retina do?',back:'Detects light at the back of the human eye.',imageAlternatives:['Human eye']}];
 await h.ctx.addPictures(cards);
 assert.equal(cards[0].image,'https://upload.wikimedia.org/human.png');
});
test('expired picture budget leaves usable cards without doing network work or leaking metadata',async()=>{
 const h=harness();const cards=[{front:'Question',back:'Answer',imageTitle:'Topic',imageAlternatives:['Other topic']}];
 await h.ctx.addPictures(cards,Date.now()-1);
 assert.equal(h.calls.length,0);assert.equal(cards[0].front,'Question');assert.equal(cards[0].image,undefined);
 assert.equal(cards[0].imageAlternatives,undefined);assert.equal(cards[0].imageTitle,undefined);
});
test('Earth-weight cards use a relevant backup instead of a broad article galaxy photo',async()=>{
 const h=harness({Gravity:{pictures:[file('File:UGC 1810 and UGC 1813 captured by Hubble.jpg','https://upload.wikimedia.org/galaxy.jpg',true)]},Weight:{pictures:[file('File:Mass versus weight Earth.svg','https://upload.wikimedia.org/weight.png',true)]}});
 const cards=[{front:'How does gravity give an object weight near Earth?',back:'Weight is the gravitational force on the object.',imageTitle:'Gravity',imageAlternatives:['Weight']}];
 await h.ctx.addPictures(cards);assert.equal(cards[0].image,'https://upload.wikimedia.org/weight.png');
 const actual={front:'What are the interacting galaxies UGC 1810 and UGC 1813?',back:'Two galaxies viewed by Hubble.',imageTitle:'Gravity'};
 await h.ctx.addPictures([actual]);assert.equal(actual.image,'https://upload.wikimedia.org/galaxy.jpg','real astronomy questions can use astronomy pictures');
});
test('large decks bound concurrent article requests rather than sending every lookup at once',async()=>{
 const articles=Object.fromEntries(Array.from({length:16},(_,i)=>['Topic '+i,{pictures:[file('File:Topic diagram '+i+'.png','https://upload.wikimedia.org/'+i+'.png',true)]}]));
 const h=harness(articles);const cards=Object.keys(articles).map(t=>({front:t+' question',back:'Answer',imageTitle:t}));
 await h.ctx.addPictures(cards);
 assert.equal(cards.filter(c=>c.image).length,16);assert.ok(h.peak()<=8,'at most four articles / eight requests at once');
});

const ov=(title,source='nasa',extra={})=>({title,source,creator:'Goddard Photo',license:'by',license_version:'2.0',mature:false,width:800,thumbnail:'https://api.openverse.org/v1/images/3008df5c-244c-4840-9b29-7e543c7fab1f/thumb/',...extra});
test('Commons search skips unsafe names, other-language copies, unrelated files and flagged pictures',async()=>{
 const card={front:'What does a production possibilities frontier show?',back:'The opportunity cost of making more of one good.',imageTitle:'Opportunity cost'};
 const h=harness({},{commons:{'opportunity cost':[
  ['File:PPF opportunity cost-mr.svg','https://upload.wikimedia.org/mr.png'],
  ['File:Nude opportunity cost.jpg','https://upload.wikimedia.org/nsfw.png'],
  ['File:Research institute building.jpg','https://upload.wikimedia.org/building.png'],
  ['File:Opportunity cost calculation.png','https://upload.wikimedia.org/flagged.png'],
  ['File:PPF opportunity cost.svg','https://upload.wikimedia.org/ppf.png'],
  ['File:Commons-logo.svg','https://upload.wikimedia.org/logo.png'],
 ]},unsafe:['https://upload.wikimedia.org/flagged.png']});
 await h.ctx.addPictures([card]);
 assert.equal(card.image,'https://upload.wikimedia.org/ppf.png');
 assert.deepEqual(h.checked,['https://upload.wikimedia.org/flagged.png','https://upload.wikimedia.org/ppf.png']);
 assert.equal(h.calls.filter(u=>u.hostname==='api.openverse.org').length,0,'Openverse only when Commons has nothing');
});
test('Openverse is the last resort: museum and NASA collections only, credited, never Flickr',async()=>{
 const card={front:'What happened when Apollo 11 landed?',back:'Armstrong and Aldrin walked on the Moon in 1969.',imageTitle:'Apollo 11'};
 const good=ov('Apollo 11 astronauts Armstrong and Aldrin on the Moon');
 const h=harness({},{openverse:{'apollo':[ov('Armstrong Aldrin Apollo Moon snapshot','flickr',{thumbnail:'https://api.openverse.org/v1/images/11111111-1111-1111-1111-111111111111/thumb/'}),ov('Armstrong Aldrin Apollo Moon','nasa',{mature:true}),ov('Armstrong Aldrin Apollo Moon link','nasa',{thumbnail:'https://evil.example/apollo.png'}),good]}});
 await h.ctx.addPictures([card]);
 assert.equal(card.image,good.thumbnail);
 assert.equal(card.imageCredit,'NASA via Openverse · Goddard Photo · CC BY 2.0');
 const q=h.calls.find(u=>u.hostname==='api.openverse.org');
 assert.equal(q.searchParams.get('license_type'),'commercial');assert.ok(!q.searchParams.get('source').includes('flickr'));
});
test('one shared word is not a match unless it is the whole name',async()=>{
 const card={front:'How can Congress override a veto?',back:'With a two-thirds vote in both the House and the Senate.',imageTitle:'Veto'};
 const h=harness({},{commons:{veto:[['File:Vimpelin Veto 1960.jpg','https://upload.wikimedia.org/team.jpg']]}});
 await h.ctx.addPictures([card]);assert.equal(card.image,undefined,'a sports team called Veto');
 const ok={front:'How can Congress override a veto?',back:'With a two-thirds vote in both the House and the Senate.',imageTitle:'Veto'};
 const h2=harness({},{commons:{veto:[['File:Vimpelin Veto 1960.jpg','https://upload.wikimedia.org/team.jpg'],['File:Veto.png','https://upload.wikimedia.org/veto.png'],['File:Congress veto override vote.png','https://upload.wikimedia.org/override.png']]}});
 await h2.ctx.addPictures([ok]);assert.equal(ok.image,'https://upload.wikimedia.org/override.png');
});
test('two shared words are not a match when most of the name is about something else',async()=>{
 const chief={front:'What is the president’s role as commander in chief?',back:'The president leads the armed forces.',imageTitle:'Commander-in-chief'};
 const senate={front:'How does the Senate check the president’s power to appoint officials?',back:'The Senate must confirm appointed judges and officials.',imageTitle:'Advice and consent'};
 const h=harness({},{commons:{'commander chief':[['File:Commander Matthias assumes role of Commanding Officer (4977315).jpg','https://upload.wikimedia.org/navy.jpg']],'advice consent':[['File:Ceremonial Etiquette for the Newly Appointed Officials WDL4706.jpg','https://upload.wikimedia.org/etiquette.jpg'],['File:Senate confirms appointed officials.png','https://upload.wikimedia.org/confirm.png']]}});
 await h.ctx.addPictures([chief,senate]);
 assert.equal(chief.image,undefined);assert.equal(senate.image,'https://upload.wikimedia.org/confirm.png');
});
test('photo-stream copies named with a caption must be described as the card’s topic',async()=>{
 const civics={front:'What are checks and balances?',back:'Each branch of government can limit the others.',imageTitle:'Checks and balances'};
 const volcano={front:'What comes out of a volcano when it erupts?',back:'Lava, ash and volcanic gases.'};
 const h=harness({},{commons:{'checks balances':[['File:Checks and Balances (8396464).jpg','https://upload.wikimedia.org/airforce.jpg',600,'<p>Budget analysts conduct a financial analysis at RAF Lakenheath.</p>']],
  'volcano erupts lava':[['File:Raikoke Volcano Erupts (48132762546).jpg','https://upload.wikimedia.org/raikoke.jpg',600,'Raikoke Volcano on the Kuril Islands rarely erupts.']]}});
 await h.ctx.addPictures([civics,volcano]);
 assert.equal(civics.image,undefined,'a budget office photo called Checks and Balances');
 assert.equal(volcano.image,'https://upload.wikimedia.org/raikoke.jpg');
});
test('article pictures that share a word or two but are mostly about something else are skipped',async()=>{
 const treaty={front:'How does the Senate check the president’s power to make treaties?',back:'Two-thirds of senators must approve a treaty.',imageTitle:'Treaty Clause'};
 const court={front:'What does Article III of the Constitution establish?',back:'The Supreme Court and the federal court system.',imageTitle:'Article Three of the United States Constitution'};
 const h=harness({'Treaty Clause':{pictures:[file('File:1979- Average age of US Senators.svg','https://upload.wikimedia.org/age.png'),file('File:Senators approve the treaty.jpg','https://upload.wikimedia.org/approve.jpg')]},
  'Article Three of the United States Constitution':{pictures:[file('File:Hypothetical Popular Vote Supreme Court Nominations.png','https://upload.wikimedia.org/hypo.png')]}});
 await h.ctx.addPictures([treaty,court]);
 assert.equal(treaty.image,'https://upload.wikimedia.org/approve.jpg');
 assert.equal(court.image,undefined);
});
test('searched things named after a topic (a trophy, a ship) are skipped unless the card is about them',async()=>{
 const chief={front:'What is the president’s role as commander in chief?',back:'The president leads the armed forces.',imageTitle:'Commander-in-chief'};
 const navy={front:'Which ship is nicknamed Old Ironsides?',back:'The USS Constitution, a ship launched in 1797.',imageTitle:'USS Constitution'};
 const h=harness({},{commons:{'commander chief':[['File:Commander in Chief\'s Trophy.jpg','https://upload.wikimedia.org/trophy.jpg']],'uss constitution':[['File:USS Constitution ship.jpg','https://upload.wikimedia.org/ship.jpg']]}});
 await h.ctx.addPictures([chief,navy]);
 assert.equal(chief.image,undefined,'a football trophy');assert.equal(navy.image,'https://upload.wikimedia.org/ship.jpg','the card is about the ship');
});
test('no moderation answer means no searched picture, and Openverse searches are capped per deck',async()=>{
 const card={front:'What is a thylakoid?',back:'A membrane sac inside a chloroplast.',imageTitle:'Thylakoid'};
 const h=harness({},{commons:{thylakoid:[['File:Thylakoid membrane.svg','https://upload.wikimedia.org/thylakoid.png']]},moderation:'down'});
 await h.ctx.addPictures([card]);assert.equal(card.image,undefined);
 const many=Array.from({length:20},(_,i)=>({front:'Question about topic'+'abcdefghijklmnopqrst'[i]+'x',back:'Answer',imageTitle:'Topic '+'abcdefghijklmnopqrst'[i]+'x'}));
 const ovh=harness();await ovh.ctx.addPictures(many);
 assert.ok(ovh.calls.filter(u=>u.hostname==='api.openverse.org').length<=8);
});
test('decks, share links, Community and the deck page accept Openverse pictures but nothing else new',async()=>{
 const {cleanImage}=await import('../flashcards-core.js');
 const thumb='https://api.openverse.org/v1/images/3008df5c-244c-4840-9b29-7e543c7fab1f/thumb/';
 assert.equal(cleanImage({image:thumb}).image,thumb);
 for(const bad of ['https://api.openverse.org/v1/images/?q=x','https://api.openverse.org/v1/images/3008df5c-244c-4840-9b29-7e543c7fab1f/thumb/x','https://live.staticflickr.com/a.jpg'])assert.deepEqual(cleanImage({image:bad}),{});
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 for(const p of ['api/_share-deck.js','api/_deck-community.js','deck.html'])assert.match(read(p),/api\\.openverse\\.org\\\/v1\\\/images\\\/\[0-9a-f-\]\{36\}\\\/thumb\\\//,p);
 assert.match(read('flashcards.js'),/LIBRARY_IMAGE\.test\(c\.image\)/);
 assert.match(read('privacy.html'),/Openverse/);
});
test('record labels, logos and pop stars are skipped, even as the article’s main picture, unless the card is about music',async()=>{
 const single={...file('File:Madonna-like-a-virgin-sire-6.jpg','https://upload.wikimedia.org/single.jpg',true),tags:'Text logos|Like a Virgin (song)|Music in 1984|With trademark|Vinyl singles'};
 const diagram=file('File:Simile comparison diagram.png','https://upload.wikimedia.org/simile.png');
 const h=harness({Simile:{pictures:[single,diagram]}});
 const cards=[{front:'What is a simile?',back:'A comparison using like or as.',imageTitle:'Simile'}];
 await h.ctx.addPictures(cards);
 assert.equal(cards[0].image,'https://upload.wikimedia.org/simile.png');
 const music=[{front:'Which 1984 song did Madonna sing?',back:'Like a Virgin.',imageTitle:'Simile'}];
 await harness({Simile:{pictures:[single]}}).ctx.addPictures(music);
 assert.equal(music[0].image,'https://upload.wikimedia.org/single.jpg','fine on a card about music');
});
