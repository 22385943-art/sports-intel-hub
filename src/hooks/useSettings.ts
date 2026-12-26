import { useSyncExternalStore } from "react";

interface Settings { timeZone: string; hideResults: boolean; autoRefresh: boolean }

const KEY = "sports-intel-settings";
const DEFAULTS: Settings = { timeZone: "local", hideResults: false, autoRefresh: true };

function read(): Settings {
  // El navegador puede tener el almacenamiento bloqueado o con un texto dañado: entonces valen los ajustes de fábrica.
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return DEFAULTS; }
}

let settings = read();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
function update(change: Partial<Settings>) {
  settings = { ...settings, ...change };
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* sin almacenamiento: dura hasta cerrar la pestaña */ }
  listeners.forEach((l) => l());
}

/** Ajustes compartidos: un cambio en la cabecera llega al momento a todas las páginas, sin recargar. */
export function useSettings() {
  const current = useSyncExternalStore(subscribe, () => settings);
  return {
    settings: current,
    /** Para las funciones de fechas: `undefined` es la zona del navegador. */
    timeZone: current.timeZone === "local" ? undefined : current.timeZone,
    setTimeZone: (timeZone: string) => update({ timeZone }),
    toggleHideResults: () => update({ hideResults: !settings.hideResults }),
    toggleAutoRefresh: () => update({ autoRefresh: !settings.autoRefresh }),
  };
}
