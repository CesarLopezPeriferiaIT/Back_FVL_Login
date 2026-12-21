/**
 * Builds the OpenAPI 3.1 document that describes the public API of the login service.
 *
 * The schemas of the request bodies are derived from the same zod validators that validate the
 * traffic at runtime, so the published documentation cannot drift from the accepted content.
 *
 * @author Andrés Mora <nelsonmora@periferia-it.com>
 * @version 1.0.0
 */
import { z } from 'zod';
import type {
  OpenAPIObject,
  RequestBodyObject,
  ResponsesObject,
  SchemaObject,
  SecurityRequirementObject,
} from 'openapi3-ts/oas31';
import type { AppConfig } from '../config/env.js';
import {
  loginSchema,
  loginCodigoSchema,
  refreshSchema,
  registroSchema,
  confirmacionSchema,
  reenvioConfirmacionSchema,
} from './validators/auth.validators.js';
import { instalacionSchema } from './validators/installation.validators.js';

/** Prefijo de las rutas de la API, igual al que usa el enrutador en tiempo de ejecucion. */
const prefijo = (config: AppConfig): string => `/backend/${config.ambiente}/v${config.apiVersion}`;

/**
 * Convierte un esquema de zod a JSON Schema de entrada. Se usa la entrada y no la salida porque
 * lo que se documenta es lo que el cliente envia, no lo que devuelve el servicio.
 */
const esquemaJson = (esquema: z.ZodType): Record<string, unknown> => {
  const generado = z.toJSONSchema(esquema, { io: 'input' }) as Record<string, unknown>;
  const copia = { ...generado };
  delete copia['$schema'];
  return copia;
};

const ESQUEMA_ERROR: SchemaObject = {
  type: 'object',
  properties: {
    codigo: { type: 'string', description: 'Identificador estable del error.' },
    detalles: {
      type: 'array',
      items: { type: 'string' },
      description: 'Detalle de cada incidencia detectada.',
    },
  },
  required: ['codigo', 'detalles'],
};

const ESQUEMA_USUARIO: SchemaObject = {
  type: 'object',
  properties: {
    uuid: { type: 'string', format: 'uuid' },
    email: { type: 'string', format: 'email' },
    estado: {
      type: 'string',
      enum: ['A', 'I', 'C', 'D'],
      description: 'A activo, I inactivo, C por confirmar, D desactivada por intentos fallidos.',
    },
    tyc: { type: 'boolean', description: 'Aceptacion de los terminos y condiciones.' },
    fecha_creacion: { type: 'string', format: 'date-time' },
    fecha_modificacion: { type: 'string', format: 'date-time' },
  },
  required: ['uuid', 'email', 'estado', 'tyc', 'fecha_creacion', 'fecha_modificacion'],
};

const ESQUEMA_TOKEN_ACCESO: SchemaObject = {
  type: 'string',
  description: 'Token de acceso firmado, con vigencia de 15 minutos.',
};

const ESQUEMA_TOKEN_REFRESH: SchemaObject = {
  type: 'string',
  description: 'Token de renovacion opaco, que se rota en cada uso.',
};

const ESQUEMA_TOKEN_TYPE: SchemaObject = { type: 'string', enum: ['Bearer'] };

const ESQUEMA_EXPIRES_IN: SchemaObject = {
  type: 'integer',
  description: 'Segundos de vigencia del token de acceso.',
};

const ESQUEMA_REFRESH_EXPIRES: SchemaObject = { type: 'string', format: 'date-time' };

const ESQUEMA_CORREO_ENVIADO: SchemaObject = {
  type: 'boolean',
  description: 'Indica si se envio el correo de confirmacion de la cuenta.',
};

const ESQUEMA_SESION: SchemaObject = {
  type: 'object',
  properties: {
    token_acceso: ESQUEMA_TOKEN_ACCESO,
    token_refresh: ESQUEMA_TOKEN_REFRESH,
    token_type: ESQUEMA_TOKEN_TYPE,
    expires_in: ESQUEMA_EXPIRES_IN,
    refresh_expires_at: ESQUEMA_REFRESH_EXPIRES,
    usuario: ESQUEMA_USUARIO,
  },
  required: [
    'token_acceso',
    'token_refresh',
    'token_type',
    'expires_in',
    'refresh_expires_at',
    'usuario',
  ],
};

