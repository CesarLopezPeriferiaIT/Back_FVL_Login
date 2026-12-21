/**
 * Tests for issuing and verifying signed tokens (RS256, with the HS256 transition path).
 *
 * @author Andrés Mora <nelsonmora@periferia-it.com>
 * @version 2.0.0
 */
import { createHash, createHmac } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../../src/config/env.js';
import { cargarPublica } from '../../src/domain/jwt-keys.js';
import { createTokenService } from '../../src/domain/token-service.js';
import { configDePrueba } from '../helpers/config.js';
import { parDePrueba } from '../helpers/llaves.js';

const SECRETO_LEGADO = 'secreto-de-prueba-con-al-menos-32-caracteres';
const sesion = {
  uuidUsuario: 'uuid-usuario',
  email: 'usuario@ejemplo.co',
  sessionId: 'uuid-sesion',
};
const claimsEsperados = { sub: 'uuid-usuario', email: 'usuario@ejemplo.co', sid: 'uuid-sesion' };

const conJwt = (jwtConfig: Partial<AppConfig['jwt']>): AppConfig => {
  const base = configDePrueba();
  return { ...base, jwt: { ...base.jwt, ...jwtConfig } };
};

const base64url = (valor: unknown): string =>
  Buffer.from(JSON.stringify(valor)).toString('base64url');

const claimsDeToken = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  sub: 'uuid-usuario',
  email: 'usuario@ejemplo.co',
  sid: 'uuid-sesion',
  purpose: 'access',
  iss: 'fvl-login',
  aud: 'fvl-clients',
  exp: Math.floor(Date.now() / 1000) + 600,
  ...extra,
});

const kidDe = (token: string): string | undefined =>
  jwt.decode(token, { complete: true })?.header.kid;

describe('servicio de tokens RS256', () => {
  const config = configDePrueba();
  const tokens = createTokenService(config);

  it('emite un token RS256 con kid y lo verifica', () => {
    const token = tokens.crearTokenAcceso(sesion);
    const cabecera = jwt.decode(token, { complete: true })?.header;

    expect(cabecera?.alg).toBe('RS256');
    expect(cabecera?.kid).toBe(tokens.obtenerJwks().keys[0]?.kid);
    expect(tokens.verificarTokenAcceso(token)).toEqual(claimsEsperados);
  });

  it('rechaza un token firmado con otra llave privada aunque copie el kid', () => {
    const intruso = jwt.sign(claimsDeToken(), parDePrueba(1).privadaPem, {
      algorithm: 'RS256',
      keyid: tokens.obtenerJwks().keys[0]?.kid ?? '',
    });

    expect(() => tokens.verificarTokenAcceso(intruso)).toThrow();
  });

  it('rechaza un token RS256 con un kid desconocido o sin kid', () => {
    const ajeno = jwt.sign(claimsDeToken(), parDePrueba(1).privadaPem, {
      algorithm: 'RS256',
      keyid: 'kid-desconocido',
    });
    const sinKid = jwt.sign(claimsDeToken(), parDePrueba(0).privadaPem, { algorithm: 'RS256' });

    expect(() => tokens.verificarTokenAcceso(ajeno)).toThrow();
    expect(() => tokens.verificarTokenAcceso(sinKid)).toThrow();
  });

  it('rechaza la confusion de algoritmo: HS256 firmado con la llave publica como secreto', () => {
    const publicaPem = parDePrueba(0).publicaPem;
    const cabecera = base64url({
      alg: 'HS256',
      typ: 'JWT',
      kid: kidDe(tokens.crearTokenAcceso(sesion)),
    });
    const cuerpo = base64url(claimsDeToken());
    const firma = createHmac('sha256', publicaPem)
      .update(`${cabecera}.${cuerpo}`)
      .digest('base64url');

    expect(() => tokens.verificarTokenAcceso(`${cabecera}.${cuerpo}.${firma}`)).toThrow();
  });

  it('rechaza un token con alg none', () => {
    const cabecera = base64url({
      alg: 'none',
      typ: 'JWT',
      kid: kidDe(tokens.crearTokenAcceso(sesion)),
    });
    const sinFirma = `${cabecera}.${base64url(claimsDeToken())}.`;

    expect(() => tokens.verificarTokenAcceso(sinFirma)).toThrow();
  });

  it('rechaza un HS256 firmado con un secreto cuando el servicio no tiene secreto', () => {
    const legado = jwt.sign(claimsDeToken(), SECRETO_LEGADO, { algorithm: 'HS256' });

    expect(() => tokens.verificarTokenAcceso(legado)).toThrow();
  });

  it.each([
    ['vencido', claimsDeToken({ exp: Math.floor(Date.now() / 1000) - 60 })],
    ['con otro emisor', claimsDeToken({ iss: 'otro-emisor' })],
    ['con otra audiencia', claimsDeToken({ aud: 'otra-audiencia' })],
    ['con otro proposito', claimsDeToken({ purpose: 'refresh' })],
    ['sin correo', claimsDeToken({ email: undefined })],
  ])('rechaza un token firmado con la llave correcta pero %s', (_motivo, claims) => {
    const token = jwt.sign(claims, parDePrueba(0).privadaPem, {
      algorithm: 'RS256',
      keyid: tokens.obtenerJwks().keys[0]?.kid ?? '',
    });

    expect(() => tokens.verificarTokenAcceso(token)).toThrow();
  });

  it.each(['', 'no-es-un-token', 'a.b.c', 'a.b'])('rechaza el texto %j', (texto) => {
    expect(() => tokens.verificarTokenAcceso(texto)).toThrow();
  });
});

