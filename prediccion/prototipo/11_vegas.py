import pandas as pd, numpy as np
from scipy.stats import norm
P=pd.read_parquet('pred_todo.parquet'); A=pd.read_parquet('cuotas_a.parquet').rename(columns={'sa':'linea','close_over_under':'ou','home_close_ml':'mh','away_close_ml':'ma'}); C=pd.read_parquet('cuotas.parquet').rename(columns={'Spread':'linea','OU':'ou','ML_Home':'mh','ML_Away':'ma'})
P1=P[P.temp<=2022].merge(A,on='gid'); P2=P[P.temp>=2023].merge(C.drop(columns='tabla'),on='gid'); X=pd.concat([P1,P2]); X=X[(X.linea.abs()<=25)]
f=lambda m: np.where(m<0,-m/(-m+100.),100./(m+100.))
ok=X.mh.abs().ge(100)&X.ma.abs().ge(100); a,b=f(X.mh.where(ok).values.astype(float)),f(X.ma.where(ok).values.astype(float)); X['p_ml']=a/(a+b); X['p_linea']=norm.cdf(X.linea/X.sd); X['p_v']=X.p_ml.fillna(X.p_linea)
X['p_m']=norm.cdf(X.m_final/X.sd); w=(X.margen>0).astype(int); print('partidos comparados',len(X),'moneyline valida',round(ok.mean()*100,1),'%')
def met(p,m,k=slice(None)): return dict(acierto=round(((p>.5)==w)[k].mean()*100,2),brier=round(((p-w)**2)[k].mean(),4),logloss=round(-(w*np.log(p)+(1-w)*np.log(1-p))[k].mean(),4),mae=round((m-X.margen).abs()[k].mean(),3))
T=pd.DataFrame({'Siempre local':met(X.p_casa,X.margen*0+2.2),'Solo fuerza de equipo':met(X.p_equipo,X.m_equipo),'Mi modelo':met(X.p_m,X.m_final),'Boosting':met(pd.Series(norm.cdf(X.m_xgb/X.sd),index=X.index),X.m_xgb),'Red neuronal':met(pd.Series(norm.cdf(X.m_nn/X.sd),index=X.index),X.m_nn),'Linea de cierre':met(X.p_v,X.linea)}).T; print(T.to_string())
print('\nTotal de puntos, MAE: modelo',round((X.t_final-X.total).abs().mean(),2),'| cierre',round((X.ou-X.total).abs().mean(),2))
r=X.groupby('temp').apply(lambda g:pd.Series({'n':len(g),'acierto modelo':((g.p_m>.5)==(g.margen>0)).mean()*100,'acierto cierre':((g.p_v>.5)==(g.margen>0)).mean()*100,'MAE modelo':(g.m_final-g.margen).abs().mean(),'MAE cierre':(g.linea-g.margen).abs().mean(),'brier modelo':((g.p_m-(g.margen>0))**2).mean(),'brier cierre':((g.p_v-(g.margen>0))**2).mean()}),include_groups=False).round(3); print(r.to_string())
# aporta algo el modelo por encima de la linea?
d=(X.m_final-X.linea).values; y=(X.margen-X.linea).values; b=(d@y)/(d@d); se=np.sqrt(((y-b*d)**2).mean()/(d@d)); print('\npeso del modelo sobre la linea:',round(b,3),'+/-',round(se,3))
for u in (0,1,2,3,4,5):
    k=(np.abs(d)>u)&(y!=0); g=(np.sign(d)==np.sign(y))[k]; n=k.sum(); pr=g.mean(); print(f'apostar si difiere > {u} pts: {n:5d} apuestas, gana {pr*100:.1f}% (+/-{100*np.sqrt(.25/n)*1.96:.1f}), rendimiento {100*(pr*(1+100/110)-1):+.1f}%')
c=pd.cut(X.p_m,[0,.2,.3,.4,.5,.6,.7,.8,1]); print('\ncalibracion de mi modelo:'); print(pd.DataFrame({'n':w.groupby(c,observed=True).size(),'predicho':X.p_m.groupby(c,observed=True).mean().round(3),'real':w.groupby(c,observed=True).mean().round(3)}).to_string())
print('corr(modelo, linea)=',round(np.corrcoef(X.m_final,X.linea)[0,1],3)); X.to_parquet('comparado.parquet')
