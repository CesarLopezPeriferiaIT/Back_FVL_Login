/**
 * Load and validate service configuration from environment variables.
 *
 * Validation fails explicitly when a required value is missing or a secret does not meet
 * the minimum length, because the guidelines prohibit default configuration values
 * in deployment environments.
 *
 * @author Andrés Mora <nelsonmora@periferia-it.com>
 * @version 1.0.0
 */
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { cargarLlaveDeFirma, cargarPublica, separarPublicas } from '../domain/jwt-keys.js';

/** Ambientes en los que puede ejecutarse el servicio. */
export type Ambiente = 'dev' | 'qas' | 'prd';

/** Niveles de detalle disponibles para los logs estructurados. */
export type NivelLog = 'debug' | 'info' | 'warn' | 'error';

/** Transportes disponibles para el envio de correo. */
export type TransporteCorreo = 'smtp' | 'console';

const ambienteSchema = z.enum(['dev', 'qas', 'prd']);
const nivelLogSchema = z.enum(['debug', 'info', 'warn', 'error']);
const transporteCorreoSchema = z.enum(['smtp', 'console']);
const booleanoSchema = z.enum(['true', 'false']).transform((valor) => valor === 'true');
const listaSeparadaSchema = z
  .string()
  .default('')
  .transform((valor) =>
    valor
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  );

/** Una variable vacia (por ejemplo `VAR=` en un compose) cuenta como no definida. */
const vacioComoNoDefinido = (valor: unknown): unknown => (valor === '' ? undefined : valor);
const textoOpcional = z.preprocess(vacioComoNoDefinido, z.string().optional());

const envSchema = z.object({
  APP_ENV: ambienteSchema.default('dev'),
  API_VERSION: z.coerce.number().int().positive().default(1),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  TYC_VERSION: z.string().min(1).default('1.0.0'),

  // Llave privada RSA (PEM) con la que se firman los tokens de acceso (RS256). Se entrega por
  // JWT_PRIVATE_KEY o por JWT_PRIVATE_KEY_FILE (ruta de un archivo, p. ej. un secreto montado).
  JWT_PRIVATE_KEY: textoOpcional,
  JWT_PRIVATE_KEY_FILE: textoOpcional,
  // Llaves publicas anteriores (PEM, una o varias) que se siguen publicando y aceptando mientras
  // vencen los tokens firmados con ellas. Solo se usa durante una rotacion.
  JWT_PREVIOUS_PUBLIC_KEYS: textoOpcional,
  JWT_PREVIOUS_PUBLIC_KEYS_FILE: textoOpcional,
  // OBSOLETO: firma HS256 con un secreto compartido. Solo se admite como transicion y no en prd.
  JWT_ACCESS_SECRET: z.preprocess(vacioComoNoDefinido, z.string().min(32).optional()),
  JWT_ACCESS_TTL: z.string().min(1).default('15m'),
  JWT_ISSUER: z.string().min(1).default('fvl-login'),
  JWT_AUDIENCE: z.string().min(1).default('fvl-clients'),

  CONFIRM_CODE_TTL_HOURS: z.coerce.number().int().positive().default(24),
  CONFIRM_CODE_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  LOGIN_CODE_TTL_MINUTES: z.coerce.number().int().positive().default(10),
  LOGIN_CODE_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),

  DB_SERVER: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(1433),
  DB_DATABASE: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_ENCRYPT: booleanoSchema.default(false),
  DB_TRUST_SERVER_CERTIFICATE: booleanoSchema.default(false),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  DB_POOL_CONNECT_TIMEOUT: z.coerce.number().int().positive().default(15000),
  DB_POOL_ACQUIRE_TIMEOUT: z.coerce.number().int().positive().default(60000),

  CORS_ALLOWED_ORIGINS: listaSeparadaSchema,
  TRUSTED_PROXY_CIDRS: listaSeparadaSchema,

  RATE_LIMIT_LOGIN_PER_IDENTIFIER: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_LOGIN_PER_IP: z.coerce.number().int().positive().default(50),
  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().positive().default(15),
  RATE_LIMIT_REGISTER_PER_IP: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_CONFIRM_PER_IDENTIFIER: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_CONFIRM_PER_IP: z.coerce.number().int().positive().default(30),

  RATE_LIMIT_LOGIN_CODE_PER_IDENTIFIER: z.coerce.number().int().positive().default(5),
  RATE_LIMIT_LOGIN_CODE_PER_IP: z.coerce.number().int().positive().default(20),

  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: booleanoSchema.default(false),
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  MAIL_FROM: z.string().min(1).default('no-reply@fvl.org.co'),
  MAIL_TRANSPORT: transporteCorreoSchema.default('smtp'),

  LOG_LEVEL: nivelLogSchema.default('info'),
});