/**
 * Envuelve un esquema de contenido dentro del formato estandar de respuesta de la institucion.
 */
const envolver = (data: SchemaObject): SchemaObject => ({
  type: 'object',
  properties: {
    message: { type: 'string', description: 'Texto legible del resultado.' },
    error: {
      oneOf: [{ $ref: '#/components/schemas/Error' }, { type: 'null' }],
      description: 'Detalle del error, o null cuando la operacion fue exitosa.',
    },
    code: { type: 'integer', description: 'Cero en exito, o el codigo HTTP equivalente en error.' },
    data,
  },
  required: ['message', 'error', 'code', 'data'],
});

const DATOS_LIBRES: SchemaObject = {
  type: ['object', 'null'],
  additionalProperties: true,
};

const DATOS_NULOS: SchemaObject = { type: 'null' };

/** Catalogo de errores del servicio, para documentarlos de forma homogena. */
const ERRORES = {
  validacion: {
    codigo: 'VALIDACION_FALLIDA',
    status: '400',
    descripcion: 'El cuerpo de la peticion no cumple el esquema esperado.',
  },
  apiKeyRequerida: {
    codigo: 'API_KEY_REQUERIDA',
    status: '401',
    descripcion: 'Falta la cabecera X-API-Key del cliente.',
  },
  apiKeyInvalida: {
    codigo: 'API_KEY_INVALIDA',
    status: '401',
    descripcion: 'La API Key no existe en la base de datos.',
  },
  apiKeyRevocada: {
    codigo: 'API_KEY_REVOCADA',
    status: '401',
    descripcion: 'La API Key fue revocada.',
  },
  apiKeySinPermiso: {
    codigo: 'API_KEY_SIN_PERMISO',
    status: '403',
    descripcion: 'La API Key no tiene el alcance requerido por la ruta.',
  },
  tokenRequerido: {
    codigo: 'TOKEN_REQUERIDO',
    status: '401',
    descripcion: 'Falta el token de acceso del usuario.',
  },
  codigoAccesoNoExiste: {
    codigo: 'CODIGO_ACCESO_NO_EXISTE',
    status: '401',
    descripcion: 'No hay codigo de acceso.',
  },
  codigoAccesoVencido: {
    codigo: 'CODIGO_ACCESO_VENCIDO',
    status: '401',
    descripcion: 'El codigo de acceso vencio.',
  },
  codigoAccesoInvalido: {
    codigo: 'CODIGO_ACCESO_INVALIDO',
    status: '401',
    descripcion: 'El codigo de acceso no coincide.',
  },
  codigoAccesoInvalidado: {
    codigo: 'CODIGO_ACCESO_INVALIDADO',
    status: '401',
    descripcion: 'El codigo de acceso fue invalidado.',
  },
  usuarioYaExiste: {
    codigo: 'USUARIO_YA_EXISTE',
    status: '409',
    descripcion: 'El correo ya se encuentra registrado.',
  },
  usuarioNoEncontrado: {
    codigo: 'USUARIO_NO_ENCONTRADO',
    status: '404',
    descripcion: 'La cuenta no existe.',
  },
  cuentaPorConfirmar: {
    codigo: 'CUENTA_POR_CONFIRMAR',
    status: '403',
    descripcion: 'La cuenta aun no ha sido confirmada con el correo electronico.',
  },
  cuentaInactiva: {
    codigo: 'CUENTA_INACTIVA',
    status: '403',
    descripcion: 'La cuenta se encuentra inactiva.',
  },
  cuentaDesactivada: {
    codigo: 'CUENTA_DESACTIVADA',
    status: '403',
    descripcion: 'La cuenta fue desactivada por superar el limite de intentos fallidos.',
  },
  cuentaYaConfirmada: {
    codigo: 'CUENTA_YA_CONFIRMADA',
    status: '409',
    descripcion: 'La cuenta ya fue confirmada.',
  },
  codigoNoExiste: {
    codigo: 'CODIGO_CONFIRMACION_NO_EXISTE',
    status: '404',
    descripcion: 'No hay un codigo de confirmacion vigente para esta cuenta.',
  },
  codigoVencido: {
    codigo: 'CODIGO_CONFIRMACION_VENCIDO',
    status: '400',
    descripcion: 'El codigo de confirmacion vencio. Solicite un nuevo codigo.',
  },
  codigoInvalido: {
    codigo: 'CODIGO_CONFIRMACION_INVALIDO',
    status: '400',
    descripcion: 'El codigo de confirmacion no coincide.',
  },
  codigoInvalidado: {
    codigo: 'CODIGO_CONFIRMACION_INVALIDADO',
    status: '429',
    descripcion: 'El codigo de confirmacion se invalido por demasiados intentos fallidos.',
  },
  sesionInvalida: {
    codigo: 'SESION_INVALIDA',
    status: '401',
    descripcion: 'La sesion no es valida, expiro o fue revocada.',
  },
  rateLimit: {
    codigo: 'RATE_LIMIT_EXCEDIDO',
    status: '429',
    descripcion: 'Se supero el limite de solicitudes permitidas.',
  },
} as const;

