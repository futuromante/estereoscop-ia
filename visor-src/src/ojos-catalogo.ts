import type { Ojos } from './escena';

/** Ajusta los ojos de catálogo para fotos estéreo reales: sin separación de cámaras y con la convergencia en la distancia al objetivo. */
export function ajustarOjosCatalogo(ojos: Ojos, esFoto: boolean, distanciaObjetivo: number): Ojos {
  if (!esFoto) return ojos;
  const convergencia = Number.isFinite(distanciaObjetivo) && distanciaObjetivo > 0 ? distanciaObjetivo : ojos.convergencia;
  return { ...ojos, base: 0, convergencia };
}
