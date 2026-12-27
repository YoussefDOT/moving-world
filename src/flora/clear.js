// Keeps leaves out of faces and trees out of rooms. Pure numbers, no three: runs in the game, in the tools and in the tests.
// Ways: every footpath, bench and lookout is stamped as a strip of open air, LOW metres high, into tiles of half a metre. A model brings the outline of its low leaves ( meta.low, treegen.js ), so whether a tree at a place would hang into a way is a look-up.
import { DROWNED_ROAD } from '../world/data.js';
import { L, HALF, wrapD } from '../world/wrap.js';
export const LOW = 2.6, WAY = 1.4, SPARE = .4;                                   // height and half width kept free of leaves, and what wind and leaf length may add
const CELL = .5, TILE = 32, TN = TILE / CELL, NT = L / TILE;
export const LOW_N = 32, LOW_TOP = 7.5;
// the flat stones over Orchard Island ( places/parts/stone-lake.js )
export const ISLAND = [ [ 102.4, 957 ], [ 101, 966 ], [ 98.6, 976 ], [ 97.3, 984 ], [ 92, 991 ], [ 87.6, 1001 ], [ 88.6, 1011 ], [ 91.4, 1019 ] ];

export class Ways {
  constructor( field ) { this.field = field; this.tiles = new Map(); }
  stamp( x, z, r, y ) { for ( let j = Math.floor( ( z - r ) / CELL ); j <= Math.ceil( ( z + r ) / CELL ); j ++ ) for ( let i = Math.floor( ( x - r ) / CELL ); i <= Math.ceil( ( x + r ) / CELL ); i ++ ) {
    if ( Math.hypot( i * CELL - x, j * CELL - z ) > r ) continue; const I = ( ( i + HALF / CELL ) % ( L / CELL ) + L / CELL ) % ( L / CELL ), J = ( ( j + HALF / CELL ) % ( L / CELL ) + L / CELL ) % ( L / CELL ), k = Math.floor( J / TN ) * NT + Math.floor( I / TN );
    let t = this.tiles.get( k ); if ( ! t ) this.tiles.set( k, t = new Float32Array( TN * TN ).fill( NaN ) ); const q = ( J % TN ) * TN + I % TN; if ( ! ( t[ q ] >= y ) ) t[ q ] = y; } }
  // height of the way at x, z, or NaN
  at( x, z ) { const I = ( Math.round( ( x + HALF ) / CELL ) % ( L / CELL ) + L / CELL ) % ( L / CELL ), J = ( Math.round( ( z + HALF ) / CELL ) % ( L / CELL ) + L / CELL ) % ( L / CELL ), t = this.tiles.get( Math.floor( J / TN ) * NT + Math.floor( I / TN ) ); return t ? t[ ( J % TN ) * TN + I % TN ] : NaN; }
  line( pts, r, y ) { for ( let i = 1; i < pts.length; i ++ ) { const [ x0, z0 ] = pts[ i - 1 ], dx = wrapD( pts[ i ][ 0 ] - x0 ), dz = wrapD( pts[ i ][ 1 ] - z0 ), n = Math.max( 1, Math.ceil( Math.hypot( dx, dz ) / .4 ) ); for ( let k = 0; k <= n; k ++ ) { const x = x0 + dx * k / n, z = z0 + dz * k / n; this.stamp( x, z, r, y ?? this.field.height( x, z ) ); } } }
  // a seat or a lookout: room to stand up in, and an open window of ahead metres in front of it ( heading in degrees )
  seat( x, z, heading, ahead = 9, r = 2.7 ) { const y = this.field.height( x, z ), a = heading * Math.PI / 180, dx = Math.sin( a ), dz = - Math.cos( a ); this.stamp( x, z, r, y ); for ( let t = .5; t < ahead; t += .5 ) { const X = x + dx * t, Z = z + dz * t; this.stamp( X, Z, 1.5 + t * .34, this.field.height( X, Z ) ); } }
  near( x, z, r ) { for ( let j = Math.floor( ( z - r + HALF ) / TILE ); j <= Math.floor( ( z + r + HALF ) / TILE ); j ++ ) for ( let i = Math.floor( ( x - r + HALF ) / TILE ); i <= Math.floor( ( x + r + HALF ) / TILE ); i ++ ) if ( this.tiles.has( ( ( j % NT ) + NT ) % NT * NT + ( ( i % NT ) + NT ) % NT ) ) return true; return false; }
  // would model v, standing at x, y, z with this turn and size, hang into a way?
  hit( v, x, y, z, yaw, s ) {
    const c = lowCells( v ), n = c.length, cs = Math.cos( yaw ) * s, sn = Math.sin( yaw ) * s;
    for ( let k = 0; k < n; k += 4 ) { const g = this.at( x + c[ k ] * cs + c[ k + 1 ] * sn, z + c[ k + 1 ] * cs - c[ k ] * sn ); if ( g === g && y + c[ k + 2 ] * s < g + LOW + .1 && y + c[ k + 3 ] * s > g - 1.2 ) return true; } return false; }
}
// [ x, z, lowest, highest ] of every column of the model that has leaves or twigs under LOW_TOP
export function lowCells( v ) {
  if ( v.lowCells ) return v.lowCells; const q = v.meta.low, o = []; if ( q ) { const w = v.meta.radius * 2 / LOW_N; for ( let i = 0; i < LOW_N * LOW_N; i ++ ) { const a = q.charCodeAt( i * 2 ) - 35; if ( a >= 90 ) continue; o.push( ( i % LOW_N + .5 ) * w - v.meta.radius, ( ( i / LOW_N | 0 ) + .5 ) * w - v.meta.radius, a / 10 - 1, ( q.charCodeAt( i * 2 + 1 ) - 34 ) / 10 - 1 ); } }
  return v.lowCells = Float32Array.from( o ); }
