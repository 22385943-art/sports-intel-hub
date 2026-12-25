import pandas as pd, numpy as np, json
from scipy.stats import norm
X=pd.read_parquet('comparado.parquet').reset_index(drop=True); w=(X.margen>0).values.astype(int); rng=np.random.default_rng(1)
def boot(d,n=1500): 
    b=[d[rng.integers(0,len(d),len(d))].mean() for _ in range(n)]; return round(d.mean(),4),[round(v,4) for v in np.quantile(b,[.025,.975])]
am=((X.p_m>.5).values==w)*100.; av=((X.p_v>.5).values==w)*100.; print('acierto cierre - modelo (puntos):',boot(av-am)); print('MAE modelo - cierre:',boot(((X.m_final-X.margen).abs()-(X.linea-X.margen).abs()).values)); print('acierto lineal - red neuronal:',boot(am-((X.m_nn>0).values==w)*100.)); print('acierto modelo - solo equipo:',boot(am-((X.p_equipo>.5).values==w)*100.))
for n,k in (('2017-2019 (solapa con el ajuste)',X.temp<=2019),('2020-2026 (nunca visto)',X.temp>=2020)): print(n,'n',k.sum(),'acierto modelo',round(am[k].mean(),2),'cierre',round(av[k].mean(),2),'MAE',round((X.m_final-X.margen).abs()[k].mean(),2),round((X.linea-X.margen).abs()[k].mean(),2),'Brier',round(((X.p_m-w)**2)[k].mean(),4),round(((X.p_v-w)**2)[k].mean(),4))
# formula actual de la web: 50 + dif. de net rating*1,5 + 3,5 con el net rating acumulado de la temporada
G=pd.read_parquet('partidos.parquet').sort_values(['fecha','gid']).reset_index(drop=True); st={}; nh=[];na=[]
for t,h,a,m,po in zip(G.temp,G.tid_h,G.tid_a,G.margen,(G.pos_h+G.pos_a)/2):
    H=st.setdefault((t,h),[0.,0.,0]); A=st.setdefault((t,a),[0.,0.,0]); nh.append(100*H[0]/H[1] if H[2]>=10 else np.nan); na.append(100*A[0]/A[1] if A[2]>=10 else np.nan); H[0]+=m;H[1]+=po;H[2]+=1;A[0]-=m;A[1]+=po;A[2]+=1
G['nd']=np.array(nh)-np.array(na); Y=X.merge(G[['gid','nd']],on='gid').dropna(subset=['nd']); wy=(Y.margen>0).astype(int); pw=((50+Y.nd*1.5+3.5)/100).clip(.01,.99)
f=lambda p:(round(((p>.5)==wy).mean()*100,2),round(((p-wy)**2).mean(),4)); print('tras 10 partidos, n',len(Y),'| formula web (acierto, Brier)',f(pw),'| mi modelo',f(Y.p_m),'| cierre',f(Y.p_v))
c=pd.cut(pw,[0,.2,.35,.5,.65,.8,1]); print(pd.DataFrame({'n':wy.groupby(c,observed=True).size(),'dice':pw.groupby(c,observed=True).mean().round(3),'real':wy.groupby(c,observed=True).mean().round(3)}).to_string())
# calibracion fina para grafico
b=pd.cut(X.p_m,np.arange(0,1.01,.1)); cal=pd.DataFrame({'p':X.p_m.groupby(b,observed=True).mean(),'r':pd.Series(w).groupby(b,observed=True).mean(),'n':pd.Series(w).groupby(b,observed=True).size()}).round(3); print(cal.to_string())
# curva de edad (metodo delta, ponderado por minutos) con BPM de tus CSV
import re,unicodedata; R='../../data/raw_manual/'; L=[]
for y in range(1996,2026):
    d=pd.read_csv(f'{R}{y}-{(y+1)%100:02d}.csv'); d.columns=[re.sub(r'[^A-Za-z0-9%/ ]','',c).strip() for c in d.columns]; d=d[d.Player.notna()]; d['t']=y+1
    for c in('MP','BPM','Age'): d[c]=pd.to_numeric(d[c],errors='coerce')
    L.append(d.sort_values('MP',ascending=False).drop_duplicates('Player')[['t','Player','Age','MP','BPM']])
B=pd.concat(L).dropna(); N=B.copy(); N['t']-=1; D=B.merge(N,on=['t','Player'],suffixes=('','2')); D=D[(D.Age2-D.Age==1)&(D.MP>=500)&(D.MP2>=500)]; D['h']=2/(1/D.MP+1/D.MP2); D['db']=D.BPM2-D.BPM
E=D.groupby('Age2').apply(lambda g:pd.Series({'cambio':np.average(g.db,weights=g.h),'n':len(g)}),include_groups=False); E=E[E.n>=40]; E['curva']=E.cambio.cumsum(); E['curva']-=E.curva.max(); print(E.round(2).T.to_string())
json.dump({'cal':cal.reset_index(drop=True).to_dict('records'),'edad':[{'e':int(i),'c':round(r.curva,2),'d':round(r.cambio,2),'n':int(r.n)} for i,r in E.iterrows()]},open('graficos.json','w'))
