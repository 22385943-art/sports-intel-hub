import { describe, expect, it } from "vitest";
import { zoneOwner } from "./zoneOwner";

const z = (made: number, attempts: number) => ({ made, attempts });
describe("dueño de una zona de tiro", () => {
  it("es de quien acierta más con los mismos tiros o más", () => expect(zoneOwner(z(30, 60), z(20, 50))).toEqual({ owner: 0, byVolume: false, cold: false }));
  it("un porcentaje altísimo con cuatro tiros no gana a uno bueno con ochenta", () => expect(zoneOwner(z(3, 4), z(44, 80))).toEqual({ owner: 1, byVolume: true, cold: false }));
  it("con volumen parecido, el porcentaje algo mejor se impone", () => expect(zoneOwner(z(25, 48), z(20, 50)).owner).toBe(0));
  it("con el mismo porcentaje decide el volumen", () => expect(zoneOwner(z(10, 20), z(20, 40)).owner).toBe(1));
  it("si casi no entra nada es zona fría", () => { expect(zoneOwner(z(1, 8), z(0, 9)).cold).toBe(true); expect(zoneOwner(z(0, 2), z(0, 1)).cold).toBe(true); });
  it("sin tiros no hay dueño", () => expect(zoneOwner(z(0, 0), z(0, 0))).toEqual({ owner: null, byVolume: false, cold: false }));
  it("en defensa gana quien concede menos", () => { expect(zoneOwner(z(30, 60), z(20, 60), true).owner).toBe(1); expect(zoneOwner(z(0, 10), z(5, 10), true).owner).toBe(0); });
});
