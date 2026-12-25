"""Modelo de partido, evaluado hacia delante: para la temporada T solo se entrena con temporadas < T."""
import numpy as np, pandas as pd, time
from scipy.stats import norm
t0=time.time()
G=pd.read_parquet('f_equipo.parquet'); Q=pd.read_parquet('q_equipo.parquet'); q=[c for c in Q.columns if c.startswith('q_')]
h=Q[Q.home==1][['gid']+q]; a=Q[Q.home==0][['gid']+q]
D=G.merge(h,on='gid').merge(a,on='gid',suffixes=('_H','_A'))
DQ=(D[[c+'_H' for c in q]].values-D[[c+'_A' for c in q]].values); SQ=(D[[c+'_H' for c in q]].values+D[[c+'_A' for c in q]].values)
D['b2b_d']=D.b2b_h-D.b2b_a; D['c4_d']=D.c4_h-D.c4_a; D['d_d']=np.minimum(D.d_h,4)-np.minimum(D.d_a,4); D['temp_ini']=np.exp(-(D.n_h+D.n_a)/20)
R=['b2b_d','c4_d','d_d']
def ridge(X,y,lam,w=None):
    m=X.mean(0); s=X.std(0)+1e-9; Z=(X-m)/s; yb=y.mean(); b=np.linalg.solve(Z.T@Z+lam*np.eye(Z.shape[1]),Z.T@(y-yb)); return lambda V:(V-m)/s@b+yb, b/s
def media_previa(tid,temp,v,dec=.9):
    st={};o=np.empty(len(v))
    for i,(t,s,x) in enumerate(zip(tid,temp,v)):
        k=(t,s); p=st.get(k); o[i]=x if p is None else p[0]/p[1]
        st[k]=(x,1.) if p is None else (p[0]*dec+x,p[1]*dec+1)
    return o
out=[]
for T in range(2015,2027):
    tr=((D.temp<T)&(D.temp>=2011)).values; te=(D.temp==T).values
    y=D.margen.values.astype(float); X1=np.c_[DQ,D[R].values]; f1,b1=ridge(X1[tr],y[tr],60.); B=b1[:len(q)]
    vh=D[[c+'_H' for c in q]].values@B; va=D[[c+'_A' for c in q]].values@B
    # calidad de los disponibles hoy frente a lo habitual del equipo (efecto bajas)
    L=pd.DataFrame({'i':np.r_[np.arange(len(D)),np.arange(len(D))],'lado':np.r_[np.zeros(len(D)),np.ones(len(D))],'tid':np.r_[D.tid_h,D.tid_a],'temp':np.r_[D.temp,D.temp],'v':np.r_[vh,va]}).sort_values(['i','lado'])
    L['prev']=media_previa(L.tid.values,L.temp.values,L.v.values); L=L.sort_values(['lado','i']); pv=L.prev.values; dh=vh-pv[:len(D)]; da=va-pv[len(D):]
    base=D.r_margen.values; dif=vh-va; dl=dh-da; e=D.temp_ini.values
    X2=np.c_[base,dif,dl,base*e,dif*e,D[R].values]; f2,_=ridge(X2[tr],y[tr],20.)
    fe,_=ridge(np.c_[base,D[R].values][tr],y[tr],20.)
    # total de puntos
    yt=D.total.values.astype(float); lgm=D.groupby('temp').total.transform(lambda s:s.expanding().mean().shift(1).fillna(s.iloc[0])).values
    X3=np.c_[D.r_total.values,SQ,D.r_ritmo.values,(D.b2b_h+D.b2b_a).values]; rec=((D.temp<T)&(D.temp>=T-5)).values; f3,_=ridge(X3[rec],yt[rec]-D.r_total.values[rec],400.)
    o=D.loc[te,['gid','temp','fecha','margen','total','wp_h','wp_a','n_h','n_a','r_total']].copy(); o['m_equipo']=fe(np.c_[base,D[R].values][te]); o['m_final']=f2(X2[te]); o['t_final']=f3(X3[te])+D.r_total.values[te]
    for k in ('m_equipo','m_final'):
        g=fe(np.c_[base,D[R].values][tr]) if k=='m_equipo' else f2(X2[tr]); rs=tr&(D.temp>=T-4).values; sd=(y[tr]-g)[(D.temp.values[tr]>=T-4)].std(); o['p_'+k[2:]]=norm.cdf(o[k]/sd)
    s=D.loc[tr]; o['p_casa']=(s.margen>0).mean(); out.append(o)
P=pd.concat(out); P.to_parquet('pred_partidos.parquet')
pes=pd.Series(B,index=[c[2:] for c in q]).round(3); print('peso aprendido por estadistica (por 36 min):',pes.to_dict())
print(round(time.time()-t0,1),'s'); w=(P.margen>0).astype(int)
def fila(n,p,m): 
    k=P.temp>=2017; print(f"{n:34} acierto {100*((p>.5)==(w==1))[k].mean():5.1f}%  Brier {((p-w)**2)[k].mean():.4f}  MAE margen {np.abs(m-P.margen)[k].mean():.2f}")
fila('Siempre local',P.p_casa,P.margen*0+2.2); d=(P.wp_h-P.wp_a); fila('Mejor balance (clasificacion)',pd.Series(np.where(d+.05>0,.62,.38),index=P.index),d*12+2.2); fila('Solo fuerza de equipo',P.p_equipo,P.m_equipo); fila('+ jugadores disponibles y descanso',P.p_final,P.m_final)
print('MAE total: modelo',round((P.t_final-P.total).abs()[P.temp>=2017].mean(),2))
