# Tabla de partidos + ratings previos al partido (solo informacion anterior a cada encuentro)
import numpy as np, pandas as pd, time
t0=time.time()
d=pd.read_parquet('box.parquet')
d=d[d.gameType.isin(['Regular Season','NBA Emirates Cup','Emirates NBA Cup','NBA Cup','in-season-knockout'])]
d=d[d.playerteamId.str.startswith('16106127',na=False)&d.opponentteamId.str.startswith('16106127',na=False)]
f=d.gameDateTimeEst.str[:10]; d['fecha']=pd.to_datetime(f); d['temp']=d.fecha.dt.year+(d.fecha.dt.month>=9).astype(int)
# la 2019-20 acabo en agosto y la 2020-21 empezo en diciembre: mes>=9 separa bien ambas
d=d.rename(columns={'personId':'pid','gameId':'gid','playerteamId':'tid','opponentteamId':'oid','numMinutes':'mp','points':'pts','fieldGoalsAttempted':'fga','fieldGoalsMade':'fgm','threePointersAttempted':'tpa','threePointersMade':'tpm','freeThrowsAttempted':'fta','freeThrowsMade':'ftm','reboundsOffensive':'orb','reboundsDefensive':'drb','assists':'ast','steals':'stl','blocks':'blk','turnovers':'tov','foulsPersonal':'pf','plusMinusPoints':'pm'})
d=d.drop_duplicates(['gid','pid'])
S=['pts','fga','fgm','tpa','tpm','fta','ftm','orb','drb','ast','stl','blk','tov','pf','pm']
d[S+['mp']]=d[S+['mp']].fillna(0); d['nombre']=d.firstName+' '+d.lastName
T=d.groupby(['temp','fecha','gid','tid','oid','home'],as_index=False)[S+['mp']].sum()
T['pos']=T.fga+.44*T.fta-T.orb+T.tov
h=T[T.home==1]; a=T[T.home==0]
G=h.merge(a,on=['temp','fecha','gid'],suffixes=('_h','_a')); G=G[(G.pts_h>0)&(G.pts_a>0)&(G.mp_h>200)&(G.mp_a>200)].sort_values(['fecha','gid']).reset_index(drop=True)
G['margen']=G.pts_h-G.pts_a; G['total']=G.pts_h+G.pts_a; G['ritmo']=(G.pos_h+G.pos_a)/2/(((G.mp_h+G.mp_a)/2)/240)
print('partidos',len(G),G.groupby('temp').size().to_dict())
print('local gana %:',(G.margen>0).groupby(G.temp).mean().round(3).to_dict())
print('margen medio local:',G.margen.groupby(G.temp).mean().round(2).to_dict()); print('desv. margen',G.margen.groupby(G.temp).std().round(1).to_dict()); print('total medio',G.total.groupby(G.temp).mean().round(1).to_dict())
G[['temp','fecha','gid','tid_h','tid_a','pts_h','pts_a','margen','total','ritmo','mp_h','pos_h','pos_a']].to_parquet('partidos.parquet')
d[['temp','fecha','gid','pid','nombre','tid','oid','home','mp','comment']+S].sort_values(['fecha','gid','tid']).to_parquet('jugadores.parquet')
print('jugadores-partido con minutos',int((d.mp>0).sum()),'|',round(time.time()-t0,1),'s')
