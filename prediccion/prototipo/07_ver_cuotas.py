import sys,sqlite3,json,pandas as pd
p=sys.argv[1]; c=sqlite3.connect(f'file:{p}?mode=ro',uri=True); t=[r[0] for r in c.execute("select name from sqlite_master where type='table'")]; print(t)
for x in t: 
    n=c.execute(f'select count(*) from "{x}"').fetchone()[0]; print(x,n,end=' | ')
print(); 
for x in t[-3:]:
    d=pd.read_sql(f'select * from "{x}" limit 3',c); print(x); print(d.to_string())
a=pd.DataFrame(json.load(open(sys.argv[2]))); print(a.groupby('season').size().to_dict()); print(a.columns.tolist()); print(sorted(a.home_team.unique()))
b=pd.read_csv(sys.argv[3]); print(b.shape,b.date.iloc[-1],b.date.iloc[0],b.bookmakers.describe().to_dict())
