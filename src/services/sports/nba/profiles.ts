/**
 * Etiquetas de estilo de jugadores y equipos. Salen de sus percentiles y puestos reales.
 * Un dato que falta nunca cuenta como «en la media»: simplemente no cumple la condición.
 */
import { Activity, Brain, Crosshair, Crown, Gauge, ShieldAlert, Target, Zap, type LucideIcon } from "lucide-react";
import { rankTeams, TEAM_METRICS as T } from "./metrics";
import type { NBAPlayer, NBATeam } from "./types";

export interface Profile { label: string; icon: LucideIcon; color: string; /** Por qué lleva esa etiqueta. */ why: string }

/** Estilo de un jugador, o `null` si ha jugado demasiado poco para saberlo. */
export function playerProfile(p: NBAPlayer): Profile | null {
  if (p.ghostPlayer || !p.rating || p.rating.provisional) return null;
  const over = (k: string, min: number) => (p.percentiles[k] ?? -1) >= min, under = (k: string, max: number) => (p.percentiles[k] ?? 101) <= max;
  const volume = over("USG", 85), efficient = over("Efficiency", 80), defender = over("Defense", 85), scorer = over("Scoring", 75);
  const shooter = over("Shooting", 80) && over("Scoring", 60), slasher = over("Finishing", 85) && over("FtaRate", 75) && under("Shooting", 60);
  const unicorn = over("Blocks", 85) && over("ThreePA", 70) && over("Rebounding", 75), playmaker = over("Playmaking", 85) || over("AstPct", 85), rebounder = over("Rebounding", 85);
  const make = (label: string, icon: LucideIcon, color: string, why: string): Profile => ({ label, icon, color, why });
  const GOLD = "#fbbf24", GREEN = "#34d399", PURPLE = "#c084fc", RED = "#fb7185", BLUE = "#60a5fa", CYAN = "#22d3ee", GRAY = "#94a3b8";

  if (over("Impact", 95) && over("Scoring", 90)) {
    if (unicorn) return make("Two-Way Unicorn", Crown, GREEN, "Top-tier impact, blocks shots, rebounds and takes threes");
    if (playmaker) return make("Offensive Hub", Crown, GOLD, "Top-tier impact, scoring and passing");
    if (slasher && defender) return make("Two-Way Force", Crown, GOLD, "Top-tier impact, attacks the rim and defends");
    if (shooter && efficient) return make("Three-Level Scorer", Crown, GOLD, "Top-tier impact with elite, efficient scoring");
    return make("Superstar", Crown, GOLD, "Top 5% in impact and top 10% in scoring");
  }
  if (unicorn) return make("Two-Way Unicorn", ShieldAlert, GREEN, "Blocks shots, rebounds and takes threes");
  if (playmaker) return defender ? make("Two-Way Playmaker", Brain, PURPLE, "Top 15% in passing and in defense") : rebounder ? make("Playmaking Big", Brain, PURPLE, "Top 15% in passing and in rebounding") : make("Floor General", Brain, PURPLE, "Top 15% in passing");
  if (rebounder) return shooter ? make("Stretch Big", Target, CYAN, "Top 15% in rebounding and a good shooter") : over("Blocks", 80) || defender ? make("Paint Protector", ShieldAlert, RED, "Top 15% in rebounding and a strong defender") : make("Glass Cleaner", Activity, BLUE, "Top 15% in rebounding");
  if (slasher && scorer) return make("Slasher", Zap, RED, "Finishes at the rim and lives at the line");
  if (shooter && scorer) return volume ? make("Shot Creator", Zap, CYAN, "High usage with good shooting") : make("Sharpshooter", Crosshair, GREEN, "Scores a lot through good shooting");
  if (shooter && defender) return make("3-and-D", Target, GREEN, "Good shooter and top 15% in defense");
  if (defender && !volume) return make("Lockdown Defender", ShieldAlert, RED, "Top 15% in defense");
  if (shooter) return make("Spot-Up Shooter", Crosshair, CYAN, "Good shooter with a small role");
  if (volume && over("Scoring", 65) && !efficient) return make("Volume Scorer", Zap, "#fb923c", "High usage without top efficiency");
  if (over("Scoring", 50) && over("Rebounding", 50) && over("Playmaking", 50)) return make("All-Rounder", Activity, BLUE, "Above average in scoring, rebounding and passing");
  return make("Role Player", Activity, GRAY, "No area stands out");
}

/** Lo que más distingue a un equipo, según su puesto entre los de su temporada. */
export function teamProfile(team: NBATeam, teams: NBATeam[]): Profile {
  const place = (k: string) => { const i = rankTeams(teams, T[k]).findIndex((r) => r.item.id === team.id); return i < 0 ? null : i + 1; };
  const off = place("offRtg"), def = place("defRtg"), pace = place("pace"), n = teams.length, first = (r: number | null, k: number) => r !== null && r <= k, last = (r: number | null, k: number) => r !== null && r > n - k;
  const speed = first(pace, 4) ? ", fast" : last(pace, 4) ? ", slow" : "", why = `Offense ${off ?? "—"}, defense ${def ?? "—"} and pace ${pace ?? "—"} of ${n}`;
  if (first(off, 5) && first(def, 5)) return { label: `Elite at both ends${speed}`, icon: Crown, color: "#34d399", why };
  if (off === 1) return { label: `Best offense${speed}`, icon: Zap, color: "#fb923c", why };
  if (def === 1) return { label: `Best defense${speed}`, icon: ShieldAlert, color: "#22d3ee", why };
  if (last(off, 6) && last(def, 6)) return { label: "Struggling at both ends", icon: Activity, color: "#fb7185", why };
  if (first(off, 5)) return { label: `Offensive powerhouse${speed}`, icon: Zap, color: "#fb923c", why };
  if (first(def, 5)) return { label: `Defensive wall${speed}`, icon: ShieldAlert, color: "#22d3ee", why };
  const others: [string, string][] = [["rebPct", "Controls the glass"], ["tsPct", "Efficient scoring"], ["astTo", "Takes care of the ball"], ["oppTov", "Forces turnovers"], ["threePct", "Sharp from three"]];
  const strong = others.map(([k, label]) => ({ label, rank: place(k) })).filter((x) => first(x.rank, 4)).sort((a, b) => a.rank! - b.rank!)[0];
  if (strong) return { label: `${strong.label}${speed}`, icon: Target, color: "#c084fc", why };
  if (speed) return { label: first(pace, 4) ? "Run and gun" : "Half-court team", icon: Gauge, color: "#60a5fa", why };
  return { label: "Balanced", icon: Activity, color: "#94a3b8", why };
}
