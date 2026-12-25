import sys, glob, os, unicodedata, numpy as np, pandas as pd
raw=sys.argv[1]
def norm(n): return ''.join(c for c in unicodedata.normalize('NFD',str(n)) if not unicodedata.combining(c)).lower().strip()
L=[]
for f in sorted(glob.glob(raw+'/*.csv')):
    s=os.path.basename(f)[:-4]; txt=open(f,encoding='utf8').read().splitlines(); i=next(k for k,l in enumerate(txt) if l.split(',')[1:2]==['Player'])
    d=pd.read_csv(f,skiprows=i); d.columns=[c.strip('▼▲ ') for c in d.columns]; d=d[d.Player!='Player'].drop_duplicates('Player'); d['clave']=d.Player.str.replace('*','',regex=False).map(norm); d['temporada']=s
    L.append(d.drop_duplicates('clave')[['clave','temporada','Age','G','MP','PER','BPM','TS%','VORP']])
R=pd.concat(L); 
for c in ['Age','G','MP','PER','BPM','TS%','VORP']: R[c]=pd.to_numeric(R[c],errors='coerce')
R['TS%']*=100; R['t']=R.temporada.str[:4].astype(int)
R=R.rename(columns={'BPM':'bpm','PER':'per','TS%':'ts','VORP':'vorp'})
W=pd.read_csv(sys.argv[2]); W=W[W.fuente=='bref']; W['t']=W.temporada.str[:4].astype(int)
def base(met):
    P=R[['clave','t','Age','MP',met]].copy(); X=P.rename(columns={met:'y','MP':'mp'})
    for k in (1,2,3):
        q=P[['clave','t','MP',met]].copy(); q['t']+=k; X=X.merge(q.rename(columns={'MP':f'mp{k}',met:f'v{k}'}),on=['clave','t'],how='left')
    return X
res=[]
for met in ['bpm','per','ts','vorp']:
    X=base(met); X=X[X.mp1.notna()&X.v1.notna()]
    lg=R[R.MP>=1000].groupby('t')[met].mean()
    X['lg']=(X.t-1).map(lg)
    w=sum(np.where(X[f'v{k}'].notna(),c*X[f'mp{k}'].fillna(0),0) for k,c in ((1,5),(2,4),(3,3)))
    s=sum(np.where(X[f'v{k}'].notna(),c*X[f'mp{k}'].fillna(0)*X[f'v{k}'].fillna(0),0) for k,c in ((1,5),(2,4),(3,3)))
    X['wm']=np.where(w>0,s/np.maximum(w,1),X.lg); X['w']=w; X['fia']=w/(w+6000)
    X['f1']=X.fia*(X.wm-X.lg); X['f2']=X.fia*(X.v1-X.lg); X['a']=X.Age-27; X['a2']=X.a**2; X['lmp']=np.log1p(X.mp1)-7
    F=['f1','f2','a','a2','lmp']; X['simple']=np.nan
    for T in sorted(X.t.unique()):
        if T<2004: continue
        tr=X[(X.t<T)&(X.mp>=500)&X.y.notna()&X[F].notna().all(axis=1)]; te=X.t==T
        A=np.c_[np.ones(len(tr)),tr[F]]; b,*_=np.linalg.lstsq(A,(tr.y-tr.lg).values,rcond=None)
        X.loc[te,'simple']=np.c_[np.ones(te.sum()),X.loc[te,F]]@b+X.loc[te,'lg']
    m=X.merge(W[W.metrica==met][['clave','t','p10','p50','p90','ultima','n']],on=['clave','t']); m=m[(m.mp>=1000)&m.y.notna()&m.simple.notna()&(m.t>=2010)]
    e=lambda c:(m[c]-m.y).abs().mean(); 
    res.append((met,len(m),e('p50'),e('v1'),e('simple'),((m.y>=m.p10)&(m.y<=m.p90)).mean(),np.corrcoef(m.p50,m.y)[0,1],np.corrcoef(m.simple,m.y)[0,1],np.corrcoef(m.v1,m.y)[0,1]))
    if met=='bpm':
        for lo,hi in ((18,23),(24,28),(29,32),(33,45)):
            g=m[m.Age.between(lo,hi)]; print(f'  BPM edad {lo}-{hi}: n={len(g)} sesgo motor {(g.p50-g.y).mean():+.2f} | sesgo simple {(g.simple-g.y).mean():+.2f}')
        el=m.sort_values('y',ascending=False).groupby('t').head(10); print('  estrellas (top10 BPM real/ano): sesgo motor',round((el.p50-el.y).mean(),2),'simple',round((el.simple-el.y).mean(),2))
        by=m.groupby('t').apply(lambda g:pd.Series({'motor':(g.p50-g.y).abs().mean(),'ultima':(g.v1-g.y).abs().mean(),'simple':(g.simple-g.y).abs().mean()}),include_groups=False).round(2); print(by.T.to_string())
print(f"{'metrica':8}{'n':>6}{'MAE motor WPR':>15}{'MAE ultima temp':>17}{'MAE simple+edad':>17}{'cobertura p10-p90':>19}{'r motor':>9}{'r simple':>9}{'r ultima':>9}")
for r in res: print(f"{r[0]:8}{r[1]:6d}{r[2]:15.3f}{r[3]:17.3f}{r[4]:17.3f}{r[5]*100:18.1f}%{r[6]:9.3f}{r[7]:9.3f}{r[8]:9.3f}")
