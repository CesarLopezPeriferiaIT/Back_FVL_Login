/**
 * Verify how the signing keys are read and validated from the environment.
 *
 * @author Jorge Vidal Orozco
 * @version 1.0.0
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/env.js';
import { parDePrueba } from '../helpers/llaves.js';

const carpeta = mkdtempSync(join(tmpdir(), 'llaves-jwt-'));
afterAll(() => {
  rmSync(carpeta, { recursive: true, force: true });
});

const entornoBase = (): NodeJS.ProcessEnv => ({
  APP_ENV: 'dev',
  DB_SERVER: 'localhost',
  DB_DATABASE: 'prueba',
  DB_USER: 'usuario',
  DB_PASSWORD: 'prueba',
  MAIL_TRANSPORT: 'console',
});

const privada = (): string => parDePrueba(0).privadaPem;
const archivo = (nombre: string, contenido: string): string => {
  const ruta = join(carpeta, nombre);
  writeFileSync(ruta, contenido, { mode: 0o600 });
  return ruta;
};

describe('llaves de firma en la configuracion', () => {
  it('acepta la llave privada en la variable, con saltos de linea literales', () => {
    const enUnaLinea = privada().trim().replace(/\n/g, '\\n');
    const config = loadConfig({ ...entornoBase(), JWT_PRIVATE_KEY: enUnaLinea });

    expect(config.jwt.privateKey).toBe(enUnaLinea);
    expect(config.jwt.accessSecret).toBeUndefined();
    expect(config.jwt.previousPublicKeys).toEqual([]);
  });

  it('acepta la llave privada desde un archivo', () => {
    const ruta = archivo('privada.pem', privada());
    const config = loadConfig({ ...entornoBase(), JWT_PRIVATE_KEY_FILE: ruta });

    expect(config.jwt.privateKey).toBe(privada());
  });

  it('rechaza definir la variable y el archivo a la vez', () => {
    const ruta = archivo('privada-doble.pem', privada());

    expect(() =>
      loadConfig({ ...entornoBase(), JWT_PRIVATE_KEY: privada(), JWT_PRIVATE_KEY_FILE: ruta }),
    ).toThrow('no las dos');
  });

  it('informa el archivo ilegible sin revelar contenido', () => {
    expect(() =>
      loadConfig({ ...entornoBase(), JWT_PRIVATE_KEY_FILE: join(carpeta, 'no-existe.pem') }),
    ).toThrow('JWT_PRIVATE_KEY_FILE');
  });

  it('exige una llave de firma o el secreto obsoleto', () => {
    expect(() => loadConfig(entornoBase())).toThrow('JWT_PRIVATE_KEY');
  });

  it('trata una variable vacia como no definida', () => {
    expect(() =>
      loadConfig({ ...entornoBase(), JWT_PRIVATE_KEY: '', JWT_ACCESS_SECRET: '' }),
    ).toThrow('JWT_PRIVATE_KEY');
  });

  it('rechaza una llave privada invalida sin imprimirla', () => {
    let mensaje = '';
    try {
      loadConfig({ ...entornoBase(), JWT_PRIVATE_KEY: 'basura-que-no-es-pem' });
    } catch (error) {
      mensaje = error instanceof Error ? error.message : '';
    }

    expect(mensaje).toContain('JWT_PRIVATE_KEY');
    expect(mensaje).not.toContain('basura-que-no-es-pem');
  });

  it('rechaza un secreto obsoleto corto', () => {
    expect(() => loadConfig({ ...entornoBase(), JWT_ACCESS_SECRET: 'corto' })).toThrow(
      'JWT_ACCESS_SECRET',
    );
  });

  it('admite el secreto obsoleto como transicion fuera de prd', () => {
    const config = loadConfig({ ...entornoBase(), JWT_ACCESS_SECRET: 'a'.repeat(32) });

    expect(config.jwt.privateKey).toBeUndefined();
    expect(config.jwt.accessSecret).toBe('a'.repeat(32));
  });

  it('en prd exige la llave privada y no admite el secreto obsoleto', () => {
    const prd = { ...entornoBase(), APP_ENV: 'prd', MAIL_TRANSPORT: 'smtp', SMTP_HOST: 'smtp.x' };

    expect(() => loadConfig({ ...prd, JWT_ACCESS_SECRET: 'a'.repeat(32) })).toThrow('prd');
    expect(() =>
      loadConfig({ ...prd, JWT_PRIVATE_KEY: privada(), JWT_ACCESS_SECRET: 'a'.repeat(32) }),
    ).toThrow('prd');
    expect(loadConfig({ ...prd, JWT_PRIVATE_KEY: privada() }).ambiente).toBe('prd');
  });

  it('lee las llaves publicas anteriores, varias a la vez', () => {
    const dos = `${parDePrueba(1).publicaPem}\n${parDePrueba(2).publicaPem}`;
    const config = loadConfig({
      ...entornoBase(),
      JWT_PRIVATE_KEY: privada(),
      JWT_PREVIOUS_PUBLIC_KEYS: dos,
    });

    expect(config.jwt.previousPublicKeys).toHaveLength(2);
  });

  it('lee las llaves publicas anteriores desde un archivo', () => {
    const ruta = archivo('anteriores.pem', parDePrueba(1).publicaPem);
    const config = loadConfig({
      ...entornoBase(),
      JWT_PRIVATE_KEY: privada(),
      JWT_PREVIOUS_PUBLIC_KEYS_FILE: ruta,
    });

    expect(config.jwt.previousPublicKeys).toHaveLength(1);
  });

  it('rechaza llaves publicas anteriores sin ningun bloque PEM', () => {
    expect(() =>
      loadConfig({
        ...entornoBase(),
        JWT_PRIVATE_KEY: privada(),
        JWT_PREVIOUS_PUBLIC_KEYS: 'texto-sin-pem',
      }),
    ).toThrow('JWT_PREVIOUS_PUBLIC_KEYS');
  });

  it('rechaza una llave publica anterior que no es una llave valida', () => {
    const falsa = '-----BEGIN PUBLIC KEY-----\nAAAA\n-----END PUBLIC KEY-----';

    expect(() =>
      loadConfig({
        ...entornoBase(),
        JWT_PRIVATE_KEY: privada(),
        JWT_PREVIOUS_PUBLIC_KEYS: falsa,
      }),
    ).toThrow('JWT_PREVIOUS_PUBLIC_KEYS');
  });
});
