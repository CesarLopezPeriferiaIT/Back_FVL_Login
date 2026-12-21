/**
 * Verify the public key endpoint (JWKS) and that tokens issued over HTTP are RS256.
 *
 * @author Jorge Vidal Orozco
 * @version 1.0.0
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createApiKeyService } from '../../src/domain/api-key-service.js';
import { createAuthService } from '../../src/domain/auth-service.js';
import { createCodigoConfirmacionService } from '../../src/domain/codigo-confirmacion-service.js';
import { createMailService } from '../../src/domain/mail-service.js';
import { createPasswordHasher } from '../../src/domain/password-hasher.js';
import { createTokenService } from '../../src/domain/token-service.js';
import { createLogger } from '../../src/shared/logger.js';
import { configDePrueba } from '../helpers/config.js';
import { crearBancoEnMemoria, crearServicioCodigoAccesoDePrueba } from '../helpers/in-memory.js';

const construirApp = (): ReturnType<typeof createApp> => {
  const banco = crearBancoEnMemoria();
  const config = configDePrueba();
  const logger = createLogger('error');
  const tokens = createTokenService(config);
  const hasher = createPasswordHasher();
  return createApp({
    config,
    logger,
    tokenService: tokens,
    catalogoRepository: banco.catalogos,
    apiKeyService: createApiKeyService(banco.apiKeys),
    authService: createAuthService({
      usuarios: banco.usuarios,
      sesiones: banco.sesiones,
      codigosAcceso: crearServicioCodigoAccesoDePrueba({ banco, hasher, config, logger }),
      codigos: createCodigoConfirmacionService({
        codigos: banco.codigos,
        usuarios: banco.usuarios,
        hasher,
        config,
        logger,
      }),
      tokens,
      correo: createMailService(banco.correo),
      config,
      logger,
    }),
  });
};

describe('GET /.well-known/jwks.json', () => {
  it('responde sin API Key con las llaves publicas y cache', async () => {
    const respuesta = await request(construirApp())
      .get('/backend/dev/v1/.well-known/jwks.json')
      .expect(200);
    const cuerpo = respuesta.body as { keys: Record<string, string>[] };

    expect(respuesta.headers['cache-control']).toBe('public, max-age=300');
    expect(respuesta.headers['content-type']).toContain('application/json');
    expect(cuerpo.keys).toHaveLength(1);
    expect(cuerpo.keys[0]).toMatchObject({ kty: 'RSA', use: 'sig', alg: 'RS256' });
    expect(JSON.stringify(cuerpo)).not.toMatch(/PRIVATE|"d"|"p"|"q"/);
  });

  it('esta documentada en OpenAPI sin exigir API Key', async () => {
    const respuesta = await request(construirApp()).get('/api-docs.json').expect(200);
    const paths = (
      respuesta.body as { paths: Record<string, Record<string, { security: unknown[] }>> }
    ).paths;

    expect(paths['/backend/dev/v1/.well-known/jwks.json']?.['get']?.security).toEqual([]);
  });
});
