import { writeFileSync } from 'fs';
import { deflateSync } from 'zlib';

function createChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crcData = Buffer.concat([typeBuffer, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcData), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let j = 0; j < 8; j++) {
      c = (c & 1) ? ((c >>> 1) ^ 0xEDB88320) : (c >>> 1);
    }
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const stateColors = {
  idle: [55, 65, 81],
  detected: [5, 150, 105],
  downloading: [8, 145, 178],
  error: [225, 29, 72],
};

const sizes = [16, 32, 48, 128];

for (const [state, [r, g, b]] of Object.entries(stateColors)) {
  for (const size of sizes) {
    const rawData = [];
    for (let y = 0; y < size; y++) {
      rawData.push(0);
      for (let x = 0; x < size; x++) {
        rawData.push(r, g, b);
      }
    }

    const compressed = deflateSync(Buffer.from(rawData));
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

    const ihdrData = Buffer.alloc(13);
    ihdrData.writeUInt32BE(size, 0);
    ihdrData.writeUInt32BE(size, 4);
    ihdrData[8] = 8;
    ihdrData[9] = 2;

    const png = Buffer.concat([
      signature,
      createChunk('IHDR', ihdrData),
      createChunk('IDAT', compressed),
      createChunk('IEND', Buffer.alloc(0)),
    ]);

    writeFileSync(`public/icons/icon-${size}-${state}.png`, png);
    console.log(`icon-${size}-${state}.png (${png.length} bytes)`);
  }
}
console.log('Done!');
