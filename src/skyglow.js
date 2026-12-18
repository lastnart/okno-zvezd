const atlasRoot = new URL('../data/skyglow/', import.meta.url);

const bands = ['0,01', '0,02', '0,04', '0,08', '0,16', '0,32', '0,64',
  '1,28', '2,56', '5,12', '10,2', '20,5', '41'];
const levels = [
  { title: 'Низкая засветка', tone: 'low' },
  { title: 'Умеренная засветка', tone: 'moderate' },
  { title: 'Высокая засветка', tone: 'high' },
  { title: 'Очень высокая засветка', tone: 'very-high' }
];

export function describeBand(band) {
  if (!Number.isInteger(band) || band < 0 || band > bands.length) return null;
  // The app groups atlas bands at 0.32×, 5.12× and 20.5× natural brightness.
  const level = band < 6 ? 0 : band < 10 ? 1 : band < 12 ? 2 : 3;
  const range = band === 0 ? `менее ${bands[0]}×`
    : band === bands.length ? `${bands.at(-1)}× и выше`
    : `${bands[band - 1]}–${bands[band]}×`;
  return { ...levels[level], range };
}

export function atlasCell(atlas, { latitude, longitude }) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const { north, west, cellSize, width, height, blockSize } = atlas;
  const row = Math.floor((north - latitude) / cellSize);
  const col = Math.floor(((longitude === 180 ? -180 : longitude) - west) / cellSize);
  if (row < 0 || row >= height || col < 0 || col >= width) return null;

  const startX = Math.floor(col / blockSize) * blockSize;
  const startY = Math.floor(row / blockSize) * blockSize;
  const tileWidth = Math.min(blockSize, width - startX);
  return {
    key: `${startX}-${startY}`,
    offset: (row - startY) * tileWidth + col - startX,
    length: tileWidth * Math.min(blockSize, height - startY)
  };
}

async function fetchAtlas(path) {
  const response = await fetch(new URL(path, atlasRoot), { signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error(`Atlas HTTP ${response.status}`);
  return response;
}

export function createSkyglowLoader() {
  let manifest;
  const tiles = new Map();

  return async coordinates => {
    manifest ??= fetchAtlas('index.json').then(response => response.json()).catch(error => {
      manifest = undefined;
      throw error;
    });
    const atlas = await manifest;
    const cell = atlasCell(atlas, coordinates);
    if (!cell) return null;
    const kind = atlas.blocks[cell.key];
    if (typeof kind === 'number') return describeBand(kind);
    if (kind !== 'tile') return null;

    let tile = tiles.get(cell.key);
    if (!tile) {
      tile = fetchAtlas(`${cell.key}.bin`).then(async response => {
        const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
        const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
        if (bytes.length !== cell.length) throw new Error('Invalid atlas block');
        return bytes;
      }).catch(error => {
        if (tiles.get(cell.key) === tile) tiles.delete(cell.key);
        throw error;
      });
      if (tiles.size >= 8) tiles.delete(tiles.keys().next().value);
      tiles.set(cell.key, tile);
    }
    return describeBand((await tile)[cell.offset]);
  };
}
