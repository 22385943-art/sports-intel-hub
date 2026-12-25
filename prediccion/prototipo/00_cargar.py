import sys, time, pyarrow.csv as pc, pyarrow as pa, pyarrow.compute as c, pyarrow.parquet as pq
t=time.time()
src=sys.argv[1]; out=sys.argv[2]
cols=['firstName','lastName','personId','gameId','gameDateTimeEst','playerteamCity','playerteamName','gameType','win','home','numMinutes','points','assists','blocks','steals','fieldGoalsAttempted','fieldGoalsMade','threePointersAttempted','threePointersMade','freeThrowsAttempted','freeThrowsMade','reboundsDefensive','reboundsOffensive','foulsPersonal','turnovers','plusMinusPoints','playerteamId','opponentteamId','comment','startingPosition']
num=['win','home','numMinutes','points','assists','blocks','steals','fieldGoalsAttempted','fieldGoalsMade','threePointersAttempted','threePointersMade','freeThrowsAttempted','freeThrowsMade','reboundsDefensive','reboundsOffensive','foulsPersonal','turnovers','plusMinusPoints']
types={k:pa.string() for k in cols}; types.update({k:pa.float64() for k in num if k!='numMinutes'}); 
tb=pc.read_csv(src,read_options=pc.ReadOptions(block_size=1<<24),convert_options=pc.ConvertOptions(include_columns=cols,column_types=types,strings_can_be_null=True))
tb=tb.filter(c.greater_equal(tb['gameDateTimeEst'],'2009-10-01'))
print(tb.num_rows,'filas desde 2009-10',round(time.time()-t,1),'s')
df=tb.to_pandas()
import pandas as pd
m=df.numMinutes.astype('string'); con=m.str.contains(':',na=False)
v=pd.to_numeric(m.where(~con),errors='coerce'); 
if con.any():
    p=m[con].str.split(':',expand=True).astype(float); v.loc[con]=p[0]+p[1]/60
df['numMinutes']=v.astype(float); print('minutos con formato mm:ss:',int(con.sum()))
df.to_parquet(out,index=False)
print(df.gameType.value_counts().head(10).to_dict())
d=df.gameDateTimeEst.str[:10]; df['temporada']=d.str[:4].astype(int)+(d.str[5:7].astype(int)>=9).astype(int)
r=df[df.gameType=='Regular Season'].groupby('temporada').agg(partidos=('gameId','nunique'),filas=('gameId','size'),nulos_min=('numMinutes',lambda x:round(float(x.isna().mean()),3)),titulares=('startingPosition',lambda x:round(float(x.notna().mean()),2)),equipos=('playerteamId','nunique'),ini=('gameDateTimeEst','min'),fin=('gameDateTimeEst','max'))
print(r.to_string())
print(df.comment.dropna().str[:40].value_counts().head(12).to_dict())
