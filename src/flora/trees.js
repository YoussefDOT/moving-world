// Trees: library (baked by tools/trees/bake.mjs, grown in workers when a model is missing), placement (scatter.js), per-frame culling and level of detail, colliders, leaves to push through, perches.
// One CPU pass per frame picks trees near the camera, chooses a continuous level of detail for each leaf cluster and writes indirect draws; everything farther is a card (impostors.js).
//
// ctx.trees (no allocation in any of these; returned objects are shared, copy what you keep; any coordinate, the world wraps):
//   foliageAt( x, z, y )     -> { d, density: 0..1, kind: 'leaf' | 'needle' | 'willow' | 'bush' }   leaves and twigs at world height y ( left out: 1.2 m over the ground )
//   canopyAt( x, z )         -> 0..1 how much crown is overhead ( also as canopy )
//   perch( x, z, h, reach )  -> { x, y, z, tree } | null    a branch about h metres over the ground, on a tree whose crown comes within reach; where none does, on the next one within 28 m
//   trunksNear( x, z, out, r ) -> out, filled with { t: 0, x, z, r, y0, y1, walk, mat }    the records are pooled and valid until the next call
//   around( x, z, r, fn )       fn( index, x, z ) for every plant whose foot is within r; its row is trees[ index * 8 ]: x, y, z, scale, yaw, variant, tint, spare
import { Frustum, Matrix4, Vector3 } from 'three/webgpu';
import { SPECIES, GEN, FOL, GROW_STEP } from './treegen.js'; import { readLibrary } from './treefile.js'; import { asset } from '../core/paths.js';
import { TreeLib, DrawMesh, LEAF_KIND, LAYER } from './treegpu.js';
import { ImpostorSet } from './impostors.js';
import { VARIANTS, place, baseY } from './scatter.js';
import { u } from '../core/uniforms.js';
import { forget } from './gpuonly.js';
import { L } from '../core/config.js';

const BARK = { rough: .3, hard: .6, surface: 'wood' }, CELL = 64, NC = L / CELL, GRID = NC * NC, HALF = L / 2;
const KIND = { greatWillow: 'willow', pine: 'needle', umbrella: 'needle', spruce: 'needle', juniper: 'needle', yew: 'needle', willow: 'willow', shrub: 'bush', hazel: 'bush', hawthorn: 'bush', hedge: 'bush' }, PUSH = { needle: .30, willow: 1.5, bush: .42, leaf: .55 };
const sat = ( x ) => ( x < 0 ? 0 : x > 1 ? 1 : x ), wrapd = ( d ) => d - L * Math.round( d / L );

// Baked models are read, the rest is grown
async function buildAll( list, index ) {
  const file = ( w ) => { const v = w.model ?? w; return index?.models[ v.key ]?.spec === JSON.stringify( [ v.sp, v.seed, v.patch ?? 0 ] ) ? index.blob( v.key ).buffer : null; };
  const pool = Math.min( 6, Math.max( 2, ( navigator.hardwareConcurrency || 4 ) - 3 ), list.length ), out = new Array( list.length ), queue = list.map( ( v, id ) => ( { id, name: v.sp, seed: v.seed, patch: v.patch, file: file( v ) } ) );
  queue.sort( ( a, b ) => ( a.file ? 1 : 0 ) - ( b.file ? 1 : 0 ) || ( SPECIES[ b.name ].cost ?? 1 ) - ( SPECIES[ a.name ].cost ?? 1 ) ); out.grown = 0;
  await Promise.all( Array.from( { length: pool }, () => new Promise( ( done, fail ) => {
    const w = new Worker( new URL( './tree.worker.js', import.meta.url ), { type: 'module' } ), next = () => { const j = queue.shift(); if ( j ) w.postMessage( j, j.file ? [ j.file ] : [] ); else { w.terminate(); done(); } };
    w.onmessage = ( { data } ) => { out[ data.id ] = data.g; if ( ! data.baked ) out.grown ++; next(); }; w.onerror = ( e ) => { w.terminate(); fail( new Error( 'tree worker: ' + ( e.message || 'failed' ) ) ); }; next();
  } ) ) );
  return out;
}

// heights round a big tree, relative to its foot: its roots follow them
function groundAround( field, x, z ) { const n = 40, m = 16, dr = 2, h = new Float32Array( n * m ), y = baseY( field, x, z, 3 ); for ( let i = 0; i < m; i ++ ) for ( let j = 0; j < n; j ++ ) h[ i * n + j ] = field.height( x + Math.cos( j / n * 6.2831853 ) * i * dr, z + Math.sin( j / n * 6.2831853 ) * i * dr ) - y; return { n, m, dr, h }; }

