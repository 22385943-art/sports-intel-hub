import { useEffect, useRef, useState } from "react";
import { EyeOff, Globe, RefreshCw, Search, Settings } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useSettings } from "@/hooks/useSettings";
import { matches, plain } from "@/lib/search";
import { nbaService, type NBAPlayer, type NBATeam } from "@/services/sports/nbaService";

const Toggle = ({ checked }: { checked: boolean }) => (
  <span aria-hidden className={`w-11 h-6 shrink-0 rounded-full relative transition-colors duration-300 border ${checked ? "bg-primary border-primary/50" : "bg-white/[0.04] border-white/[0.15]"}`}>
    <span className={`absolute top-[3px] left-[3px] w-4 h-4 rounded-full bg-white transition-transform duration-300 ${checked ? "translate-x-5" : ""}`} />
  </span>
);

const ZONES: [string, string][] = [
  ["local", "🌍 Local time (browser)"], ["America/New_York", "🇺🇸 US Eastern (ET)"], ["America/Chicago", "🇺🇸 US Central (CT)"],
  ["America/Los_Angeles", "🇺🇸 US Pacific (PT)"], ["Europe/Madrid", "🇪🇸 Spain (Madrid)"], ["Asia/Tokyo", "🇯🇵 Japan (Tokyo)"],
];

