import { useEffect, useState } from "react";
import { Shield, Star, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/shared/States";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useFavorites, type FavoriteItem } from "@/hooks/useFavorites";
import { nbaService } from "@/services/sports/nbaService";

export default function Favorites() {
  const { favorites, toggleFavorite } = useFavorites();
  const [current, setCurrent] = useState<Map<string, Partial<FavoriteItem>>>(new Map());

  // Lo guardado puede ser de hace meses: equipo, posición y foto se leen de la temporada en curso.
  useEffect(() => {
    Promise.all([nbaService.fetchAllOfficialPlayers(), nbaService.fetchAllOfficialTeams()]).then(([players, teams]) => setCurrent(new Map<string, Partial<FavoriteItem>>([
      ...players.map((p) => [`player:${p.id}`, { name: p.name, imageUrl: p.imageUrl, subtitle: [p.teamId, p.position, p.ghostPlayer ? "No games yet" : `${p.stats.ppg?.toFixed(1)} PPG`].filter(Boolean).join(" · "), url: `/nba/players/${p.id}` }] as const),
      ...teams.flatMap((t) => { const f = { name: t.name, imageUrl: t.imageUrl, subtitle: `${t.wins}-${t.losses} · ${t.conference}`, url: `/nba/teams/${t.abbreviation}` }; return [[`team:${t.id}`, f] as const, [`team:${t.abbreviation}`, f] as const]; }),
    ])));
  }, []);

  const nba = favorites.filter((f) => !f.url || f.url.startsWith("/nba/"));
  const groups = [{ title: "Players", icon: Users, items: nba.filter((f) => f.type === "player") }, { title: "Teams", icon: Shield, items: nba.filter((f) => f.type === "team") }];

  return (
    <div className="space-y-8 pb-16 max-w-6xl mx-auto">
      <div>
        <h1 className="text-3xl font-black uppercase tracking-tight text-white flex items-center gap-3 mb-2"><Star className="h-8 w-8 text-amber-400 fill-amber-400" /> NBA Favorites</h1>
        <p className="text-muted-foreground text-sm">Your saved players and teams. They are stored only in this browser.</p>
      </div>

      {!nba.length && <EmptyState icon={Star} title="No favorites yet"><p>Open a player or team page and select the star to save it here.</p></EmptyState>}

      {groups.filter((g) => g.items.length).map(({ title, icon: Icon, items }) => (
        <section key={title}>
          <h2 className="text-sm font-black text-muted-foreground uppercase tracking-[0.15em] mb-4 flex items-center gap-2"><Icon className="w-4 h-4" /> {title}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {items.map((saved) => {
              const now = current.get(`${saved.type}:${saved.id}`), f = { ...saved, ...now };
              return (
                <div key={saved.id} className="bg-white/[0.03] border border-white/[0.08] rounded-2xl p-4 flex items-center gap-3 hover:border-white/[0.2] transition-colors">
                  <Link to={f.url || `/nba/${saved.type}s/${saved.id}`} className="flex items-center gap-4 flex-1 min-w-0 group">
                    {saved.type === "player"
                      ? <Avatar className="h-12 w-12 border border-white/[0.1] bg-black"><AvatarImage src={f.imageUrl} alt="" className="object-cover object-top" /><AvatarFallback className="bg-card font-bold text-white">{f.name.slice(0, 2)}</AvatarFallback></Avatar>
                      : <img src={f.imageUrl} alt="" className="h-10 w-10 object-contain" />}
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-white group-hover:text-primary truncate">{f.name}</span>
                      <span className="block text-xs text-muted-foreground mt-0.5 truncate">{now ? f.subtitle : current.size ? "Not in the league this season" : ""}</span>
                    </span>
                  </Link>
                  <button type="button" aria-label={`Remove ${f.name} from favorites`} onClick={() => toggleFavorite(saved)} className="p-2 rounded-lg hover:bg-white/[0.06]"><Star className="w-4 h-4 text-amber-400 fill-amber-400" /></button>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
