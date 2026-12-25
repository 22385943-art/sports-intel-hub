import fs from 'fs'; import { projectMetric } from './wpr_fix.mjs';
const D=process.argv[2]+'/public/data/'; const S=[];for(let y=1996;y<=2025;y++)S.push(`${y}-${String((y+1)%100).padStart(2,'0')}`);
const norm=n=>(n||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const br={};for(const s of S)br[s]=JSON.parse(fs.readFileSync(D+`bref_advanced_${s}.json`));
const pg={};for(const s of S){try{pg[s]=JSON.parse(fs.readFileSync(D+`nba_pergame_${s}.json`))}catch{}}
const out=['fuente,temporada,clave,metrica,p10,p50,p90,ultima,n'];
for(let i=8;i<S.length;i++){const T=S[i];const hist=S.slice(Math.max(0,i-15),i);const m=new Map();
 for(const s of hist)for(const e of br[s]){const k=norm(e.name);if(!m.has(k))m.set(k,[]);m.get(k).push(e)}
 const prev=br[S[i-1]];const pgPrev=pg[S[i-1]];let q=prev;if(pgPrev){const ok=new Set(pgPrev.filter(p=>p.gp>=10&&p.mpg>=15).map(p=>norm(p.name)));q=prev.filter(e=>ok.has(norm(e.name)))}
 const now=new Set(br[T].map(e=>norm(e.name)));
 for(const met of ['bpm','per','ts','vorp']){const mean=q.reduce((a,e)=>a+(e[met]||0),0)/q.length;
  for(const [k,h] of m){if(!now.has(k))continue;const r=projectMetric(h.map(e=>e[met]),met,mean);out.push(['bref',T,JSON.stringify(k),met,r.p10,r.p50,r.p90,h[h.length-1][met],h.length].join(','))}}
 if(pg[T]&&i>=S.indexOf('2010-11')+4){const mp=new Map();for(const s of S.slice(0,i))if(pg[s])for(const e of pg[s]){if(!mp.has(String(e.id)))mp.set(String(e.id),[]);mp.get(String(e.id)).push(e)}
  const qq=pgPrev.filter(p=>p.gp>=10&&p.mpg>=15);const ids=new Set(pg[T].map(e=>String(e.id)));
  for(const met of ['ppg','rpg','apg']){const mean=qq.reduce((a,e)=>a+e[met],0)/qq.length;for(const [k,h] of mp){if(!ids.has(k))continue;const r=projectMetric(h.map(e=>e[met]),met,mean);out.push(['pg',T,k,met,r.p10,r.p50,r.p90,h[h.length-1][met],h.length].join(','))}}}}
fs.writeFileSync('wpr_fix.csv',out.join('\n'));console.log(out.length-1,'proyecciones historicas');
