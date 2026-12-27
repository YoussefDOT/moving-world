// Which trees exist, and where they stand. Everything is derived from the baked maps at load (about half a second), so a new bake moves the trees with it.
// Order: hand-set trees first (landmarks and framing of the views), then a jittered 4 m grid of canopy trees, then the understory. Same result on every machine.
import { packTint } from './treetint.js';
import { SPECIES } from './treegen.js';
import { waysOf, roomsOf } from './clear.js';

const V = ( sp, ...seeds ) => seeds.map( ( seed, i ) => ( { key: sp + i, sp, seed } ) );
export const VARIANTS = [
  ...V( 'linden', 7, 21, 33 ), ...V( 'oak', 3, 24 ), ...V( 'birch', 5, 26, 41 ), ...V( 'willow', 11 ), ...V( 'pine', 4, 27 ), ...V( 'umbrella', 9, 28, 44 ), ...V( 'spruce', 2, 29 ), ...V( 'tall', 6, 30, 45, 61 ), ...V( 'maple', 8 ),
  ...V( 'hawthorn', 12, 31 ), ...V( 'shrub', 13, 32 ), ...V( 'hazel', 14, 34 ), ...V( 'juniper', 15, 35 ), ...V( 'blossom', 16 ), ...V( 'old', 17, 36 ), ...V( 'dead', 18 ), ...V( 'stump', 19 ), ...V( 'log', 20 ), ...V( 'yew', 21 ), ...V( 'hedge', 22 ),
  { key: 'heroWillow', sp: 'greatWillow', seed: 11 }, { key: 'elder', sp: 'elder', seed: 5 }, { key: 'elderRoots', sp: 'elderRoots', seed: 5, live: true },
  { key: 'apple0', sp: 'apple', from: 'blossom0' }, { key: 'quince0', sp: 'quince', from: 'hawthorn1' },                                    // from: grown from the model of another
].filter( ( v ) => SPECIES[ v.sp ] ).map( ( v, i, all ) => { const b = v.from && all.find( ( q ) => q.key === v.from ); return b ? { ...v, seed: b.seed, model: b } : v; } );

const L = 4096, HALF = 2048, B = { down: 0, lawn: 1, stair: 2, cloud: 3, amber: 4, canola: 5, hearth: 6, lake: 7, bone: 8, lily: 9, hollow: 10, grey: 11 };
//              down     lawn     stair   cloud    amber    canola hearth  lake   bone lily   hollow grey     trees per m2 where the canopy map is at its usual value, and that value
const TREES = [ 1 / 1700, 1 / 1500, 1 / 150, 1 / 1800, 1 / 2600, 0, 1 / 800, 1 / 66, 0, 1 / 58, 1 / 46, 1 / 105 ], NOMINAL = [ .06, .16, .26, .02, .05, 1, .12, .48, 1, .80, .88, .30 ];
const BUSH = [ 1 / 2400, 1 / 9000, 1 / 62, 1 / 420, 1 / 230, 1 / 30000, 1 / 330, 1 / 120, 1 / 3200, 1 / 95, 1 / 115, 1 / 190 ];
const h32 = ( x, y, s ) => { let h = Math.imul( x, 0x27d4eb2d ) ^ Math.imul( y, 0x165667b1 ) ^ Math.imul( s, 0x9e3779b1 ); h = Math.imul( h ^ h >>> 15, 0x85ebca6b ); h = Math.imul( h ^ h >>> 13, 0xc2b2ae35 ); return ( h ^ h >>> 16 ) >>> 0; }, r01 = ( x, y, s ) => h32( x, y, s ) / 4294967296;
// value noise on a lattice that divides the torus
const noise = ( x, z, cell, s ) => { const n = L / cell, fx = ( x + HALF ) / cell, fz = ( z + HALF ) / cell, ix = Math.floor( fx ), iz = Math.floor( fz ), u = fx - ix, v = fz - iz, a = u * u * ( 3 - 2 * u ), b = v * v * ( 3 - 2 * v ), g = ( i, j ) => r01( ( ix + i + n ) % n, ( iz + j + n ) % n, s ); return ( g( 0, 0 ) * ( 1 - a ) + g( 1, 0 ) * a ) * ( 1 - b ) + ( g( 0, 1 ) * ( 1 - a ) + g( 1, 1 ) * a ) * b; };
const ss = ( a, b, t ) => { t = ( t - a ) / ( b - a ); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * ( 3 - 2 * t ); };
const pick = ( list, r ) => { let t = 0; for ( const e of list ) t += e[ 1 ]; r *= t; for ( const e of list ) { r -= e[ 1 ]; if ( r <= 0 ) return e[ 0 ]; } return list[ 0 ][ 0 ]; };

