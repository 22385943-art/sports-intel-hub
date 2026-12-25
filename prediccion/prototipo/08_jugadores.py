"""Estado previo de cada jugador (solo partidos anteriores) y calidad esperada de los disponibles por equipo."""
import numpy as np, pandas as pd, time
t0=time.time()
J=pd.read_parquet('jugadores.parquet'); J=J.sort_values(['pid','fecha','gid']).reset_index(drop=True)
S=['pts','fga','fgm','tpa','tpm','fta','ftm','orb','drb','ast','stl','blk','tov','pf','pm']
J['dia']=(J.fecha-pd.Timestamp('2009-01-01')).dt.days.astype(float); J['jug']=(J.mp>0).astype(float)
c=J.comment.fillna(''); J['disp']=((J.mp>0)|c.str.startswith("DNP - Coach")).astype(int)
cod=J.pid.astype('category').cat.codes.values; ini=np.r_[True,cod[1:]!=cod[:-1]]; g=np.cumsum(ini)-1; pos0=np.flatnonzero(ini); d0=J.dia.values[pos0][g]
def previo(x,tau,peso=None):
    """suma con decaimiento exponencial por dias, EXCLUYENDO el partido actual"""
    e=np.exp((J.dia.values-d0)/tau); v=x*e; cs=np.cumsum(v)-v; base=cs[pos0][g]; return (cs-base)/e
mp=J.mp.values
for tau,nm in ((25,'r'),(120,'m'),(420,'l')):
    J[f'gj_{nm}']=previo(J.jug.values,tau); J[f'mp_{nm}']=previo(mp,tau)
for s in S: J['s_'+s]=previo(J[s].values,420.)
ult=np.r_[np.nan,J.dia.values[:-1]]; ult[pos0]=np.nan; J['desc']=np.clip(J.dia.values-ult,0,200)
J['m_r']=J.mp_r/np.maximum(J.gj_r,.05); J['m_m']=J.mp_m/np.maximum(J.gj_m,.05); J['m_l']=J.mp_l/np.maximum(J.gj_l,.05)
for a,b in (('m_r','gj_r'),('m_m','gj_m'),('m_l','gj_l')): J.loc[J[b]<.05,a]=np.nan
J['m_m']=J.m_m.fillna(J.m_l).fillna(10.); J['m_r']=J.m_r.fillna(J.m_m); J['m_l']=J.m_l.fillna(10.)
# minutos esperados: regresion ajustada SOLO con 2011-2016
F=['m_r','m_m','m_l']; tr=(J.temp.between(2011,2016))&(J.disp==1); A=np.c_[np.ones(tr.sum()),J.loc[tr,F],np.minimum(J.loc[tr,'gj_r'],6),(J.loc[tr,'desc'].fillna(30)>20)]
b,*_=np.linalg.lstsq(A,J.loc[tr,'mp'].values,rcond=None); J['mpe']=np.clip(np.c_[np.ones(len(J)),J[F],np.minimum(J.gj_r,6),(J.desc.fillna(30)>20)]@b,1,40)
te=(J.temp>=2017)&(J.mp>0); print('minutos: MAE esperado',round((J.mpe-J.mp)[te].abs().mean(),2),'| media ultimos',round((J.m_r-J.mp)[te].abs().mean(),2),'coef',b.round(2))
# tasas por 36 min con encogimiento hacia jugador de rotacion baja
lg=J[(J.mp>0)&(J.temp<=2016)]; low=lg[lg.m_l<18]; P=250.
for s in S: J['t_'+s]=36*(J['s_'+s]+P*low[s].sum()/low.mp.sum())/(J.mp_l+P)
D=J[J.disp==1].copy(); sm=D.groupby(['gid','tid']).mpe.transform('sum'); D['mpa']=np.minimum(D.mpe*240/sm,42); 
for s in S: D['q_'+s]=D['t_'+s]*D.mpa/36
Q=D.groupby(['temp','fecha','gid','tid','home'],as_index=False)[['q_'+s for s in S]+['mpa']].sum(); Q.to_parquet('q_equipo.parquet')
J[['temp','fecha','gid','pid','nombre','tid','oid','home','disp','desc','mpe','m_r','m_m','m_l','mp_l','gj_l','gj_r']+S+['mp']+['t_'+s for s in S]].to_parquet('j_previo.parquet')
print(Q.shape,'filas equipo-partido |',round(time.time()-t0,1),'s')
