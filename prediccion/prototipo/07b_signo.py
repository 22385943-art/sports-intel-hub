import pandas as pd, numpy as np, json, sys
C=pd.read_parquet('cuotas.parquet'); G=pd.read_parquet('partidos.parquet')[['gid','temp','fecha','tid_h','tid_a','margen','total']]; M=G.merge(C,on='gid')
print(M.groupby('temp').agg(minimo=('Spread','min'),maximo=('Spread','max'),negativos=('Spread',lambda s:(s<0).mean()),ml_h=('ML_Home',lambda s:s.notna().mean()),tabla=('tabla','first')).round(2).to_string())
def p(ml): return np.where(ml<0,-ml/(-ml+100),100/(ml+100))
ph=p(M.ML_Home.values.astype(float)); pa=p(M.ML_Away.values.astype(float)); M['p_ml']=ph/(ph+pa)
M['fav_ml']=M.p_ml>.5; M['fav_sp']=M.Spread>0
print('coinciden signo spread y moneyline por temporada:'); print(M[(M.Spread!=0)&M.p_ml.notna()].groupby('temp').apply(lambda g:pd.Series({'coincide %':(g.fav_ml==g.fav_sp).mean()*100,'fav ML gana %':(g.fav_ml==(g.margen>0)).mean()*100,'overround':(p(g.ML_Home)+p(g.ML_Away)).mean()}),include_groups=False).round(2).to_string())
# segunda fuente (2011-12 a 2021-22)
A=pd.DataFrame(json.load(open(sys.argv[1]))); A['fecha']=pd.to_datetime(A['date'].astype(str).str[:8],format='%Y%m%d',errors='coerce')
nick={'Hawks':37,'Celtics':38,'Nets':51,'Hornets':66,'Bobcats':66,'Bulls':41,'Cavaliers':39,'Mavericks':42,'Nuggets':43,'Pistons':65,'Warriors':44,'Rockets':45,'Pacers':54,'Clippers':46,'Lakers':47,'Grizzlies':63,'Heat':48,'Bucks':49,'Timberwolves':50,'Pelicans':40,'Knicks':52,'Thunder':60,'Magic':53,'76ers':55,'Sixers':55,'Seventysixers':55,'Trailblazers':57,'NewJersey':51,'Golden State':44,'Suns':56,'Trail Blazers':57,'Blazers':57,'Kings':58,'Spurs':59,'Raptors':61,'Jazz':62,'Wizards':64}
A['tid_h']=A.home_team.astype(str).map({k:f'16106127{v}' for k,v in nick.items()})
print('fuente A sin equipo:',A[A.tid_h.isna()].home_team.astype(str).value_counts().head(5).to_dict())
for k in ('home_close_spread','close_over_under','home_close_ml','away_close_ml','home_final','away_final'): 
    if k in A: A[k]=pd.to_numeric(A[k],errors='coerce')
X=G.merge(A[['fecha','tid_h','home_final','away_final','home_close_spread','close_over_under','home_close_ml','away_close_ml']],on=['fecha','tid_h']); X=X[(X.home_final-X.away_final)==X.margen]; X['sa']=-X.home_close_spread
X=X[(X.sa.abs()<=25)&X.close_over_under.between(150,275)].drop_duplicates('gid')
print(X.groupby('temp').apply(lambda g:pd.Series({'n':len(g),'MAE spread':(g.sa-g.margen).abs().mean(),'MAE total':(g.close_over_under-g.total).abs().mean(),'fav gana %':((g.sa>0)==(g.margen>0))[g.sa!=0].mean()*100,'sesgo':(g.sa-g.margen).mean()}),include_groups=False).round(2).to_string())
Y=X.merge(M[['gid','Spread','OU','p_ml']],on='gid'); print('acuerdo |spread| entre fuentes: exacto o medio punto',round(((Y.sa.abs()-Y.Spread.abs()).abs()<=.5).mean()*100,1),'% ; igual con signo',round(((Y.sa-Y.Spread).abs()<=.5).mean()*100,1),'%')
X[['gid','sa','close_over_under','home_close_ml','away_close_ml']].to_parquet('cuotas_a.parquet')
