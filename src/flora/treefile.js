// Baked trees: one file per model, every field split into byte planes and deflated. Written by tools/trees/bake.mjs, read in the tree worker. No three in here.
import { LEAF_WORDS, farCopy, quartersOf, ranksOf, tubeIndex } from './treegen.js';
const FIELDS = ( g ) => { const f = [ [ 'leaves', g.leaves, 24 ], [ 'fol', g.fol, 1 ] ]; g.bark.forEach( ( b, i ) => f.push( [ 'pos' + i, b.pos, 8 ], [ 'nor' + i, b.nor, 4 ], [ 'uv' + i, b.uv, 8 ], [ 'wind' + i, b.wind, 4 ], [ 'tubes' + i, b.tubes, 4 ], [ 'table' + i, b.table, 4 ] ) ); return f; };
const bytes = ( a ) => new Uint8Array( a.buffer, a.byteOffset, a.byteLength );
// planes, 16 bit differences for the bark: neighbours on a tube are alike
const DELTA = { pos: 1, uv: 1, nor: 1, wind: 1 };
export async function encode( g, deflate ) {
  const parts = [], head = { count: g.count, meta: g.meta, tris: g.bark.map( ( b ) => b.tris ), f: [] }; let off = 0, src = g.leaves.subarray( g.meta.far * LEAF_WORDS );
  for ( const [ name, arr, stride ] of FIELDS( { ...g, leaves: src } ) ) {
    const a = bytes( arr ), n = a.length / stride, out = new Uint8Array( a.length ), d = DELTA[ name.slice( 0, - 1 ) ];
    if ( ( name.startsWith( 'pos' ) || name.startsWith( 'uv' ) ) ) { const w = new Uint16Array( a.length / 2 ), s = new Uint16Array( arr.buffer, arr.byteOffset, a.length / 2 ), k = stride / 2; for ( let i = 0; i < s.length; i ++ ) w[ i ] = i < k ? s[ i ] : s[ i ] - s[ i - k ]; const b = bytes( w ); for ( let p = 0; p < stride; p ++ ) for ( let i = 0; i < n; i ++ ) out[ p * n + i ] = b[ i * stride + p ]; }
    else for ( let p = 0; p < stride; p ++ ) for ( let i = 0; i < n; i ++ ) out[ p * n + i ] = d && i ? a[ i * stride + p ] - a[ ( i - 1 ) * stride + p ] : a[ i * stride + p ];
    const z = await deflate( out ); head.f.push( [ name, off, z.length, a.length ] ); off += z.length; parts.push( z );
  }
  const h = new TextEncoder().encode( JSON.stringify( head ) ), out = new Uint8Array( 4 + h.length + off ); new DataView( out.buffer ).setUint32( 0, h.length, true ); out.set( h, 4 ); let o = 4 + h.length; for ( const z of parts ) { out.set( z, o ); o += z.length; } return out;
}
const TYPE = { leaves: Uint32Array, fol: Uint8Array, pos: Uint16Array, nor: Int8Array, uv: Uint16Array, wind: Uint8Array, tubes: Uint16Array, table: Float32Array }, STRIDE = { leaves: 24, fol: 1, pos: 8, nor: 4, uv: 8, wind: 4, tubes: 4, table: 4 };
export async function decode( buf, inflate ) {
  const n = new DataView( buf ).getUint32( 0, true ), head = JSON.parse( new TextDecoder().decode( new Uint8Array( buf, 4, n ) ) ), base = 4 + n, got = {}, far = head.meta.far;
  await Promise.all( head.f.map( async ( [ name, off, len, raw ] ) => {
    const z = await inflate( new Uint8Array( buf, base + off, len ) ), key = name.replace( /\d$/, '' ), st = STRIDE[ key ], c = raw / st, lead = name === 'leaves' ? far * 24 : 0, a = new Uint8Array( lead + raw ), d = DELTA[ key ];
    for ( let p = 0; p < st; p ++ ) { let q = p * c, o = lead + p; if ( d && key !== 'pos' && key !== 'uv' ) { let v = 0; for ( let i = 0; i < c; i ++, o += st ) a[ o ] = v = v + z[ q ++ ] & 255; } else for ( let i = 0; i < c; i ++, o += st ) a[ o ] = z[ q ++ ]; }
    const t = new TYPE[ key ]( a.buffer ); if ( key === 'pos' || key === 'uv' ) { const k = st / 2; for ( let i = k; i < t.length; i ++ ) t[ i ] += t[ i - k ]; } got[ name ] = t;
  } ) );
  if ( head.count ) farCopy( got.leaves, far, head.count );
  return { leaves: got.leaves, rank: ranksOf( got.leaves ), quarters: quartersOf( got.leaves, far ), count: head.count, fol: got.fol, meta: head.meta, bark: [ 0, 1 ].map( ( i ) => ( { pos: got[ 'pos' + i ], nor: got[ 'nor' + i ], uv: got[ 'uv' + i ], wind: got[ 'wind' + i ], tubes: got[ 'tubes' + i ], table: got[ 'table' + i ], tris: head.tris[ i ], index: tubeIndex( got[ 'tubes' + i ], head.tris[ i ] ) } ) ) };
}
// The library: header { gen, models: { key: { spec, trunk, radius, height, at, size } } }, then the models one after the other
export function packLibrary( gen, blobs ) {
  const models = {}; let at = 0; for ( const [ k, { z, ...m } ] of blobs ) { models[ k ] = { ...m, at, size: z.length }; at += z.length; } const h = new TextEncoder().encode( JSON.stringify( { gen, models } ) ), out = new Uint8Array( 4 + h.length + at );
  new DataView( out.buffer ).setUint32( 0, h.length, true ); out.set( h, 4 ); for ( const [ k, { z } ] of blobs ) out.set( z, 4 + h.length + models[ k ].at ); return out;
}
export function readLibrary( buf ) { const n = new DataView( buf ).getUint32( 0, true ), h = JSON.parse( new TextDecoder().decode( new Uint8Array( buf, 4, n ) ) ); return { ...h, blob: ( k ) => new Uint8Array( buf.slice( 4 + n + h.models[ k ].at, 4 + n + h.models[ k ].at + h.models[ k ].size ) ) }; }
