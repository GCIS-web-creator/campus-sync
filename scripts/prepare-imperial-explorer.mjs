import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = join(root, 'assets', 'imperial-explorer-source');
const modelDir = join(root, 'assets', 'imperial-explorer-glb');
const componentParts = ['part-00.txt', 'part-01.txt', 'part-02.txt', 'part-03.txt'];
const component = [
  readFileSync(join(sourceDir, componentParts[0]), 'utf8'),
  '\n',
  readFileSync(join(sourceDir, componentParts[1]), 'utf8'),
  readFileSync(join(sourceDir, componentParts[2]), 'utf8'),
  readFileSync(join(sourceDir, componentParts[3]), 'utf8'),
].join('');
const componentHash = createHash('sha256').update(component, 'utf8').digest('hex');
if (component.length !== 28008 || componentHash !== '2ae904490ea5045a10556b19b5282a777a62e85c889cc4b8da2f0fc956a07573') {
  throw new Error('Imperial exploration vessel source pack failed its length/SHA-256 integrity check.');
}
if (/missile|rocket|cannon|projectile|warhead|launch cell|中性子砲|ミサイル|ロケット|砲塔/i.test(component)) {
  throw new Error('The non-armed Imperial exploration vessel source contains a disallowed weapon-system marker.');
}

const encodedParts = Array.from({ length: 12 }, (_, index) => {
  const name = 'part-' + String(index).padStart(2, '0') + '.b64';
  return readFileSync(join(modelDir, name), 'utf8').trim();
});
const encoded = encodedParts.join('');
if (encoded.length !== 43392) throw new Error('Imperial exploration vessel GLB base64 pack has an unexpected length.');
const glb = Buffer.from(encoded, 'base64');
const modelHash = createHash('sha256').update(glb).digest('hex');
if (glb.length !== 32544 || modelHash !== 'd652b48119b6706b02b9aece0637bd5a1f807fd2f34d1bd6f564471bdaf0e698') {
  throw new Error('Imperial exploration vessel GLB failed its length/SHA-256 integrity check.');
}
if (glb.toString('ascii', 0, 4) !== 'glTF' || glb.readUInt32LE(4) !== 2 || glb.readUInt32LE(8) !== glb.length) {
  throw new Error('Imperial exploration vessel GLB header/version/declared-length validation failed.');
}

const componentPath = join(root, 'components', 'planet-world', 'ImperialExplorationVessel.tsx');
const modelPath = join(root, 'public', 'models', 'imperial-explorer.glb');
mkdirSync(dirname(componentPath), { recursive: true });
mkdirSync(dirname(modelPath), { recursive: true });
writeFileSync(componentPath, component, 'utf8');
writeFileSync(modelPath, glb);
console.log('Prepared non-armed Imperial exploration vessel source and verified glTF 2.0 model.');