// dry ground with m metres to every water ( lakes, ponds, streams, puddles ), and room beside every path
const dryAt = ( field, x, z, m ) => { if ( field.waterLevel[ ( Math.round( ( z + HALF ) / 2 ) & 2047 ) * 2048 + ( Math.round( ( x + HALF ) / 2 ) & 2047 ) ] > 0 || field.water( x, z ) ) return false; for ( let r = m; r > .4; r *= .5 ) for ( let k = 0; k < 8; k ++ ) if ( field.water( x + Math.cos( k * .785 ) * r, z + Math.sin( k * .785 ) * r ) ) return false; return true; };
const roomAt = ( field, x, z, m ) => { const p = field.path( x, z ); return p.path < 0 || p.d > field.world.paths[ p.path ].w + m; };
const SHORE = { willow: 1, birch: 1.1, old: .9, hazel: .8, shrub: .7, stump: .8, log: 1.2, blossom: 2.2 }, bank = ( sp ) => SHORE[ sp ] ?? 1.8;
// a hand-set tree that would stand in new water or on a new path takes the nearest good place, or none
const settle = ( field, x, z, m, b ) => { for ( let r = 0; r < 26; r += 1.5 ) for ( let k = 0, n = r ? Math.ceil( r * 3 ) : 1; k < n; k ++ ) { const a = k / n * 6.2832 + r, X = x + Math.cos( a ) * r, Z = z + Math.sin( a ) * r; if ( dryAt( field, X, Z, m ) && roomAt( field, X, Z, b ) ) return [ X, Z ]; } return null; };

// ---------------------------------------------------------------- hand-set trees: [ variant, x, z, yaw, scale, tint? ]
const ELDER = 1.26;                                                              // 121 m, a little more than the tallest tree alive: it has to stand over woods of 28 m, and over a ridge, from a kilometre away
export function authored( field, slots = {} ) {
  const o = [], add = ( k, x, z, yaw = 0, s = 1, t ) => o.push( [ k, x, z, yaw, s, t ] );
  { const [ x, z ] = field.world.landmarks.Willow ?? [ 18, 202 ]; add( 'heroWillow', x - .5, z, 0, 1.06, [ 1, 1, 1 ] ); }
  for ( const k of [ 'elder', 'elderRoots' ] ) add( k, ...field.world.landmarks.ElderTree.slice( 0, 2 ), 0, k === 'elder' ? ELDER : 1, [ 1.33, 1.14, .8 ] );
  add( 'oak0', - 1190, 60, 1.1, .95 );                                                   // the only tree in the canola
  add( 'umbrella0', - 209, - 861, 2.6, 1.12 ); add( 'umbrella1', - 192, - 876, .4, 1 ); add( 'umbrella2', - 214, - 877, 4.4, .92 );   // terrace over the tower
  // reference 7, seen from the ledge: big lindens left and right of the bench, their shade across the grass
  add( 'linden1', 292, - 345, .7, 1.12 ); add( 'linden0', 236, - 352, 2.3, 1.16 ); add( 'linden2', 251, - 316, 4.1, 1.05 ); add( 'linden0', 92, - 236, 1.2, 1.18 ); add( 'linden2', 168, - 182, 3.4, 1.12 ); add( 'linden1', 84, - 178, 5.2, 1.06 );
  add( 'oak1', - 1040, 757, .6, 1.12 ); add( 'hawthorn0', - 1051, 744, 2, 1.05 ); add( 'hawthorn1', - 1033, 771, 4, 1.1 ); add( 'hawthorn0', - 1026, 778, 5, .85 ); add( 'hazel0', - 1046, 764, 1, 1 );   // behind the house, reference 5
  add( 'maple0', - 417, 681, 1.4, .95 );                                                  // the court
  add( 'birch0', 437, 923, .3, 1.05 ); add( 'birch2', 440, 927, 2.4, .95 ); add( 'birch1', 436, 929, 4.5, 1.1 ); add( 'hazel1', 434, 926, .5, 1.05 ); add( 'birch1', 441, 892, 1.7, 1 ); add( 'willow0', 447, 936, 2.2, .92 );   // left edge of reference 11
  add( 'blossom0', 150, - 262, 1, 1.15 ); add( 'blossom0', 71, 92, 2.5, 1 ); add( 'blossom0', - 962, 772, 4, 1.05 ); add( 'blossom0', 878, - 214, 5.5, .95 );
  // reference 6, the walk into the light ( Hush Walk at 962, -149, heading 296 ): three dark stems close on the left, an old tree reaching over the glade, one gold maple in the haze
  add( 'tall0', 951.9, - 148.8, .4, 1.12 ); add( 'tall2', 950, - 147.6, 2.2, 1.02 ); add( 'tall1', 952.2, - 146.2, 4.6, .9 ); add( 'old0', 946, - 143.6, 1.12, 1.3 ); add( 'maple0', 938, - 173, 1.2, 1.12 ); add( 'tall3', 958.6, - 158, 1.9, 1.05 );
  // Orchard Island: old apple trees in the grass, off the flat stones; and the quince that grew through a kitchen of the town
  add( 'apple0', 103.6, 975, .6, 1.02 ); add( 'apple0', 87.4, 982.5, 2.5, .92 ); add( 'apple0', 105.4, 989.5, 4.2, 1.1 ); add( 'apple0', 98.6, 999.5, 5.3, .96 ); add( 'apple0', 80.2, 992, 1.5, 1.05 ); add( 'apple0', 90, 967.5, 3.6, .88 ); add( 'apple0', 97.6, 1011.5, .2, .94 );
  if ( slots.quince ) add( 'quince0', slots.quince.x, slots.quince.z, 1.1, .82, [ 1.02, 1.02, 1 ] );
  for ( const z of [ - 862, - 874, - 886 ] ) { add( 'yew0', 1101, z, z, .92 + ( z & 7 ) * .012 ); add( 'yew0', 1119, z, z * 1.7, .96 ); }
  // the garden: a clipped square around the fountain, open where paths and the axis pass
  const wall = ( x0, z0, x1, z1 ) => { const l = Math.hypot( x1 - x0, z1 - z0 ), n = Math.round( l / 3.9 ), a = - Math.atan2( z1 - z0, x1 - x0 ); for ( let i = 0; i < n; i ++ ) { const t = ( i + .5 ) / n; add( 'hedge0', x0 + ( x1 - x0 ) * t, z0 + ( z1 - z0 ) * t, a + ( i & 1 ? Math.PI : 0 ), 1.0, [ .95, 1, 1 ] ); } };
  for ( const s of [ - 1, 1 ] ) { wall( 1110 + s * 4, - 852, 1110 + s * 28, - 852 ); wall( 1110 + s * 28, - 850, 1110 + s * 28, - 835 ); wall( 1110 + s * 28, - 825, 1110 + s * 28, - 806 ); wall( 1110 + s * 5, - 806, 1110 + s * 28, - 806 ); }
  return o.filter( ( t ) => { const sp = t[ 0 ].replace( /\d+$/, '' ); if ( sp === 'hedge' ) return field.pathDist( t[ 1 ], t[ 2 ] ) > 2.6 && ! field.water( t[ 1 ], t[ 2 ] ); if ( /^(elder|elderRoots|yew|quince)$/.test( sp ) ) return true;
    const q = settle( field, t[ 1 ], t[ 2 ], bank( sp ) + .6, /oak|linden|Willow/.test( sp ) ? 1.9 : 1.4 ); if ( ! q ) return false; t[ 1 ] = q[ 0 ]; t[ 2 ] = q[ 1 ]; return true; } );
}

