/**
 * Configuracion de prueba con valores validos y deterministas.
 *
 * @author Andrés Mora <nelsonmora@periferia-it.com>
 * @version 1.0.0
 */
import type { AppConfig } from '../../src/config/env.js';
import { parDePrueba } from './llaves.js';

/**
 * Construye una configuracion valida para las pruebas automatizadas.
 */
export const configDePrueba = (): AppConfig => ({
  ambiente: 'dev',
  apiVersion: 1,
  port: 3000,
  tycVersion: '1.0.0',
  jwt: {
    privateKey: parDePrueba(0).privadaPem,
    previousPublicKeys: [],
    accessTtl: '15m',
    issuer: 'fvl-login',
    audience: 'fvl-clients',
  },
  db: {
    server: 'localhost',
    port: 1433,
    database: 'BD_CONTROL_PRENATAL',
    user: 'fvl_login_app',
    password: 'contrasena-de-prueba',
    encrypt: true,
    trustServerCertificate: true,
    poolMax: 5,
    connectTimeoutMs: 5000,
    poolAcquireTimeoutMs: 60000,
  },
  confirmacion: { ttlHours: 24, maxIntentos: 5 },
  loginCode: { ttlMinutes: 10, maxAttempts: 5 },
  refresh: { ttlDays: 30 },
  cors: { allowedOrigins: ['https://app.pruebas.fvl.org.co'] },
  trustedProxyCidrs: ['127.0.0.1/32'],
  rateLimit: {
    loginPerIdentifier: 10,
    loginPerIp: 50,
    windowMinutes: 15,
    registerPerIp: 20,
    confirmPerIdentifier: 10,
    confirmPerIp: 30,
    loginCodePerIdentifier: 5,
    loginCodePerIp: 20,
  },
  mail: {
    host: '',
    port: 587,
    secure: false,
    user: '',
    password: '',
    from: 'no-reply@fvl.org.co',
    transport: 'console',
  },
  logLevel: 'error',
});
