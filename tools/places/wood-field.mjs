// The baked world for the modelling tools (same numbers as the game). Heights are relative to a base point with at( x, z ).
import { readFileSync } from 'node:fs'; import { createField } from '../../src/world/field.js';
const P = new URL('../../public', import.meta.url).pathname.replace(/%20/g, ' ');
export const field = await createField({ json: async (u) => JSON.parse(readFileSync(P + u, 'utf8')), bin: async (u) => { const b = readFileSync(P + u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
export const H = field.height; export const at = (X, Z, y0 = H(X, Z)) => ({ y0, y: (x, z) => H(X + x, Z + z) - y0 });
