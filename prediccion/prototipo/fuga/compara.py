import pandas as pd, numpy as np
from scipy.stats import norm
X=pd.read_parquet('comparado.parquet'); w=(X.margen>0).values
print('mismos partidos',len(X),'| cierre',round(((X.p_v>.5).values==w).mean()*100,2),'| modelo publicado',round(((X.p_m>.5).values==w).mean()*100,2))
rng=np.random.default_rng(1); idx=rng.integers(0,len(X),(2000,len(X)))
for k,n in dict(A='original',B='solo rotacion >=12 min',C='rotacion + suplente fijo',D='sin saber las bajas de hoy').items():
    P=pd.read_parquet(f'fuga/p{k}.parquet')[['gid','m_final','p_final']].rename(columns={'m_final':'m','p_final':'p'}); Y=X[['gid','margen','temp','p_v']].merge(P,on='gid'); g=(Y.margen>0).values; a=((Y.p>.5).values==g); v=((Y.p_v>.5).values==g); d=(v.astype(int)-a.astype(int))
    ci=np.percentile(d[idx].mean(1)*100,[2.5,97.5]) if len(Y)==len(X) else [np.nan]*2; l=Y.temp>=2020
    print(f"{k} {n:28} n={len(Y)} acierto {a.mean()*100:.2f}  Brier {((Y.p-g)**2).mean():.4f}  MAE {(Y.m-Y.margen).abs().mean():.2f}  dif. con cierre {d.mean()*100:.2f} [{ci[0]:.2f}, {ci[1]:.2f}]  2020-26: {a[l].mean()*100:.2f}")
