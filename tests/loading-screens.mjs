// Dec 13 2026 (user): going from a legal page (or the app) to the landing page, the
// loading screen flashed a different look and size for about a second. The legal
// pages' loader had drifted (gray card, round spinner, no Winter look, no page zoom).
// These keep the three loading screens (landing, app, legal pages) one and the same.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
const read=n=>readFileSync(new URL('../'+n,import.meta.url),'utf8');
const LEGAL=['terms.html','privacy.html','refund.html','reviews.html','updates.html'];

// The inline <head> scripts that read the saved look, run with a pretend browser.
function look(file, saved, month, hostname='www.knoxknowsapp.com') {
 const classes=new Set(), attrs={};
 const documentElement={classList:{add:c=>classes.add(c)},setAttribute:(k,v)=>attrs[k]=v,style:{}};
 const ctx={document:{documentElement},localStorage:{getItem:k=>k==='knoxTheme'?saved:null},
  Date:function(){return {getMonth:()=>month};},location:{hostname,search:''}};
 const head=read(file).split('</head>')[0];
 for(const m of head.matchAll(/<script>([\s\S]*?)<\/script>/g)) if(m[1].includes('knoxTheme')) runInNewContext(m[1],ctx);
 return [...classes].filter(c=>c.startsWith('knox-winter')||c==='knox-seasonal').sort().join(' ')+' | '+(attrs['data-theme']||'light');
}

test('legal pages pick the same look as the landing page (Winter included) for every saved look',()=>{
 for(const saved of [null,'light','dark','seasonal','christmas','christmas-night','winter','winter-night'])
  for(const [month,host] of [[0,'www.knoxknowsapp.com'],[11,'www.knoxknowsapp.com'],[11,'knoxknowspreview.vercel.app'],[3,'www.knoxknowsapp.com']]) {
   const want=look('index.html',saved,month,host);
   for(const f of LEGAL) assert.equal(look(f,saved,month,host),want,`${f}, saved ${saved}, month ${month}, ${host}`);
  }
 assert.equal(look('terms.html','winter',0),'knox-winter knox-winter-season | light');
});

// desktop-fit.js with a pretend window: how big the loading card ends up on each page.
function cardScale(attr, w, h) {
 const props={}, root={style:{setProperty:(k,v)=>props[k]=v},classList:{toggle(){}}};
 const ctx={innerWidth:w,innerHeight:h,addEventListener(){},
  matchMedia:()=>({matches:w>900||w>=769}), // a computer with a mouse
  document:{documentElement:root,currentScript:{getAttribute:a=>attr&&a===attr[0]?attr[1]:null}}};
 ctx.window=ctx; runInNewContext(read('desktop-fit.js'),ctx);
 return Number(root.style.zoom||1)*Number(props['--kz-loader']);
}

test('the loading card is the same size on the landing page, the app and the legal pages',()=>{
 for(const [w,h] of [[1440,900],[1440,760],[1280,700],[1000,650],[880,700],[800,560],[1366,600]]) {
  const landing=cardScale(null,w,h), app=cardScale(['data-narrow','desktop'],w,h), legal=cardScale(['data-loader-only','1'],w,h);
  assert.ok(Math.abs(app-landing)<0.006,`app ${app} vs landing ${landing} at ${w}x${h}`);
  assert.ok(Math.abs(legal-landing)<0.006,`legal ${legal} vs landing ${landing} at ${w}x${h}`);
 }
});

test('legal pages: the landing loader card, bar and snow, and the page itself is never zoomed',()=>{
 for(const f of LEGAL) {
  const page=read(f);
  assert.match(page,/<script src="\/desktop-fit.js" data-loader-only="1"><\/script>/,f);
  assert.match(page,/<div id="pageLoading"[^>]*>\s*<div class="page-loading-flakes" aria-hidden="true">(<i><\/i>){12}<\/div>/,f);
  assert.ok(Buffer.from(page).indexOf('<meta charset="UTF-8">')<1024,`${f}: charset must stay in the first 1024 bytes`);
 }
 const css=read('legal-theme.css');
 assert.match(css,/#pageLoading \.page-loading-content \{[^}]*min-width:230px;[^}]*border-color:#FF6B00;[^}]*box-shadow:0 6px 0 #CC5500;[^}]*zoom:var\(--kz-loader, 1\)/);
 assert.match(css,/#pageLoading \.page-loading-spinner \{[^}]*width:120px; height:12px;/);
 assert.match(css,/html\.knox-winter-season \.page-loading-flakes \{ display:block;/);
 assert.doesNotMatch(css,/#pageLoading \.page-loading-content \{[^}]*border-color:var\(--loader-border\)/,'the gray card is gone');
 for(const [f,sel] of [['index.html','.landing-loading-content'],['app.html','.app-loading-content']])
  assert.ok(read(f).includes(`${sel} { zoom: var(--kz-loader, 1); }`),f);
});
