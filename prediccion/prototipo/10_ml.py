"""Misma prueba hacia delante con boosting y red neuronal. Uso: python 10_ml.py T1 T2"""
import sys, numpy as np, pandas as pd, time, warnings; warnings.filterwarnings('ignore')
import xgboost as xgb
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler
t0=time.time(); T1,T2=int(sys.argv[1]),int(sys.argv[2])
G=pd.read_parquet('f_equipo.parquet'); Q=pd.read_parquet('q_equipo.parquet'); q=[c for c in Q.columns if c.startswith('q_')]
D=G.merge(Q[Q.home==1][['gid']+q],on='gid').merge(Q[Q.home==0][['gid']+q],on='gid',suffixes=('_H','_A'))
F=['r_net','r_sum','r_ritmo','r_margen','r_total','n_h','n_a','wp_h','wp_a','d_h','d_a','b2b_h','b2b_a','c4_h','c4_a']+[c+s for c in q for s in('_H','_A')]
F=[f for f in F if f in D]
for c in q: D['x_'+c]=D[c+'_H']-D[c+'_A']; F.append('x_'+c)
X=D[F].fillna(0).values.astype(np.float32); y=D.margen.values.astype(np.float32); out=[]
for T in range(T1,T2+1):
    tr=((D.temp<T)&(D.temp>=2011)).values; te=(D.temp==T).values; base=D.r_margen.values.astype(np.float32)
    m=xgb.XGBRegressor(n_estimators=260,learning_rate=.03,max_depth=3,subsample=.7,colsample_bytree=.4,min_child_weight=60,reg_lambda=20,n_jobs=4); m.fit(X[tr],y[tr]-base[tr]); g=m.predict(X[te])+base[te]
    s=StandardScaler().fit(X[tr]); Z=np.clip(s.transform(X),-5,5); ps=[]
    for k in range(3):
        nn=MLPRegressor(hidden_layer_sizes=(32,16),alpha=30.,learning_rate_init=1e-3,batch_size=256,max_iter=14,random_state=k); nn.fit(Z[tr],(y[tr]-base[tr])/13); ps.append(nn.predict(Z[te])*13)
    o=D.loc[te,['gid','temp']].copy(); o['m_xgb']=g; o['m_nn']=np.mean(ps,0)+base[te]
    sg=(y[tr]-m.predict(X[tr])-base[tr])[(D.temp.values[tr]>=T-4)].std()*1.02; o['sd']=sg; out.append(o)
pd.concat(out).to_parquet(f'pred_ml_{T1}.parquet'); print(T1,T2,round(time.time()-t0,1),'s')