export function Header() {
  const navigate = useNavigate(), location = useLocation(), searchRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(""), [isOpen, setIsOpen] = useState(false);
  const [results, setResults] = useState<{ query: string; players: NBAPlayer[]; teams: NBATeam[] }>({ query: "", players: [], teams: [] });
  const { settings, setTimeZone, toggleHideResults, toggleAutoRefresh } = useSettings();

  useEffect(() => { setIsOpen(false); setQuery(""); }, [location.pathname]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!searchRef.current?.contains(e.target as Node)) setIsOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  useEffect(() => {
    if (plain(query).length < 2) { setIsOpen(false); return; }
    let current = true;
    Promise.all([nbaService.fetchAllOfficialPlayers(), nbaService.fetchAllOfficialTeams()]).then(([players, teams]) => {
      if (!current) return;
      const byMinutes = (p: NBAPlayer) => p.stats.min ?? 0;
      setResults({
        query,
        players: players.filter((p) => matches(p.name, query)).sort((a, b) => byMinutes(b) - byMinutes(a)).slice(0, 6),
        teams: teams.filter((t) => matches(t.name, query) || matches(t.abbreviation, query)).slice(0, 3),
      });
      setIsOpen(true);
    });
    return () => { current = false; };
  }, [query]);

  const first = results.teams[0] && !results.players.length ? `/nba/teams/${results.teams[0].abbreviation}` : results.players[0] ? `/nba/players/${results.players[0].id}` : null;
  const row = "px-5 py-3 flex items-center gap-4 border-l-2 border-transparent hover:bg-white/[0.04] hover:border-primary focus:bg-white/[0.06] focus:border-primary outline-none transition-colors group";
  const groupTitle = "px-5 py-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-muted-foreground";

  return (
    <header className="h-20 border-b border-white/[0.04] bg-background/80 backdrop-blur-2xl sticky top-0 z-40 px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-3">
      <SidebarTrigger aria-label="Open menu" className="md:hidden h-11 w-11 shrink-0 text-muted-foreground" />

      <div className="relative w-full max-w-2xl" ref={searchRef}>
        <form onSubmit={(e) => { e.preventDefault(); if (first && results.query === query) navigate(first); }} className="relative group">
          <Search aria-hidden className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground group-focus-within:text-primary transition-colors" />
          <input
            type="search" value={query} onChange={(e) => setQuery(e.target.value)} onFocus={() => plain(query).length >= 2 && setIsOpen(true)} onKeyDown={(e) => e.key === "Escape" && setIsOpen(false)}
            aria-label="Search NBA players and teams" placeholder="Search NBA players and teams..."
            className="w-full bg-black/40 border border-white/[0.08] rounded-2xl py-3 pl-12 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors"
          />
        </form>

        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}
              className="absolute top-full mt-3 w-full max-h-[70vh] overflow-y-auto bg-popover border border-white/[0.08] rounded-[1.5rem] shadow-2xl py-3 z-50"
            >
              {results.teams.length > 0 && <div className="mb-3"><p className={groupTitle}>Teams</p>
                {results.teams.map((t) => (
                  <Link key={t.id} to={`/nba/teams/${t.abbreviation}`} className={row}>
                    <img src={t.imageUrl} alt="" className="w-8 h-8 object-contain" />
                    <span><span className="block text-sm font-black text-foreground group-hover:text-primary">{t.name}</span><span className="block text-xs text-muted-foreground">{t.conference}ern Conference</span></span>
                  </Link>
                ))}
              </div>}
              {results.players.length > 0 && <div><p className={groupTitle}>Players</p>
                {results.players.map((p) => (
                  <Link key={p.id} to={`/nba/players/${p.id}`} className={row}>
                    <Avatar className="h-10 w-10 border border-white/[0.1] bg-card">
                      <AvatarImage src={p.imageUrl} alt="" className="object-cover object-top" />
                      <AvatarFallback className="text-xs font-black bg-card text-muted-foreground">{p.name.slice(0, 2).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <span><span className="block text-sm font-black text-foreground group-hover:text-primary">{p.name}</span><span className="block text-xs text-muted-foreground">{[p.teamId, p.position].filter(Boolean).join(" · ")}</span></span>
                  </Link>
                ))}
              </div>}
              {!results.players.length && !results.teams.length && <p className="px-5 py-3 text-sm text-muted-foreground">No player or team of this season matches “{results.query}”.</p>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger aria-label="Settings" className="p-3 shrink-0 text-muted-foreground hover:text-white transition-colors rounded-xl hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-primary outline-none">
          <Settings className="h-5 w-5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80 bg-popover border border-white/[0.08] shadow-2xl p-3 rounded-[1.5rem]">
          <DropdownMenuLabel className="text-xs font-black uppercase tracking-[0.2em] text-muted-foreground px-3 py-2">Settings</DropdownMenuLabel>
          <DropdownMenuSeparator className="bg-white/[0.06] mb-2" />
          <DropdownMenuItem role="menuitemcheckbox" aria-checked={settings.autoRefresh} onSelect={(e) => { e.preventDefault(); toggleAutoRefresh(); }} className="focus:bg-white/[0.04] cursor-pointer rounded-xl p-3 flex justify-between items-center gap-3">
            <span className="flex items-center gap-3"><RefreshCw className="h-4 w-4 text-muted-foreground" /><span><span className="block text-sm font-bold">Refresh live scores</span><span className="block text-xs text-muted-foreground">Every 30 seconds</span></span></span>
            <Toggle checked={settings.autoRefresh} />
          </DropdownMenuItem>
          <DropdownMenuItem role="menuitemcheckbox" aria-checked={settings.hideResults} onSelect={(e) => { e.preventDefault(); toggleHideResults(); }} className="focus:bg-white/[0.04] cursor-pointer rounded-xl p-3 flex justify-between items-center gap-3">
            <span className="flex items-center gap-3"><EyeOff className="h-4 w-4 text-muted-foreground" /><span><span className="block text-sm font-bold">Hide results</span><span className="block text-xs text-muted-foreground">No spoilers in game scores</span></span></span>
            <Toggle checked={settings.hideResults} />
          </DropdownMenuItem>
          <DropdownMenuSeparator className="bg-white/[0.06] my-2" />
          <label className="block px-3 py-2">
            <span className="flex items-center gap-2 text-xs font-bold text-muted-foreground mb-2"><Globe className="h-4 w-4" /> Time zone for game times</span>
            <select value={settings.timeZone} onChange={(e) => setTimeZone(e.target.value)} className="w-full bg-black/40 border border-white/[0.1] rounded-xl px-4 py-3 text-sm font-bold text-foreground focus:outline-none focus:border-primary/50 cursor-pointer">
              {ZONES.map(([value, label]) => <option key={value} value={value} className="bg-[#030712]">{label}</option>)}
            </select>
          </label>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
