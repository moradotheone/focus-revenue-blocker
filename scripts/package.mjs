import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const outDir = path.join(root, 'dist');
const outFile = path.join(outDir, `focus-revenue-blocker-${manifest.version}.zip`);

fs.mkdirSync(outDir, { recursive: true });
if (fs.existsSync(outFile)) fs.unlinkSync(outFile);

execFileSync('zip', [
  '-r',
  outFile,
  'manifest.json',
  'icons',
  'src',
  '-x',
  '*.DS_Store'
], { cwd: root, stdio: 'inherit' });

const listing = execFileSync('unzip', ['-l', outFile], { encoding: 'utf8' });
if (!listing.includes('manifest.json') || !listing.includes('src/background/background.js')) {
  throw new Error('El zip no contiene la extensión.');
}
if (listing.includes('pk_live_') || listing.includes('tests/')) {
  throw new Error('El zip incluye tests o una clave.');
}
console.log(`Paquete listo: ${outFile}`);
