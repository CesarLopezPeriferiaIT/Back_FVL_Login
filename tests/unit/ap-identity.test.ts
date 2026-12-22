import type { IncomingMessage, OutgoingHttpHeaders, RequestListener } from 'node:http';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { createTokenService } from '../../src/domain/token-service.js';
import { createApIdentityServer } from '../../src/infrastructure/ap-identity.js';
import type { Database } from '../../src/infrastructure/database/pool.js';
import { sha256 } from '../../src/shared/crypto.js';
import { configDePrueba } from '../helpers/config.js';

const { createServer } = vi.hoisted(() => ({ createServer: vi.fn() }));
vi.mock('node:https', () => ({ createServer }));
vi.mock('node:fs', () => ({ readFileSync: vi.fn(() => Buffer.from('material de prueba')) }));

const subject = '11a11111-1111-4111-8111-111111111111';
const sid = '22a22222-2222-4222-8222-222222222222';
const installationId = '33a33333-3333-4333-8333-333333333333';
const installationKey = 'installation-key-de-prueba';
const endpoint = '/internal/v1/authorization/session-context';
const tokens = createTokenService(configDePrueba());
const tokenFor = (uuidUsuario = subject, sessionId = sid): string =>
  tokens.crearTokenAcceso({ uuidUsuario, sessionId, email: 'profesional@example.com' });

interface FacadeDatabase {
  pool: Database;
  input: Mock;
  query: Mock;
}

interface FacadeResponse {
  status: number | undefined;
  headers: OutgoingHttpHeaders | undefined;
  data: unknown;
}

type FacadeHandler = (...args: Parameters<RequestListener>) => Promise<void>;

function mockDatabase(): FacadeDatabase {
  const query = vi.fn().mockResolvedValue({ recordset: [] });
  const input = vi.fn().mockReturnThis();
  const pool = { request: () => ({ input, query }) } as unknown as Database;
  return { pool, input, query };
}

async function startFacade(database = mockDatabase()): Promise<
  FacadeDatabase & {
    tls: object;
    call(overrides?: Partial<IncomingMessage>): Promise<FacadeResponse>;
  }
> {
  await createApIdentityServer(database.pool, tokens);
  const [[tls, handler]] = createServer.mock.calls as [[object, FacadeHandler]];
  return {
    ...database,
    tls,
    async call(overrides: Partial<IncomingMessage> = {}) {
      const request = {
        method: 'POST',
        url: endpoint,
        headers: { authorization: `Bearer ${tokenFor()}`, 'x-api-key': installationKey },
        ...overrides,
      } as IncomingMessage;
      const writeHead = vi.fn<(status: number, headers: OutgoingHttpHeaders) => void>();
      const end = vi.fn<(body: string) => void>();
      await handler(request, { writeHead, end } as unknown as Parameters<RequestListener>[1]);
      return {
        status: writeHead.mock.calls[0]?.[0],
        headers: writeHead.mock.calls[0]?.[1],
        data: JSON.parse(String(end.mock.calls[0]?.[0])) as unknown,
      };
    },
  };
}

