"""Variantes de 'quién está disponible' para descartar fugas de información."""
import numpy as np, pandas as pd, time; t0=time.time()
S=['pts','fga','fgm','tpa','tpm','fta','ftm','orb','drb','ast','stl','blk','tov','pf','pm']
J=pd.read_parquet('j_previo.parquet',columns=['temp','fecha','gid','pid','tid','home','disp','mpe','mp']+['t_'+s for s in S])
K=pd.read_parquet('jugadores.parquet',columns=['temp','gid','comment','mp'])
c=K.comment.fillna(''); print('filas "DNP - Coach" por partido y temporada:',(c.str.startswith('DNP - Coach').groupby(K.temp).sum()/K.groupby('temp').gid.nunique()).round(1).to_dict())
q=['q_'+s for s in S]
def arma(D,modo):
    D=D.copy()
    if modo=='escala':
        sm=D.groupby(['gid','tid']).mpe.transform('sum'); D['mpa']=np.minimum(D.mpe*240/sm,42)
    else: D['mpa']=D.mpe
    for s in S: D['q_'+s]=D['t_'+s]*D.mpa/36
    return D.groupby(['temp','fecha','gid','tid','home'],as_index=False)[q+['mpa']].sum()
# B: solo rotación (>=12 min esperados), escalado a 240
R=J[(J.disp==1)&(J.mpe>=12)]; B=arma(R,'escala'); B.to_parquet('fuga/B.parquet')
# C: solo rotación, y lo que falta hasta 240 min se rellena con un suplente genérico fijo
low=J[(J.temp<=2016)&(J.mp>0)&(J.mpe<12)]; gen={s:low['t_'+s].mean() for s in S}
C=arma(R,'crudo'); f=(240-C.mpa)
for s in S: C['q_'+s]=(C['q_'+s]+gen[s]*f.clip(lower=0)/36)*np.where(f<0,240/C.mpa,1)
C.to_parquet('fuga/C.parquet')
# D: sin saber las bajas de hoy: la rotación del partido anterior del equipo
Q=pd.read_parquet('q_equipo.parquet').sort_values(['tid','temp','fecha','gid']); D=Q.copy(); D[q]=Q.groupby(['tid','temp'])[q].shift(1); D[q]=D[q].fillna(Q[q]); D.to_parquet('fuga/D.parquet')
print(len(Q),len(B),len(C),len(D),round(time.time()-t0,1),'s')
