/**
 * RSA key handling for signing and verifying access tokens (RS256).
 *
 * Rules: RSA only, at least 2048 bits. The key id (`kid`) is the RFC 7638 thumbprint of the
 * public key, so it is never configured by hand and always matches the key. No error message
 * carries key material.
 *
 * `Back_FVL_HPP/src/domain/jwt-keys.ts` holds a verification-only copy: if a validation rule
 * changes here, it must change there too.
 *
 * @author Jorge Vidal Orozco
 * @version 1.0.0
 */
import { createHash, createPrivateKey, createPublicKey } from 'node:crypto';
import type { JsonWebKey, KeyObject } from 'node:crypto';

/** Tamano minimo aceptado para la llave RSA. */
export const BITS_MINIMOS = 2048;

/** Llave publica lista para verificar y para publicar en el JWKS. */
export interface LlavePublica {
  kid: string;
  /** Llave en formato PEM (SPKI). */
  pem: string;
  /** Representacion JWK publica, sin parametros privados. */
  jwk: JwkPublica;
}

/** Llave publica en formato JWK (RFC 7517). */
export interface JwkPublica {
  kty: 'RSA';
  use: 'sig';
  alg: 'RS256';
  kid: string;
  n: string;
  e: string;
}

/** Par de firma: la privada se usa solo para firmar y nunca se publica. */
export interface LlaveDeFirma {
  privadaPem: string;
  publica: LlavePublica;
}

const BLOQUE_PUBLICA = /-----BEGIN PUBLIC KEY-----[\s\S]+?-----END PUBLIC KEY-----/g;

/**
 * Normaliza un PEM que llego por una variable de entorno: acepta los saltos de linea escritos
 * como `\n` literal, que es lo habitual en un `.env` de una sola linea.
 */
export const normalizarPem = (texto: string): string => texto.replace(/\\n/g, '\n').trim();

/** Huella RFC 7638 de una llave RSA publica, en base64url. */
const huellaRsa = (jwk: JsonWebKey): string => {
  const canonico = JSON.stringify({ e: jwk.e, kty: 'RSA', n: jwk.n });
  return createHash('sha256').update(canonico).digest('base64url');
};

const exigirRsaSuficiente = (llave: KeyObject, nombre: string): void => {
  if (llave.asymmetricKeyType !== 'rsa') {
    throw new Error(`${nombre} debe ser una llave RSA.`);
  }
  const bits = llave.asymmetricKeyDetails?.modulusLength ?? 0;
  if (bits < BITS_MINIMOS) {
    throw new Error(`${nombre} debe tener al menos ${String(BITS_MINIMOS)} bits.`);
  }
};

const aLlavePublica = (llave: KeyObject): LlavePublica => {
  const jwk = llave.export({ format: 'jwk' });
  if (typeof jwk.n !== 'string' || typeof jwk.e !== 'string') {
    throw new Error('La llave publica no se pudo leer.');
  }
  const kid = huellaRsa(jwk);
  return {
    kid,
    pem: llave.export({ type: 'spki', format: 'pem' }).toString(),
    jwk: { kty: 'RSA', use: 'sig', alg: 'RS256', kid, n: jwk.n, e: jwk.e },
  };
};

/**
 * Lee una llave publica en PEM.
 *
 * @throws Error si no es una llave RSA publica valida de al menos 2048 bits.
 */
export const cargarPublica = (pem: string, nombre = 'La llave publica'): LlavePublica => {
  let llave: KeyObject;
  try {
    llave = createPublicKey(normalizarPem(pem));
  } catch {
    throw new Error(`${nombre} no es un PEM valido.`);
  }
  exigirRsaSuficiente(llave, nombre);
  return aLlavePublica(llave);
};

/**
 * Lee una llave privada en PEM y deriva su llave publica.
 *
 * @throws Error si no es una llave RSA privada valida de al menos 2048 bits.
 */
export const cargarLlaveDeFirma = (pem: string, nombre = 'La llave privada'): LlaveDeFirma => {
  let privada: KeyObject;
  try {
    privada = createPrivateKey(normalizarPem(pem));
  } catch {
    throw new Error(`${nombre} no es un PEM valido o esta cifrada con frase de paso.`);
  }
  exigirRsaSuficiente(privada, nombre);
  return {
    privadaPem: privada.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publica: aLlavePublica(createPublicKey(privada)),
  };
};

/** Separa un texto con varias llaves publicas en PEM (un conjunto para la rotacion). */
export const separarPublicas = (texto: string): string[] =>
  normalizarPem(texto).match(BLOQUE_PUBLICA) ?? [];
