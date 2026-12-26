// cargadores.test.ts — albedo medio del modelo, con three real y sin DOM (entorno node).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { albedoMedio } from './cargadores';

function colorLineal(r: number, g: number, b: number): THREE.Color {
  return new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
}

function malla(color: THREE.Color, triangulos = 1): THREE.Mesh {
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.BufferAttribute(new Float32Array(triangulos * 9), 3));
  const material = new THREE.MeshStandardMaterial();
  material.color.copy(color);
  return new THREE.Mesh(geometria, material);
}

describe('albedoMedio', () => {
  it('en Node devuelve el color del material', () => {
    expect(albedoMedio(malla(colorLineal(0.5, 0.5, 0.5)))).toBeCloseTo(0.5, 10);
    expect(albedoMedio(malla(colorLineal(1, 1, 1)))).toBeCloseTo(1, 10);
    expect(albedoMedio(malla(colorLineal(0, 0, 0)))).toBeCloseTo(0, 10);
  });

  it('pondera por cantidad de triángulos', () => {
    const grupo = new THREE.Group();
    grupo.add(malla(colorLineal(1, 1, 1), 1));
    grupo.add(malla(colorLineal(0, 0, 0), 3));
    expect(albedoMedio(grupo)).toBeCloseTo(0.25, 10);
  });

  it('usa el promedio del atributo color si la malla no tiene material', () => {
    const geometria = new THREE.BufferGeometry();
    geometria.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    geometria.setAttribute('color', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
    const sinMaterial = new THREE.Mesh(geometria);
    sinMaterial.material = undefined as unknown as THREE.Material;
    expect(albedoMedio(sinMaterial)).toBeCloseTo(0.2126, 6);
  });

  it('recorta el albedo al rango 0–1', () => {
    expect(albedoMedio(malla(colorLineal(2, 2, 2)))).toBe(1);
    expect(albedoMedio(malla(colorLineal(-1, -1, -1)))).toBe(0);
  });
});
