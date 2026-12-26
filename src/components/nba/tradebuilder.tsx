/** Montar un traspaso entre dos equipos y ver si se puede hacer y qué cambia. Usa las mismas reglas y el mismo simulador que las ideas del robot. */
import { useMemo } from "react";
import { Ban, CalendarClock, Check, CircleCheck, Lock, RotateCcw, TriangleAlert } from "lucide-react";
import { useProjection } from "@/hooks/useNba";
import { cn } from "@/lib/utils";
import { likely, NEEDS, needsChange, tradeChecker, type Projection } from "@/services/sports/nbaService";
import { BAD, GOOD, money, signedMoney } from "./contractcard";
import { Panel, PlayerFace, TeamLogo } from "./common";
import { Effect, NEED, reasons, Reasons, type TradeData } from "./tradecard";
import { tier } from "./stats";

export interface Draft { team: string; other: string; sends: string[]; gets: string[] }
export function TradeBuilder({ data, draft: d, onChange }: { data: TradeData; draft: Draft; onChange: (d: Draft) => void }) {
  const { data: projection } = useProjection(), teams = Object.keys(data.trades.teams).sort(), flip = (l: string[], id: string) => (l.includes(id) ? l.filter((x) => x !== id) : l.length < 4 ? [...l, id] : l);
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.15fr)]">
      <Side title={<span className="flex items-center gap-3"><TeamLogo team={d.team} className="h-9 w-9" />{d.team} sends</span>} team={d.team} chosen={d.sends} data={data} onToggle={(id) => onChange({ ...d, sends: flip(d.sends, id) })} />
      <Side title={<label className="flex items-center gap-3"><TeamLogo team={d.other} className="h-9 w-9" /><span className="sr-only">Other team</span><select value={d.other} onChange={(e) => onChange({ ...d, other: e.target.value, gets: [] })} className="rounded-xl border border-white/15 bg-black/50 px-3 py-1.5 font-black text-white outline-none focus:border-cyan-400/60">{teams.filter((t) => t !== d.team).map((t) => <option key={t}>{t}</option>)}</select>sends</label>} team={d.other} chosen={d.gets} data={data} onToggle={(id) => onChange({ ...d, gets: flip(d.gets, id) })} />
      <div className="order-first xl:order-none"><div className="xl:sticky xl:top-24">{!d.sends.length || !d.gets.length ? <Panel title="The verdict"><p className="text-sm leading-relaxed text-muted-foreground">Pick at least one player from each team. We check the salary rules, play out the rest of the season with the new rosters and tell you what changes for both.</p></Panel> : projection ? <Verdict data={data} draft={d} projection={projection} onClear={() => onChange({ ...d, sends: [], gets: [] })} /> : <Panel title="The verdict"><p className="text-sm text-muted-foreground">Loading the season simulator...</p></Panel>}</div></div>
    </div>
  );
}