/** Configuracion efectiva del servicio, ya validada y normalizada. */
export interface AppConfig {
  ambiente: Ambiente;
  apiVersion: number;
  port: number;
  tycVersion: string;
  jwt: {
    /** Llave privada RSA en PEM para firmar en RS256. Sin ella, se firma en HS256 (obsoleto). */
    privateKey?: string | undefined;
    /** Llaves publicas anteriores en PEM, durante una rotacion. */
    previousPublicKeys: string[];
    /** @deprecated Secreto HS256 compartido; solo como transicion y nunca en prd. */
    accessSecret?: string | undefined;
    accessTtl: string;
    issuer: string;
    audience: string;
  };
  db: {
    server: string;
    port: number;
    database: string;
    user: string;
    password: string;
    encrypt: boolean;
    trustServerCertificate: boolean;
    poolMax: number;
    connectTimeoutMs: number;
    poolAcquireTimeoutMs: number;
  };
  confirmacion: { ttlHours: number; maxIntentos: number };
  loginCode: { ttlMinutes: number; maxAttempts: number };
  refresh: { ttlDays: number };
  cors: { allowedOrigins: string[] };
  trustedProxyCidrs: string[];
  rateLimit: {
    loginPerIdentifier: number;
    loginPerIp: number;
    windowMinutes: number;
    registerPerIp: number;
    confirmPerIdentifier: number;
    confirmPerIp: number;
    loginCodePerIdentifier: number;
    loginCodePerIp: number;
  };
  mail: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    password: string;
    from: string;
    transport: TransporteCorreo;
  };
  logLevel: NivelLog;
}

/**
 * Transforma el resultado validado del esquema de variables de entorno en la configuracion
 * tipada que consume el resto de la aplicacion.
 */
const toAppConfig = (
  valores: z.infer<typeof envSchema>,
  jwt: Pick<AppConfig['jwt'], 'privateKey' | 'previousPublicKeys'>,
): AppConfig => ({
  ambiente: valores.APP_ENV,
  apiVersion: valores.API_VERSION,
  port: valores.PORT,
  tycVersion: valores.TYC_VERSION,
  jwt: {
    privateKey: jwt.privateKey,
    previousPublicKeys: jwt.previousPublicKeys,
    accessSecret: valores.JWT_ACCESS_SECRET,
    accessTtl: valores.JWT_ACCESS_TTL,
    issuer: valores.JWT_ISSUER,
    audience: valores.JWT_AUDIENCE,
  },
  db: {
    server: valores.DB_SERVER,
    port: valores.DB_PORT,
    database: valores.DB_DATABASE,
    user: valores.DB_USER,
    password: valores.DB_PASSWORD,
    encrypt: valores.DB_ENCRYPT,
    trustServerCertificate: valores.DB_TRUST_SERVER_CERTIFICATE,
    poolMax: valores.DB_POOL_MAX,
    connectTimeoutMs: valores.DB_POOL_CONNECT_TIMEOUT,
    poolAcquireTimeoutMs: valores.DB_POOL_ACQUIRE_TIMEOUT,
  },
  confirmacion: {
    ttlHours: valores.CONFIRM_CODE_TTL_HOURS,
    maxIntentos: valores.CONFIRM_CODE_MAX_ATTEMPTS,
  },
  loginCode: {
    ttlMinutes: valores.LOGIN_CODE_TTL_MINUTES,
    maxAttempts: valores.LOGIN_CODE_MAX_ATTEMPTS,
  },
  refresh: { ttlDays: valores.REFRESH_TOKEN_TTL_DAYS },
  cors: { allowedOrigins: valores.CORS_ALLOWED_ORIGINS },
  trustedProxyCidrs: valores.TRUSTED_PROXY_CIDRS,
  rateLimit: {
    loginPerIdentifier: valores.RATE_LIMIT_LOGIN_PER_IDENTIFIER,
    loginPerIp: valores.RATE_LIMIT_LOGIN_PER_IP,
    windowMinutes: valores.RATE_LIMIT_WINDOW_MINUTES,
    registerPerIp: valores.RATE_LIMIT_REGISTER_PER_IP,
    confirmPerIdentifier: valores.RATE_LIMIT_CONFIRM_PER_IDENTIFIER,
    confirmPerIp: valores.RATE_LIMIT_CONFIRM_PER_IP,
    loginCodePerIdentifier: valores.RATE_LIMIT_LOGIN_CODE_PER_IDENTIFIER,
    loginCodePerIp: valores.RATE_LIMIT_LOGIN_CODE_PER_IP,
  },
  mail: {
    host: valores.SMTP_HOST,
    port: valores.SMTP_PORT,
    secure: valores.SMTP_SECURE,
    user: valores.SMTP_USER,
    password: valores.SMTP_PASSWORD,
    from: valores.MAIL_FROM,
    transport: valores.MAIL_TRANSPORT,
  },
  logLevel: valores.LOG_LEVEL,
});

