/**
 * Zonas de tiro de media pista. Las usan la web (para pintarlas) y el robot de datos (para la media de la liga en cada una).
 * Unidades de la NBA: décimas de pie, con el aro en (0, 0) y la línea de fondo en y = -47,5. Una x positiva es la derecha del que ataca.
 */
export type ShotZone = "rim" | "paint" | "midLeftBase" | "midRightBase" | "midLeft" | "midCenter" | "midRight" | "cornerLeft" | "cornerRight" | "aboveLeft" | "aboveCenter" | "aboveRight";

/** Trazado de cada zona, punto donde va su cifra y nombre. Encajan sin huecos: el arco del triple tiene radio 238,66. */
export const SHOT_ZONES: { id: ShotZone; name: string; path: string; cx: number; cy: number }[] = [
  { id: "rim", name: "At the rim", path: "M-40 -47.5L-40 0A40 40 0 0 1 40 0L40 -47.5Z", cx: 0, cy: -12 },
  { id: "paint", name: "In the paint", path: "M-80 -47.5L-80 142.5L80 142.5L80 -47.5L40 -47.5L40 0A40 40 0 0 0 -40 0L-40 -47.5Z", cx: 0, cy: 92 },
  { id: "midLeftBase", name: "Left baseline mid-range", path: "M-220 -47.5L-220 92.5L-80 92.5L-80 -47.5Z", cx: -150, cy: 25 },
  { id: "midRightBase", name: "Right baseline mid-range", path: "M220 -47.5L220 92.5L80 92.5L80 -47.5Z", cx: 150, cy: 25 },
  { id: "midLeft", name: "Left wing mid-range", path: "M-220 92.5A238.66 238.66 0 0 0 -80 224.85L-80 92.5Z", cx: -125, cy: 138 },
  { id: "midCenter", name: "Center mid-range", path: "M-80 142.5L-80 224.85A238.66 238.66 0 0 0 80 224.85L80 142.5Z", cx: 0, cy: 185 },
  { id: "midRight", name: "Right wing mid-range", path: "M80 92.5L80 224.85A238.66 238.66 0 0 0 220 92.5Z", cx: 125, cy: 138 },
  { id: "cornerLeft", name: "Left corner three", path: "M-250 -47.5L-250 92.5L-220 92.5L-220 -47.5Z", cx: -235, cy: 25 },
  { id: "cornerRight", name: "Right corner three", path: "M250 -47.5L250 92.5L220 92.5L220 -47.5Z", cx: 235, cy: 25 },
  { id: "aboveLeft", name: "Left wing three", path: "M-250 92.5L-220 92.5A238.66 238.66 0 0 0 -80 224.85L-80 320L-250 320Z", cx: -175, cy: 250 },
  { id: "aboveCenter", name: "Top of the arc three", path: "M-80 224.85A238.66 238.66 0 0 0 80 224.85L80 320L-80 320Z", cx: 0, cy: 275 },
  { id: "aboveRight", name: "Right wing three", path: "M80 224.85A238.66 238.66 0 0 0 220 92.5L250 92.5L250 320L80 320Z", cx: 175, cy: 250 },
];

/** ESPN da los tiros en pies enteros, con el aro en (25, 0,25). */
export const toCourt = (espnX: number, espnY: number): [x: number, y: number] => [(espnX - 25) * 10, (espnY - 0.25) * 10];

/** Zona de un tiro. Que valga dos o tres lo dice el acta, no las coordenadas (que vienen redondeadas). Más allá de 32 pies no hay zona: son tiros a la desesperada. */
export function shotZone(x: number, y: number, value: number): ShotZone | null {
  if (y > 320) return null;
  if (value === 3) return y <= 92.5 && Math.abs(x) >= 200 ? (x < 0 ? "cornerLeft" : "cornerRight") : x <= -80 ? "aboveLeft" : x >= 80 ? "aboveRight" : "aboveCenter";
  if (Math.hypot(x, y) <= 40) return "rim";
  if (Math.abs(x) <= 80 && y <= 142.5) return "paint";
  if (y <= 92.5) return x < 0 ? "midLeftBase" : "midRightBase";
  return x <= -80 ? "midLeft" : x >= 80 ? "midRight" : "midCenter";
}
