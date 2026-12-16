/**
 * Issue and verify access tokens for authenticated requests.
 *
 * Tokens are signed with RS256: this service holds the private key and `Back_FVL_HPP` only the
 * public one, so HPP can verify tokens but never issue them. HS256 with a shared secret
 * (`JWT_ACCESS_SECRET`) remains only as a deprecated transition path outside `prd`.
 *
 * @author Andrés Mora <nelsonmora@periferia-it.com>
 * @version 2.0.0
 */
import jwt from 'jsonwebtoken';
import type { JwtPayload, SignOptions, VerifyOptions } from 'jsonwebtoken';
import type { AppConfig } from '../config/env.js';
import { AppError } from '../shared/errors.js';
import { cargarLlaveDeFirma, cargarPublica } from './jwt-keys.js';
import type { JwkPublica, LlaveDeFirma, LlavePublica } from './jwt-keys.js';

/** Proposito funcional de un token, verificado en cada lectura para evitar usos cruzados. */
export type PropositoToken = 'access';

/** Contenido de un token de acceso. */
export interface ClaimsAcceso {
  sub: string;
  email: string;
  sid: string;
}

/** Conjunto de llaves publicas (JWKS, RFC 7517) con las que se verifican los tokens RS256. */
export interface Jwks {
  keys: JwkPublica[];
}

/** Contrato de emision y verificacion de tokens. */
export interface TokenService {
  crearTokenAcceso(params: { uuidUsuario: string; email: string; sessionId: string }): string;
  verificarTokenAcceso(token: string): ClaimsAcceso;
  /** Llaves publicas vigentes; vacio si el servicio firma solo con el secreto HS256 obsoleto. */
  obtenerJwks(): Jwks;
}

const ALGORITMO_ASIMETRICO = 'RS256';
/** @deprecated Solo para la transicion desde el secreto compartido. */
const ALGORITMO_LEGADO = 'HS256';

const mensajeTokenInvalido = 'El token proporcionado no es valido o ya expiro.';

const tokenInvalido = (estado: number): AppError =>
  new AppError('TOKEN_INVALIDO', mensajeTokenInvalido, estado);

/**
 * Verifica la firma y la vigencia de un token, y comprueba que su proposito sea el esperado.
 */
const verificarToken = (
  token: string,
  llave: string,
  opciones: VerifyOptions,
  proposito: PropositoToken,
  estado: number,
): JwtPayload => {
  let payload: string | JwtPayload;

  try {
    payload = jwt.verify(token, llave, opciones);
  } catch {
    throw tokenInvalido(estado);
  }

  if (typeof payload === 'string' || payload['purpose'] !== proposito) {
    throw tokenInvalido(estado);
  }

  return payload;
};

const exigirTexto = (valor: unknown): string => {
  if (typeof valor !== 'string' || valor.length === 0) {
    throw tokenInvalido(401);
  }
  return valor;
};

/**
 * Convierte una duracion de la configuracion en el tipo que espera la libreria de firma.
 */
const comoExpiresIn = (duracion: string): NonNullable<SignOptions['expiresIn']> =>
  duracion as NonNullable<SignOptions['expiresIn']>;

/**
 * Crea el servicio de tokens con las llaves y las vidas utiles de la configuracion.
 *
 * @throws Error si la llave privada o alguna llave publica anterior no es valida.
 */
export const createTokenService = (config: AppConfig): TokenService => {
  const firmante: LlaveDeFirma | undefined =
    config.jwt.privateKey === undefined
      ? undefined
      : cargarLlaveDeFirma(config.jwt.privateKey, 'JWT_PRIVATE_KEY');

  // Llaves con las que se acepta un token RS256, por `kid`: la vigente y las anteriores.
  const publicas = new Map<string, LlavePublica>();
  if (firmante) publicas.set(firmante.publica.kid, firmante.publica);
  for (const pem of config.jwt.previousPublicKeys) {
    const publica = cargarPublica(pem, 'JWT_PREVIOUS_PUBLIC_KEYS');
    publicas.set(publica.kid, publica);
  }

  const secretoLegado = config.jwt.accessSecret;
  const base = { issuer: config.jwt.issuer, audience: config.jwt.audience };

  return {
    crearTokenAcceso: ({ uuidUsuario, email, sessionId }): string => {
      const claims = {
        sub: uuidUsuario,
        email,
        sid: sessionId,
        purpose: 'access' satisfies PropositoToken,
      };
      const expiresIn = comoExpiresIn(config.jwt.accessTtl);

      if (firmante) {
        return jwt.sign(claims, firmante.privadaPem, {
          ...base,
          algorithm: ALGORITMO_ASIMETRICO,
          keyid: firmante.publica.kid,
          expiresIn,
        });
      }
      if (secretoLegado !== undefined) {
        return jwt.sign(claims, secretoLegado, { ...base, algorithm: ALGORITMO_LEGADO, expiresIn });
      }
      // `loadConfig` lo impide; solo ocurre si alguien arma la configuracion a mano.
      throw new Error('No hay llave de firma configurada.');
    },

    verificarTokenAcceso: (token: string): ClaimsAcceso => {
      // El algoritmo lo decide la configuracion, no el token: la cabecera solo elige entre las
      // llaves que el servicio ya tiene. Un algoritmo distinto (incluido `none`) se rechaza.
      const cabecera = jwt.decode(token, { complete: true })?.header;
      let payload: JwtPayload;

      if (cabecera?.alg === ALGORITMO_ASIMETRICO) {
        const llave = cabecera.kid === undefined ? undefined : publicas.get(cabecera.kid);
        if (!llave) throw tokenInvalido(401);
        payload = verificarToken(
          token,
          llave.pem,
          { ...base, algorithms: [ALGORITMO_ASIMETRICO] },
          'access',
          401,
        );
      } else if (cabecera?.alg === ALGORITMO_LEGADO && secretoLegado !== undefined) {
        payload = verificarToken(
          token,
          secretoLegado,
          { ...base, algorithms: [ALGORITMO_LEGADO] },
          'access',
          401,
        );
      } else {
        throw tokenInvalido(401);
      }

      return {
        sub: exigirTexto(payload['sub']),
        email: exigirTexto(payload['email']),
        sid: exigirTexto(payload['sid']),
      };
    },

    obtenerJwks: (): Jwks => ({ keys: [...publicas.values()].map((publica) => publica.jwk) }),
  };
};
