"""Une las cuotas de cierre con mis partidos y verifica cada cruce con el marcador real."""
import sys, sqlite3, pandas as pd, numpy as np
N={'Atlanta Hawks':'1610612737','Boston Celtics':'1610612738','Brooklyn Nets':'1610612751','New Jersey Nets':'1610612751','Charlotte Hornets':'1610612766','Charlotte Bobcats':'1610612766','Chicago Bulls':'1610612741','Cleveland Cavaliers':'1610612739','Dallas Mavericks':'1610612742','Denver Nuggets':'1610612743','Detroit Pistons':'1610612765','Golden State Warriors':'1610612744','Houston Rockets':'1610612745','Indiana Pacers':'1610612754','Los Angeles Clippers':'1610612746','LA Clippers':'1610612746','Los Angeles Lakers':'1610612747','Memphis Grizzlies':'1610612763','Miami Heat':'1610612748','Milwaukee Bucks':'1610612749','Minnesota Timberwolves':'1610612750','New Orleans Pelicans':'1610612740','New Orleans Hornets':'1610612740','New York Knicks':'1610612752','Oklahoma City Thunder':'1610612760','Orlando Magic':'1610612753','Philadelphia 76ers':'1610612755','Phoenix Suns':'1610612756','Portland Trail Blazers':'1610612757','Sacramento Kings':'1610612758','San Antonio Spurs':'1610612759','Toronto Raptors':'1610612761','Utah Jazz':'1610612762','Washington Wizards':'1610612764'}
c=sqlite3.connect(f'file:{sys.argv[1]}?mode=ro',uri=True); L=[]
tabs=[r[0] for r in c.execute("select name from sqlite_master where type='table'")]
for y in range(2009,2026):
    s=f'{y}-{(y+1)%100:02d}'
    for t in (f'odds_{s}_new',s,f'odds_{s}'):
        if t in tabs:
            d=pd.read_sql(f'select * from "{t}"',c); d=d.rename(columns={x:x.strip() for x in d.columns}); d['tabla']=t; d['temp']=y+1; L.append(d)
O=pd.concat(L,ignore_index=True); O['tid_h']=O.Home.map(N); O['fecha']=pd.to_datetime(O.Date,errors='coerce')
for k in ('OU','Spread','ML_Home','ML_Away','Win_Margin','Points'): O[k]=pd.to_numeric(O[k],errors='coerce')
print('nombres sin mapear:',O[O.tid_h.isna()].Home.unique()[:8])
G=pd.read_parquet('partidos.parquet')[['gid','temp','fecha','tid_h','margen','total']]
best=[]
for dd in (0,1,-1):
    o=O.copy(); o['fecha']=o.fecha+pd.Timedelta(days=dd); m=G.merge(o[['fecha','tid_h','OU','Spread','ML_Home','ML_Away','Win_Margin','Points','tabla']],on=['fecha','tid_h']); m=m[(m.Win_Margin==m.margen)]; best.append(m)
M=pd.concat(best); M['pri']=M.tabla.str.endswith('_new').map({True:0,False:1}); M=M[(M.Spread.abs()<=25)&M.OU.between(150,275)].sort_values('pri').drop_duplicates('gid')
print('cobertura por temporada:',{int(t):f"{(M.temp==t).sum()}/{n}" for t,n in G.groupby('temp').size().items()})
print('signo: corr(spread, margen)=',round(M.Spread.corr(M.margen),3),'| sesgo spread',round((M.Spread-M.margen).mean(),2),'| corr(OU,total)',round(M.OU.corr(M.total),3))
r=M.groupby('temp').apply(lambda g:pd.Series({'n':len(g),'MAE spread':(g.Spread-g.margen).abs().mean(),'MAE total':(g.OU-g.total).abs().mean(),'% favorito gana':((g.Spread>0)==(g.margen>0))[g.Spread!=0].mean()*100,'spread=0':(g.Spread==0).mean()*100}),include_groups=False).round(2); print(r.to_string())
M[['gid','Spread','OU','ML_Home','ML_Away','tabla']].to_parquet('cuotas.parquet')