export const baseY = ( field, x, z, R ) => { let y = field.height( x, z ); for ( let k = 0; k < 4; k ++ ) y = Math.min( y, field.height( x + ( k & 1 ? R : - R ), z + ( k & 2 ? R : - R ) ) ); return y; };
// built( x, z, m ) -> true when something built or a boulder stands within m metres. inside( x, z, m ) -> true in a room, a ruin, on a floor. seats: more benches than the map knows. slots: places kept for single trees
export function scatter( field, lib, { built = () => false, inside = () => false, seats = [], slots = {} } = {} ) {
  const world = field.world, M = 2048, mask = field.mask, lvl = field.waterLevel, bio = field.biome, X = [], names = new Map(), byName = ( sp ) => { let l = names.get( sp ); if ( ! l ) names.set( sp, l = lib.variants.filter( ( v ) => v.key.replace( /\d+$/, '' ) === sp ) ); return l; };
  const data = { a: new Float32Array( 8 * 160000 ), n: 0 }, grid = new Map(), GC = 8, near = ( x, z, r ) => { const c = Math.ceil( r / GC ), i0 = Math.floor( x / GC ), j0 = Math.floor( z / GC ); for ( let j = j0 - c; j <= j0 + c; j ++ ) for ( let i = i0 - c; i <= i0 + c; i ++ ) { const l = grid.get( ( j & 511 ) * 512 + ( i & 511 ) ); if ( l ) for ( const q of l ) { const dx = q[ 0 ] - x, dz = q[ 1 ] - z, e = Math.max( r, q[ 2 ] ); if ( dx * dx + dz * dz < e * e ) return true; } } return false; };
  // No leaf hangs into a way or a view ( clear.js ): the tree turns, then steps back from the path, a bush also stays smaller. When nothing helps there is no tree.
  const ways = waysOf( field, seats ), tally = { turned: 0, moved: 0, shrunk: 0, dropped: 0 }, footY = ( v, x, z, s ) => baseY( field, x, z, v.sp.noImpostor ? 3 : Math.max( .1, v.meta.trunk ) * s );
  const fit = ( v, x, z, yaw, s, soft ) => {
    if ( ! v.meta.low || ! ways.near( x, z, v.meta.radius * s ) ) return [ x, z, yaw, s ]; const free = ( X, Z, S ) => { const y = footY( v, X, Z, S ); for ( let k = 0; k < 8; k ++ ) { const a = yaw + ( k & 1 ? 1 : - 1 ) * ( k + 1 >> 1 ) * .785; if ( ! ways.hit( v, X, y, Z, a, S ) ) return [ X, Z, a, S ]; } return null; };
    const y0 = footY( v, x, z, s ); if ( ! ways.hit( v, x, y0, z, yaw, s ) ) return [ x, z, yaw, s ]; let q = free( x, z, s ); if ( q ) { tally.turned ++; return q; }
    const e = 1, gx = field.pathDist( x + e, z ) - field.pathDist( x - e, z ), gz = field.pathDist( x, z + e ) - field.pathDist( x, z - e ), l = Math.hypot( gx, gz ), a0 = l > .05 ? Math.atan2( gz, gx ) : 0;
    for ( let m = .8; m < 9; m += .8 ) for ( const t of l > .05 ? [ 0, .6, - .6 ] : [ 0, 1.57, 3.14, 4.71 ] ) { const X = x + Math.cos( a0 + t ) * m, Z = z + Math.sin( a0 + t ) * m; if ( ! dryAt( field, X, Z, bank( v.sp.name ) * .7 ) || built( X, Z, .5 ) || inside( X, Z, .3 ) || ! ( q = free( X, Z, s ) ) ) continue; tally.moved ++; return q; }
    if ( soft ) for ( const k of [ .8, .62, .48 ] ) if ( q = free( x, z, s * k ) ) { tally.shrunk ++; return q; } tally.dropped ++; return null; };
  const stems = new Map(), stemKey = ( x, z ) => ( Math.floor( x ) & 4095 ) * 4096 + ( Math.floor( z ) & 4095 ), crowded = ( x, z ) => { for ( let j = - 1; j <= 1; j ++ ) for ( let i = - 1; i <= 1; i ++ ) { const q = stems.get( stemKey( x + i, z + j ) ); if ( q && ( q[ 0 ] - x ) ** 2 + ( q[ 1 ] - z ) ** 2 < .72 ) return true; } return false; };
  const put = ( v, x, z, yaw, s, tint, space, sink = .04, soft = false, fixed = false ) => {
    if ( ! v || data.n >= 160000 ) return; if ( ! fixed && ! v.sp.noImpostor && ! /^(hedge|yew|quince)$/.test( v.sp.name ) ) { const q = fit( v, x, z, yaw, s, soft ); if ( ! q ) return; [ x, z, yaw, s ] = q; }
    // no two trees out of one foot
    if ( ! v.sp.noImpostor && v.sp.name !== 'hedge' && v.meta.height * s > 2.3 ) { if ( crowded( x, z ) ) return; stems.set( stemKey( x, z ), [ x, z ] ); }
    const a = data.a, o = data.n ++ * 8, y = footY( v, x, z, s );
    a[ o ] = x; a[ o + 1 ] = y - sink; a[ o + 2 ] = z; a[ o + 3 ] = s; a[ o + 4 ] = yaw; a[ o + 5 ] = v.id; a[ o + 6 ] = packTint( ...tint ); a[ o + 7 ] = 0; if ( space > 0 ) { const k = ( Math.floor( z / GC ) & 511 ) * 512 + ( Math.floor( x / GC ) & 511 ); let l = grid.get( k ); if ( ! l ) grid.set( k, l = [] ); l.push( [ x, z, space ] ); }
  };
  const texel = ( x, z ) => ( Math.round( ( z + HALF ) / 2 ) & 2047 ) * M + ( Math.round( ( x + HALF ) / 2 ) & 2047 ), wetAt = ( x, z ) => lvl[ texel( x, z ) ] > 0;
  const dry = ( x, z, m ) => dryAt( field, x, z, m ), room = ( x, z, m ) => roomAt( field, x, z, m );
  const shore = ( x, z ) => { for ( const r of [ 5, 11, 20, 34 ] ) for ( let k = 0; k < 8; k ++ ) if ( wetAt( x + Math.cos( k * .785 ) * r, z + Math.sin( k * .785 ) * r ) ) return r; return 99; };
  const tintAt = ( x, z, r, amount = 1 ) => { const h = noise( x, z, 64, 5 ) - .5, d = noise( x, z, 256, 6 ) - .5, q = ( r * 7.13 ) % 1 - .5, w = ( r * 31.7 ) % 1 - .5, v = 1 + ( q * .4 + h * .18 ) * amount, gold = Math.max( 0, w * 2 - .72 ) * 1.1 * amount; return [ v * ( 1 + ( h * .22 + d * .16 + w * .2 ) * amount + gold ), v * ( 1 + h * .05 + gold * .25 ), v * ( 1 - ( h * .2 - d * .2 + w * .24 ) * amount - gold * .3 ) ]; };

  // places that stay open
  const keep = []; for ( const b of world.benches ) keep.push( [ b[ 0 ], b[ 1 ], 5.5 ] ); const R0 = { Tower: 20, ElderTree: 62, House: 17, EmberCourt: 17, Ribs: 40, MineMouth: 14, GardenGate: 8, LilyFalls: 9, LakeDock: 9, NorthJetty: 9, IslandLantern: 24, CloudBench: 12 }; for ( const k in world.landmarks ) if ( R0[ k ] ) keep.push( [ world.landmarks[ k ][ 0 ], world.landmarks[ k ][ 1 ], R0[ k ] ] );
  // The Elder Tree is the mark one steers by. From these places its crown stands free: the woods between stay below the line from the eye to the lowest part of the tree one should see, or below the land where that hides more.
  // x, z, eye above ground, height on the tree where the open view begins, half width at the eye and at the tree. The first ones look over the land, the others are openings along the ways that lead there.
  const [ gx, gz ] = world.landmarks.ElderTree, gy = field.height( gx, gz ), SEE = [ [ 8, 196, 1.65, 44, 5, 56 ], [ 36, 128, 1.65, 44, 5, 56 ], [ 62, 60, 1.65, 44, 5, 56 ], [ 130, - 200, 1.65, 44, 6, 62 ], [ 104, - 132, 1.65, 44, 5, 56 ], [ 296, - 392, 20, 22, 6, 60 ], [ - 200, - 868, 1.65, 44, 4, 52 ], [ 505, - 12, 1.65, 26, 5, 54 ], [ 1050, 985, 1.65, 44, 5, 54 ],
    [ 900, - 190, 1.65, 9, 7, 58 ], [ 800, - 140, 1.65, 20, 6, 56 ], [ 724, 215, 1.65, 30, 3.5, 44 ], [ 757, 100, 1.65, 26, 3.5, 44 ], [ 858, 36, 1.65, 22, 4, 48 ], [ 1003, - 60, 1.65, 12, 4, 50 ], [ 700, - 79, 1.65, 26, 4, 46 ], [ 936, 8, 1.65, 20, 4, 48 ], [ 1068, 41, 1.65, 24, 4, 46 ], [ 1190, 115, 1.65, 34, 4, 46 ], [ 1012, - 423, 1.65, 10, 5, 52 ] ].map( ( [ x, z, h, base, w0, w1 ] ) => {
    const d = Math.hypot( gx - x, gz - z ), y = field.height( x, z ) + h; let k = ( gy + base - y ) / d; for ( let t = 6; t < d - 40; t += 4 ) k = Math.max( k, ( field.height( x + ( gx - x ) * t / d, z + ( gz - z ) * t / d ) + 1.2 - y ) / t ); return { x, z, y, d, dx: ( gx - x ) / d, dz: ( gz - z ) / d, k, w0, w1, open: y + k * d < gy + 96 * ELDER - 9 }; } ).filter( ( q ) => q.open );
  // how high something may stand at x, z. Beside the open strip the woods rise again step by step, with a ragged edge
  const ceiling = ( x, z ) => { let c = 1e9; for ( const s of SEE ) { const px = x - s.x, pz = z - s.z, t = px * s.dx + pz * s.dz; if ( t < 5 || t > s.d - 30 ) continue; const w = Math.abs( px * s.dz - pz * s.dx ) - ( s.w0 + ( s.w1 - s.w0 ) * t / s.d ) * ( .82 + .4 * noise( x, z, 16, 77 ) ); if ( w > 14 ) continue; c = Math.min( c, s.y + s.k * t + Math.max( 0, w ) * 1.9 ); } return c; };
  for ( const h of world.holes ) keep.push( [ h.x, h.z, 7 ] ); for ( const c of world.crossings ?? [] ) keep.push( [ c.x, c.z, 4 + ( c.width || 2 ) * .5 ] ); keep.push( [ 1110, - 830, 33 ] );
  const kc = new Map(); for ( const k of keep ) for ( let j = Math.floor( ( k[ 1 ] - k[ 2 ] ) / 32 ); j <= Math.floor( ( k[ 1 ] + k[ 2 ] ) / 32 ); j ++ ) for ( let i = Math.floor( ( k[ 0 ] - k[ 2 ] ) / 32 ); i <= Math.floor( ( k[ 0 ] + k[ 2 ] ) / 32 ); i ++ ) { const q = ( j & 127 ) * 128 + ( i & 127 ); if ( ! kc.has( q ) ) kc.set( q, [] ); kc.get( q ).push( k ); }
  const blocked = ( x, z, m = 0 ) => { const l = kc.get( ( Math.floor( z / 32 ) & 127 ) * 128 + ( Math.floor( x / 32 ) & 127 ) ); if ( l ) for ( const k of l ) if ( Math.hypot( x - k[ 0 ], z - k[ 1 ] ) < k[ 2 ] + m ) return true; return false; };

  // the oak in the canola stays as it is: a swing hangs on one of its limbs ( places/parts/wood-bits.js )
  for ( const [ k, x, z, yaw, s, t ] of authored( field, slots ) ) { const v = lib.byKey.get( k ) ?? byName( k.replace( /\d+$/, '' ) )[ 0 ]; if ( v ) put( v, x, z, yaw, s, t ?? tintAt( x, z, r01( x | 0, z | 0, 9 ), .5 ), k === 'hedge0' ? 0 : k === 'elder' ? 26 : k === 'elderRoots' ? 0 : Math.max( 3.5, v.meta.radius * s * .8 ), k.startsWith( 'elder' ) ? 0 : .04, false, k === 'oak0' && x < - 1000 ); }

  const w = new Float64Array( 12 ), nrm = { x: 0, y: 1, z: 0 }, weights = ( x, z ) => { const o = ( ( Math.round( ( z + HALF ) / 8 ) & 511 ) * 512 + ( Math.round( ( x + HALF ) / 8 ) & 511 ) ) * 12; for ( let k = 0; k < 12; k ++ ) w[ k ] = bio[ o + k ] / 255; };
  const chooseTree = ( b, x, z, h, sh, r, pd ) => {
    const cool = noise( x, z, 128, 21 );
    if ( h > 150 && b !== B.cloud ) return pick( [ [ 'spruce', .62 ], [ 'pine', .3 ], [ 'dead', .03 ] ], r );
    if ( h > 108 && ( b === B.hollow || b === B.grey || b === B.lawn || b === B.stair || b === B.lake ) ) return pick( [ [ 'spruce', .3 + cool * .7 ], [ 'pine', .35 ], [ b === B.stair ? 'umbrella' : 'tall', .5 ] ], r );
    switch ( b ) {
      case B.down: return sh < 12 ? pick( [ [ 'willow', .6 ], [ 'hawthorn', .3 ], [ 'birch', .2 ] ], r ) : pick( [ [ 'hawthorn', .5 ], [ 'oak', .22 ], [ 'linden', .16 ], [ 'blossom', .08 ] ], r );
      case B.lawn: return sh < 12 ? pick( [ [ 'willow', .5 ], [ 'linden', .5 ] ], r ) : pick( [ [ 'linden', .93 ], [ 'blossom', .07 ] ], r );
      case B.stair: return pick( [ [ 'umbrella', .8 ], [ 'pine', .16 ], [ 'hawthorn', .06 ] ], r );
      case B.cloud: return 'umbrella';
      case B.amber: return pick( [ [ 'hawthorn', .55 ], [ 'oak', .3 ], [ 'pine', .15 ] ], r );
      case B.canola: return 'oak';
      case B.hearth: return pick( [ [ 'hawthorn', .58 ], [ 'oak', .36 ], [ 'blossom', .05 ] ], r );
      case B.lake: return sh <= 20 ? pick( [ [ 'birchClump', .7 ], [ 'willow', sh <= 11 ? .13 : .03 ], [ 'birch', .15 ] ], r ) : pick( [ [ 'pine', .15 + cool * .75 ], [ 'birchClump', .34 ], [ 'spruce', cool > .55 ? .22 : .02 ], [ 'tall', .16 ], [ 'maple', .02 ], [ 'dead', .012 ] ], r );
      case B.bone: return 'dead';
      case B.lily: return sh <= 11 ? pick( [ [ 'old', .7 ], [ 'willow', .12 ], [ 'tall', .2 ] ], r ) : pick( [ [ 'old', .34 ], [ 'tall', .5 ], [ 'linden', .12 ], [ 'dead', .03 ] ], r );
      case B.hollow: return pick( [ [ 'tall', .84 ], [ 'maple', pd < 26 ? .09 : .035 ], [ 'old', .035 ], [ 'birchClump', sh < 15 ? .1 : .008 ], [ 'spruce', cool > .66 ? .16 : 0 ], [ 'dead', .02 ] ], r );
      default: return pick( [ [ 'linden', .42 ], [ 'spruce', .2 + cool * .25 ], [ 'tall', .26 ], [ 'dead', .02 ] ], r );
    }
  };
  const SPACE = { linden: 15, oak: 12, birch: 3, pine: 5, umbrella: 6.5, spruce: 4.8, tall: 4.3, maple: 7, hawthorn: 6, blossom: 9, old: 7.5, willow: 10, dead: 6, birchClump: 6.5 }, SIZE = { linden: [ .95, 1.28 ], oak: [ .85, 1.15 ], birch: [ .82, 1.08 ], pine: [ .82, 1.12 ], umbrella: [ .82, 1.25 ], spruce: [ .7, 1.2 ], tall: [ .78, 1.08 ], maple: [ .75, 1.3 ], hawthorn: [ .75, 1.25 ], blossom: [ .85, 1.2 ], old: [ .85, 1.25 ], willow: [ .7, .95 ], dead: [ .75, 1.35 ] };
  const G = 4, n = L / G, SLIM = /^(tall|birch|birchClump|spruce|pine)$/, TALL = { linden: 22, oak: 15, birch: 20, birchClump: 20, pine: 21, umbrella: 9, spruce: 23, tall: 28, maple: 8, hawthorn: 5, blossom: 6, old: 10, willow: 15 };
  for ( let j = 0; j < n; j ++ ) for ( let i = 0; i < n; i ++ ) {
    const o = ( j * 2 % M ) * M + i * 2, c = mask[ o * 4 + 3 ] / 255; if ( c < .008 ) continue;
    const r1 = r01( i, j, 1 ), x = ( i + r01( i, j, 2 ) ) * G - HALF, z = ( j + r01( i, j, 3 ) ) * G - HALF; weights( x, z ); let p = 0, b = 0, best = 0; const rb = r01( i, j, 4 ); let acc = 0, got = false;
    for ( let k = 0; k < 12; k ++ ) { p += w[ k ] * TREES[ k ] / NOMINAL[ k ]; acc += w[ k ]; if ( ! got && acc >= rb ) { b = k; got = true; } if ( w[ k ] > best ) best = w[ k ]; } p *= G * G * c; if ( r1 > p * 1.9 ) continue;
    const h = field.height( x, z ), sh = shore( x, z ), pd = mask[ o * 4 ] < 160 || mask[ o * 4 ] > 250 ? field.pathDist( x, z ) : mask[ o * 4 ] / 255 * 16; let sp = chooseTree( b, x, z, h, sh, r01( i, j, 5 ), pd );
    if ( sp === 'birchClump' ? r1 > p * .62 : sp === 'tall' || sp === 'spruce' || sp === 'pine' ? r1 > p * 1.9 : r1 > p * 1.15 ) continue;
    let clump = sp === 'birchClump'; const sz = SIZE[ clump ? 'birch' : sp ], rs = r01( i, j, 6 ); let s = sz[ 0 ] + ( sz[ 1 ] - sz[ 0 ] ) * ( .35 * rs + .65 * noise( x, z, 32, 31 ) ); if ( b === B.cloud ) s *= .5; if ( h > 165 ) s *= .75;
    const space = SPACE[ sp ] * ( clump ? 1 : s ) * ( b === B.lawn && sp === 'linden' ? 2.1 : 1 ); if ( pd < 1.9 + ( sp === 'linden' || sp === 'oak' ? 1.4 : 0 ) || ! room( x, z, 1.5 ) || near( x, z, space ) || blocked( x, z, 1.5 ) || field.corridor( x, z ) > ( SLIM.test( sp ) ? .6 : .3 ) || ! dry( x, z, bank( clump ? 'birch' : sp ) ) || built( x, z, 1 ) || inside( x, z, 1 ) ) continue;
    { const room = ceiling( x, z ) - h - 1.5, tall = ( TALL[ sp ] ?? 10 ) * s * 1.06; if ( tall > room ) { if ( room > tall * .58 ) s *= room / tall; else if ( room > 5 && rs < .4 ) { clump = false; sp = room > 7.6 ? ( rs < .13 ? 'maple' : 'hawthorn' ) : 'hawthorn'; s = Math.min( 1.05, room / TALL[ sp ] ) * ( .8 + rs * .5 ); if ( near( x, z, 9 ) ) continue; } else continue; } }
    const vs = byName( clump ? 'birch' : sp ); if ( ! vs.length ) continue; const v = vs[ h32( i, j, 7 ) % vs.length ], tint = tintAt( x, z, rs );
    if ( clump ) { const m = 2 + h32( i, j, 8 ) % 4, a0 = rs * 6.28; for ( let q = 0; q < m; q ++ ) { const a = a0 + q * 2.4, d = q ? .9 + r01( i, j, 40 + q ) * 1.9 : 0, xx = x + Math.cos( a ) * d, zz = z + Math.sin( a ) * d; if ( ! dry( xx, zz, 1.1 ) || ! room( xx, zz, 1 ) || built( xx, zz, .7 ) ) continue; put( vs[ h32( i, j, 50 + q ) % vs.length ], xx, zz, r01( i, j, 60 + q ) * 6.283, s * ( .78 + .3 * r01( i, j, 70 + q ) ), tint, q ? 0 : space ); } }
    else { let yaw = r01( i, j, 9 ) * 6.283; if ( sp === 'old' && sh <= 11 ) { let bx = 0, bz = 0; for ( let k = 0; k < 12; k ++ ) { const a = k * .5236; if ( wetAt( x + Math.cos( a ) * 11, z + Math.sin( a ) * 11 ) ) { bx += Math.cos( a ); bz += Math.sin( a ); } } if ( bx || bz ) yaw = - Math.atan2( bz, bx ); } put( v, x, z, yaw, s, tint, space );
      // slim trees like company: a second or third stem a stride away, leaning out of each other's light
      if ( sp === 'tall' && ( b === B.hollow || b === B.lily || b === B.grey ) && r01( i, j, 90 ) < .42 ) { const m = r01( i, j, 91 ) < .3 ? 2 : 1, a0 = r01( i, j, 92 ) * 6.283; for ( let q = 0; q < m; q ++ ) { const a = a0 + q * 2.1, d = 1.1 + r01( i, j, 93 + q ) * 1.5, xx = x + Math.cos( a ) * d, zz = z + Math.sin( a ) * d; if ( dry( xx, zz, 1.5 ) && room( xx, zz, 1.3 ) && ! blocked( xx, zz ) && ! built( xx, zz, .8 ) ) put( vs[ h32( i, j, 95 + q ) % vs.length ], xx, zz, r01( i, j, 97 + q ) * 6.283, s * ( .62 + .32 * r01( i, j, 99 + q ) ), tint, 0 ); } } }
  }
  // understory and mounds: low plants only need water, path and slope
  for ( let j = 0; j < n; j ++ ) for ( let i = 0; i < n; i ++ ) {
    const r1 = r01( i, j, 101 ); if ( r1 > G * G * .034 ) continue; const x = ( i + r01( i, j, 102 ) ) * G - HALF, z = ( j + r01( i, j, 103 ) ) * G - HALF, o = texel( x, z ); weights( x, z ); let p = 0, b = 0, acc = 0, got = false; const rb = r01( i, j, 104 );
    for ( let k = 0; k < 12; k ++ ) { p += w[ k ] * BUSH[ k ]; acc += w[ k ]; if ( ! got && acc >= rb ) { b = k; got = true; } }
    const patch = noise( x, z, 32, 41 ) * .65 + noise( x, z, 16, 42 ) * .35, h = field.height( x, z ); p *= G * G * 2.1 * ss( .42, .68, patch ) * ( h > 215 || b === B.bone && Math.abs( h - 33.5 ) < 1.6 ? 0 : 1 ); if ( r1 > p || lvl[ o ] > 0 || mask[ o * 4 ] < 90 && ! room( x, z, 1 ) || blocked( x, z ) ) continue;
    field.normal( x, z, nrm ); if ( nrm.y < .74 ) continue; const r = r01( i, j, 105 ), rs = r01( i, j, 106 ), c = mask[ o * 4 + 3 ] / 255; let sp;
    if ( b === B.stair || b === B.cloud ) sp = pick( [ [ 'juniper', .78 ], [ 'shrub', .22 ] ], r ); else if ( b === B.amber || b === B.hearth || b === B.down || b === B.lawn || b === B.canola || b === B.bone ) sp = pick( [ [ 'shrub', .86 ], [ 'hawthorn', b === B.bone ? 0 : .14 ] ], r );
    else sp = c > .1 ? pick( [ [ 'hazel', .62 ], [ 'shrub', .26 ], [ 'stump', .05 ], [ 'log', .04 ], [ 'maple', b === B.hollow ? .035 : .006 ] ], r ) : pick( [ [ 'hazel', .35 ], [ 'shrub', .6 ], [ 'log', .02 ] ], r );
    if ( ( sp === 'hazel' || sp === 'hawthorn' || sp === 'maple' ) && field.corridor( x, z ) > .3 ) sp = 'shrub'; const vs = byName( sp ); if ( ! vs.length ) continue; const v = vs[ h32( i, j, 107 ) % vs.length ]; let s = { juniper: 1.1 + 1.3 * rs, shrub: .7 + 1.1 * rs * rs, hazel: .7 + .55 * rs, hawthorn: .5 + .4 * rs, stump: .8 + .8 * rs, log: .7 + .8 * rs, maple: .42 + .3 * rs }[ sp ];
    if ( ! dry( x, z, bank( sp ) ) || built( x, z, sp === 'log' ? 1 : .5 ) || inside( x, z, .5 ) ) continue; { const room = ceiling( x, z ) - h, tall = ( { hazel: 3.5, hawthorn: 5, maple: 7.6, shrub: 1.6 }[ sp ] ?? .8 ) * s; if ( tall > room ) { if ( room < tall * .5 ) continue; s *= room / tall; } }
    // an open glade under the great tree
    if ( Math.hypot( x - gx, z - gz ) < 62 && ( sp === 'hazel' || sp === 'maple' || sp === 'hawthorn' || rs < .6 ) ) continue;
    if ( sp === 'log' && ! room( x, z, 4.2 ) || sp === 'stump' && ! room( x, z, 1.4 ) ) continue;
    if ( near( x, z, sp === 'log' ? 2.6 : sp === 'juniper' || sp === 'shrub' ? 1.1 : 1.8 ) ) continue;
    let yaw = r01( i, j, 108 ) * 6.283; if ( sp === 'log' ) { if ( nrm.y < .955 ) continue; yaw = Math.atan2( nrm.x, nrm.z ) + ( rs - .5 ) * .5; }                // logs lie across the slope
    put( v, x, z, yaw, s, b === B.bone ? [ 1.35, 1.34, 1.35 ] : tintAt( x, z, rs, sp === 'juniper' ? .5 : 1 ), 0, sp === 'log' ? .1 : .03, true );
  }
  return { count: data.n, data: data.a.subarray( 0, data.n * 8 ), tally, ways };
}
export async function place( ctx, lib ) {
  if ( ! ctx.field?.world ) return { count: 0, data: new Float32Array( 0 ) }; const col = ctx.colliders, L4 = ( d ) => d - L * Math.round( d / L );
  // the places are built before the trees: walls, floors, benches and boulders are known by their colliders
  const built = ( x, z, m ) => { const l = col.near( x, z ); for ( let i = 0; i < l.length; i ++ ) { const c = l[ i ], dx = L4( x - c.x ), dz = L4( z - c.z ); if ( c.t === 5 ) continue; if ( c.t === 0 ? dx * dx + dz * dz < ( c.r + m ) ** 2 : Math.abs( dx * c.c - dz * c.sn ) < c.hx + m && Math.abs( dx * c.sn + dz * c.c ) < c.hz + m ) return true; } return false; };
  return scatter( ctx.field, lib, col?.near ? { built, inside: roomsOf( ctx ).inside, seats: ctx.seats ?? [], slots: ctx.stoneSlots ?? {} } : {} );
}
