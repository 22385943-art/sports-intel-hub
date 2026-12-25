import fs from 'fs'; import { projectMetric } from './wpr_fix.mjs';
// Variante: MISMO codigo, pero los datos se centran antes (la penalizacion ridge deja de empujar el nivel hacia 0)
const R=process.argv[2]+'/public/data/';const S=[];for(let y=2010;y<=2025;y++)S.push(`${y}-${String((y+1)%100).padStart(2,'0')}`);
const H=new Map();for(const s of S)for(const e of JSON.parse(fs.readFileSync(R+`nba_pergame_${s}.json`))){if(!H.has(e.name))H.set(e.name,[]);H.get(e.name).push(e.ppg)}
const mean=10.9;
for(const n of ['Nikola Jokić','Stephen Curry','Luka Dončić','Jayson Tatum','LeBron James','Stephon Castle','Shai Gilgeous-Alexander']){const v=H.get(n);if(!v){console.log(n,'?');continue}
 const c=v.reduce((a,b)=>a+b,0)/v.length;const a=projectMetric(v,'ppg',mean);const b=projectMetric(v.map(x=>x-c),'xx',mean-c);
 const rango=Math.max(...v)-Math.min(...v),lam=(rango/8)**2;let s0=0;for(let i=0;i<v.length;i++)s0+=Math.exp(.5*(i-v.length+1));
 console.log(n.padEnd(26),'historial',v.map(x=>x.toFixed(0)).join(' '),'| motor',a.p50,'| centrado',(b.p50+c).toFixed(1),'| lambda',lam.toFixed(2),'vs peso total',s0.toFixed(2),'-> conserva ~'+(100*s0/(s0+lam/2)).toFixed(0)+'% del nivel')}