const errorDeConfiguracion = (detalle: string): Error =>
  new Error(`Configuracion de entorno invalida: ${detalle}`);

/** Entrega el valor de una variable o el contenido del archivo que indica su variable `_FILE`. */
const textoOArchivo = (
  nombre: string,
  directo: string | undefined,
  archivo: string | undefined,
): string | undefined => {
  if (directo !== undefined && archivo !== undefined) {
    throw errorDeConfiguracion(`defina ${nombre} o ${nombre}_FILE, no las dos`);
  }
  if (archivo === undefined) return directo;
  try {
    return readFileSync(archivo, 'utf8');
  } catch {
    throw errorDeConfiguracion(`no se pudo leer el archivo de ${nombre}_FILE`);
  }
};

const mensajeDe = (error: unknown): string => (error instanceof Error ? error.message : 'error');

/**
 * Resuelve y valida las llaves de firma: la privada (o el secreto obsoleto) y las publicas
 * anteriores. En prd la firma RS256 es obligatoria y el secreto HS256 no se admite.
 */
const resolverLlavesJwt = (
  valores: z.infer<typeof envSchema>,
): Pick<AppConfig['jwt'], 'privateKey' | 'previousPublicKeys'> => {
  const privateKey = textoOArchivo(
    'JWT_PRIVATE_KEY',
    valores.JWT_PRIVATE_KEY,
    valores.JWT_PRIVATE_KEY_FILE,
  );
  const anteriores = textoOArchivo(
    'JWT_PREVIOUS_PUBLIC_KEYS',
    valores.JWT_PREVIOUS_PUBLIC_KEYS,
    valores.JWT_PREVIOUS_PUBLIC_KEYS_FILE,
  );
  const secreto = valores.JWT_ACCESS_SECRET;

  if (privateKey === undefined && secreto === undefined) {
    throw errorDeConfiguracion(
      'defina JWT_PRIVATE_KEY (o JWT_PRIVATE_KEY_FILE) para firmar los tokens',
    );
  }
  if (valores.APP_ENV === 'prd' && (privateKey === undefined || secreto !== undefined)) {
    throw errorDeConfiguracion(
      'en prd los tokens se firman con JWT_PRIVATE_KEY (RS256) y JWT_ACCESS_SECRET no se admite',
    );
  }

  if (privateKey !== undefined) {
    try {
      cargarLlaveDeFirma(privateKey, 'JWT_PRIVATE_KEY');
    } catch (error) {
      throw errorDeConfiguracion(mensajeDe(error));
    }
  }

  const previousPublicKeys = anteriores === undefined ? [] : separarPublicas(anteriores);
  if (anteriores !== undefined && previousPublicKeys.length === 0) {
    throw errorDeConfiguracion('JWT_PREVIOUS_PUBLIC_KEYS no trae ninguna llave publica en PEM');
  }
  for (const pem of previousPublicKeys) {
    try {
      cargarPublica(pem, 'JWT_PREVIOUS_PUBLIC_KEYS');
    } catch (error) {
      throw errorDeConfiguracion(mensajeDe(error));
    }
  }

  return { privateKey, previousPublicKeys };
};

/**
 * Lee y valida la configuracion desde el entorno del proceso.
 *
 * @throws Error cuando alguna variable obligatoria falta o es invalida.
 */
export const loadConfig = (source: NodeJS.ProcessEnv = process.env): AppConfig => {
  const resultado = envSchema.safeParse(source);

  if (!resultado.success) {
    const detalle = resultado.error.issues
      .map((issue) => `${issue.path.join('.') || '(raiz)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Configuracion de entorno invalida: ${detalle}`);
  }

  const config = toAppConfig(resultado.data, resolverLlavesJwt(resultado.data));

  // El transporte de consola imprime el cuerpo del correo, que incluye el token de un solo uso.
  // Por eso solo se admite en desarrollo y no en los ambientes de calidad o produccion.
  if (
    config.ambiente !== 'dev' &&
    (config.mail.transport === 'console' || config.mail.host === '')
  ) {
    throw new Error(
      'Configuracion de entorno invalida: SMTP_HOST y MAIL_TRANSPORT=smtp son obligatorios fuera del ambiente dev',
    );
  }

  return config;
};
