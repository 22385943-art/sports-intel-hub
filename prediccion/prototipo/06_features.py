"""Ratings de equipo previos a cada partido. Primero se lee el estado, luego se actualiza con el resultado."""
import numpy as np, pandas as pd, time, itertools
from concurrent.futures import ProcessPoolExecutor
def cargar():
    G=pd.read_parquet('partidos.parquet').sort_values(['fecha','gid']).reset_index(drop=True)
    G['pos']=(G.pos_h+G.pos_a)/2; G['eh']=100*G.pts_h/G.pos; G['ea']=100*G.pts_a/G.pos; G['dia']=(G.fecha-pd.Timestamp('2009-01-01')).dt.days
    return G
def ratings(G,k,carry,kp=.06,hca=2.6,n0=12):
    ids={t:i for i,t in enumerate(sorted(set(G.tid_h)|set(G.tid_a)))}; H=[ids[x] for x in G.tid_h]; A=[ids[x] for x in G.tid_a]; N=len(ids)
    off=[0.]*N;de=[0.]*N;pa=[0.]*N;n=[0]*N;w=[0]*N;hist=[[] for _ in range(N)]; mu,pm,temp=105.,97.,None; out=[]
    for h,a,t,dia,eh,ea,rr,mg in zip(H,A,G.temp.tolist(),G.dia.tolist(),G.eh.tolist(),G.ea.tolist(),G.ritmo.tolist(),G.margen.tolist()):
        if t!=temp:
            off=[x*carry for x in off];de=[x*carry for x in de];pa=[x*carry for x in pa];n=[0]*N;w=[0]*N;hist=[[] for _ in range(N)];temp=t
        ph=mu+off[h]-de[a]+hca/2; pq=mu+off[a]-de[h]-hca/2; rit=pm+pa[h]+pa[a]; row=[ph-pq,ph+pq,rit,(ph-pq)*rit/100,(ph+pq)*rit/100,n[h],n[a],w[h]/max(1,n[h]),w[a]/max(1,n[a])]
        for z in (h,a):
            q=hist[z]; d=min(dia-q[-1],6) if q else 6; row+=[d,int(d==1),sum(1 for x in q[-4:] if dia-x<=4)]
        row+=[off[h],de[h],off[a],de[a]]; out.append(row)
        e1=eh-ph; e2=ea-pq
        for z,e,o in ((h,e1,a),(a,e2,h)): off[z]+=max(k,.5/(n[z]+n0))*e; de[o]-=max(k,.5/(n[o]+n0))*e
        ep=rr-rit; pa[h]+=kp*ep; pa[a]+=kp*ep; mu+=.004*((eh+ea)/2-mu); pm+=.008*(rr-pm)
        n[h]+=1;n[a]+=1;w[h]+=mg>0;w[a]+=mg<0;hist[h].append(dia);hist[a].append(dia)
    return pd.DataFrame(out,columns=['r_net','r_sum','r_ritmo','r_margen','r_total','n_h','n_a','wp_h','wp_a','d_h','b2b_h','c4_h','d_a','b2b_a','c4_a','of_h','de_h','of_a','de_a'],index=G.index)
def prueba(p):
    G=cargar(); v=G.temp.between(2013,2019); x=ratings(G,*p).r_margen[v]; y=G.margen[v]; b=np.polyfit(x,y,1); return float(np.abs(np.polyval(b,x)-y).mean()),p
if __name__=='__main__':
    t0=time.time(); G=cargar(); ratings(G,.03,.65); print('una pasada',round(time.time()-t0,2),'s')
    with ProcessPoolExecutor(4) as ex: best=sorted(ex.map(prueba,itertools.product((.015,.02,.025,.03,.04),(.55,.65,.75))))
    print('mejores (k, arrastre) usando solo 2013-2019:',[(round(a,3),p) for a,p in best[:4]]); p=best[0][1]
    pd.concat([G,ratings(G,*p)],axis=1).to_parquet('f_equipo.parquet'); print(p,round(time.time()-t0,1),'s')
