"""Victorias de temporada completa antes de empezar: plantilla del primer partido + nivel previsto de cada jugador."""
import numpy as np, pandas as pd, re, unicodedata, time; t0=time.time()
R='../../data/raw_manual/'
def nn(s):
    s=unicodedata.normalize('NFKD',str(s)).encode('ascii','ignore').decode().lower(); s=re.sub(r"[^a-z ]",'',s.replace('-',' ')); return re.sub(r'\b(jr|sr|ii|iii|iv|v)\b','',s).strip()
L=[]
for y in range(2009,2026):
    d=pd.read_csv(f'{R}{y}-{(y+1)%100:02d}.csv'); d.columns=[re.sub(r'[^A-Za-z0-9%/ ]','',c).strip() for c in d.columns]; d=d[d.Player.notna()&(d.Player!='Player')]; d['temp']=y+1; d['k']=d.Player.map(nn)
    for c in('MP','BPM','Age','G'): d[c]=pd.to_numeric(d[c],errors='coerce')
    L.append(d.sort_values('MP',ascending=False).drop_duplicates('k')[['temp','k','Age','G','MP','BPM']])
B=pd.concat(L); P=B.rename(columns={'temp':'t0','MP':'mp0','BPM':'b0','G':'g0','Age':'age0'}); P['temp']=P.t0+1; P2=B.rename(columns={'temp':'t1','MP':'mp1','BPM':'b1'})[['t1','k','mp1','b1']]; P2['temp']=P2.t1+2
S=P.merge(P2.drop(columns='t1'),on=['temp','k'],how='left').merge(B[['temp','k','MP','BPM']],on=['temp','k'],how='left')
S=S[S.b0.notna()&S.age0.notna()&S.mp0.notna()].copy(); S['mp1']=S.mp1.fillna(0); S['b1']=S.b1.fillna(-2); S['bw']=(S.b0*S.mp0+.5*S.b1*S.mp1-2*400)/(S.mp0+.5*S.mp1+400); S['ed']=S.age0+1-27
def XB(s): return np.c_[np.ones(len(s)),s.bw,s.ed,s.ed.clip(lower=0)**2,(s.mp0/3000)]
def XM(s): return np.c_[np.ones(len(s)),s.mp0/1000,s.mp1/1000,s.ed,s.bw,s.ed.clip(lower=0)**2]
G=pd.read_parquet('partidos.parquet'); W=pd.concat([pd.DataFrame({'temp':G.temp,'tid':G.tid_h,'w':(G.margen>0)}),pd.DataFrame({'temp':G.temp,'tid':G.tid_a,'w':(G.margen<0)})]).groupby(['temp','tid']).w.agg(['mean','size']).reset_index(); W['v']=W['mean']*82
F=pd.concat([G[['gid','temp','fecha','tid_h']].rename(columns={'tid_h':'tid'}),G[['gid','temp','fecha','tid_a']].rename(columns={'tid_a':'tid'})]).sort_values('fecha'); F['j']=F.groupby(['temp','tid']).cumcount(); F1=F[F.j<3]
J=pd.read_parquet('j_previo.parquet',columns=['gid','tid','nombre','disp']); PL=J.merge(F1[['gid','tid','temp']],on=['gid','tid']); PL['k']=PL.nombre.map(nn); PL=PL.drop_duplicates(['temp','tid','k'])[['temp','tid','k']]; print('plantillas: media',round(PL.groupby(['temp','tid']).size().mean(),1),'jugadores')
out=[]
for T in range(2014,2027):
    tr=S[(S.temp<T)&S.BPM.notna()&(S.MP>=250)]; w=np.sqrt(tr.MP.values); bb=np.linalg.lstsq(XB(tr)*w[:,None],tr.BPM.values*w,rcond=None)[0]; tm=S[(S.temp<T)&(S.temp>=2012)]; bm=np.linalg.lstsq(XM(tm),tm.MP.fillna(0).values,rcond=None)[0]
    a=PL[PL.temp==T].merge(S[S.temp==T],on='k',how='left',suffixes=('','_y')); hay=a.b0.notna(); a['pb']=-2.2; a['pm']=450.
    a.loc[hay,'pb']=XB(a[hay])@bb; a.loc[hay,'pm']=np.clip(XM(a[hay])@bm,50,2900)
    def f(g):
        m=g.pm.values*1.; m=m*min(1.35,19680/m.sum()); r=max(0,19680-m.sum()); return (m@g.pb.values+r*-2.2)/19680*5
    s=a.groupby('tid')[['pb','pm']].apply(f).rename('f').reset_index(); s['temp']=T; out.append(s)
O=pd.concat(out).merge(W[['temp','tid','v']],on=['temp','tid']); A=W[['temp','tid','v']].copy(); A['temp']+=1; O=O.merge(A.rename(columns={'v':'v0'}),on=['temp','tid'],how='left'); O['f']-=O.groupby('temp').f.transform('mean'); O['p']=np.nan
for T in range(2017,2027):
    tr=O[O.temp<T]; te=O.temp==T; M=lambda d:np.c_[np.ones(len(d)),d.f,d.v0-41]; b=np.linalg.lstsq(M(tr),tr.v,rcond=None)[0]; O.loc[te,'p']=M(O[te])@b; b2=np.polyfit(tr.v0,tr.v,1); O.loc[te,'reg']=np.polyval(b2,O[te].v0)
E=O[O.temp>=2017]; print('equipos-temporada',len(E)); 
for n,c in(('Todos 41 victorias',41+0*E.v),('Repetir temporada anterior',E.v0),('Anterior acercada a la media',E.reg),('Mi modelo por jugadores',E.p)): print(f'{n:32} error medio {np.abs(c-E.v).mean():.2f} victorias   corr {np.corrcoef(c,E.v)[0,1] if np.std(c)>0 else 0:.3f}')
print('error medio por temporada:',E.assign(e=(E.p-E.v).abs()).groupby('temp').e.mean().round(1).to_dict()); print('desv. del error',round((E.p-E.v).std(),2)); O.to_parquet('victorias.parquet'); print(round(time.time()-t0,1),'s')
