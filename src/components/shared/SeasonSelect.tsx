import { CalendarDays } from "lucide-react";
import { availableSeasons, currentSeason } from "@/services/sports/nbaService";
import { cn } from "@/lib/utils";

interface SeasonSelectProps { value: string; onChange: (season: string) => void; seasons?: string[]; className?: string; label?: string }
/** Selector de temporada. La lista y la temporada en curso salen de los datos publicados, no del código. */
export const SeasonSelect = ({ value, onChange, seasons = availableSeasons(), className, label = "Season" }: SeasonSelectProps) => (
  <label className={cn("inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/40 px-3 py-2 text-sm font-bold text-foreground focus-within:border-primary/50", className)}>
    <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden />
    <span className="sr-only">{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)} className="bg-transparent font-mono outline-none cursor-pointer">
      {seasons.map((s) => <option key={s} value={s} className="bg-[#030712]">{s}{s === currentSeason() ? " · current" : ""}</option>)}
    </select>
  </label>
);