export function waysOf( field, seats = [] ) {
  const W = new Ways( field ), w = field.world, r = WAY + SPARE; for ( const p of w.paths ) W.line( p.pts, Math.max( r, p.w + .45 ) );
  for ( const l of DROWNED_ROAD.lines ) W.line( l, DROWNED_ROAD.halfWidth + .6, w.bodies?.[ 0 ]?.y ?? 14 ); W.line( ISLAND, r );
  for ( const b of w.benches ) if ( ! b[ 3 ] ) W.seat( b[ 0 ], b[ 1 ], b[ 2 ] ); for ( const s of seats ) if ( Math.abs( s.y - field.height( s.x, s.z ) ) < 1.6 ) W.seat( s.x, s.z, - s.yaw * 180 / Math.PI, 7, 2.2 );
  if ( w.spawn ) W.seat( w.spawn.x, w.spawn.z, w.spawn.heading ?? 0 );
  const A = { IslandLantern: 5.5, LilyFalls: 3, GardenGate: 3, NorthJetty: 3.5, LakeDock: 3.5, MineMouth: 4, WillowBench: 3, EmberCourt: 4, HearthBench: 3 }; for ( const k in A ) if ( w.landmarks[ k ] ) W.stamp( w.landmarks[ k ][ 0 ], w.landmarks[ k ][ 1 ], A[ k ], field.height( w.landmarks[ k ][ 0 ], w.landmarks[ k ][ 1 ] ) );
  return W; }

// Rooms and floors of the places: whatever is walled in on most sides, plus the ground plans the places export. inside( x, z, margin )
export function roomsOf( ctx ) {
  const col = ctx.colliders, field = ctx.field, houses = ( ctx.modules?.places?.mods ?? [] ).flatMap( ( m ) => ( Array.isArray( m.houses ) ? m.houses : [] ) ).filter( ( h ) => h.f && h.dep ), C = 8, N = L / C, walls = new Uint8Array( N * N );
  if ( col?.cells ) for ( let k = 0; k < col.cells.length; k ++ ) if ( col.cells[ k ]?.some( ( c ) => c.t === 1 && c.y1 - c.y0 > .7 ) ) for ( let j = - 1; j <= 1; j ++ ) for ( let i = - 1; i <= 1; i ++ ) walls[ ( ( ( k / N | 0 ) + j ) & ( N - 1 ) ) * N + ( ( k % N + i ) & ( N - 1 ) ) ] = 1;
  const wallAt = ( x, z, g ) => { for ( const c of col.near( x, z ) ) { if ( c.t !== 1 || c.y1 < g + .55 || c.y0 > g + 1.8 ) continue; const dx = wrapD( x - c.x ), dz = wrapD( z - c.z ); if ( Math.abs( dx * c.c - dz * c.sn ) < c.hx + .2 && Math.abs( dx * c.sn + dz * c.c ) < c.hz + .2 ) return true; } return false; };
  const inside = ( x, z, m = .3 ) => {
    for ( const h of houses ) { const dx = wrapD( x - h.x ), dz = wrapD( z - h.z ); if ( dx * dx + dz * dz < 64 && Math.abs( dx * h.f.dx + dz * h.f.dz ) < h.dep / 2 + .3 + m && Math.abs( dx * h.f.rx + dz * h.f.rz ) < h.w / 2 + .3 + m ) return true; }
    if ( ! walls[ ( Math.floor( ( z + HALF ) / C ) & ( N - 1 ) ) * N + ( Math.floor( ( x + HALF ) / C ) & ( N - 1 ) ) ] ) return false;
    let n = 0; const g = field.height( x, z ); for ( let k = 0; k < 8; k ++ ) { const c = Math.cos( k * .7854 ), s = Math.sin( k * .7854 ); for ( let t = .4; t < 7; t += .45 ) if ( wallAt( x + c * t, z + s * t, g ) ) { n ++; break; } if ( k - n > 2 ) return false; } return true; };
  return { houses, inside }; }
