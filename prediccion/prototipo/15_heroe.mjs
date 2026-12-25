import fs from 'fs'; import { projectMetric } from './wpr_fix.mjs';
const R='../../public/data/';const S=[];for(let y=2010;y<=2025;y++)S.push(`${y}-${String((y+1)%100).padStart(2,'0')}`);const H=new Map();
for(const s of S)for(const e of JSON.parse(fs.readFileSync(R+`nba_pergame_${s}.json`))){if(!H.has(e.name))H.set(e.name,[]);H.get(e.name).push(e.ppg)}
for(const n of ['Luka Dončić','Shai Gilgeous-Alexander','Anthony Edwards','Jaylen Brown','Tyrese Maxey','Nikola Jokić','Donovan Mitchell','Kawhi Leonard','Giannis Antetokounmpo','Stephen Curry','Kevin Durant','Jayson Tatum','LeBron James','Victor Wembanyama','Stephon Castle','Jalen Brunson']){const v=H.get(n);console.log(n,v?projectMetric(v,'ppg',10.9).p50:'?')}