describe('JWKS', () => {
  it('publica solo parametros publicos y un kid igual a la huella RFC 7638', () => {
    const { keys } = createTokenService(configDePrueba()).obtenerJwks();
    const jwk = keys[0];

    expect(keys).toHaveLength(1);
    expect(Object.keys(jwk ?? {}).sort()).toEqual(['alg', 'e', 'kid', 'kty', 'n', 'use']);
    expect(jwk).toMatchObject({ kty: 'RSA', use: 'sig', alg: 'RS256' });
    const huella = createHash('sha256')
      .update(JSON.stringify({ e: jwk?.e, kty: 'RSA', n: jwk?.n }))
      .digest('base64url');
    expect(jwk?.kid).toBe(huella);
    expect(JSON.stringify(keys)).not.toMatch(/PRIVATE|"d"|"p"|"q"/);
  });

  it('el kid del JWKS coincide con el de cargar la llave publica', () => {
    const publica = cargarPublica(parDePrueba(0).publicaPem);

    expect(createTokenService(configDePrueba()).obtenerJwks().keys[0]?.kid).toBe(publica.kid);
  });
});

describe('rotacion de llaves', () => {
  it('acepta tokens de la llave anterior y publica las dos llaves', () => {
    const viejo = createTokenService(conJwt({ privateKey: parDePrueba(0).privadaPem }));
    const nuevo = createTokenService(
      conJwt({
        privateKey: parDePrueba(1).privadaPem,
        previousPublicKeys: [parDePrueba(0).publicaPem],
      }),
    );
    const tokenViejo = viejo.crearTokenAcceso(sesion);
    const tokenNuevo = nuevo.crearTokenAcceso(sesion);

    expect(nuevo.verificarTokenAcceso(tokenViejo)).toEqual(claimsEsperados);
    expect(nuevo.verificarTokenAcceso(tokenNuevo)).toEqual(claimsEsperados);
    expect(nuevo.obtenerJwks().keys).toHaveLength(2);
    expect(kidDe(tokenNuevo)).not.toBe(kidDe(tokenViejo));
  });

  it('rechaza los tokens de la llave anterior cuando ya no se lista', () => {
    const viejo = createTokenService(conJwt({ privateKey: parDePrueba(0).privadaPem }));
    const nuevo = createTokenService(conJwt({ privateKey: parDePrueba(1).privadaPem }));

    expect(() => nuevo.verificarTokenAcceso(viejo.crearTokenAcceso(sesion))).toThrow();
  });
});

describe('transicion desde HS256 (obsoleto)', () => {
  const soloSecreto = (): AppConfig =>
    conJwt({ privateKey: undefined, accessSecret: SECRETO_LEGADO });

  it('con solo el secreto firma en HS256 y no publica llaves', () => {
    const tokens = createTokenService(soloSecreto());
    const token = tokens.crearTokenAcceso(sesion);

    expect(jwt.decode(token, { complete: true })?.header.alg).toBe('HS256');
    expect(tokens.verificarTokenAcceso(token)).toEqual(claimsEsperados);
    expect(tokens.obtenerJwks().keys).toEqual([]);
  });

  it('con llave y secreto firma en RS256 pero sigue aceptando los HS256 vigentes', () => {
    const legado = createTokenService(soloSecreto()).crearTokenAcceso(sesion);
    const ambos = createTokenService(
      conJwt({ privateKey: parDePrueba(0).privadaPem, accessSecret: SECRETO_LEGADO }),
    );

    expect(jwt.decode(ambos.crearTokenAcceso(sesion), { complete: true })?.header.alg).toBe(
      'RS256',
    );
    expect(ambos.verificarTokenAcceso(legado)).toEqual(claimsEsperados);
  });

  it('con solo el secreto rechaza un token RS256', () => {
    const rs256 = createTokenService(configDePrueba()).crearTokenAcceso(sesion);

    expect(() => createTokenService(soloSecreto()).verificarTokenAcceso(rs256)).toThrow();
  });

  it('no puede emitir sin llave ni secreto', () => {
    const sinLlaves = createTokenService(
      conJwt({ privateKey: undefined, accessSecret: undefined }),
    );

    expect(() => sinLlaves.crearTokenAcceso(sesion)).toThrow('No hay llave de firma');
  });
});

describe('llaves invalidas', () => {
  it('rechaza una llave privada que no es PEM', () => {
    expect(() => createTokenService(conJwt({ privateKey: 'no-es-un-pem' }))).toThrow(
      'JWT_PRIVATE_KEY',
    );
  });

  it('rechaza una llave RSA de menos de 2048 bits sin imprimir la llave', () => {
    const corta = parDePrueba(7, 1024);
    let mensaje = '';
    try {
      createTokenService(conJwt({ privateKey: corta.privadaPem }));
    } catch (error) {
      mensaje = error instanceof Error ? error.message : '';
    }

    expect(mensaje).toContain('2048');
    expect(mensaje).not.toContain('-----');
    expect(mensaje).not.toContain(corta.privadaPem.split('\n')[1] ?? 'x');
  });
});
