import { useId, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { PlayerFace } from "@/components/nba/common";
import { plain } from "@/lib/search";
import { cn } from "@/lib/utils";

interface Pickable { id: string; name: string; imageUrl: string; ghostPlayer?: boolean; teams?: string[]; rating?: { ovr: number } | null }
interface PlayerPickerProps<T extends Pickable> {
  players: T[]; onPick: (p: T) => void; label: string; placeholder?: string; className?: string; autoFocus?: boolean;
  /** Jugadores que no se ofrecen. */ skip?: (p: T) => boolean;
  /** Quién sale antes; por defecto, el mejor valorado. */ weight?: (p: T) => number;
  /** Texto a la derecha del nombre; por defecto, su equipo. */ detail?: (p: T) => string;
  /** Con la caja vacía no sugiere a nadie: en los juegos sería una pista. */ quiet?: boolean;
  empty?: string;
}
/** Buscador de jugadores con sugerencias, también con el teclado. Vacío, propone a los mejor valorados. */
export function PlayerPicker<T extends Pickable>({ players, onPick, label, placeholder = "Search a player", className, autoFocus, skip, weight = (p) => p.rating?.ovr ?? 0, detail = (p) => p.teams?.join("/") ?? "", quiet, empty = "Nobody with that name this season." }: PlayerPickerProps<T>) {
  const id = useId(), box = useRef<HTMLInputElement>(null), [query, setQuery] = useState(""), [open, setOpen] = useState(false), [active, setActive] = useState(0);
  const options = useMemo(() => {
    if (quiet && plain(query).trim().length < 2) return [];
    const words = plain(query).split(/\s+/).filter(Boolean), pool = players.filter((p) => !p.ghostPlayer && !skip?.(p) && words.every((w) => plain(p.name).includes(w)));
    return pool.sort((a, b) => weight(b) - weight(a)).slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- weight es una regla fija de cada página
  }, [players, query, skip, quiet]);
  const pick = (p?: T) => { if (!p) return; onPick(p); setQuery(""); setOpen(false); setActive(0); };
  return (
    <div className={cn("relative", className)}>
      <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 focus-within:border-cyan-400/50">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /><span className="sr-only">{label}</span>
        <input ref={box} value={query} autoFocus={autoFocus} placeholder={placeholder} role="combobox" aria-expanded={open && options.length > 0} aria-controls={id} aria-activedescendant={open ? `${id}-${active}` : undefined} autoComplete="off" className="w-full min-w-0 bg-transparent text-sm text-white outline-none placeholder:text-muted-foreground"
          onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
          onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); setActive((a) => Math.max(0, Math.min(options.length - 1, a + (e.key === "ArrowDown" ? 1 : -1)))); } else if (e.key === "Enter") { e.preventDefault(); pick(options[active]); } else if (e.key === "Escape") setOpen(false); }} />
      </label>
      {open && !(quiet && plain(query).trim().length < 2) && <ul id={id} role="listbox" aria-label={label} className="absolute inset-x-0 top-full z-50 mt-2 max-h-80 overflow-y-auto rounded-xl border border-white/15 bg-[#0b1220] p-1.5 shadow-2xl">
        {options.map((p, i) => <li key={p.id} id={`${id}-${i}`} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onPointerDown={(e) => { e.preventDefault(); pick(p); }} className={cn("flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2", i === active && "bg-white/[0.08]")}><PlayerFace player={p} className="h-8 w-8" /><span className="min-w-0 flex-1 truncate text-sm font-bold text-white">{p.name}</span><span className="text-xs text-muted-foreground">{detail(p)}</span></li>)}
        {!options.length && <li className="px-3 py-3 text-sm text-muted-foreground">{empty}</li>}
      </ul>}
    </div>
  );
}
