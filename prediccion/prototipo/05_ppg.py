import json,glob,os,sys,numpy as np,pandas as pd
D=[]
for f in sorted(glob.glob(sys.argv[1]+'/public/data/nba_pergame_*.json')):
    s=os.path.basename(f)[12:19]; 
    for e in json.load(open(f,encoding='utf8')): D.append((s,int(s[:4]),str(e['id']),e['name'],e['gp'],e['mpg'],e['ppg'],e['rpg'],e['apg']))
P=pd.DataFrame(D,columns=['temporada','t','clave','nombre','gp','mpg','ppg','rpg','apg'])
for arch in ('wpr.csv','wpr_fix.csv'):
    W=pd.read_csv(arch); W=W[W.fuente=='pg']; W['clave']=W.clave.astype(str)
    for m in ('ppg','rpg','apg'):
        x=W[W.metrica==m].merge(P[['temporada','clave','nombre','gp','mpg',m]],on=['temporada','clave']); x=x[(x.gp>=41)&(x.mpg>=20)]
        print(arch,m,'n',len(x),'| MAE motor',round((x.p50-x[m]).abs().mean(),2),'| repetir ultima temporada',round((x.ultima-x[m]).abs().mean(),2),'| cobertura 80% real:',round(100*((x[m]>=x.p10)&(x[m]<=x.p90)).mean(),1),'%','| sesgo en los >=25ppg' if m=='ppg' else '',round((x[x[m]>=25].p50-x[x[m]>=25][m]).mean(),2) if m=='ppg' else '')
