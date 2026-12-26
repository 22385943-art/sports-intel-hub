import { useSyncExternalStore } from "react";

export type FavoriteItem = { id: string; type: "player" | "team"; name: string; subtitle: string; imageUrl: string; url: string };

const KEY = "sports-intel-favorites";

function read(): FavoriteItem[] {
  try { const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(saved) ? saved.filter((f) => f?.id && f?.type) : []; } catch { return []; }
}

let favorites = read();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const same = (a: FavoriteItem, id: string, type: string) => a.id === id && a.type === type;

function toggleFavorite(item: FavoriteItem) {
  favorites = favorites.some((f) => same(f, item.id, item.type)) ? favorites.filter((f) => !same(f, item.id, item.type)) : [...favorites, item];
  try { localStorage.setItem(KEY, JSON.stringify(favorites)); } catch { /* sin almacenamiento: dura hasta cerrar la pestaña */ }
  listeners.forEach((l) => l());
}

export function useFavorites() {
  const current = useSyncExternalStore(subscribe, () => favorites);
  return { favorites: current, toggleFavorite, isFavorite: (id: string, type: "player" | "team") => current.some((f) => same(f, id, type)) };
}
