/**
 * Test RSA key pairs generated on the fly.
 *
 * Keys are never stored as fixtures: a committed PEM, even a test one, trips secret scanners and
 * teaches the habit of versioning keys.
 *
 * @author Jorge Vidal Orozco
 * @version 1.0.0
 */
import { generateKeyPairSync } from 'node:crypto';

/** Par de llaves RSA de prueba, en PEM. */
export interface ParDePrueba {
  privadaPem: string;
  publicaPem: string;
}

const generados = new Map<number, ParDePrueba>();

/**
 * Entrega el par de prueba numero `indice` (se genera una sola vez por proceso de prueba).
 * Pares con indices distintos son llaves distintas.
 */
export const parDePrueba = (indice = 0, bits = 2048): ParDePrueba => {
  const clave = indice * 100_000 + bits;
  const existente = generados.get(clave);
  if (existente) return existente;
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: bits });
  const par = {
    privadaPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicaPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  };
  generados.set(clave, par);
  return par;
};
