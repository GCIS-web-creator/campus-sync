import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const archivePath = join(root, 'assets', 'imperial-battleship-assets.zip');
const archive = readFileSync(archivePath);
const outputPaths = new Map([
  ['ImperialBattleshipGLB.tsx', 'components/planet-world/ImperialBattleshipGLB.tsx'],
  ['imperial-battleship.glb', 'public/models/imperial-battleship.glb'],
]);
const written = new Set();
let offset = 0;

while (offset + 30 <= archive.length && archive.readUInt32LE(offset) === 0x04034b50) {
  const flags = archive.readUInt16LE(offset + 6);
  const method = archive.readUInt16LE(offset + 8);
  const compressedSize = archive.readUInt32LE(offset + 18);
  const uncompressedSize = archive.readUInt32LE(offset + 22);
  const nameLength = archive.readUInt16LE(offset + 26);
  const extraLength = archive.readUInt16LE(offset + 28);
  if (flags & 0x08) throw new Error('Unexpected ZIP data-descriptor entry in Imperial Battleship asset pack.');

  const nameStart = offset + 30;
  const dataStart = nameStart + nameLength + extraLength;
  const name = archive.toString('utf8', nameStart, nameStart + nameLength);
  const compressed = archive.subarray(dataStart, dataStart + compressedSize);
  const data = method === 8 ? inflateRawSync(compressed) : method === 0 ? Buffer.from(compressed) : null;
  if (!data) throw new Error('Unsupported compression method for ' + name);
  if (data.length !== uncompressedSize) throw new Error('Size check failed for ' + name);

  const relativePath = outputPaths.get(name);
  if (relativePath) {
    const destination = join(root, relativePath);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, data);
    written.add(name);
  }
  offset = dataStart + compressedSize;
}

for (const required of outputPaths.keys()) {
  if (!written.has(required)) throw new Error('Imperial Battleship asset pack is missing ' + required);
}

const glb = readFileSync(join(root, 'public/models/imperial-battleship.glb'));
if (glb.toString('ascii', 0, 4) !== 'glTF' || glb.readUInt32LE(4) !== 2 || glb.readUInt32LE(8) !== glb.length) {
  throw new Error('Imperial Battleship GLB header/version/length validation failed.');
}

console.log('Prepared Imperial Battleship GLB and Three.js builder.');