beforeEach(() => {
  vi.stubEnv('AP_IDENTITY_PORT', '4443');
  vi.stubEnv('AP_IDENTITY_CONTEXT', '  ap-e2e  ');
  vi.stubEnv('AP_IDENTITY_SERVER_CERT_PATH', 'cert-de-prueba');
  vi.stubEnv('AP_IDENTITY_SERVER_KEY_PATH', 'key-de-prueba');
  vi.stubEnv('AP_IDENTITY_CLIENT_CA_PATH', 'ca-de-prueba');
  createServer.mockReset().mockImplementation(() =>
    Object.assign(new EventEmitter(), {
      listen: (_port: number, _host: string, onListening: () => void) => onListening(),
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('fachada de identidad de Atención al Parto', () => {
  it.each([
    ['AP_IDENTITY_PORT', 'incorrecto'],
    ['AP_IDENTITY_PORT', '0'],
    ['AP_IDENTITY_PORT', '65536'],
    ['AP_IDENTITY_CONTEXT', '  '],
    ['AP_IDENTITY_CONTEXT', 'a'.repeat(65)],
    ['AP_IDENTITY_SERVER_CERT_PATH', ''],
    ['AP_IDENTITY_SERVER_KEY_PATH', ''],
    ['AP_IDENTITY_CLIENT_CA_PATH', ''],
  ])('rechaza una configuración inválida en %s', async (name, value) => {
    vi.stubEnv(name, value);
    const { pool } = mockDatabase();
    await expect(createApIdentityServer(pool, tokens)).rejects.toThrow('Configuración incompleta');
    expect(createServer).not.toHaveBeenCalled();
  });

  it('acepta el certificado, la llave y la CA como PEM en base64 en lugar de rutas', async () => {
    const pem = (label: string): string =>
      `-----BEGIN ${label}-----\nZmFrZQ==\n-----END ${label}-----\n`;
    for (const [name, label] of [
      ['AP_IDENTITY_SERVER_CERT', 'CERTIFICATE'],
      ['AP_IDENTITY_SERVER_KEY', 'PRIVATE KEY'],
      ['AP_IDENTITY_CLIENT_CA', 'CERTIFICATE'],
    ] as const) {
      vi.stubEnv(`${name}_PATH`, '');
      vi.stubEnv(`${name}_PEM_BASE64`, Buffer.from(pem(label)).toString('base64'));
    }
    const facade = await startFacade();
    const tls = facade.tls as { cert: Buffer; key: Buffer; ca: Buffer };
    expect(tls.cert.toString()).toBe(pem('CERTIFICATE'));
    expect(tls.key.toString()).toBe(pem('PRIVATE KEY'));
    expect(tls.ca.toString()).toBe(pem('CERTIFICATE'));
    expect(facade.tls).toMatchObject({ requestCert: true, rejectUnauthorized: true });
  });

  it.each([
    [
      'ruta y PEM a la vez',
      Buffer.from('-----BEGIN CERTIFICATE-----\n').toString('base64'),
      'no ambos',
    ],
    [
      'un valor que no es PEM',
      Buffer.from('no es un certificado').toString('base64'),
      'no contiene un PEM',
    ],
  ])('rechaza %s en el material TLS', async (_label, value, message) => {
    if (message === 'no contiene un PEM') vi.stubEnv('AP_IDENTITY_SERVER_CERT_PATH', '');
    vi.stubEnv('AP_IDENTITY_SERVER_CERT_PEM_BASE64', value);
    const { pool } = mockDatabase();
    await expect(createApIdentityServer(pool, tokens)).rejects.toThrow(message);
    expect(createServer).not.toHaveBeenCalled();
  });

  it('devuelve el contexto de una sesión activa vinculada a la instalación', async () => {
    const facade = await startFacade();
    facade.query.mockResolvedValueOnce({
      recordset: [{ estado: 'A', installationId, revocado: false }],
    });
    expect(facade.tls).toMatchObject({ requestCert: true, rejectUnauthorized: true });
    await expect(facade.call()).resolves.toEqual({
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      data: { subject, installationId, activeSiteId: 'ap-e2e' },
    });
    expect(facade.input).toHaveBeenCalledWith('sid', expect.anything(), sid);
    expect(facade.input).toHaveBeenCalledWith('subject', expect.anything(), subject);
    expect(facade.input).toHaveBeenCalledWith(
      'apiHash',
      expect.anything(),
      sha256(installationKey),
    );
  });

  it.each([
    ['método incorrecto', { method: 'GET' }, 404, 'NOT_FOUND'],
    ['ruta desconocida', { url: '/health' }, 404, 'NOT_FOUND'],
    ['sin token', { headers: {} }, 401, 'AUTH_REQUIRED'],
    [
      'sin clave de instalación',
      { headers: { authorization: `Bearer ${tokenFor()}` } },
      403,
      'FORBIDDEN',
    ],
    [
      'clave de instalación ambigua',
      { headers: { authorization: `Bearer ${tokenFor()}`, 'x-api-key': 'dos, claves' } },
      403,
      'FORBIDDEN',
    ],
    [
      'token inválido',
      { headers: { authorization: 'Bearer token-invalido', 'x-api-key': installationKey } },
      401,
      'AUTH_REQUIRED',
    ],
    [
      'identificador de sesión inválido',
      {
        headers: {
          authorization: `Bearer ${tokenFor(subject, 'sin-sesion-valida')}`,
          'x-api-key': installationKey,
        },
      },
      401,
      'AUTH_REQUIRED',
    ],
    [
      'identificador de usuario inválido',
      {
        headers: {
          authorization: `Bearer ${tokenFor('sin-usuario-valido')}`,
          'x-api-key': installationKey,
        },
      },
      401,
      'AUTH_REQUIRED',
    ],
  ] as const)(
    'rechaza el caso «%s» antes de consultar la sesión',
    async (_label, request, status, code) => {
      const facade = await startFacade();
      await expect(facade.call(request)).resolves.toMatchObject({ status, data: { code } });
      expect(facade.query).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    [[], 401, 'AUTH_REQUIRED'],
    [[{ estado: 'A', installationId, revocado: true }], 403, 'INSTALLATION_KEY_REVOKED'],
    [[{ estado: 'I', installationId, revocado: false }], 403, 'FORBIDDEN'],
    [[{ estado: 'A', installationId: null, revocado: false }], 403, 'FORBIDDEN'],
  ] as const)('aplica el estado de sesión e instalación %j', async (recordset, status, code) => {
    const facade = await startFacade();
    facade.query.mockResolvedValueOnce({ recordset });
    await expect(facade.call()).resolves.toMatchObject({ status, data: { code } });
  });

  it('responde indisponibilidad si no puede leer la sesión', async () => {
    const facade = await startFacade();
    facade.query.mockRejectedValueOnce(new Error('SQL de prueba no disponible'));
    await expect(facade.call()).resolves.toMatchObject({
      status: 503,
      data: { code: 'SERVICE_UNAVAILABLE' },
    });
  });
});