function Side({ title, team, chosen, data, onToggle }: { title: React.ReactNode; team: string; chosen: string[]; data: TradeData; onToggle: (id: string) => void }) {
  const list = [...data.salaries.contracts.values()].filter((c) => c.team === team && (c.salary || c.twoWay)).sort((a, b) => (b.salary ?? 0) - (a.salary ?? 0)), locked = data.trades.teams[team].untouchable;
  return (
    <section className="rounded-[2rem] border border-white/[0.06] bg-[#050914]/80 p-4 sm:p-5"><h3 className="mb-4 text-lg font-black text-white">{title}</h3>
      <ul className="max-h-[560px] xl:max-h-[860px] space-y-1.5 overflow-y-auto pr-1">{list.map((c) => { const on = chosen.includes(c.id), p = data.players.get(c.id) ?? { name: c.name, imageUrl: "" }; return (
        <li key={c.id}><button type="button" aria-pressed={on} onClick={() => onToggle(c.id)} className={cn("flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition-colors", on ? "border-cyan-400/60 bg-cyan-400/15" : "border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.06]")}>
          <PlayerFace player={p} className="h-12 w-12" /><span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 text-sm font-black leading-tight text-white">{c.name}{locked.has(c.id) && <Lock className="h-3.5 w-3.5 shrink-0 text-white/45" aria-label="Our ideas never move this player" />}</span><span className="mt-0.5 block text-xs text-muted-foreground">{c.position}{c.age ? `, ${c.age}` : ""}{c.until ? `, through ${c.until}` : ""}</span></span>
          <span className="shrink-0 text-right">{c.about && <span className="block text-[11px] leading-none text-muted-foreground">about</span>}<span className="block font-mono text-sm font-black text-white">{c.twoWay ? "Two-way" : money(c.salary)}</span>{c.surplus !== null && <span className="font-mono text-xs font-bold" style={{ color: c.surplus >= 0 ? GOOD : BAD }}>{signedMoney(c.surplus, 0)}</span>}</span>
          <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border", on ? "border-cyan-400 bg-cyan-400 text-[#050914]" : "border-white/25")} aria-hidden>{on && <Check className="h-4 w-4" />}</span>
        </button></li>
      ); })}</ul>
      <p className="mt-3 text-xs text-muted-foreground"><Lock className="mr-1 inline h-3 w-3" aria-hidden />Our own ideas never move this player, but you can.</p>
    </section>
  );
}

function Verdict({ data, draft: d, projection, onClear }: { data: TradeData; draft: Draft; projection: Projection; onClear: () => void }) {
  const check = useMemo(() => tradeChecker(data.trades, data.salaries, projection), [data.trades, data.salaries, projection]), r = useMemo(() => check(d.team, d.other, d.sends, d.gets), [check, d.team, d.other, d.sends, d.gets]);
  const { legal, desde, equipos } = r.rules, problems = equipos.flatMap((e) => e.problemas), notes = [...new Set(equipos.flatMap((e) => e.avisos))], color = !legal ? BAD : desde ? "#fbbf24" : GOOD, Icon = !legal ? Ban : desde ? CalendarClock : CircleCheck;
  const change = needsChange(d.gets, d.sends, data.trades, data.players), level = data.trades.teams[d.team].level;
  const sides = [{ team: d.team, sends: d.sends, gets: d.gets }, { team: d.other, sends: d.gets, gets: d.sends }];
  return (
    <section aria-live="polite" className="rounded-[2rem] border p-4 sm:p-6" style={{ borderColor: `${color}66`, background: `radial-gradient(120% 90% at 0% 0%, ${color}2e 0%, ${color}0d 45%, rgba(5,9,20,.9) 100%)` }}>
      <div className="flex items-start gap-3"><Icon className="mt-0.5 h-8 w-8 shrink-0" style={{ color }} aria-hidden /><div className="flex-1"><h3 className="text-xl font-black leading-tight text-white">{!legal ? "The rules do not allow it" : desde ? `Possible from ${new Date(`${desde}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}` : "The rules allow it"}</h3></div><button type="button" onClick={onClear} className="flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-xs font-bold text-white hover:bg-white/15"><RotateCcw className="h-3.5 w-3.5" aria-hidden />Clear</button></div>
      {problems.length > 0 && <ul className="mt-3 space-y-1.5 text-sm text-white/90">{problems.map((t) => <li key={t} className="flex gap-2"><Ban className="mt-0.5 h-4 w-4 shrink-0" style={{ color: BAD }} aria-hidden />{t}</li>)}</ul>}
      {notes.length > 0 && <ul className="mt-3 space-y-1.5 text-sm text-white/75">{notes.map((t) => <li key={t} className="flex gap-2"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden />{t}</li>)}</ul>}
      <div className="mt-5 space-y-4">{sides.map((s, i) => { const e = equipos[i], now = r.now[i]; return (
        <div key={s.team} className="rounded-3xl border border-white/[0.08] bg-black/35 p-4">
          <p className="mb-1.5 flex items-center gap-2.5"><TeamLogo team={s.team} className="h-8 w-8" /><span className="font-black text-white">{s.team}</span></p><p className="mb-3 text-xs text-muted-foreground">On track today for {now.wins.toFixed(0)} wins, playoffs {likely(now.playoffs)}, title {likely(now.title)}</p>
          <Effect effect={r.effect[i]} />
          <div className="mt-4"><Reasons {...reasons({ team: s.team, sends: s.sends, points: r.points[i], future: r.future[i] }, s.gets, "none", 0, data)} /></div>
          <p className="mt-3 border-t border-white/[0.07] pt-3 text-xs text-muted-foreground">Sends {money(e.sale)}, gets {money(e.entra)}. Payroll goes from {money(e.antes)} to {money(e.despues)}.</p>
        </div>
      ); })}</div>
      {Math.abs(r.future[0]) >= 5 && <p className="mt-4 text-sm leading-relaxed text-white/75">{r.future[0] > 0 ? d.team : d.other} gets the better contracts, by about ${Math.round(Math.abs(r.future[0]))}M. Draft picks could even it out: we count a first-round pick as $14M and a second as $3M.</p>}
      <h4 className="mb-2 mt-5 text-sm font-black text-white">What {d.team} needs, after the trade</h4>
      <ul className="space-y-2">{[...NEEDS].sort((a, b) => level[a] - level[b]).map((n) => { const v = change[n], c = v > 0.05 ? GOOD : v < -0.05 ? BAD : "#94a3b8"; return (
        <li key={n} className="grid grid-cols-[minmax(0,1fr)_96px_54px] items-center gap-3 text-xs"><span className="flex items-center gap-2 font-bold text-white/85"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: tier(level[n]).color }} title={`Today: ${tier(level[n]).label}`} />{NEED[n].label}</span>
          <span className="relative block h-2 rounded-full bg-white/[0.07]"><span className="absolute inset-y-0 rounded-full" style={{ backgroundColor: c, left: v >= 0 ? "50%" : `${50 - Math.min(50, -v * 50)}%`, width: `${Math.min(50, Math.abs(v) * 50)}%` }} /><span className="absolute -inset-y-0.5 left-1/2 w-px bg-white/50" /></span><strong className="text-right" style={{ color: c }}>{Math.abs(v) <= 0.05 ? "Same" : v > 0 ? "Better" : "Worse"}</strong></li>
      ); })}</ul>
    </section>
  );
}
