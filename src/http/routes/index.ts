/**
 * Mount service information and versioned API routes.
 *
 * @author Andrés Mora <nelsonmora@periferia-it.com>
 * @version 1.0.0
 */
import { Router } from 'express';
import type { AppDeps } from '../../app.js';
import { responderOk } from '../http-response.js';
import { authRoutes } from './auth.routes.js';
import { catalogoRoutes } from './catalogo.routes.js';
import { installationRoutes } from './installation.routes.js';

export const createRoutes = (deps: AppDeps): Router => {
  const router = Router();
  const { ambiente, apiVersion } = deps.config;
  router.get('/', (_req, res) =>
    responderOk(res, 'Servicio disponible.', { servicio: 'login', version: apiVersion, ambiente }),
  );
  router.get('/health', (_req, res) =>
    responderOk(res, 'Servicio saludable.', { estado: 'ok', ambiente, version: apiVersion }),
  );
  // Llaves publicas para verificar los tokens (RFC 7517). Sin API Key: no son un secreto.
  router.get('/.well-known/jwks.json', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(deps.tokenService.obtenerJwks());
  });
  router.use('/installations', installationRoutes(deps.apiKeyService));
  router.use('/auth', authRoutes(deps));
  router.use('/catalog', catalogoRoutes(deps));
  return router;
};