type ErrorCatalogado = (typeof ERRORES)[keyof typeof ERRORES];

/**
 * Construye el mapa de respuestas de error de una operacion a partir del catalogo.
 */
const respuestasDeError = (...errores: readonly ErrorCatalogado[]): ResponsesObject => {
  const respuestas: ResponsesObject = {};
  for (const error of errores) {
    respuestas[error.status] = {
      description: error.descripcion,
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/RespuestaError' },
        },
      },
    };
  }
  return respuestas;
};

const cuerpoDePeticion = (esquema: z.ZodType, ejemplo?: unknown): RequestBodyObject => ({
  required: true,
  content: {
    'application/json': {
      schema: esquemaJson(esquema),
      ...(ejemplo === undefined ? {} : { example: ejemplo }),
    },
  },
});

const seguridadApiKey: SecurityRequirementObject[] = [{ ApiKey: [] }];
const seguridadApiKeyYUsuario: SecurityRequirementObject[] = [{ ApiKey: [], Bearer: [] }];

/**
 * Construye el documento OpenAPI de la API para el ambiente configurado.
 */
export const documentoOpenApi = (config: AppConfig): OpenAPIObject => {
  const raiz = prefijo(config);

  return {
    openapi: '3.1.0',
    info: {
      title: 'Microservicio de login',
      version: `v${config.apiVersion}`,
      description: [
        'API de registro de cuentas, confirmacion de correo electronico e inicio de sesion de las',
        'aplicaciones de la Fundacion Valle del Lili.',
        '',
        'Todas las rutas de negocio cuelgan del prefijo versionado del ambiente en el que se',
        'publica el servicio. Las respuestas usan el formato estandar `message`, `error`, `code` y',
        '`data`, con `code` en cero cuando la operacion fue exitosa.',
        '',
        'Los clientes se identifican con la cabecera `X-API-Key`, que se obtiene una sola vez en el',
        'endpoint publico de registro de instalacion y se entrega en texto plano en esa respuesta.',
        'El inicio de sesion solicita un codigo por correo y lo verifica para obtener los tokens.',
        'Los usuarios se autentican con el token de acceso en la cabecera `Authorization`.',
      ].join('\n'),
    },
    servers: [{ url: '/', description: `Ambiente ${config.ambiente}` }],
    tags: [
      { name: 'Servicio', description: 'Informacion y estado del servicio.' },
      { name: 'Instalaciones', description: 'Registro de credenciales de cliente.' },
      { name: 'Autenticacion', description: 'Registro, confirmacion e inicio de sesion.' },
      {
        name: 'Catalogos',
        description: 'Roles del personal de salud y departamentos y municipios de Colombia (DANE).',
      },
    ],
    components: {
      securitySchemes: {
        ApiKey: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description:
            'Credencial del cliente. Se entrega una sola vez al registrar la instalacion y solo se ' +
            'almacena su hash SHA-256.',
        },
        Bearer: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Token de acceso del usuario, con vigencia de 15 minutos.',
        },
      },
      schemas: {
        Error: ESQUEMA_ERROR,
        Usuario: ESQUEMA_USUARIO,
        Sesion: ESQUEMA_SESION,
        Respuesta: envolver(DATOS_LIBRES),
        RespuestaError: envolver(DATOS_NULOS),
        Jwks: {
          type: 'object',
          required: ['keys'],
          properties: {
            keys: {
              type: 'array',
              items: {
                type: 'object',
                required: ['kty', 'use', 'alg', 'kid', 'n', 'e'],
                properties: {
                  kty: { type: 'string', enum: ['RSA'] },
                  use: { type: 'string', enum: ['sig'] },
                  alg: { type: 'string', enum: ['RS256'] },
                  kid: { type: 'string', description: 'Huella RFC 7638 de la llave publica.' },
                  n: { type: 'string', description: 'Modulo, en base64url.' },
                  e: { type: 'string', description: 'Exponente publico, en base64url.' },
                },
              },
            },
          },
        },
        RespuestaSesion: envolver({
          type: 'object',
          properties: {
            token_acceso: ESQUEMA_TOKEN_ACCESO,
            token_refresh: ESQUEMA_TOKEN_REFRESH,
            token_type: ESQUEMA_TOKEN_TYPE,
            expires_in: ESQUEMA_EXPIRES_IN,
            refresh_expires_at: ESQUEMA_REFRESH_EXPIRES,
            usuario: ESQUEMA_USUARIO,
          },
          required: [
            'token_acceso',
            'token_refresh',
            'token_type',
            'expires_in',
            'refresh_expires_at',
            'usuario',
          ],
        }),
        RespuestaUsuario: envolver({
          type: 'object',
          properties: {
            usuario: ESQUEMA_USUARIO,
            correo_confirmacion_enviado: ESQUEMA_CORREO_ENVIADO,
          },
          required: ['usuario', 'correo_confirmacion_enviado'],
        }),
      },
    },
    paths: {
      '/': {
        get: {
          tags: ['Servicio'],
          summary: 'Informacion del servicio',
          description:
            'Responde siempre con el nombre del servicio, su version y el ambiente. La raiz nunca ' +
            'devuelve 404 para que el escaner de seguridad pueda evaluarla.',
          security: [],
          responses: {
            '200': {
              description: 'Servicio disponible.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Respuesta' } },
              },
            },
          },
        },
      },
      '/health': {
        get: {
          tags: ['Servicio'],
          summary: 'Estado de salud',
          description: 'Ruta usada por el healthcheck del contenedor.',
          security: [],
          responses: {
            '200': {
              description: 'Servicio saludable.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Respuesta' } },
              },
            },
          },
        },
      },
      [`${raiz}/.well-known/jwks.json`]: {
        get: {
          tags: ['Servicio'],
          summary: 'Llaves publicas de firma (JWKS)',
          description:
            'Entrega las llaves publicas RSA con las que se verifican los tokens de acceso RS256. ' +
            'No exige API Key porque no contiene secretos. Cada llave trae su `kid`, que tambien ' +
            'viaja en la cabecera del token. Durante una rotacion incluye la llave anterior. La ' +
            'respuesta no usa el formato estandar de la API porque sigue el estandar JWKS. Esta ' +
            'ruta no es el control de acceso del servicio: HPP verifica con la llave publica ' +
            'configurada y no depende de esta ruta.',
          security: [],
          responses: {
            '200': {
              description: 'Conjunto de llaves publicas. Vacio si el servicio firma con HS256.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Jwks' } },
              },
            },
          },
        },
      },
      [`${raiz}/installations/register`]: {
        post: {
          tags: ['Instalaciones'],
          summary: 'Registra la instalacion de un cliente',
          description:
            'Es la unica ruta que no exige API Key. Entrega la credencial del cliente en texto ' +
            'plano una sola vez: despues solo queda su hash SHA-256 en la base de datos.',
          security: [],
          requestBody: cuerpoDePeticion(instalacionSchema, {
            nombre: 'Aplicacion movil',
            tipo_cliente: 'mobile',
          }),
          responses: {
            '201': {
              description: 'Instalacion registrada.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Respuesta' } },
              },
            },
            ...respuestasDeError(ERRORES.validacion),
          },
        },
      },
      [`${raiz}/auth/register`]: {
        post: {
          tags: ['Autenticacion'],
          summary: 'Registra una cuenta',
          description:
            'Crea la cuenta en estado por confirmar y envia el correo de confirmacion. Si no se ' +
            'aceptan los terminos y condiciones, la cuenta se crea igual pero no se envia el ' +
            'correo, de modo que no queda un registro a medio completar. El departamento, el ' +
            'municipio y el rol son obligatorios y deben existir en los catalogos; si no, responde ' +
            '400 con el codigo CATALOGO_INVALIDO.',
          security: seguridadApiKey,
          requestBody: cuerpoDePeticion(registroSchema, {
            email: 'usuario@ejemplo.com',
            tyc: true,
            codigo_departamento: '76',
            codigo_municipio: '76001',
            codigo_rol: 1,
          }),
          responses: {
            '201': {
              description: 'Cuenta registrada.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaUsuario' } },
              },
            },
            ...respuestasDeError(
              ERRORES.validacion,
              ERRORES.apiKeyRequerida,
              ERRORES.apiKeyInvalida,
              ERRORES.apiKeySinPermiso,
              ERRORES.usuarioYaExiste,
              ERRORES.rateLimit,
            ),
          },
        },
      },
      [`${raiz}/auth/login`]: {
        post: {
          tags: ['Autenticacion'],
          summary: 'Solicita un codigo de acceso',
          description: 'Solicita el envio de un codigo de acceso al correo de la cuenta.',
          security: seguridadApiKey,
          requestBody: cuerpoDePeticion(loginSchema, { email: 'usuario@ejemplo.com' }),
          responses: {
            '200': {
              description: 'Solicitud procesada.',
              content: {
                'application/json': {
                  schema: envolver({
                    type: 'object',
                    properties: {
                      correo_enviado: {
                        type: 'boolean',
                        description:
                          'Siempre true en una solicitud aceptada; no revela si el correo esta registrado ni si el envio fallo en el servidor.',
                      },
                    },
                    required: ['correo_enviado'],
                  }),
                },
              },
            },
            ...respuestasDeError(
              ERRORES.validacion,
              ERRORES.apiKeyRequerida,
              ERRORES.apiKeyInvalida,
            ),
            '403': {
              description:
                'API_KEY_SIN_PERMISO, CUENTA_POR_CONFIRMAR, CUENTA_INACTIVA, CUENTA_DESACTIVADA',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } },
              },
            },
            '429': {
              description: 'RATE_LIMIT_EXCEDIDO',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } },
              },
            },
          },
        },
      },
      [`${raiz}/auth/login/code`]: {
        post: {
          tags: ['Autenticacion'],
          summary: 'Inicia sesion con codigo',
          description:
            'Verifica el codigo recibido por correo y entrega los tokens de la sesion. Diez intentos fallidos consecutivos desactivan la cuenta.',
          security: seguridadApiKey,
          requestBody: cuerpoDePeticion(loginCodigoSchema, {
            email: 'usuario@ejemplo.com',
            codigo: '123456',
          }),
          responses: {
            '200': {
              description: 'Sesion iniciada.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaSesion' } },
              },
            },
            ...respuestasDeError(
              ERRORES.validacion,
              ERRORES.apiKeyRequerida,
              ERRORES.apiKeyInvalida,
              ERRORES.apiKeySinPermiso,
              ERRORES.codigoAccesoNoExiste,
              ERRORES.codigoAccesoVencido,
              ERRORES.codigoAccesoInvalido,
              ERRORES.codigoAccesoInvalidado,
              ERRORES.cuentaPorConfirmar,
              ERRORES.cuentaInactiva,
              ERRORES.cuentaDesactivada,
              ERRORES.rateLimit,
            ),
            '401': {
              description:
                'API_KEY_REQUERIDA, API_KEY_INVALIDA, CODIGO_ACCESO_NO_EXISTE, CODIGO_ACCESO_VENCIDO, CODIGO_ACCESO_INVALIDO, CODIGO_ACCESO_INVALIDADO',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } },
              },
            },
            '403': {
              description:
                'API_KEY_SIN_PERMISO, CUENTA_POR_CONFIRMAR, CUENTA_INACTIVA, CUENTA_DESACTIVADA',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } },
              },
            },
            '429': {
              description: 'RATE_LIMIT_EXCEDIDO',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } },
              },
            },
          },
        },
      },
      [`${raiz}/auth/confirm-email`]: {
        post: {
          tags: ['Autenticacion'],
          summary: 'Confirma el correo de la cuenta',
          description: 'Activa la cuenta con el codigo de seis digitos recibido por correo.',
          security: seguridadApiKey,
          requestBody: cuerpoDePeticion(confirmacionSchema, {
            email: 'usuario@ejemplo.com',
            codigo: '123456',
          }),
          responses: {
            '200': {
              description: 'Correo confirmado.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Respuesta' } },
              },
            },
            ...respuestasDeError(
              ERRORES.validacion,
              ERRORES.apiKeyRequerida,
              ERRORES.apiKeyInvalida,
              ERRORES.apiKeySinPermiso,
              ERRORES.usuarioNoEncontrado,
              ERRORES.cuentaYaConfirmada,
              ERRORES.codigoNoExiste,
              ERRORES.codigoVencido,
              ERRORES.codigoInvalido,
              ERRORES.codigoInvalidado,
            ),
            '400': {
              description:
                'VALIDACION_FALLIDA, CODIGO_CONFIRMACION_VENCIDO, CODIGO_CONFIRMACION_INVALIDO',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } },
              },
            },
            '404': {
              description: 'USUARIO_NO_ENCONTRADO, CODIGO_CONFIRMACION_NO_EXISTE',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } },
              },
            },
            '409': {
              description: 'CUENTA_YA_CONFIRMADA',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } },
              },
            },
            '429': {
              description: 'CODIGO_CONFIRMACION_INVALIDADO',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } },
              },
            },
          },
        },
      },
      [`${raiz}/auth/confirm-email/resend`]: {
        post: {
          tags: ['Autenticacion'],
          summary: 'Reenvia el codigo de confirmacion',
          description:
            'Genera y envia un codigo de confirmacion nuevo a una cuenta por confirmar; el anterior deja de servir. Responde igual para cuentas inexistentes, ya confirmadas o sin terminos aceptados, sin enviar nada, para no revelar que correos existen.',
          security: seguridadApiKey,
          requestBody: cuerpoDePeticion(reenvioConfirmacionSchema, {
            email: 'usuario@ejemplo.com',
          }),
          responses: {
            '200': {
              description: 'Solicitud procesada.',
              content: {
                'application/json': {
                  schema: envolver({
                    type: 'object',
                    properties: {
                      correo_enviado: {
                        type: 'boolean',
                        description:
                          'Siempre true en una solicitud aceptada; no revela si la cuenta existe, si esta por confirmar ni si el envio fallo en el servidor.',
                      },
                    },
                    required: ['correo_enviado'],
                  }),
                },
              },
            },
            ...respuestasDeError(
              ERRORES.validacion,
              ERRORES.apiKeyRequerida,
              ERRORES.apiKeyInvalida,
            ),
            '403': {
              description: 'API_KEY_SIN_PERMISO',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } },
              },
            },
            '429': {
              description: 'RATE_LIMIT_EXCEDIDO',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaError' } },
              },
            },
          },
        },
      },
      [`${raiz}/auth/refresh`]: {
        post: {
          tags: ['Autenticacion'],
          summary: 'Renueva la sesion',
          description:
            'Entrega un token de acceso nuevo y rota el token de renovacion. El token anterior ' +
            'queda invalidado de inmediato.',
          security: seguridadApiKey,
          requestBody: cuerpoDePeticion(refreshSchema, {
            refresh_token: '9f4c1a7d2b8e60f35c4a19d7e2f60b83',
          }),
          responses: {
            '200': {
              description: 'Sesion renovada.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/RespuestaSesion' } },
              },
            },
            ...respuestasDeError(
              ERRORES.validacion,
              ERRORES.apiKeyRequerida,
              ERRORES.apiKeyInvalida,
              ERRORES.apiKeySinPermiso,
              ERRORES.sesionInvalida,
              ERRORES.usuarioNoEncontrado,
            ),
          },
        },
      },
      [`${raiz}/auth/logout`]: {
        post: {
          tags: ['Autenticacion'],
          summary: 'Cierra la sesion',
          description:
            'Revoca la sesion del usuario. Es la unica respuesta que incluye la cabecera ' +
            'Clear-Site-Data.',
          security: seguridadApiKeyYUsuario,
          responses: {
            '200': {
              description: 'Sesion cerrada.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Respuesta' } },
              },
            },
            ...respuestasDeError(
              ERRORES.apiKeyRequerida,
              ERRORES.apiKeyInvalida,
              ERRORES.apiKeySinPermiso,
              ERRORES.tokenRequerido,
            ),
          },
        },
      },
      [`${raiz}/catalog/get-roles`]: {
        get: {
          tags: ['Catalogos'],
          summary: 'Lista los roles',
          description:
            'Devuelve los roles del personal de salud con su area de servicio, ordenados por ' +
            'codigo numerico. No requiere token de usuario.',
          security: seguridadApiKey,
          responses: {
            '200': {
              description: 'Roles consultados.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Respuesta' } },
              },
            },
            ...respuestasDeError(
              ERRORES.apiKeyRequerida,
              ERRORES.apiKeyInvalida,
              ERRORES.apiKeySinPermiso,
            ),
          },
        },
      },
      [`${raiz}/catalog/get-departments`]: {
        get: {
          tags: ['Catalogos'],
          summary: 'Lista los departamentos',
          description:
            'Devuelve los departamentos ordenados por codigo DANE de 2 digitos. No requiere token ' +
            'de usuario, para poder usarse durante el registro.',
          security: seguridadApiKey,
          responses: {
            '200': {
              description: 'Departamentos consultados.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Respuesta' } },
              },
            },
            ...respuestasDeError(
              ERRORES.apiKeyRequerida,
              ERRORES.apiKeyInvalida,
              ERRORES.apiKeySinPermiso,
            ),
          },
        },
      },
      [`${raiz}/catalog/get-municipalities`]: {
        get: {
          tags: ['Catalogos'],
          summary: 'Lista los municipios',
          description:
            'Devuelve los municipios ordenados por codigo DANE de 5 digitos, de todo el pais o ' +
            'solo del departamento indicado. No requiere token de usuario.',
          security: seguridadApiKey,
          parameters: [
            {
              name: 'department',
              in: 'query',
              required: false,
              description: 'Codigo DANE del departamento (2 digitos), por ejemplo 76.',
              schema: { type: 'string', pattern: '^\\d{2}$' },
            },
          ],
          responses: {
            '200': {
              description: 'Municipios consultados.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Respuesta' } },
              },
            },
            ...respuestasDeError(
              ERRORES.validacion,
              ERRORES.apiKeyRequerida,
              ERRORES.apiKeyInvalida,
              ERRORES.apiKeySinPermiso,
            ),
          },
        },
      },
      [`${raiz}/auth/me`]: {
        get: {
          tags: ['Autenticacion'],
          summary: 'Consulta los datos de la cuenta',
          description: 'Devuelve la informacion publica del usuario autenticado.',
          security: seguridadApiKeyYUsuario,
          responses: {
            '200': {
              description: 'Perfil consultado.',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Respuesta' } },
              },
            },
            ...respuestasDeError(
              ERRORES.apiKeyRequerida,
              ERRORES.apiKeyInvalida,
              ERRORES.apiKeySinPermiso,
              ERRORES.tokenRequerido,
              ERRORES.usuarioNoEncontrado,
            ),
          },
        },
      },
    },
  };
};
