/**
 * Genera un par de llaves RSA para firmar los tokens de acceso (RS256) en desarrollo local.
 *
 * Uso: `npm run llaves:generar -- [--salida <carpeta>] [--bits 3072]`.
 *
 * Escribe `private.pem` (permisos 600) y `public.pem` en una carpeta nueva con permisos 700, y
 * nunca sobrescribe lo que ya existe. Imprime solo rutas y el `kid`: la llave privada no se
 * muestra jamas. La carpeta por omision `.keys/` esta en el `.gitignore`.
 *
 * Es una herramienta de desarrollo: en dev (AWS), qas y prd la llave privada vive en el gestor de
 * secretos y no se genera ni se copia en un portatil (ver
 * `aidlc-docs/construction/gestion-de-llaves/gestion-de-llaves-y-secretos.md`).
 *
 * @author Jorge Vidal Orozco
 * @version 1.0.0
 */
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BITS_MINIMOS, cargarPublica } from '../src/domain/jwt-keys.js';

const leerOpcion = (nombre: string): string | undefined => {
  const indice = process.argv.indexOf(`--${nombre}`);
  return indice === -1 ? undefined : process.argv[indice + 1];
};

const bits = Number(leerOpcion('bits') ?? '3072');
if (!Number.isInteger(bits) || bits < BITS_MINIMOS) {
  console.error(`--bits debe ser un entero de al menos ${String(BITS_MINIMOS)}.`);
  process.exit(1);
}

const carpeta = path.resolve(process.cwd(), leerOpcion('salida') ?? '.keys');
const rutaPrivada = path.join(carpeta, 'private.pem');
const rutaPublica = path.join(carpeta, 'public.pem');

if (existsSync(rutaPrivada) || existsSync(rutaPublica)) {
  console.error(`Ya hay llaves en ${carpeta}. No se sobrescriben: elija otra carpeta o borrelas.`);
  process.exit(1);
}

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: bits });
const publicaPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();

mkdirSync(carpeta, { recursive: true, mode: 0o700 });
writeFileSync(rutaPrivada, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
writeFileSync(rutaPublica, publicaPem, { mode: 0o644 });

console.log(`Llaves RSA de ${String(bits)} bits creadas en ${carpeta}`);
console.log(`kid (huella RFC 7638): ${cargarPublica(publicaPem).kid}`);
console.log('');
console.log('En el .env de Back_FVL_Login:');
console.log(`  JWT_PRIVATE_KEY_FILE=${rutaPrivada}`);
console.log('En el .env de Back_FVL_HPP:');
console.log(`  JWT_PUBLIC_KEY_FILE=${rutaPublica}`);
