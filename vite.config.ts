import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const hashLength = 12;

// One real note per timbre can play immediately, even when the remaining
// recordings are unreachable. Keep the pitch and encoding of each original MP3.
function instrumentPack(): Plugin {
  const directory = resolve('public/recordings');
  const index: { samples: { file: string; voice: string; root: number }[] } = JSON.parse(
    readFileSync(resolve(directory, 'index.json'), 'utf8'),
  );
  const first = new Set([
    'bass-36.mp3',
    'bells-79.mp3',
    'cello-53.mp3',
    'drums-36.mp3',
    'harp-65.mp3',
    'piano-60.mp3',
    'short-47.mp3',
    'strings-62.mp3',
    'wood-72.mp3',
  ]);
  type Pitch = { voice: string; root: number };
  const starter: (Pitch & { data: string })[] = [];
  const rest: (Pitch & { offset: number; size: number })[] = [];
  const chunks: Buffer[] = [];
  let offset = 0;
  for (const { file, voice, root } of index.samples) {
    const bytes = readFileSync(resolve(directory, file));
    if (first.has(file)) {
      starter.push({ voice, root, data: bytes.toString('base64') });
    } else {
      rest.push({ voice, root, offset, size: bytes.length });
      chunks.push(bytes);
      offset += bytes.length;
    }
  }
  if (starter.length !== first.size || new Set(starter.map((s) => s.voice)).size !== first.size) {
    throw Error('Missing starter instrument');
  }
  const data = Buffer.concat(chunks);
  const hash = createHash('sha256').update(data).digest('hex').slice(0, hashLength);
  const fileName = 'recordings/extra-' + hash + '.bin';
  return {
    name: 'tides-instruments',
    config() {
      return { define: { __TIDES_PACK__: JSON.stringify({ starter, rest, fileName }) } };
    },
    configureServer(server) {
      server.middlewares.use('/' + fileName, (_req, res) => {
        res.setHeader('Content-Type', 'application/octet-stream');
        res.end(data);
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName, source: data });
    },
  };
}

export default defineConfig({
  plugins: [instrumentPack()],
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      input: { player: resolve('index.html'), island: resolve('island.html') },
    },
  },
});
