"""Estadisticas individuales por partido: mi proyeccion frente a la media de temporada y a los ultimos 5."""
import numpy as np, pandas as pd, time; t0=time.time()
C=['temp','fecha','gid','pid','nombre','tid','oid','home','mpe','m_r','gj_l','mp','pts','orb','drb','ast','tpm','t_pts','t_orb','t_drb','t_ast','t_tpm']
J=pd.read_parquet('j_previo.parquet',columns=C); J=J[J.temp>=2012].sort_values(['pid','temp','fecha'],kind='stable'); J['reb']=J.orb+J.drb; J['t_reb']=J.t_orb+J.t_drb
J=J[J.mp.fillna(0)>0]
g=J.groupby(['pid','temp'],sort=False)
for s in ('pts','reb','ast','tpm','mp'):
    c=g[s].cumsum()-J[s]; n=g.cumcount(); J['med_'+s]=c/n.replace(0,np.nan); J['u5_'+s]=g[s].transform(lambda x:x.shift(1).rolling(5,min_periods=5).mean()) if s in('pts','reb','ast','mp') else np.nan
J['n']=g.cumcount()
G=pd.read_parquet('f_equipo.parquet'); print('columnas equipo:',[c for c in G.columns if c.startswith(('of_','de_','r_'))])
J=J.merge(G[['gid','tid_h','r_margen','r_total']],on='gid',how='left'); J['es_h']=J.tid==J.tid_h; J['tot_eq']=(J.r_total+np.where(J.es_h,J.r_margen,-J.r_margen))/2
lg=J.groupby(['temp']).tot_eq.transform('mean'); J['f_ctx']=J.tot_eq/lg
m=J.m_r.where(J.m_r.notna(),J.mpe); J['min_e']=m
K=(J.temp>=2017)&(J.n>=10)&(J.med_mp>=20); X=J[K]; print('actuaciones evaluadas (>=20 min de media, >=10 partidos):',len(X),'jugadores',X.pid.nunique())
R=[]
for s in ('pts','reb','ast'):
    y=J[s].values; base=np.c_[np.ones(len(J)),J.min_e*J['t_'+s]/36,J.min_e*J['t_'+s]/36*(J.f_ctx-1),J['med_'+s],J['u5_'+s],J.min_e]; ok=np.isfinite(base).all(1)&(J.n>=10).values
    pr=np.full(len(J),np.nan); lo=pr.copy(); hi=pr.copy()
    for T in range(2017,2027):
        tr=ok&(J.temp<T).values&(J.temp>=T-4).values&(J.med_mp>=15).values; te=ok&(J.temp==T).values
        b=np.linalg.lstsq(base[tr],y[tr],rcond=None)[0]; pr[te]=base[te]@b; p=base[tr]@b; q=np.quantile(p,np.linspace(0,1,13)[1:-1]); z=np.digitize(p,q); r=(y[tr]-p); zt=np.digitize(pr[te],q)
        l10=np.array([np.quantile(r[z==i],.1) for i in range(12)]); h90=np.array([np.quantile(r[z==i],.9) for i in range(12)]); lo[te]=pr[te]+l10[zt]; hi[te]=pr[te]+h90[zt]
    k=K.values&np.isfinite(pr); yy=y[k]; f=lambda v:np.abs(v[k]-yy).mean()
    R.append({'estad.':s,'n':k.sum(),'MAE mio':f(pr),'MAE media temp.':f(J['med_'+s].values),'MAE ultimos 5':f(J['u5_'+s].values),'intervalo 80% acierta':((yy>=lo[k])&(yy<=hi[k])).mean()*100,'corr':np.corrcoef(pr[k],yy)[0,1],'sesgo':(pr[k]-yy).mean()})
    J['p_'+s]=pr
print(pd.DataFrame(R).round(3).to_string(index=False))
st=J[K&(J.med_pts>=25)&np.isfinite(J.p_pts)]; print('estrellas (>=25 ppp): n',len(st),'MAE mio',round((st.p_pts-st.pts).abs().mean(),2),'media',round((st.med_pts-st.pts).abs().mean(),2),'sesgo',round((st.p_pts-st.pts).mean(),2),'desv. real partido a partido',round((st.pts-st.med_pts).std(),2)); print(round(time.time()-t0,1),'s')