export async function create( ctx, opts = {} ) {
  const { renderer, scene, camera, assets } = ctx, t0 = performance.now(), variants = ( opts.variants ?? VARIANTS ).map( ( v ) => ( v.key === 'elderRoots' && ctx.field?.world ? { ...v, patch: { ...v.patch, ground: groundAround( ctx.field, ...ctx.field.world.landmarks.ElderTree ) } } : v ) );
  let index = null; try { const q = await fetch( asset( '/world/trees/library.bin' ) ); if ( q.ok && ! ( q.headers.get( 'content-type' ) ?? '' ).startsWith( 'text/html' ) ) index = readLibrary( await q.arrayBuffer() ); } catch { /* not baked */ } if ( index?.gen !== GEN ) index = null;
  const names = [ 'bark_willow_02', 'bark_brown_02', 'pine_bark' ], reading = Promise.all( [ buildAll( variants, index ), assets.array( names.map( ( s ) => s + '_a' ) ), assets.array( names.map( ( s ) => s + '_n' ) ), assets.array( names.map( ( s ) => s + '_r' ) ) ] );
  // the scatter only needs the outlines of the models, which the index knows, so it runs while the workers read
  const plan = opts.place ?? place, sketch = { variants: [], byKey: new Map() }; variants.forEach( ( v, id ) => { const q = { id, key: v.key, sp: { ...SPECIES[ v.sp ], name: v.sp }, meta: index?.models[ v.from ?? v.key ] ?? ( v.live ? { trunk: .5, radius: 12, height: 9 } : null ) }; sketch.variants.push( q ); sketch.byKey.set( v.key, q ); } );
  const early = sketch.variants.every( ( v ) => v.meta ), ahead = early ? await plan( ctx, sketch ) : null;
  const [ built, a, n, r ] = await reading, tex = { a, n, r }, t1 = performance.now(), lib = new TreeLib(), grown = built.grown; variants.forEach( ( v, i ) => { const q = lib.add( v.key, { ...SPECIES[ v.sp ], ...v.patch, name: v.sp }, built[ i ] ); q.fol = built[ i ].fol; q.rank = built[ i ].rank; q.quarters = built[ i ].quarters; q.grow = Float32Array.from( built[ i ].meta.grow ); q.kind = KIND[ v.sp ] ?? 'leaf'; q.needles = SPECIES[ v.sp ].leaf?.tmpl === 3 || SPECIES[ v.sp ].leaf?.tmpl === 4; } ); lib.finalize( ctx );
  const placed = ahead ?? await plan( ctx, lib ), N = placed.count, V = lib.variants, t2 = performance.now();
  const swapH = opts.swapHeight ?? 250, imp = new ImpostorSet( lib, ( v ) => ! v.sp.noImpostor ); imp.bake( renderer, tex );
  for ( const v of V ) { const m = v.meta; v.H = m.height; v.R = m.radius; v.cy = imp.pa.array[ v.id ].x; v.half = Math.max( imp.pa.array[ v.id ].y, v.R ); v.swap = v.sp.noImpostor ? 1e9 : Math.max( v.sp.minSwap ?? 24, v.H * 677 / swapH, v.R * 2 * 812 / imp.tileWidth( v ) ); imp.pa.array[ v.id ].w = v.swap; v.sz = m.maxS * .8; v.low = v.sheet === 1; v.crownY = ( m.leafMin[ 1 ] + m.leafExt[ 1 ] / 2 ); v.crownH = m.leafExt[ 1 ] * .46; v.shut = Math.min( .95, ( m.solid ?? 0 ) * .95 ); v.back = 1 - .62 * sat( ( m.solid - .55 ) / .35 ); }

  // ( v.swap: the distance where the baked picture is as fine as the screen )

  // ---- trees in cell order: a cell is a range, big trees first, low plants after them
  const cellOf = ( x, z ) => { const i = Math.floor( ( x + HALF ) / CELL ) & ( NC - 1 ), j = Math.floor( ( z + HALF ) / CELL ) & ( NC - 1 ); return j * NC + i; };
  // per cell: [ start .. tallEnd ) trees over 4.2 m, [ .. mid ) lower ones on the same sheet of pictures, [ .. next start ) low plants on their own sheet
  const start = new Uint32Array( GRID + 1 ), tallEnd = new Uint32Array( GRID ), mid = new Uint32Array( GRID ), T = new Float32Array( N * 8 ); {
    const P = placed.data, sort = ( i ) => { const v = V[ P[ i * 8 + 5 ] ]; return v.low ? 2 : v.H * P[ i * 8 + 3 ] > 4.2 || v.sp.noImpostor ? 0 : 1; }, n = new Uint32Array( GRID * 3 ), where = new Uint32Array( N ); for ( let i = 0; i < N; i ++ ) n[ where[ i ] = cellOf( P[ i * 8 ], P[ i * 8 + 2 ] ) * 3 + sort( i ) ] ++;
    let at = 0; const next = new Uint32Array( GRID * 3 ); for ( let c = 0; c < GRID; c ++ ) { start[ c ] = at; for ( let k = 0; k < 3; k ++ ) { next[ c * 3 + k ] = at; at += n[ c * 3 + k ]; if ( k === 0 ) tallEnd[ c ] = at; if ( k === 1 ) mid[ c ] = at; } } start[ GRID ] = at;
    for ( let i = 0; i < N; i ++ ) { const o = next[ where[ i ] ] ++; T.set( P.subarray( i * 8, i * 8 + 8 ), o * 8 ); T[ o * 8 + 7 ] = 1; }
  }
  const cellY = new Float32Array( GRID * 2 ); for ( let c = 0; c < GRID; c ++ ) { let lo = 1e9, hi = - 1e9; for ( let i = start[ c ]; i < start[ c + 1 ]; i ++ ) { const m = V[ T[ i * 8 + 5 ] ].meta; lo = Math.min( lo, T[ i * 8 + 1 ] ); hi = Math.max( hi, T[ i * 8 + 1 ] + m.height * T[ i * 8 + 3 ] ); } cellY[ c * 2 ] = lo; cellY[ c * 2 + 1 ] = hi; }
  const ids = new Uint32Array( N ).map( ( _, i ) => i );
  const rings = []; for ( let j = - NC / 2; j < NC / 2; j ++ ) for ( let i = - NC / 2; i < NC / 2; i ++ ) rings.push( [ i, j, Math.hypot( i, j ) ] ); rings.sort( ( p, q ) => p[ 2 ] - q[ 2 ] ); const ringI = Int32Array.from( rings, ( q ) => q[ 0 ] ), ringJ = Int32Array.from( rings, ( q ) => q[ 1 ] ), ringD = Float32Array.from( rings, ( q ) => q[ 2 ] );

  // ---- meshes
  const leaves = [ 0, 1, 2, 3, 4 ].map( ( k ) => new DrawMesh( lib.leafGeometry( k ), lib.leafMaterial( k ), [ 'Tree leaves 0', 'Tree leaves 1', 'Tree leaves 2', 'Tree leaves close', 'Tree needles' ][ k ] ) ), bark = new DrawMesh( lib.barkGeometry(), lib.barkMaterial( tex ), 'Tree bark' );
  const sLeaf = lib.leafShadowMaterial(), sBark = lib.barkShadowMaterial(), shade = [ 0, 1, 2 ].map( ( i ) => ( { leaf: new DrawMesh( lib.leafGeometry( 2 ), sLeaf, 'Tree leaf shadow ' + i ), bark: new DrawMesh( lib.barkGeometry(), sBark, 'Tree bark shadow ' + i ) } ) );
  imp.draws( T, N );
  const group = []; for ( const m of [ ...leaves, bark ] ) { m.receiveShadow = m !== leaves[ 1 ] && m !== leaves[ 2 ]; m.castShadow = false; group.push( m ); }                    // middle and far leaves read the sun in the vertex stage
  shade.forEach( ( s, i ) => { for ( const m of [ s.leaf, s.bark ] ) { m.castShadow = true; m.layers.set( LAYER + i ); group.push( m ); } } ); imp.shade.layers.set( LAYER + 2 ); group.push( ...imp.main, imp.shade ); for ( const m of group ) scene.add( m );
  ctx.shadow?.lights?.forEach( ( l, i ) => { l.shadow.camera.layers.enable( LAYER + i ); } );
  const swapMax = V.reduce( ( s, v ) => Math.max( s, v.sp.noImpostor ? 0 : v.swap ), 0 ) * 1.35, NEAR = 1.55, nearMax = swapMax * NEAR;

  // ---- wind on the CPU, one sample per visible tree
  const W = new Float32Array( 4 ), noWind = ( x, z, t, k ) => { const g = .5 + .5 * Math.sin( ( x * .8 + z * .6 ) * .045 - t * .33 ), e = .5 + .5 * Math.sin( ( x * .6 - z * .8 ) * .11 - t * .71 + 1.7 ), s = ( .1 + .55 * g * g + .18 * e ); W[ k ] = .8 * s; W[ k + 1 ] = .6 * s; };
  const windAt = ( x, z, t, k ) => { const w = ctx.wind?.sample?.( x, z, t ); if ( w ) { const g = w.u * .13; W[ k ] = g * w.dx; W[ k + 1 ] = g * w.dz; } else noWind( x, z, t, k ); };

  const fr = new Frustum(), vp = new Matrix4(), I = lib.inst, right = new Vector3(), up = new Vector3(), sun = new Vector3(); let ni = 0; const stats = { giant: 0, near: 0, cards: 0, tris: 0, shadowTris: 0, px: 3, inst: 0, cpu: 0, warm: 0 };
  const visible = ( x, y, z, r ) => { const P = fr.planes; for ( let i = 0; i < 4; i ++ ) { const p = P[ i ], q = p.normal; if ( q.x * x + q.y * y + q.z * z + p.constant < - r ) return false; } return true; };
  const record = ( x, y, z, s, sy, cy, a, b, vid, tint, ls, top ) => { if ( ni >= lib.cap ) return - 1; const o = ni * 16; I[ o ] = x; I[ o + 1 ] = y; I[ o + 2 ] = z; I[ o + 3 ] = s; I[ o + 4 ] = sy; I[ o + 5 ] = cy; I[ o + 6 ] = a; I[ o + 7 ] = b; I[ o + 8 ] = W[ 0 ]; I[ o + 9 ] = W[ 1 ]; I[ o + 10 ] = W[ 2 ]; I[ o + 11 ] = W[ 3 ]; I[ o + 12 ] = vid; I[ o + 13 ] = tint; I[ o + 14 ] = ls; I[ o + 15 ] = top; return ni ++; };
  // a window [lo, hi) of ranks inside a run of n records of model v that starts at record base ( sorted by rank )
  const lower = ( R, i, j, r ) => { while ( i < j ) { const m = ( i + j ) >> 1; if ( R[ m ] < r ) i = m + 1; else j = m; } return i; };
  const emit = ( mesh, kind, v, base, n, lo, hi, inst ) => {
    if ( hi <= lo || hi <= 0 ) return; const K = LEAF_KIND[ kind ], R = v.rank; let s = lo <= 0 ? base : lower( R, base, base + n, lo * 65535 ); const e = hi >= 1 ? base + n : lower( R, s, base + n, hi * 65535 + 1 ); if ( v.sp.noImpostor ) stats.giant += ( e - s ) * K.I / 3;
    for ( ; s < e; s += K.n ) mesh.draw( Math.min( K.n, e - s ) * K.I, 1, 0, ( v.leafBase + s ) * K.K, inst );
  };
  // thick tubes from the round version, thin ones from the simple one, twigs below minR not at all
  const cutAt = ( t, r, all ) => { for ( let i = 0; i < t.length; i += 2 ) if ( t[ i ] <= r ) return t[ i + 1 ]; return all; };
  const barkDraw = ( mesh, v, hiR, minR, inst ) => { const h = v.bark[ 0 ], l = v.bark[ 1 ], a = hiR > 1.2 * ( v.meta.trunk || .3 ) ? 0 : cutAt( h.table, Math.max( hiR, minR ), h.count ), b0 = a ? cutAt( l.table, Math.max( hiR, minR ), l.count ) : 0, b1 = cutAt( l.table, minR, l.count ); if ( a ) mesh.draw( a, 1, h.first, h.base, inst ); if ( b1 > b0 ) mesh.draw( b1 - b0, 1, l.first + b0, l.base, inst ); };
  // which share of the leaves is enough when every leaf may be g times its size ( measured per model, see growTable )
  const LG = Math.log( GROW_STEP ), shareFor = ( v, g ) => { const T = v.grow, n = T.length - 1; if ( g <= 1 || n < 1 ) return 1; let i = 0; while ( i < n && T[ i + 1 ] <= g ) i ++; if ( i === n ) return Math.exp( LG * n ); return Math.exp( LG * ( i + Math.max( 0, g - T[ i ] ) / ( T[ i + 1 ] - T[ i ] ) ) ); };
  // Rough screen of what stands in front: near trees dim the cells behind their crowns, trees behind closed crowns get fewer leaves
  const OW = 48, OH = 27, occ = new Float32Array( OW * OH ), behind = ( x, y, z, r, h, opacity ) => {
    const e = vp.elements, w = e[ 3 ] * x + e[ 7 ] * y + e[ 11 ] * z + e[ 15 ]; if ( w < 1 ) return 1; const cx = ( ( e[ 0 ] * x + e[ 4 ] * y + e[ 8 ] * z + e[ 12 ] ) / w * .5 + .5 ) * OW, cy = ( .5 - ( e[ 1 ] * x + e[ 5 ] * y + e[ 9 ] * z + e[ 13 ] ) / w * .5 ) * OH, pr = camera.projectionMatrix.elements, rx = r * pr[ 0 ] / w * .5 * OW, ry = h * pr[ 5 ] / w * .5 * OH;
    const x0 = Math.max( 0, Math.floor( cx - rx ) ), x1 = Math.min( OW - 1, Math.floor( cx + rx ) ), y0 = Math.max( 0, Math.floor( cy - ry ) ), y1 = Math.min( OH - 1, Math.floor( cy + ry ) ); let t = 0, n = 0;
    for ( let j = y0; j <= y1; j ++ ) for ( let i = x0; i <= x1; i ++ ) { const u = ( i + .5 - cx ) / Math.max( rx, .5 ), v = ( j + .5 - cy ) / Math.max( ry, .5 ), q = 1 - u * u - v * v; if ( q <= 0 ) continue; const o = j * OW + i; n += q; t += occ[ o ] * q; occ[ o ] *= 1 - opacity * Math.min( 1, q * 1.6 ); } return n > 0 ? t / n : 1; };

  function drawTree( i, x, z, d, F ) {
    const o = i * 8, v = V[ T[ o + 5 ] ], s = T[ o + 3 ], y = T[ o + 1 ], yaw = T[ o + 4 ], sy = Math.sin( yaw ), cy = Math.cos( yaw ), tint = T[ o + 6 ], sz = v.sz * s; stats.near ++;
    windAt( x, z, u.time.value, 0 ); windAt( x, z, u.timePrev.value, 2 );
    const b = record( x, y, z, s, sy, cy, 0, 0, v.id, tint, 1, 2 ); if ( b < 0 ) return; const db = Math.max( 1, v.sp.noImpostor ? Math.hypot( x - ex, z - ez ) - 4 : d - v.half * s * .6 ); barkDraw( bark, v, db * .0075 / s, db / F * ( d > 25 ? 1 : .7 ) / s, b ); if ( ! v.count ) return;
    const seen = v.low || v.sp.noImpostor ? 1 : ( T[ o + 7 ] += ( behind( x, y + v.crownY * s, z, v.R * s * .72, v.crownH * s * .9, v.shut ) - T[ o + 7 ] ) * ( stats.warm < 20 ? 1 : .06 ) ), gone = ( 1 - sat( ( d / ( v.swap * s ) - .955 ) / .045 ) ) * ( .3 + .7 * Math.min( 1, seen * 4 ) ) * ( v.sp.noImpostor ? sat( ( 2040 - Math.max( Math.abs( x - ex ), Math.abs( z - ez ) ) ) / 140 ) : 1 );
    const PX = v.sp.noImpostor ? Math.min( d > 300 ? 1.7 : 2.3, stats.px ) : stats.px;                     // the giant never pays for a busy wood with leaves as big as doors
    const C = v.meta.clusters, g0 = PX * ( d - v.R * s * .4 ) / ( sz * F );
    if ( d > Math.max( 22, v.R * s * 2.4 ) && shareFor( v, g0 ) * gone < v.meta.far / v.count ) {
      const share = shareFor( v, g0 ), lx = ( ( ex - x ) * cy - ( ez - z ) * sy ) / d * .707, lz = ( ( ex - x ) * sy + ( ez - z ) * cy ) / d * .707;                                                  // towards the eye, in the frame of the tree
      for ( let q = 0; q < 4; q ++ ) { const a = v.quarters[ q ], n = v.quarters[ q + 1 ] - a; if ( n > 0 ) leafLod( v, a, n, share, gone * ( v.back + ( 1 - v.back ) * sat( ( q & 1 ? lx : - lx ) + ( q & 2 ? lz : - lz ) + .75 ) ), g0, d, sz, F, x, y, z, s, sy, cy, tint ); }
      return;
    }
    const hx = ( ex - x ) / d, hz = ( ez - z ) / d, outside = Math.hypot( ex - x, ez - z ) > v.R * s ? 1 : 0;
    for ( let k = 0; k < C.length; k ++ ) {
      const c = C[ k ], ax = ( c[ 2 ] * cy + c[ 4 ] * sy ) * s, az = ( c[ 4 ] * cy - c[ 2 ] * sy ) * s, cx = x + ax, cz = z + az, yy = y + c[ 3 ] * s, r = c[ 5 ] * s; if ( ! visible( cx, yy, cz, r ) ) continue;
      const dc = Math.max( .4, Math.hypot( cx - ex, yy - ey, cz - ez ) - r * .55 ), g = PX * dc / ( sz * F ), face = sat( ( ax * hx + az * hz ) / ( v.R * s ) * 1.6 + 1 );                     // the far side of a crown is seen through its near side
      leafLod( v, c[ 0 ], c[ 1 ], shareFor( v, g ), outside ? gone * ( v.back + ( 1 - v.back ) * face ) : gone, g, dc, sz, F, x, y, z, s, sy, cy, tint );
    }
  }
  function leafLod( v, base, n, share, part, g, d, sz, F, x, y, z, s, sy, cy, tint ) {
    const px = sz * F / d, top = share * part, a = top * sat( ( px - 13 * detail ) / ( 9 * detail ) ), b = top * sat( ( px - 4.4 ) / 2.2 ), ls = Math.min( v.grow[ v.grow.length - 1 ], Math.max( 1, g ) ) * ( v.sp.noImpostor ? 1 + .3 * sat( ( d - 60 ) / 200 ) : 1 );                  // far away the great crown closes
    const id = record( x, y, z, s, sy, cy, a, b, v.id, tint, ls, top >= 1 ? 2 : top ); if ( id < 0 ) return;
    if ( v.needles ) emit( leaves[ 4 ], 4, v, base, n, 0, a, id ); else { const c = top * sat( ( px - 48 ) / 30 ); emit( leaves[ 3 ], 3, v, base, n, 0, c, id ); emit( leaves[ 0 ], 0, v, base, n, c, a, id ); } emit( leaves[ 1 ], 1, v, base, n, a, b, id ); emit( leaves[ 2 ], 2, v, base, n, b, top, id );
  }
  let ex = 0, ey = 0, ez = 0, detail = 1;

  // Shadows. A leaf high above the ground throws a blurred patch as wide as its distance times the size of the sun, so casters far up the light need fewer and larger leaves. Crowns are many leaves deep; a third of the area already closes them.
  const FINE = [ 17, 13, 6 ];
  function shadows() {
    const S = ctx.shadow; if ( ! S?.lights ) return; sun.copy( u.sunDir.value ).normalize(); right.set( 0, 1, 0 ).cross( sun ).normalize(); up.copy( sun ).cross( right ); const tick = S._ready ? S._tick : S._tick + 1, Lc = imp.shade.list;
    for ( let k = 0; k < 3; k ++ ) {
      const due = ( tick + k ) % S.every[ k ] === 0 || stats.warm < 20; if ( ! due ) continue; const rad = S.radii[ k ]; shade[ k ].leaf.begin(); shade[ k ].bark.begin(); if ( k === 2 ) Lc.n = 0;
      const lean = Math.min( 9, Math.hypot( sun.x, sun.z ) / Math.max( .05, sun.y ) ), cells = Math.min( 10, Math.ceil( ( rad * 1.5 + 34 * Math.min( lean, k === 2 ? 5 : 9 ) ) / CELL ) + 1 ), ci = Math.floor( ex / CELL ), cj = Math.floor( ez / CELL );
      for ( let q = 0; q < ringD.length && ringD[ q ] <= cells; q ++ ) {
        const gi = ci + ringI[ q ], gj = cj + ringJ[ q ], c = ( ( gj + NC / 2 ) & ( NC - 1 ) ) * NC + ( ( gi + NC / 2 ) & ( NC - 1 ) ), e = k === 2 ? mid[ c ] : start[ c + 1 ];                 // low plants throw no shadow in the outer map: its texels are 20 cm
        for ( let i = start[ c ]; i < e; i ++ ) {
          const o = i * 8, v = V[ T[ o + 5 ] ], s = T[ o + 3 ], dx = wrapd( T[ o ] - ex ), dz = wrapd( T[ o + 2 ] - ez ), dy = T[ o + 1 ] + v.cy * s - ey, r = v.half * s;
          const lx = Math.abs( dx * right.x + dy * right.y + dz * right.z ), ly = Math.abs( dx * up.x + dy * up.y + dz * up.z ); if ( lx > rad + r || ly > rad + r ) continue;
          const along = dx * sun.x + dy * sun.y + dz * sun.z; if ( along < - rad * 1.4 - r ) continue;            // behind the ground seen from the sun
          if ( k === 2 && ! v.sp.noImpostor ) { const thin = ringD[ q ] > 1.6 && e - start[ c ] > 30; if ( thin && i & 1 ) continue; if ( Lc.n < Lc.cap ) Lc.ids[ Lc.n ++ ] = thin ? i + 0x1000000 : i; continue; }
          // the two inner maps are redrawn almost every frame, so they only need trees whose shadow ( from the crown down the light to the ground ) crosses the picture
          if ( k < 2 && stats.warm > 20 ) { const len = Math.min( 220, ( v.H * s + 8 ) / Math.max( .08, sun.y ) ), gap = r + 3 + .16 * Math.hypot( dx, dz ), P = fr.planes; let out = false; for ( let p = 0; p < 4; p ++ ) { const n = P[ p ].normal, a = n.x * ( ex + dx ) + n.y * ( ey + dy ) + n.z * ( ez + dz ) + P[ p ].constant, b = a - ( n.x * sun.x + n.y * sun.y + n.z * sun.z ) * len; if ( ( a > b ? a : b ) < - gap ) { out = true; break; } } if ( out ) continue; }
          castTree( i, v, dx, dz, s, k, rad, along );
        }
      }
      if ( stats.warm < 12 ) { for ( const m of [ shade[ k ].leaf, shade[ k ].bark ] ) if ( ! m.n ) m.draw( 6, 1, 0, 0, 0 ); if ( k === 2 && ! Lc.n && N ) Lc.ids[ Lc.n ++ ] = 0; }
      shade[ k ].leaf.end(); shade[ k ].bark.end(); stats[ 'cast' + k ] = shade[ k ].leaf.tris + shade[ k ].bark.tris; if ( k === 2 ) imp.flush( imp.shade );
    }
    stats.shadowTris = stats.cast0 / S.every[ 0 ] + stats.cast1 / S.every[ 1 ] + stats.cast2 / S.every[ 2 ];
  }
  function castTree( i, v, dx, dz, s, k, rad, along ) {
    const o = i * 8, x = ex + dx, y = T[ o + 1 ], z = ez + dz, yaw = T[ o + 4 ], sy = Math.sin( yaw ), cy = Math.cos( yaw ), S = shade[ k ], sz = v.sz * s, texel = rad / 1024, soft = Math.max( 0, along ) * .0093, off = 1 + Math.max( 0, Math.hypot( dx, dz ) - ( k ? 45 : 20 ) ) / ( k ? 50 : 25 );      // shadows that fall far from the walker need no detail
    // only the nearest map is redrawn every frame. In the others the leaves hold almost still, or their shadows would jump every third and every eighth frame
    windAt( x, z, u.time.value, 0 ); if ( k ) { const calm = k === 1 ? .12 : 0; W[ 0 ] *= calm; W[ 1 ] *= calm; } W[ 2 ] = W[ 0 ]; W[ 3 ] = W[ 1 ];
    const b = record( x, y, z, s, sy, cy, 0, 0, v.id, 0, 1, 2 ); if ( b < 0 ) return; barkDraw( S.bark, v, 9, Math.max( texel * ( v.count ? 2.2 : .6 ), soft * .45 ) * off / s, b ); if ( ! v.count ) return;
    const want = Math.max( texel * FINE[ k ], soft * 2 ) * off, ls = Math.min( v.grow[ v.grow.length - 1 ], Math.max( 1, want / sz ) ), share = Math.min( k ? .22 : .28, shareFor( v, ls ) ) * ( along > 25 && wood[ cellOf( x, z ) ] ? .6 : 1 );
    if ( share < v.meta.far / v.count && k ) { const id = record( x, y, z, s, sy, cy, 0, 0, v.id, 0, ls, share ); if ( id >= 0 ) for ( let q = 0; q < 4; q ++ ) emit( S.leaf, 2, v, v.quarters[ q ], v.quarters[ q + 1 ] - v.quarters[ q ], 0, share, id ); return; }
    const C = v.meta.clusters; for ( let q = 0; q < C.length; q ++ ) {
      const c = C[ q ], cx = dx + ( c[ 2 ] * cy + c[ 4 ] * sy ) * s, cz = dz + ( c[ 4 ] * cy - c[ 2 ] * sy ) * s, yy = y - ey + c[ 3 ] * s, r = c[ 5 ] * s;
      if ( Math.abs( cx * right.x + yy * right.y + cz * right.z ) > rad + r || Math.abs( cx * up.x + yy * up.y + cz * up.z ) > rad + r ) continue;
      const id = record( x, y, z, s, sy, cy, 0, 0, v.id, 0, ls, share ); if ( id >= 0 ) emit( S.leaf, 2, v, c[ 0 ], c[ 1 ], 0, share, id );
    }
  }

  const onCard = [ lib.leafS.value, ...lib.idx, ...Object.values( lib.barkAttr ) ];
  // the 46 MB file is read, its models are unpacked
  index = null;
  const tune = { budget: opts.budget ?? .72e6, px: 0 };
  // Land and woods hide what is behind them. For a cell more than 100 m away the line from the eye to its tree tops is followed over the ground; closed woods on the way count as high as two thirds of their crowns.
  const wood = new Float32Array( GRID ); for ( let c = 0; c < GRID; c ++ ) { let w = 0, h = 0, k = 0; for ( let i = start[ c ]; i < mid[ c ]; i ++ ) { const v = V[ T[ i * 8 + 5 ] ], s = T[ i * 8 + 3 ]; if ( v.sp.noImpostor || v.H * s < 9 ) continue; w += v.R * s * 1.5 * ( v.meta.solid ?? 0 ); h += v.H * s; k ++; } wood[ c ] = w / CELL > 8 ? h / k * .62 : 0; }
  const hid = new Uint8Array( GRID ), hidX = new Float32Array( GRID ).fill( 1e9 ), hidZ = new Float32Array( GRID ), hidY = new Float32Array( GRID ), ground = ctx.field?.world ? ctx.field.height : null; let looks = 0;
  const hidden = ( c, x, z, top, d ) => {
    if ( ! ground ) return false; const mx = ex - hidX[ c ], mz = ez - hidZ[ c ], far = mx * mx + mz * mz + ( ey - hidY[ c ] ) ** 2 * 4; if ( far < ( d > 500 ? 36 : 6 ) || ( far < 400 && looks > 160 ) ) return hid[ c ] === 1; looks ++; hidX[ c ] = ex; hidZ[ c ] = ez; hidY[ c ] = ey; hid[ c ] = 0;
    const dx = ( x - ex ) / d, dz = ( z - ez ) / d, k = ( top + 2 - ey ) / d; for ( let t = 45; t < d - CELL * .8; t *= 1.22 ) { const px = ex + dx * t, pz = ez + dz * t, w = t > 95 ? wood[ cellOf( px, pz ) ] : 0; if ( ey + k * t < ground( px, pz ) + w - 1.5 ) { hid[ c ] = 1; return true; } } return false; };
  const giants = []; for ( let i = 0; i < N; i ++ ) if ( V[ T[ i * 8 + 5 ] ].sp.noImpostor ) giants.push( i );
  const close = new Uint32Array( 3000 ), near2 = new Uint32Array( 1200 ), nearD = new Float32Array( 1200 );
  function update( dt ) {
    const t = performance.now(), F = u.fovScale.value || 677, q = ctx.quality?.trees ?? 1; ex = u.eye.value.x; ey = u.eye.value.y; ez = u.eye.value.z; detail = 1 / q; stats.warm ++; if ( stats.warm % 60 === 0 && onCard.length && ! forget( renderer, onCard ) ) onCard.length = 0; lib.shade?.update();
    fr.setFromProjectionMatrix( vp.multiplyMatrices( camera.projectionMatrix, camera.matrixWorldInverse ), camera.coordinateSystem, camera.reversedDepth );
    ni = 0; let nn = 0, nc = 0; looks = 0; stats.near = 0; for ( const m of leaves ) m.begin(); bark.begin(); const near = imp.near.list, farL = imp.far.list, low = imp.low.list; near.n = farL.n = low.n = 0; const ci = Math.floor( ex / CELL ), cj = Math.floor( ez / CELL ), smallFar = 420 * q;
    for ( let k = 0; k < ringD.length; k ++ ) {
      const gi = ci + ringI[ k ], gj = cj + ringJ[ k ], c = ( ( gj + NC / 2 ) & ( NC - 1 ) ) * NC + ( ( gi + NC / 2 ) & ( NC - 1 ) ), s0 = start[ c ], s1 = start[ c + 1 ]; if ( s0 === s1 ) continue;
      const mx = ( gi + .5 ) * CELL, mz = ( gj + .5 ) * CELL, y0 = cellY[ c * 2 ], y1 = cellY[ c * 2 + 1 ], my = ( y0 + y1 ) / 2; if ( ! visible( mx, my, mz, CELL * .71 + ( y1 - y0 ) / 2 + 12 ) ) continue; const dc = ringD[ k ] * CELL, m = mid[ c ]; if ( dc > 128 && hidden( c, mx, mz, y1, Math.hypot( mx - ex, mz - ez ) ) ) continue;
      if ( dc - CELL * 1.5 > nearMax ) {                                                                                       // far cells go in as whole ranges
        const m0 = dc < smallFar ? m : tallEnd[ c ]; if ( farL.n + m0 - s0 <= farL.cap ) { farL.ids.set( ids.subarray( s0, m0 ), farL.n ); farL.n += m0 - s0; }
        if ( dc < smallFar && low.n + s1 - m <= low.cap ) { low.ids.set( ids.subarray( m, s1 ), low.n ); low.n += s1 - m; } continue;
      }
      for ( let i = s0; i < s1; i ++ ) {
        const o = i * 8, v = V[ T[ o + 5 ] ]; if ( v.sp.noImpostor ) continue; const s = T[ o + 3 ], dx = wrapd( T[ o ] - ex ), dz = wrapd( T[ o + 2 ] - ez ), dy = T[ o + 1 ] + v.cy * s - ey, d2 = dx * dx + dz * dz + dy * dy, sw = v.swap * s;
        if ( ! visible( ex + dx, ey + dy, ez + dz, v.half * s * 1.15 ) ) continue;
        if ( d2 > sw * sw * .81 ) { if ( v.low ) { if ( low.n < low.cap ) low.ids[ low.n ++ ] = i; } else if ( d2 < sw * sw * NEAR * NEAR && nc < close.length ) close[ nc ++ ] = i; else if ( farL.n < farL.cap ) farL.ids[ farL.n ++ ] = i; }
        if ( d2 < sw * sw && nn < near2.length ) { near2[ nn ] = i; nearD[ nn ++ ] = d2; }
      }
    }
    // front to back: the nearest crowns first
    for ( let k = 1; k < nn; k ++ ) { const i = near2[ k ], d = nearD[ k ]; let j = k - 1; while ( j >= 0 && nearD[ j ] > d ) { near2[ j + 1 ] = near2[ j ]; nearD[ j + 1 ] = nearD[ j ]; j --; } near2[ j + 1 ] = i; nearD[ j + 1 ] = d; } occ.fill( 1 );
    for ( let k = 0; k < nn; k ++ ) { const i = near2[ k ]; drawTree( i, ex + wrapd( T[ i * 8 ] - ex ), ez + wrapd( T[ i * 8 + 2 ] - ez ), Math.max( .5, Math.sqrt( nearD[ k ] ) ), F ); }
    // the nearest cards get true depth, unless the crowns in front hide most of them
    for ( let k = 0; k < nc; k ++ ) { const i = close[ k ], o = i * 8, v = V[ T[ o + 5 ] ], s = T[ o + 3 ], open = behind( ex + wrapd( T[ o ] - ex ), T[ o + 1 ] + v.crownY * s, ez + wrapd( T[ o + 2 ] - ez ), v.R * s * .85, v.crownH * s, 0 ), l = open > .3 && near.n < near.cap ? near : farL; if ( l.n < l.cap ) l.ids[ l.n ++ ] = i; }
    stats.giant = 0; for ( let g = 0; g < giants.length; g ++ ) { const i = giants[ g ], o = i * 8, v = V[ T[ o + 5 ] ], s = T[ o + 3 ], dx = wrapd( T[ o ] - ex ), dz = wrapd( T[ o + 2 ] - ez ), dy = T[ o + 1 ] + v.cy * s - ey; if ( visible( ex + dx, ey + dy, ez + dz, v.half * s * 1.3 ) ) drawTree( i, ex + dx, ez + dz, Math.max( .5, Math.hypot( dx, dy, dz ) ), F ); }
    if ( stats.warm < 12 && N ) { for ( const m of [ ...leaves, bark ] ) if ( ! m.n ) m.draw( 6, 1, 0, 0, 0 ); for ( const m of imp.main ) if ( ! m.list.n ) m.list.ids[ m.list.n ++ ] = 0; }         // every pipeline is built behind the loading screen
    stats.tris = bark.tris; for ( const m of leaves ) { m.end(); stats.tris += m.tris; } bark.end(); for ( const m of imp.main ) imp.flush( m ); stats.cards = near.n + farL.n + low.n; stats.cardsNear = near.n;
    shadows(); stats.inst = ni; if ( ni ) { lib.instAttr.clearUpdateRanges(); lib.instAttr.addUpdateRange( 0, ni * 16 ); lib.instAttr.needsUpdate = true; }
    const target = tune.budget * q, over = ( stats.tris - stats.giant ) / target; stats.px = tune.px || Math.min( 10, Math.max( 2.4, stats.px * ( 1 + Math.min( .5, dt ) * ( over > 1 ? Math.min( 2, over - 1 ) * 1.2 : over < .85 ? - .25 : 0 ) ) ) );
    stats.cpu += ( performance.now() - t - stats.cpu ) * .05;
  }

  // ---------------------------------------------------------------- queries
  const cellList = new Uint32Array( 64 ), cellsNear = ( x, z, r ) => { const i0 = Math.floor( ( x - r ) / CELL ), i1 = Math.floor( ( x + r ) / CELL ), j0 = Math.floor( ( z - r ) / CELL ), j1 = Math.floor( ( z + r ) / CELL ); let n = 0; for ( let j = j0; j <= j1; j ++ ) for ( let i = i0; i <= i1; i ++ ) if ( n < 64 ) cellList[ n ++ ] = ( ( j + NC / 2 ) & ( NC - 1 ) ) * NC + ( ( i + NC / 2 ) & ( NC - 1 ) ); return n; };
  const around = ( x, z, r, fn ) => { const i0 = Math.floor( ( x - r ) / CELL ), i1 = Math.floor( ( x + r ) / CELL ), j0 = Math.floor( ( z - r ) / CELL ), j1 = Math.floor( ( z + r ) / CELL ); for ( let j = j0; j <= j1; j ++ ) for ( let i = i0; i <= i1; i ++ ) { const c = ( ( j + NC / 2 ) & ( NC - 1 ) ) * NC + ( ( i + NC / 2 ) & ( NC - 1 ) ); for ( let k = start[ c ]; k < start[ c + 1 ]; k ++ ) { const dx = wrapd( T[ k * 8 ] - x ), dz = wrapd( T[ k * 8 + 2 ] - z ); if ( dx * dx + dz * dz < r * r ) fn( k, x + dx, z + dz ); } } };

  // solid parts of plant i standing at ( x, z ), through sinks post( x, z, r, y0, y1, walk ) and box( x, z, hx, hz, yaw, y0, y1, walk )
  function solids( i, x, z, post, box ) {
    const o = i * 8, v = V[ T[ o + 5 ] ], s = T[ o + 3 ], yaw = T[ o + 4 ], y = T[ o + 1 ], c = Math.cos( yaw ), sn = Math.sin( yaw ), name = v.sp.name, m = v.meta;
    if ( m.solids ) { for ( let k = 0; k < m.solids.length; k ++ ) { const q = m.solids[ k ]; post( x + ( q[ 0 ] * c + q[ 1 ] * sn ) * s, z + ( q[ 1 ] * c - q[ 0 ] * sn ) * s, q[ 2 ] * s, y + q[ 3 ] * s, y + q[ 4 ] * s, !! q[ 5 ] && q[ 2 ] < 1.1 ); } return; }
    if ( name === 'log' ) { if ( box ) box( x, z, 3.25 * s, .26 * s, yaw, y - .3, y + .42 * s, true ); else for ( let k = - 5; k <= 5; k ++ ) post( x + k * .62 * c * s, z - k * .62 * sn * s, .3 * s, y - .3, y + .42 * s, true ); return; }
    if ( name === 'hedge' ) { if ( box ) box( x, z, 2.05 * s, .4 * s, yaw, y - 1, y + 2.1 * s, false ); else for ( let k = - 2; k <= 2; k ++ ) post( x + k * .85 * c * s, z - k * .85 * sn * s, .44 * s, y - 1, y + 2.1 * s, false ); return; }
    if ( name === 'yew' ) return post( x, z, 1.3 * s, y - 1, y + 15 * s, false );
    if ( name === 'stump' ) return post( x + ( m.trunkAt[ 0 ] * c + m.trunkAt[ 1 ] * sn ) * s, z + ( m.trunkAt[ 1 ] * c - m.trunkAt[ 0 ] * sn ) * s, .38 * s, y - 1, y + .62 * s, true );
    // stems, one post after the other where they lean. What is thinner than a wrist belongs to a bush: you push through it
    const P = m.posts ?? [ [ m.trunkAt[ 0 ], m.trunkAt[ 1 ], m.trunk * 1.05, - 1, m.height * .5 ] ]; for ( let k = 0; k < P.length; k ++ ) { const q = P[ k ]; if ( q[ 2 ] * s < .055 ) continue; post( x + ( q[ 0 ] * c + q[ 1 ] * sn ) * s, z + ( q[ 1 ] * c - q[ 0 ] * sn ) * s, q[ 2 ] * s, y + q[ 3 ] * s, y + q[ 4 ] * s, false ); }
  }
  const pool = []; let outList = null; const sink = ( x, z, r, y0, y1, walk ) => { const n = outList.length, q = pool[ n ] ??= { t: 0, x: 0, z: 0, r: 0, y0: 0, y1: 0, walk: false, mat: BARK }; q.x = x; q.z = z; q.r = r; q.y0 = y0; q.y1 = y1; q.walk = walk; outList.push( q ); };
  const trunksNear = ( x, z, out = [], r = 6 ) => { out.length = 0; outList = out; const R = r + 2, n = cellsNear( x, z, R ); for ( let q = 0; q < n; q ++ ) { const c = cellList[ q ]; for ( let i = start[ c ], e = start[ c + 1 ]; i < e; i ++ ) { const dx = wrapd( T[ i * 8 ] - x ), dz = wrapd( T[ i * 8 + 2 ] - z ); if ( dx * dx + dz * dz < R * R && ! V[ T[ i * 8 + 5 ] ].sp.noImpostor ) solids( i, x + dx, z + dz, sink ); } } for ( let g = 0; g < giants.length; g ++ ) { const i = giants[ g ], dx = wrapd( T[ i * 8 ] - x ), dz = wrapd( T[ i * 8 + 2 ] - z ); if ( dx * dx + dz * dz < 1200 ) solids( i, x + dx, z + dz, sink ); } return out; };

  // leaf area per volume from the baked grid of the model, softened between its cells
  const FO = { d: 0, density: 0, kind: 'leaf' }, folAt = ( v, x, y, z ) => { const m = v.meta, a = m.leafMin, e = m.leafExt, q = ( p, k ) => ( p - a[ k ] ) / e[ k ] * FOL - .5, fx = q( x, 0 ), fy = q( y, 1 ), fz = q( z, 2 ); if ( fx < - .5 || fy < - .5 || fz < - .5 || fx > FOL - .5 || fy > FOL - .5 || fz > FOL - .5 ) return 0; const c = ( p ) => Math.min( FOL - 1, Math.max( 0, p ) ), ix = Math.floor( fx ), iy = c( Math.round( fy ) ), iz = Math.floor( fz ), wx = fx - ix, wz = fz - iz, x0 = c( ix ), x1 = c( ix + 1 ), z0 = c( iz ), z1 = c( iz + 1 ), G = v.fol, o = iy * FOL; return ( ( G[ ( o + z0 ) * FOL + x0 ] * ( 1 - wx ) + G[ ( o + z0 ) * FOL + x1 ] * wx ) * ( 1 - wz ) + ( G[ ( o + z1 ) * FOL + x0 ] * ( 1 - wx ) + G[ ( o + z1 ) * FOL + x1 ] * wx ) * wz ) / 32; };
  const leavesOf = ( i, x, z, y ) => { const o = i * 8, v = V[ T[ o + 5 ] ]; if ( ! v.count ) return; const s = T[ o + 3 ], dx = wrapd( x - T[ o ] ) / s, dz = wrapd( z - T[ o + 2 ] ) / s, R = v.R; if ( dx * dx + dz * dz > R * R ) return; const c = Math.cos( T[ o + 4 ] ), sn = Math.sin( T[ o + 4 ] ), a = folAt( v, dx * c - dz * sn, ( y - T[ o + 1 ] ) / s, dx * sn + dz * c ); if ( a <= 0 ) return; const d = 1 - Math.exp( - a * PUSH[ v.kind ] ); if ( d > FO.d ) { FO.d = d; FO.kind = v.kind; } };
  const foliageAt = ( x, z, y ) => { FO.d = 0; FO.kind = 'leaf'; y ??= ctx.field.height( x, z ) + 1.2; const n = cellsNear( x, z, 13 ); for ( let q = 0; q < n; q ++ ) { const c = cellList[ q ]; for ( let i = start[ c ], e = start[ c + 1 ]; i < e; i ++ ) { const dx = wrapd( T[ i * 8 ] - x ), dz = wrapd( T[ i * 8 + 2 ] - z ); if ( dx * dx + dz * dz < 169 ) leavesOf( i, x, z, y ); } } for ( let g = 0; g < giants.length; g ++ ) leavesOf( giants[ g ], x, z, y ); FO.density = FO.d; return FO; };

  const canopyAt = ( x, z ) => { let a = 0; const n = cellsNear( x, z, 14 ); for ( let q = 0; q < n; q ++ ) { const c = cellList[ q ]; for ( let i = start[ c ], e = mid[ c ]; i < e; i ++ ) { const o = i * 8, dx = wrapd( T[ o ] - x ), dz = wrapd( T[ o + 2 ] - z ), v = V[ T[ o + 5 ] ], s = T[ o + 3 ], R = v.R * s * .92, d2 = dx * dx + dz * dz; if ( d2 < R * R && v.count && v.H * s > 3.5 ) a = 1 - ( 1 - a ) * ( 1 - .8 * Math.min( 1, 1.6 * ( 1 - Math.sqrt( d2 ) / R ) ) ); } } for ( let g = 0; g < giants.length; g ++ ) { const i = giants[ g ]; if ( ! V[ T[ i * 8 + 5 ] ].count ) continue; const d = Math.hypot( wrapd( T[ i * 8 ] - x ), wrapd( T[ i * 8 + 2 ] - z ) ); if ( d < 40 ) a = Math.max( a, .85 * Math.min( 1, ( 40 - d ) / 8 ) ); } return a; };
  const P0 = { x: 0, y: 0, z: 0, tree: - 1 }, perch = ( x, z, h = 6, reach = 45 ) => {
    // trees whose crown comes within reach. On open lawns there is often none: then the next tree within 28 m will do
    const ground = ctx.field.height( x, z ); for ( const R of [ reach, 28 ] ) { let best = 1e9; const n = cellsNear( x, z, R + 11 );
      for ( let q = 0; q < n; q ++ ) { const c0 = cellList[ q ]; for ( let i = start[ c0 ], e = mid[ c0 ]; i < e; i ++ ) { const o = i * 8, dx = wrapd( T[ o ] - x ), dz = wrapd( T[ o + 2 ] - z ), v = V[ T[ o + 5 ] ], s = T[ o + 3 ], Q = v.meta.perches; if ( ! Q.length || v.H * s < 3 || Math.hypot( dx, dz ) > R + v.R * s ) continue; const c = Math.cos( T[ o + 4 ] ), sn = Math.sin( T[ o + 4 ] );
        for ( let k = 0; k < Q.length; k ++ ) { const p = Q[ k ], px = x + dx + ( p[ 0 ] * c + p[ 2 ] * sn ) * s, pz = z + dz + ( p[ 2 ] * c - p[ 0 ] * sn ) * s, py = T[ o + 1 ] + p[ 1 ] * s, w = Math.hypot( px - x, pz - z ) + Math.abs( py - ground - h ) * 1.5; if ( w < best ) { best = w; P0.x = px; P0.z = pz; P0.y = py; P0.tree = i; } } } }
      if ( best < 1e9 ) return P0; if ( reach >= 28 ) break; } return null; };

  // the walker's colliders: trunks by tile when somebody comes near
  ctx.colliders?.addProvider?.( ( x0, z0, size, add ) => {
    const post = ( x, z, r, y0, y1, walk ) => add.circle( x, z, r, y0, y1, walk, BARK ), box = ( x, z, hx, hz, yaw, y0, y1, walk ) => add.box( x, z, hx, hz, yaw, y0, y1, walk, 0, BARK ), n = cellsNear( x0 + size / 2, z0 + size / 2, size / 2 - .01 );
    for ( let q = 0; q < n; q ++ ) { const c = cellList[ q ]; for ( let i = start[ c ]; i < start[ c + 1 ]; i ++ ) { const x = T[ i * 8 ], z = T[ i * 8 + 2 ]; if ( x >= x0 && x < x0 + size && z >= z0 && z < z0 + size && ! V[ T[ i * 8 + 5 ] ].sp.noImpostor ) solids( i, x, z, post, box ); } }
    for ( const i of giants ) solids( i, T[ i * 8 ], T[ i * 8 + 2 ], ( x, z, r, y0, y1, walk ) => { if ( x >= x0 && x < x0 + size && z >= z0 && z < z0 + size ) post( x, z, r, y0, y1, walk ); } );
  } );

  if ( ctx.colliders?.tiles && ! ctx.colliders.live?.length ) ctx.colliders.tiles.fill( 0 );                       // tiles looked at before the trees were known are asked again

  const api = { ways: placed.ways, tally: placed.tally, trunksNear, foliageAt, canopyAt, canopy: canopyAt, perch, around, trees: T, lib, count: N }; ctx.trees = api;
  const mod = { ...api, name: 'trees', update, imp, stats, tune, start, mid, meshes: group,
    dispose() { for ( const m of group ) { m.removeFromParent(); m.geometry.dispose(); } }, debug: { stats, times: { build: t1 - t0, place: t2 - t1, gpu: performance.now() - t2 } } };
  if ( ctx.flags?.dev ) console.log( `trees: ${ V.length } models ${ ( lib.leafCount / 1e6 ).toFixed( 2 ) }M leaves ${ ( lib.bytes / 1048576 ).toFixed( 0 ) } MB, cards ${ ( imp.bytes / 1048576 ).toFixed( 0 ) } MB, ${ N } placed. read ${ ( t1 - t0 ).toFixed( 0 ) } ( ${ grown } grown ) place ${ ( t2 - t1 ).toFixed( 0 ) } gpu ${ ( performance.now() - t2 ).toFixed( 0 ) } ms` );
  return mod;
}
