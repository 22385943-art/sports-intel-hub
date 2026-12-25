# Anade 2021-22 (rota en Kaggle) desde los box scores de omni_core; mismas columnas
import sys, numpy as np, pandas as pd
s=pd.read_parquet(sys.argv[1]).rename(columns={'PLAYER_ID':'pid','PLAYER_NAME':'nombre','TEAM_ID':'tid','GAME_ID':'gid','MIN':'mp','PTS':'pts','FGA':'fga','FGM':'fgm','FG3A':'tpa','FG3M':'tpm','FTA':'fta','FTM':'ftm','OREB':'orb','DREB':'drb','AST':'ast','STL':'stl','BLK':'blk','TO':'tov','PF':'pf','PLUS_MINUS':'pm'})
S=['pts','fga','fgm','tpa','tpm','fta','ftm','orb','drb','ast','stl','blk','tov','pf','pm']
s['fecha']=pd.to_datetime(s.GAME_DATE); s['temp']=2022; s['home']=s.MATCHUP.str.contains('vs.',regex=False).astype(float); s['gid']=s.gid.astype(str).str.lstrip('0'); s['tid']=s.tid.astype(str); s['pid']=s.pid.astype(str); s['comment']=None
s[S+['mp']]=s[S+['mp']].apply(pd.to_numeric,errors='coerce').fillna(0)
o=s.groupby('gid').tid.agg(lambda x:tuple(sorted(set(x)))); s['oid']=[ (o[g][0] if o[g][1]==t else o[g][1]) for g,t in zip(s.gid,s.tid)]
J=pd.read_parquet('jugadores.parquet'); J=J[J.temp!=2022]; J=pd.concat([J,s[J.columns]]).sort_values(['fecha','gid','tid']).reset_index(drop=True); J.to_parquet('jugadores.parquet')
T=J.groupby(['temp','fecha','gid','tid','oid','home'],as_index=False)[S+['mp']].sum(); T['pos']=T.fga+.44*T.fta-T.orb+T.tov
G=T[T.home==1].merge(T[T.home==0],on=['temp','fecha','gid'],suffixes=('_h','_a')); G=G[(G.pts_h>0)&(G.pts_a>0)&(G.mp_h>200)&(G.mp_a>200)].sort_values(['fecha','gid']).reset_index(drop=True)
G['margen']=G.pts_h-G.pts_a; G['total']=G.pts_h+G.pts_a; G['ritmo']=(G.pos_h+G.pos_a)/2/(((G.mp_h+G.mp_a)/2)/240)
G[['temp','fecha','gid','tid_h','tid_a','pts_h','pts_a','margen','total','ritmo','mp_h','pos_h','pos_a']].to_parquet('partidos.parquet')
print(G.groupby('temp').agg(n=('gid','size'),local=('margen',lambda x:round((x>0).mean(),3)),margen=('margen','mean'),sd=('margen','std'),total=('total','mean'),sd_total=('total','std'),ritmo=('ritmo','mean')).round(2).to_string())
k=pd.read_parquet(sys.argv[1].replace('2021-22','2024-25')); print('comprobacion 2024-25: omni',k.GAME_ID.nunique(),'pts',int(k.PTS.sum()),'| kaggle',int((G.temp==2025).sum()),'pts',int(G[G.temp==2025].total.sum()))
