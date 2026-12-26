import { useSyncExternalStore } from "react";

const WIDE = "(min-width: 640px)", watch = (f: () => void) => { const m = matchMedia(WIDE); m.addEventListener("change", f); return () => m.removeEventListener("change", f); };
/** Si la pantalla es más ancha que la de un móvil. Para lo que no se puede resolver con estilos, como cuántas columnas ocupa una celda. */
export const useWide = () => useSyncExternalStore(watch, () => matchMedia(WIDE).matches);
