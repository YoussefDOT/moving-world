// GPU side of the trees: one leaf buffer, one bark geometry and one instance buffer for every species. Each mesh is one render object that issues many indirect draws.
// Leaves are records ( treegen.js ) expanded in the vertex stage. They are stored in random order, so any prefix is an even thinning: level of detail is continuous.
import * as THREE from 'three/webgpu';
import {
  Fn, If, ivec2, storage, uniformArray, uniform, attribute, vertexIndex, instanceIndex, uint, float, vec2, vec3, vec4, mix, smoothstep, sin, cos, max, min, abs, dot, cross, log2, exp2, normalize, length, clamp, select, step, fract, floor,
  unpackUnorm2x16, unpackUnorm4x8, unpackSnorm4x8, packUnorm2x16, packUnorm4x8, packSnorm4x8, overrideNodes, velocity, positionViewDirection, varying, cameraViewMatrix, positionPrevious, positionView, positionWorld, dFdx, dFdy, texture, inverseSqrt, sign, faceDirection,
} from 'three/tsl';
import { FoliageMaterial } from './foliage.js';
import { u } from '../core/uniforms.js';
import { LEAF_WORDS, BARK_UV } from './treegen.js';
import { NEUTRAL } from './treetint.js';

export const P_VEC = 10, MAX_DRAWS = 1536, CHUNK = 32768;
export const LAYER = 10;                                                     // shadow-only meshes live on layers 10, 11, 12 (one per clipmap level)
export const treeU = { windDirSway: uniform( 1 ), shadowReach: uniform( 190 ), light: uniform( 1 ), scatter: uniform( .055 ), size: uniform( 1 ) };

// A leaf costs what its corners carry to the rasteriser. So the vertex stage sends one position and a few packed words; view position, view direction and motion are worked out per pixel from that position.
const viewAt = ( p ) => cameraViewMatrix.mul( vec4( p, 1 ) );
class SwayVelocity extends THREE.Node {
  static get type() { return 'SwayVelocity'; }
  constructor( moved ) { super( 'vec2' ); this.moved = moved; this.updateType = THREE.NodeUpdateType.OBJECT; }
  update( frame ) { velocity.update( frame ); }                                     // keeps the shared matrices of three's velocity node in step
  setup() { const a = velocity.currentProjectionMatrix.mul( viewAt( positionWorld ) ), b = velocity.previousProjectionMatrix.mul( velocity.previousCameraViewMatrix.mul( vec4( positionWorld.add( this.moved ), 1 ) ) ); return a.xy.div( a.w ).sub( b.xy.div( b.w ) ); }
}
export const lightweight = ( moved ) => overrideNodes( [ [ positionView, () => viewAt( positionWorld ).xyz ], [ positionViewDirection, () => viewAt( positionWorld ).xyz.negate().normalize() ], [ velocity, () => new SwayVelocity( moved ) ] ] );
const octPack = ( n ) => { const k = n.div( abs( n.x ).add( abs( n.y ) ).add( abs( n.z ) ) ).toVar(), sg = vec2( select( k.x.greaterThanEqual( 0 ), 1, - 1 ), select( k.y.greaterThanEqual( 0 ), 1, - 1 ) ); return select( k.z.lessThan( 0 ), abs( k.yx ).oneMinus().mul( sg ), k.xy ).mul( .5 ).add( .5 ); };

// ---------------------------------------------------------------- leaf shapes: near 4 x 6 vertices, mid 2 x 4, far 1 x 4. (along, across, up, 0 base .. 1 tip) in units of the record size
// Two finer sets for what stands within a few metres: close ( broad leaves, 4 x 14, with veins and curl ) and needles ( conifers, 6 ribbons x 6, a comb of needles is cut out of them per pixel ).
// There the fourth number also carries the side - 1 .. 1 and, for ribbons, their length in twentieths: a + 2 ( side + 1 ) + 8 round( 20 length )
const VN = 24, VM = 8, VF = 4, VC = 56, VR = 36, VT = VN + VM + VF + VC + VR, FRUIT = 8, FRUIT_AT = .47;
const leaflet = ( o, t0, side, ang, len, w1, a1, w2, a2, up = 0, droop = .18 ) => {
  const c = Math.cos( ang ), s = Math.sin( ang ), P = ( a, w ) => [ t0 + ( a * c - w * s ) * len, side + ( a * s + w * c ) * len, up * a * len - droop * a * a * len + Math.abs( w ) * len * .22, a ];
  o.push( P( 0, 0 ), P( a1, - w1 ), P( a1, w1 ), P( a2, - w2 ), P( a2, w2 ), P( 1, 0 ) );
};
const kite = ( o, t0, side, ang, len, w, up = 0 ) => { const c = Math.cos( ang ), s = Math.sin( ang ), P = ( a, q ) => [ t0 + ( a * c - q * s ) * len, side + ( a * s + q * c ) * len, up * a * len + Math.abs( q ) * len * .2, a ]; o.push( P( 0, 0 ), P( .42, - w ), P( 1, 0 ), P( .42, w ) ); };
const vee = ( o, a0, a1, len, w, up = 0 ) => { const T = ( a ) => [ Math.cos( a ) * len, Math.sin( a ) * len, up * len, 1 ]; o.push( [ 0, - w, 0, .1 ], T( a0 ), [ 0, w, 0, .1 ], T( a1 ) ); };
const pack4 = ( a, x, len = 0 ) => Math.min( a, .999 ) + 2 * ( x + 1 ) + 8 * Math.round( len * 20 );
// a broad leaf in four rows of three: folded along the midrib, bent over its length. k moves the widest place ( below 1: towards the stalk )
const ROWS = [ .15, .37, .62, .85 ], broad = ( o, t0, side, ang, len, W, k, droop = .3, up = 0, fold = .42 ) => {
  const c = Math.cos( ang ), s = Math.sin( ang ), P = ( a, x ) => { const q = W * Math.pow( Math.max( 0, Math.sin( Math.PI * Math.pow( a, k ) ) ), .72 ), w = x * q; return [ t0 + ( a * c - w * s ) * len, side + ( a * s + w * c ) * len, ( up * a - droop * a * a + Math.abs( w ) * fold ) * len, pack4( a, x ) ]; };
  o.push( P( 0, 0 ) ); for ( const a of ROWS ) for ( const x of [ - 1, 0, 1 ] ) o.push( P( a, x ) ); o.push( P( 1, 0 ) ); };
// a needled twig: a flat ribbon from p along A ( az = angle in the plane of the spray, el = over it ), turned round itself by roll
const ribbon = ( o, p, az, el, len, hw, roll, droop = 0 ) => {
  const A = [ Math.cos( az ) * Math.cos( el ), Math.sin( az ) * Math.cos( el ), Math.sin( el ) ], F = [ - Math.sin( az ), Math.cos( az ), 0 ], U = [ - Math.cos( az ) * Math.sin( el ), - Math.sin( az ) * Math.sin( el ), Math.cos( el ) ], c = Math.cos( roll ), s = Math.sin( roll );
  const P = ( a, x, k = 1 ) => { const v = [ 0, 1, 2 ].map( ( i ) => p[ i ] + A[ i ] * a * len + ( F[ i ] * c + U[ i ] * s ) * x * hw * k ); v[ 2 ] -= droop * a * a * len; v.push( pack4( a, x, len ) ); return v; };
  o.push( P( 0, 0 ), P( .07, - 1 ), P( .07, 1 ), P( .78, - 1, .9 ), P( .78, 1, .9 ), P( 1, 0 ) ); };
// one round fruit from four lunes, hanging under its record. rows: heights at which it has corners
const lunes = ( o, rows, cols, w ) => { const r = .32; for ( let i = 0; i < 4; i ++ ) { const P = ( a, x ) => { const h = Math.PI * a, f = i * Math.PI / 2 + x * Math.PI / 4; return [ FRUIT_AT - r * Math.cos( h ), r * Math.sin( h ) * Math.cos( f ), r * Math.sin( h ) * Math.sin( f ), w( a, x ) ]; }; o.push( P( 0, 0 ) ); for ( const a of rows ) for ( const x of cols ) o.push( P( a, x ) ); o.push( P( 1, 0 ) ); } };
// two slim triangles that share the stalk: reads as two leaves, costs as much as one
const twin = ( o, a0, a1, len, w ) => { const T = ( a ) => [ Math.cos( a ) * len, Math.sin( a ) * len, .1 * len, 1 ]; o.push( [ .06, - w, 0, .1 ], T( a0 ), [ .06, w, 0, .1 ], T( a1 ) ); };
function shapes() {
  const S = []; let o;
  const add = ( near, mid, far, close, needles ) => { o = []; for ( const [ fn, n ] of [ [ near, VN ], [ mid, VM ], [ far, VF ], [ close, VC ], [ needles, VR ] ] ) { const at = o.length; if ( fn ) fn( o ); else while ( o.length < at + n ) o.push( [ 0, 0, 0, 0 ] ); if ( o.length - at !== n ) throw new Error( 'leaf shape ' + S.length + ' has ' + ( o.length - at ) + ' corners, not ' + n ); } S.push( o ); };
  add( ( o ) => { leaflet( o, .02, 0, - .95, .5, .36, .27, .27, .64 ); leaflet( o, .2, 0, .85, .52, .36, .27, .27, .64 ); leaflet( o, .4, 0, - .62, .5, .35, .28, .26, .66 ); leaflet( o, .52, 0, .22, .54, .35, .28, .26, .66 ); }, ( o ) => { kite( o, .0, 0, - .55, .8, .4 ); kite( o, .25, 0, .42, .8, .4 ); }, ( o ) => kite( o, 0, 0, 0, 1.05, .5 ), ( o ) => { broad( o, .02, 0, - .95, .5, .37, .62 ); broad( o, .2, 0, .85, .52, .37, .62, .24 ); broad( o, .4, 0, - .62, .5, .36, .62, .34 ); broad( o, .52, 0, .22, .54, .36, .62, .26 ); } );       // 0 linden, broad
  add( ( o ) => { leaflet( o, 0, 0, - .34, .6, .075, .3, .062, .62, 0, .2 ); leaflet( o, .2, 0, .3, .6, .075, .3, .062, .62, 0, .2 ); leaflet( o, .42, 0, - .26, .58, .075, .3, .062, .62, 0, .2 ); leaflet( o, .62, 0, .2, .56, .075, .3, .06, .62, 0, .2 ); }, ( o ) => { kite( o, 0, 0, - .28, .9, .085 ); kite( o, .3, 0, .22, .9, .085 ); }, ( o ) => twin( o, .2, - .26, 1.25, .085 ), ( o ) => { broad( o, 0, 0, - .34, .6, .078, .78, .3 ); broad( o, .2, 0, .3, .6, .078, .78, .36 ); broad( o, .42, 0, - .26, .58, .078, .78, .3 ); broad( o, .62, 0, .2, .56, .076, .78, .38 ); } );   // 1 willow
  add( ( o ) => { leaflet( o, .05, 0, - 1, .42, .4, .2, .27, .56 ); leaflet( o, .28, 0, .95, .42, .4, .2, .27, .56 ); leaflet( o, .5, 0, - .8, .4, .4, .2, .27, .56 ); leaflet( o, .66, 0, .2, .42, .4, .2, .27, .56 ); }, ( o ) => { kite( o, .05, 0, - .75, .62, .38 ); kite( o, .4, 0, .5, .62, .38 ); }, ( o ) => kite( o, 0, 0, 0, 1, .4 ), ( o ) => { broad( o, .05, 0, - 1, .42, .40, .52 ); broad( o, .28, 0, .95, .42, .40, .52, .22 ); broad( o, .5, 0, - .8, .4, .40, .52, .3 ); broad( o, .66, 0, .2, .42, .40, .52, .2 ); } );                                          // 2 birch
  add( null, ( o ) => { vee( o, .30, - .10, .92, .052, .24 ); vee( o, .08, - .32, .88, .052, - .22 ); }, ( o ) => vee( o, .42, - .42, .98, .11 ), null,
    ( o ) => { for ( let i = 0; i < 3; i ++ ) ribbon( o, [ .04, 0, 0 ], 0, 0, .88 - i * .05, .185, .3 + i * Math.PI / 3 ); for ( let i = 0; i < 3; i ++ ) { const f = i * 2.09 + .5; ribbon( o, [ .10 + i * .10, 0, 0 ], Math.cos( f ) * .62, Math.sin( f ) * .62, .52, .150, f ); } } );   // 3 pine tuft
  add( null, ( o ) => { twin( o, .10, - .42, .98, .048 ); o.push( [ .26, - .044, 0, .3 ], [ .88, .40, - .02, 1 ], [ .26, .044, 0, .3 ], [ 1, - .10, - .06, 1 ] ); }, ( o ) => twin( o, .24, - .24, 1.02, .095 ), null,
    ( o ) => { ribbon( o, [ 0, 0, 0 ], 0, .06, 1, .058, .15, .16 ); [ [ .10, .92, .50 ], [ .22, - .88, .52 ], [ .38, .80, .44 ], [ .52, - .76, .38 ], [ .67, .66, .28 ] ].forEach( ( [ t, a, l ], i ) => ribbon( o, [ t, 0, .03 * t ], a, .10, l, .055, i & 1 ? .45 : - .4, .26 ) ); } );   // 4 spruce, yew and juniper sprays
  add( ( o ) => { leaflet( o, 0, 0, - 1.15, .62, .2, .42, .17, .66 ); leaflet( o, 0, 0, - .42, .92, .21, .45, .17, .7 ); leaflet( o, 0, 0, .42, .92, .21, .45, .17, .7 ); leaflet( o, 0, 0, 1.15, .62, .2, .42, .17, .66 ); }, ( o ) => { kite( o, 0, 0, - .5, .88, .36 ); kite( o, 0, 0, .5, .88, .36 ); }, ( o ) => kite( o, 0, 0, 0, 1, .52 ), ( o ) => { broad( o, 0, 0, - 1.15, .62, .205, .86, .3 ); broad( o, 0, 0, - .42, .92, .215, .86, .26 ); broad( o, 0, 0, .42, .92, .215, .86, .26 ); broad( o, 0, 0, 1.15, .62, .205, .86, .3 ); } );      // 5 maple
  add( ( o ) => { leaflet( o, .0, 0, - .9, .46, .26, .34, .27, .7 ); leaflet( o, .18, 0, .85, .48, .26, .34, .27, .7 ); leaflet( o, .4, 0, - .55, .46, .26, .34, .27, .7 ); leaflet( o, .52, 0, .25, .5, .26, .34, .27, .7 ); }, ( o ) => { kite( o, 0, 0, - .52, .78, .34 ); kite( o, .26, 0, .4, .78, .34 ); }, ( o ) => kite( o, 0, 0, 0, 1, .44 ), ( o ) => { broad( o, .0, 0, - .9, .46, .29, 1, .26 ); broad( o, .18, 0, .85, .48, .29, 1, .32 ); broad( o, .4, 0, - .55, .46, .29, 1, .24 ); broad( o, .52, 0, .25, .5, .29, 1, .3 ); } );             // 6 oak, hawthorn, small leaves
  add( ( o ) => { for ( let i = 0; i < 4; i ++ ) leaflet( o, .5, 0, .5 + i * 1.571, .5, .36, .36, .34, .76, .5, .1 ); }, ( o ) => { kite( o, .02, 0, .1, .95, .5 ); kite( o, .5, .45, - 1.5, .95, .46 ); }, ( o ) => kite( o, 0, 0, 0, 1.05, .56 ), ( o ) => { for ( let i = 0; i < 4; i ++ ) broad( o, .5, 0, .5 + i * 1.571, .5, .37, 1.15, .3, .62, .3 ); } );                                            // 7 blossom cluster
  add( ( o ) => lunes( o, [ .3, .7 ], [ - 1, 1 ], ( a ) => a ), ( o ) => { for ( const f of [ 0, 1 ] ) o.push( [ .15, 0, 0, 0 ], [ FRUIT_AT, f ? 0 : - .32, f ? - .32 : 0, .5 ], [ .79, 0, 0, 1 ], [ FRUIT_AT, f ? 0 : .32, f ? .32 : 0, .5 ] ); }, ( o ) => o.push( [ .15, 0, 0, 0 ], [ FRUIT_AT, - .3, .1, .5 ], [ .79, 0, 0, 1 ], [ FRUIT_AT, .3, - .1, .5 ] ), ( o ) => lunes( o, [ .18, .39, .61, .82 ], [ - 1, 0, 1 ], pack4 ) );   // 8 fruit
  return new Float32Array( S.flat( 2 ) );
}
const IDX_N = [ 0, 1, 2, 1, 3, 4, 1, 4, 2, 3, 5, 4 ], IDX_Q = [ 0, 1, 2, 0, 2, 3 ], IDX_C = [ 0, 1, 2, 0, 2, 3, ...[ 1, 4, 7 ].flatMap( ( a ) => [ a, a + 3, a + 4, a, a + 4, a + 1, a + 1, a + 4, a + 5, a + 1, a + 5, a + 2 ] ), 10, 13, 11, 11, 13, 12 ];
const indexFor = ( unit, per, groups, n ) => { const a = new Uint32Array( unit.length * groups * n ); let k = 0; for ( let i = 0; i < n; i ++ ) for ( let g = 0; g < groups; g ++ ) for ( const v of unit ) a[ k ++ ] = i * per * groups + g * per + v; return new THREE.BufferAttribute( a, 1 ); };
// 0 near, 1 middle, 2 far, 3 close broad leaves, 4 needles. n = how many records one draw of this kind can take
export const LEAF_KIND = [ { K: VN, T0: 0, I: 48, n: CHUNK }, { K: VM, T0: VN, I: 12, n: CHUNK }, { K: VF, T0: VN + VM, I: 6, n: CHUNK }, { K: VC, T0: VN + VM + VF, I: 192, n: 4096 }, { K: VR, T0: VN + VM + VF + VC, I: 72, n: 8192 } ];

export const unpackTint = ( t ) => vec3( fract( t.div( 64 ) ), fract( floor( t.div( 64 ) ).div( 64 ) ), floor( t.div( 4096 ) ).div( 64 ) ).mul( 1.35 * 64 / 63 );
export const octDecode = ( e ) => { const f = e.mul( 2 ).sub( 1 ).toVar(), z = float( 1 ).sub( abs( f.x ) ).sub( abs( f.y ) ).toVar(), t = z.negate().clamp( 0, 1 ).toVar(); return normalize( vec3( f.x.sub( t.mul( select( f.x.greaterThanEqual( 0 ), float( 1 ), float( - 1 ) ) ) ), f.y.sub( t.mul( select( f.y.greaterThanEqual( 0 ), float( 1 ), float( - 1 ) ) ) ), z ) ); };

// Sun light read from the shadow clipmap once per leaf corner. Small leaves need no more, it costs a fraction of a filtered read per pixel, and there is nothing in it that can shimmer.
export class SunShade {
  constructor( ctx ) { this.ctx = ctx; this.maps = [ 0, 1, 2 ].map( () => texture( new THREE.DepthTexture( 1, 1, THREE.FloatType ) ) ); this.mats = [ 0, 1, 2 ].map( () => uniform( new THREE.Matrix4() ) ); this.on = uniform( 0 ); this.reversed = ctx.renderer.reversedDepthBuffer !== false; }
  update() { const l = this.ctx.shadow?.lights; if ( ! l ) return; this.ctx.shadow.advance?.(); let ok = 1; for ( let i = 0; i < 3; i ++ ) { const t = l[ i ].shadow.map?.depthTexture; if ( t ) { if ( this.maps[ i ].value !== t ) this.maps[ i ].value = t; this.mats[ i ].value.copy( l[ i ].shadow.matrix ); } else ok = 0; } this.on.value = ok; }
  at( p ) {
    const vis = float( 1 ).toVar(), done = this.on.lessThan( .5 ).toVar();
    this.maps.forEach( ( map, i ) => { If( done.not(), () => { const c = this.mats[ i ].mul( vec4( p, 1 ) ).xyz.toVar(); If( abs( c.xy.sub( .5 ) ).lessThan( i === 2 ? .49 : .465 ).all(), () => {
      const q = vec2( c.x, c.y.oneMinus() ).mul( vec2( map.size() ) ).sub( .5 ).toVar(), b = floor( q ).toVar(), f = q.sub( b ).toVar(), s = ( x, y ) => { const d = map.load( ivec2( b ).add( ivec2( x, y ) ) ).r; return this.reversed ? step( d, c.z ) : step( c.z, d ); };
      vis.assign( mix( mix( s( 0, 0 ), s( 1, 0 ), f.x ), mix( s( 0, 1 ), s( 1, 1 ), f.x ), f.y ) ); done.assign( true ); } ); } ); } );
    return vis;
  }
  // The share of sun over a disc r metres wide, from n looks. A single look sits among moving leaf shadows and answers yes or no: a whole far tree flashed each time a map was redrawn.
  soft( p, r, n ) {
    const vis = float( 1 ).toVar(), done = this.on.lessThan( .5 ).toVar(), radii = this.ctx.shadow.radii;
    this.maps.forEach( ( map, i ) => { If( done.not(), () => { const c = this.mats[ i ].mul( vec4( p, 1 ) ).xyz.toVar(), k = float( r ).div( 2 * radii[ i ] ).toVar(); If( abs( c.xy.sub( .5 ) ).add( k ).lessThan( i === 2 ? .49 : .465 ).all(), () => {
      const q = vec2( c.x, c.y.oneMinus() ).toVar(), size = vec2( map.size() ).toVar(), sum = float( 0 ).toVar();
      for ( let j = 0; j < n; j ++ ) { const a = j * 2.3999632 + .6, e = Math.sqrt( ( j + .5 ) / n ), d = map.load( ivec2( q.add( vec2( Math.cos( a ) * e, Math.sin( a ) * e ).mul( k ) ).mul( size ) ) ).r; sum.addAssign( this.reversed ? step( d, c.z ) : step( c.z, d ) ); }
      vis.assign( sum.div( n ) ); done.assign( true ); } ); } ); } );
    return vis;
  }
}

// ---------------------------------------------------------------- draws: a mesh with a growing list of indirect draws
export class DrawMesh extends THREE.Mesh {
  constructor( geometry, material, name ) {
    super( geometry, material ); this.name = name; this.frustumCulled = false; this.args = new Uint32Array( MAX_DRAWS * 5 ); this.attr = new THREE.IndirectStorageBufferAttribute( this.args, 1 ); this.offsets = []; geometry.setIndirect( this.attr, this.offsets ); this.n = 0; this.matrixAutoUpdate = false; this.tris = 0; this.verts = 0;
  }
  begin() { this.n = 0; this.tris = 0; }
  draw( count, instances, first, baseVertex, firstInstance ) {
    if ( this.n >= MAX_DRAWS || count <= 0 || instances <= 0 ) return; const o = this.n ++ * 5, a = this.args; a[ o ] = count; a[ o + 1 ] = instances; a[ o + 2 ] = first; a[ o + 3 ] = baseVertex; a[ o + 4 ] = firstInstance; this.tris += count / 3 * instances;
  }
  end() { const o = this.offsets, n = this.n; while ( o.length < n ) o.push( o.length * 20 ); o.length = n; this.visible = n > 0; if ( n ) { this.attr.clearUpdateRanges(); this.attr.addUpdateRange( 0, n * 5 ); this.attr.needsUpdate = true; } }
}

export class TreeLib {

  constructor() { this.variants = []; this.byKey = new Map(); }
  add( key, sp, g ) { const v = { key, sp, g, id: this.variants.length, meta: g.meta, count: g.count }; this.variants.push( v ); this.byKey.set( key, v ); return v; }

  finalize( ctx, { instances = 9000 } = {} ) {
    this.shade = ctx.shadow ? new SunShade( ctx ) : null;
    const V = this.variants; let nl = 0, nv = 0, ni = 0;
    for ( const v of V ) { v.leafBase = nl; nl += v.meta.records; v.bark = v.g.bark.map( ( b ) => { const r = { base: nv, first: ni, count: b.index.length, table: b.table }; nv += b.pos.length / 4; ni += b.index.length; return r; } ); }
    const L = new Uint32Array( nl * LEAF_WORDS ), pos = new Uint16Array( nv * 4 ), nor = new Int8Array( nv * 4 ), uv = new Uint16Array( nv * 4 ), wind = new Uint8Array( nv * 4 ), idx = new Uint32Array( ni );
    this.params = uniformArray( Array.from( { length: V.length * P_VEC }, () => new THREE.Vector4() ) );
    for ( const v of V ) {
      L.set( v.g.leaves, v.leafBase * LEAF_WORDS ); v.g.bark.forEach( ( b, i ) => { const r = v.bark[ i ]; pos.set( b.pos, r.base * 4 ); nor.set( b.nor, r.base * 4 ); uv.set( b.uv, r.base * 4 ); wind.set( b.wind, r.base * 4 ); idx.set( b.index, r.first ); } );
      const p = this.params.array, o = v.id * P_VEC, s = v.sp, m = v.meta, lf = s.leaf;
      p[ o ].set( ...m.leafMin, v.leafBase ); p[ o + 1 ].set( ...m.leafExt, m.maxS ); p[ o + 2 ].set( ...s.col[ 0 ], lf?.tmpl ?? 0 ); p[ o + 3 ].set( ...s.col[ 1 ], Math.max( 1, v.count ) );
      p[ o + 4 ].set( ...s.through ); p[ o + 5 ].set( m.height, s.sway ?? 1, s.flutter ?? 1, s.gloss ?? .4 ); p[ o + 6 ].set( ...( s.barkCol ?? [ 1, 1, 1 ] ), s.bark ?? 1 ); p[ o + 7 ].set( m.radius, s.moss ?? .5, s.dome ?? .55, s.fruit?.share ?? 0 ); p[ o + 8 ].set( ...m.barkMin, s.fruit?.size ?? 0 ); p[ o + 9 ].set( ...m.barkExt, s.fruit?.hue ?? s.glow ?? 0 );
      v.g = null;
    }
    this.leafCount = nl; this.leafS = storage( new THREE.StorageBufferAttribute( L, 2 ), 'uvec2', nl * 3 ).toReadOnly();
    const T = shapes(); this.tmplS = storage( new THREE.StorageBufferAttribute( T, 4 ), 'vec4', T.length / 4 ).toReadOnly();
    this.cap = instances; this.inst = new Float32Array( instances * 16 ); this.instAttr = new THREE.StorageBufferAttribute( this.inst, 4 ); this.instAttr; this.instS = storage( this.instAttr, 'vec4', instances * 4 ).toReadOnly();
    this.idx = [ indexFor( IDX_N, 6, 4, CHUNK ), indexFor( IDX_Q, 4, 2, CHUNK ), indexFor( IDX_Q, 4, 1, CHUNK ), indexFor( IDX_C, 14, 4, LEAF_KIND[ 3 ].n ), indexFor( IDX_N, 6, 6, LEAF_KIND[ 4 ].n ) ]; this.dummy = new THREE.BufferAttribute( new Float32Array( 12 ), 3 );
    this.barkAttr = { position: new THREE.BufferAttribute( pos, 4, true ), normal: new THREE.BufferAttribute( nor, 4, true ), bk: new THREE.BufferAttribute( uv, 4, true ), wd: new THREE.BufferAttribute( wind, 4, true ), index: new THREE.BufferAttribute( idx, 1 ) };
    this.bytes = L.byteLength + pos.byteLength + nor.byteLength + uv.byteLength + wind.byteLength + idx.byteLength + this.idx.reduce( ( s, a ) => s + a.array.byteLength, 0 );
  }

  leafGeometry( kind ) { const g = new THREE.BufferGeometry(); g.setAttribute( 'position', this.dummy ); g.setIndex( this.idx[ kind ] ); return g; }
  barkGeometry() { const g = new THREE.BufferGeometry(), a = this.barkAttr; g.setAttribute( 'position', a.position ); g.setAttribute( 'normal', a.normal ); g.setAttribute( 'bk', a.bk ); g.setAttribute( 'wd', a.wd ); g.setIndex( a.index ); return g; }
  param( id, k ) { return this.params.element( id.mul( uint( P_VEC ) ).add( uint( k ) ) ); }

  // Instance: 0 position, scale   1 sin yaw, cos yaw, window a, window b   2 wind now x,z, wind before x,z   3 variant, tint (rgb 6 bit each), leaf scale, fade top
  instance() { const ii = instanceIndex.mul( uint( 4 ) ).toVar(), e = ( k ) => this.instS.element( ii.add( uint( k ) ) ).toVar(); return [ e( 0 ), e( 1 ), e( 2 ), e( 3 ) ]; }

  still( id ) { return [ vec4( 0, 0, 0, 1 ), vec4( 0, 1, 0, 1 ), vec4( 0 ), vec4( float( id ), NEUTRAL, 1, 2 ) ]; }

  // Displacement of a point of the tree. Weights are continuous along the branches, so nothing tears.
  sway( w2, t, y, H, amp, w, f ) {
    const h = y.div( H ).clamp( 0, 1.2 ), g = length( w2 ).toVar(), a = t.mul( 1.55 ).add( w.x.mul( 6.283 ) ).add( f ).toVar(), b = t.mul( 2.35 ).add( w.z.mul( 6.283 ) ).add( f.mul( 1.7 ) ).sub( w.w.mul( 2.6 ) ).toVar();
    const trunk = w2.mul( H.mul( .010 ) ).mul( h.mul( h ) ).mul( sin( t.mul( .85 ).add( f ) ).mul( .3 ).add( 1 ) );
    const limb = w.y.mul( g.mul( .16 ).add( .012 ) ).mul( amp ), twig = w.w.mul( g.mul( .2 ).add( .018 ) ).mul( amp );
    const dir = w2.div( g.add( .001 ) );
    return vec3( trunk.x.add( dir.x.mul( limb.mul( sin( a ).mul( .6 ).add( g.mul( .9 ) ) ) ) ).add( dir.x.mul( sin( b ) ).add( cos( b.mul( .83 ) ).mul( .5 ) ).mul( twig ) ).add( dir.x.mul( twig ).mul( g ).mul( 1.2 ) ),
      limb.mul( sin( a.mul( 1.13 ).add( 1.3 ) ) ).mul( .45 ).sub( twig.mul( sin( b.mul( 1.1 ) ) ).mul( .25 ) ),
      trunk.y.add( dir.y.mul( limb.mul( sin( a ).mul( .6 ).add( g.mul( .9 ) ) ) ) ).add( dir.y.mul( sin( b ) ).sub( cos( b.mul( .83 ) ).mul( .5 ) ).mul( twig ) ).add( dir.y.mul( twig ).mul( g ).mul( 1.2 ) ) );
  }

  leafVertex( kind, shadow, V = null, bake = null ) {
    const { K, T0 } = LEAF_KIND[ kind ], fine = kind >= 3, near = kind === 0 || fine;
    return Fn( ( builder ) => {
      const lid = vertexIndex.div( uint( K ) ).toVar(), cn = vertexIndex.sub( lid.mul( uint( K ) ) ).toVar(), [ i0, i1, i2, i3 ] = bake ? this.still( bake.id ) : this.instance(), id = uint( i3.x ).toVar();
      const p0 = this.param( id, 0 ).toVar(), p1 = this.param( id, 1 ).toVar(), p2 = this.param( id, 2 ).toVar(), p3 = this.param( id, 3 ).toVar(), p5 = this.param( id, 5 ).toVar(), l3 = lid.mul( uint( 3 ) );
      const A = this.leafS.element( l3 ).toVar(), B = this.leafS.element( l3.add( uint( 1 ) ) ).toVar(), C = this.leafS.element( l3.add( uint( 2 ) ) ).toVar();
      const xy = unpackUnorm2x16( A.x ), z = unpackUnorm2x16( A.y ).x, sa = unpackUnorm4x8( A.y ).toVar(), fr = unpackUnorm4x8( B.x ).toVar(), w = unpackUnorm4x8( B.y ).toVar(), vis = unpackUnorm4x8( C.x ).toVar(), rank = unpackUnorm2x16( C.y ).x.toVar(), tone = unpackUnorm4x8( C.y ).z, rnd = fract( rank.mul( 7193.7 ) ).toVar();
      const p = p0.xyz.add( p1.xyz.mul( vec3( xy, z ) ) ).toVar(), d = octDecode( fr.xy ).toVar(), n = octDecode( fr.zw ).toVar(), s = normalize( cross( n, d ) ).toVar();
      const lo = near ? float( 0 ) : kind === 1 ? i1.z : i1.w, hi = near ? i1.z : kind === 1 ? i1.w : float( 9 );
      const alive = ( shadow ? float( 1 ) : step( lo, rank ).mul( step( rank, hi ) ) ).mul( i3.w.sub( rank ).div( i3.w.mul( .12 ) ).clamp( 0, 1 ) );
      // nothing pokes into the lens: a crown one steps into opens in front of the eyes, leaf by leaf, over the last two metres
      const lens = near ? smoothstep( .45, rnd.mul( 1.3 ).add( .9 ), length( i0.xyz.add( vec3( p.x.mul( i1.y ).add( p.z.mul( i1.x ) ), p.y, p.z.mul( i1.y ).sub( p.x.mul( i1.x ) ) ).mul( i0.w ) ).sub( u.eye ) ) ) : float( 1 );
      const size = sa.z.mul( p1.w ).mul( i3.z ).mul( alive ).mul( shadow || bake ? float( 1 ) : treeU.size.mul( lens ) ).toVar(), shape = uint( p2.w ).toVar();
      // some leaves of a fruit tree are fruit: round, hanging, of one size
      const p7 = this.param( id, 7 ).toVar(), fruit = shadow || kind === 4 ? null : fract( rank.mul( 3571.3 ) ).lessThan( p7.w ).toVar();
      if ( fruit ) If( fruit, () => { shape.assign( uint( FRUIT ) ); d.assign( vec3( 0, - 1, 0 ) ); n.assign( vec3( 1, 0, 0 ) ); s.assign( vec3( 0, 0, 1 ) ); size.assign( this.param( id, 8 ).w.mul( alive ).mul( bake ? float( 1 ) : lens ).mul( i3.z.min( 1.6 ) ).mul( rnd.mul( .3 ).add( .85 ) ) ); } );
      const t = this.tmplS.element( shape.mul( uint( VT ) ).add( uint( T0 ) ).add( cn ) ).toVar();
      const len20 = fine ? floor( t.w.div( 8 ) ).toVar() : null, w0 = fine ? t.w.sub( len20.mul( 8 ) ).toVar() : null, side1 = fine ? floor( w0.mul( .5 ) ).sub( 1 ).toVar() : null, along = fine ? w0.sub( side1.add( 1 ).mul( 2 ) ).toVar() : t.w;
      if ( kind === 3 ) If( fruit.not(), () => { t.z.mulAssign( fract( rnd.mul( 13.7 ) ).mul( 1.1 ).add( .45 ) ); } );                    // no two leaves curl alike
      const sc = vec3( i0.w, i0.w, i0.w ), sy = i1.x, cy = i1.y, yaw = ( v ) => vec3( v.x.mul( cy ).add( v.z.mul( sy ) ), v.y, v.z.mul( cy ).sub( v.x.mul( sy ) ) );
      const f = fract( i0.x.mul( .137 ).add( i0.z.mul( .291 ) ) ).mul( 6.283 ).toVar(), flut = p5.z.mul( i0.w );
      const at = ( w2, tm ) => {                                           // branch motion, then the leaf trembles on its stalk
        const o = this.sway( w2, tm, p.y, p5.x, p5.y.mul( i0.w ), w, f ), g = length( w2 ), q = tm.mul( 5.2 ).add( rnd.mul( 6.283 ) ).add( f );
        return o.add( vec3( sin( q ), cos( q.mul( 1.31 ) ).mul( .7 ), sin( q.mul( .83 ).add( 2 ) ) ).mul( along.mul( size ).mul( g.mul( .16 ).add( .012 ) ).mul( flut ) ) );
      };
      const local = yaw( p.add( d.mul( t.x ).add( s.mul( t.y ) ).add( n.mul( t.z ) ).mul( size ) ).mul( sc ) ).toVar(), world = i0.xyz.add( local ).add( at( i2.xy, u.time ) ).toVar();
      if ( ! shadow ) {
        const bv = vis.yzw.mul( 2 ).sub( 1 ).toVar(), open = yaw( bv ).toVar(), dist = ( bake ? float( 60 ) : length( world.sub( u.eye ) ) ).toVar();
        const clump = normalize( open.add( vec3( 0, .12, 0 ) ) ).toVar(), nl = yaw( n ).toVar(), side = select( dot( nl, clump ).lessThan( 0 ), float( - 1 ), float( 1 ) );
        const dome = mix( p7.z.mul( kind === 3 ? .3 : .62 ), float( .86 ), smoothstep( kind === 3 ? 2 : 6, 70, dist ) );
        const N = mix( nl.mul( side ), clump, dome ).toVar();
        const sun = clamp( vis.x.add( dot( open, u.sunDir ).mul( .9 ) ), 0, 1 ), sky = sa.w;
        const tint = unpackTint( i3.y );
        const young = clamp( vis.x.mul( 1.5 ).add( tone.mul( .55 ) ).sub( .28 ).add( w.z.sub( .5 ).mul( .3 ) ), 0, 1 );
        const C3 = mix( p2.xyz, p3.xyz, young ).mul( tint ).mul( rnd.mul( .3 ).add( .85 ) ).toVar();
        if ( ! near && ! bake ) C3.mulAssign( mix( float( 1 ), this.param( id, 9 ).w.max( 1 ), smoothstep( 260, 800, dist ) ) );                  // the great tree stays a mark in the haze
        if ( fruit ) If( fruit, () => { const o = normalize( d.mul( t.x.sub( FRUIT_AT ) ).add( n.mul( t.z ) ).add( s.mul( t.y ) ) ).toVar(), blush = smoothstep( - .5, .7, o.x.mul( .6 ).add( o.y.mul( .5 ) ).add( fract( rnd.mul( 5.3 ) ).mul( 1.1 ) ).sub( .35 ) );
          N.assign( yaw( o ) ); C3.assign( mix( mix( vec3( .40, .36, .055 ), vec3( .40, .035, .022 ), blush ), vec3( .62, .44, .045 ), this.param( id, 9 ).w ).mul( rnd.mul( .25 ).add( .85 ) ) ); } );
        if ( bake ) { V.n.assign( N ); V.c.assign( C3 ); V.l.assign( vec4( sky, sun, dist, 1 ) ); }
        else {
          const sh = ! near && this.shade ? this.shade.soft( i0.xyz.add( yaw( p.add( d.mul( p1.w.mul( .2 ) ) ) ).mul( i0.w ) ).add( u.sunDir.mul( p7.x.mul( i0.w ).mul( kind === 1 ? .16 : .38 ).clamp( .3, kind === 1 ? 1.5 : 3 ) ) ), kind === 1 ? .28 : .5, 6 ) : float( 1 );      // one answer per leaf. The crown's own shade is baked, so the look-up starts a little way towards the sun
          if ( fine ) V.n.assign( N ); else V.n.assign( packUnorm2x16( octPack( N ) ) ); V.c.assign( packUnorm4x8( vec4( C3.max( 0 ).sqrt(), i3.x.div( 255 ) ) ) ); V.l.assign( packUnorm4x8( vec4( sky, sun, sh, 0 ) ) );
          const back = builder.needsPreviousData() ? i0.xyz.add( local ).add( at( i2.zw, u.timePrev ) ).sub( world ) : vec3( 0 );
          if ( near ) V.m.assign( back ); if ( kind === 0 ) V.a.assign( t.w );
          if ( fine ) { V.s.assign( yaw( s ).mul( side ) ); V.q.assign( vec4( kind === 4 ? along.mul( len20 ) : select( fruit, float( - 1 ), float( 1 ) ), side1, along, fract( rnd.mul( 7.31 ).add( floor( float( cn ).div( kind === 4 ? 6 : 14 ) ).mul( .371 ) ) ) ) ); }
          if ( ! near ) V.m.assign( packSnorm4x8( vec4( back.mul( 10 ), 0 ) ) );
        }
      }
      return bake ? bake.clip( world ) : world;
    } )();
  }

  // Broad leaves within about four metres: smooth outline, a pale midrib with side veins that hold the light back, soft roundness between them, some leaves yellower, some browned at the rim
  closeMaterial() {
    const V = { n: varying( vec3( 0 ), 'cN' ), c: varying( uint( 0 ), 'cC' ), l: varying( uint( 0 ), 'cL' ), m: varying( vec3( 0 ), 'cM' ), s: varying( vec3( 0 ), 'cS' ), q: varying( vec4( 0 ), 'cQ' ) };
    const m = new TreeMaterial( { side: THREE.DoubleSide } ); m.name = 'Tree leaves close'; m.positionNode = this.leafVertex( 3, false, V ); m.contextNode = lightweight( V.m );
    const c = unpackUnorm4x8( V.c ).toVar(), l = unpackUnorm4x8( V.l ).toVar(), vid = uint( c.w.mul( 255 ).add( .5 ) ), dist = length( positionWorld.sub( u.eye ) ).toVar(), petal = step( abs( this.param( vid, 2 ).w.sub( 7 ) ), .5 );
    const leaf = step( 0, V.q.x ).mul( petal.oneMinus() ).toVar(), x = V.q.y, ax = abs( x ).toVar(), a = V.q.z, sv = a.mul( 7 ).sub( ax.mul( 1.7 ) ).toVar(), px = abs( dFdx( sv ) ).add( abs( dFdy( sv ) ) ), f = abs( fract( sv ).sub( .5 ) ).mul( 2 ).toVar();
    const show = smoothstep( 4.2, 2.2, dist ).mul( leaf ).toVar(), veins = max( smoothstep( .085, .02, ax ), smoothstep( .80, .96, f ).mul( smoothstep( 1.05, .55, ax ) ).mul( smoothstep( .55, .2, px ) ).mul( .6 ) ).mul( show ).toVar(), old = smoothstep( .72, .95, V.q.w ).mul( leaf );
    const col = c.rgb.mul( c.rgb ).mul( mix( vec3( .84, .90, .80 ), vec3( 1.14, 1.05, 1.16 ), fract( V.q.w.mul( 3.7 ) ) ) ).mul( mix( float( 1 ), f.mul( - .22 ).add( 1.1 ), show ) ).toVar(), rim = max( smoothstep( .82, 1, ax ), smoothstep( .90, 1, a ) ).mul( old );
    const under = col.mul( vec3( .82, .86, .92 ) ).add( vec3( .012, .017, .012 ) ), tone = mix( mix( mix( col, under, leaf.mul( faceDirection.mul( - .5 ).add( .5 ) ).mul( .7 ) ), col.mul( vec3( 1.28, 1.30, 1.2 ) ).add( vec3( .012, .016, .004 ) ), veins ), vec3( .16, .10, .03 ), rim.mul( .55 ) );
    leafLook( m, { n: normalize( V.n ).add( V.s.mul( x.mul( .34 ).add( f.sub( .5 ).mul( sign( x ) ).mul( .10 ).mul( show ) ).mul( leaf ) ) ), c: tone, l: vec4( l.xy, dist, 1 ), t: this.param( vid, 4 ), k: vec3( .55, 0, this.param( vid, 5 ).w.mul( .4 ) ), shade: null } );
    m.thicknessNode = m.thicknessNode.mul( veins.mul( - .55 ).add( 1 ) ).mul( leaf.add( petal ).mul( .9 ).add( .1 ) ); return m;
  }
  // Spruce, yew, juniper and pine: ribbons along the twigs with a comb of needles cut out of them, slanting towards the tip. Needles thinner than a pixel cannot be drawn: with distance two become one, twice, so the edge stays spiky; after that the comb closes smoothly into the dense middle of the twig
  needleMaterial() {
    const V = { n: varying( vec3( 0 ), 'eN' ), c: varying( uint( 0 ), 'eC' ), l: varying( uint( 0 ), 'eL' ), m: varying( vec3( 0 ), 'eM' ), s: varying( vec3( 0 ), 'eS' ), q: varying( vec4( 0 ), 'eQ' ) };
    const m = new TreeMaterial( { side: THREE.DoubleSide } ); m.name = 'Tree needles'; m.positionNode = this.leafVertex( 4, false, V ); m.contextNode = lightweight( V.m );
    const c = unpackUnorm4x8( V.c ).toVar(), l = unpackUnorm4x8( V.l ).toVar(), vid = uint( c.w.mul( 255 ).add( .5 ) ), dist = length( positionWorld.sub( u.eye ) ).toVar(), pine = step( abs( this.param( vid, 2 ).w.sub( 3 ) ), .5 ).toVar();
    // needles per twentieth of a spray, and how many of them one needle leans past before it ends
    const per = mix( float( 2.1 ), float( 1.25 ), pine ), slant = mix( float( 1.9 ), float( 8.5 ), pine ), x = V.q.y, ax = abs( x ).toVar(), run = V.q.x.mul( per ).toVar(), px = abs( dFdx( run ) ).add( abs( dFdy( run ) ) ).add( abs( dFdx( x ) ).add( abs( dFdy( x ) ) ).mul( slant ).mul( .7 ) ).toVar();
    const ph = run.sub( ax.mul( slant ) ).add( select( x.lessThan( 0 ), float( .5 ), float( 0 ) ) ).toVar(), wide = ax.mul( ax.sqrt() ).oneMinus().mul( .60 ).add( .14 ).toVar();
    const merge = log2( px.div( .34 ).max( 1 ) ).toVar(), lv = floor( merge ).min( 2 ).toVar(), next = lv.add( 1 ).min( 2 ), comb = ( l ) => abs( fract( ph.div( exp2( l ) ) ).sub( .5 ) ).mul( 2 ), d = mix( comb( lv ), comb( next ), smoothstep( .15, .85, merge.sub( lv ).clamp( 0, 1 ) ) ).toVar();
    const blur = smoothstep( 2.1, 3.2, merge ).toVar(), fine = smoothstep( 1.6, .2, merge ).toVar();
    m.maskNode = max( mix( wide.sub( d ), wide.sub( mix( float( .46 ), float( .58 ), pine ) ), blur ), float( .11 ).sub( ax ) ).greaterThan( 0 );
    const one = hash2( vec2( floor( ph ), V.q.w.mul( 57 ) ) ).sub( .5 ).mul( fine ), tip = smoothstep( .62, 1, V.q.z ).mul( smoothstep( .25, .75, V.q.w ) ), base = c.rgb.mul( c.rgb ).toVar();
    const green = base.mul( mix( float( .58 ), float( 1.18 ), V.q.z.mul( .55 ).add( ax.mul( .55 ) ).clamp( 0, 1 ) ) ).mul( one.mul( .55 ).add( 1 ) ).mul( mix( d.mul( - .35 ).add( 1.12 ), float( 1 ), blur ) ), fresh = base.mul( vec3( 1.55, 1.62, 1.0 ) ).add( vec3( .010, .017, 0 ) );
    const tone = mix( mix( green, fresh, tip.mul( .62 ) ), vec3( .062, .040, .024 ), smoothstep( .15, .06, ax ).mul( fine ).mul( V.q.z.oneMinus() ).mul( .85 ) );
    leafLook( m, { n: normalize( V.n ).add( V.s.mul( x.mul( .8 ) ) ), c: tone, l: vec4( l.xy, dist, 1 ), t: this.param( vid, 4 ), k: vec3( .5, 0, this.param( vid, 5 ).w ), shade: null } ); return m;
  }
  leafMaterial( kind ) {
    if ( kind === 3 ) return this.closeMaterial(); if ( kind === 4 ) return this.needleMaterial();
    const V = { n: varying( uint( 0 ), 'tN' ), c: varying( uint( 0 ), 'tC' ), l: varying( uint( 0 ), 'tL' ), m: kind ? varying( uint( 0 ), 'tM' ) : varying( vec3( 0 ), 'tM' ), a: varying( float( 0 ), 'tA' ) };
    const m = new TreeMaterial( { side: THREE.DoubleSide } ); m.name = 'Tree leaves ' + kind; m.positionNode = this.leafVertex( kind, false, V );
    m.contextNode = lightweight( kind ? unpackSnorm4x8( V.m ).xyz.mul( .1 ) : V.m );
    const c = unpackUnorm4x8( V.c ).toVar(), l = unpackUnorm4x8( V.l ).toVar(), vid = uint( c.w.mul( 255 ).add( .5 ) ), dist = length( positionWorld.sub( u.eye ) ).toVar();
    leafLook( m, { n: octDecode( unpackUnorm2x16( V.n ) ), c: c.rgb.mul( c.rgb ), l: vec4( l.xy, dist, 1 ), t: this.param( vid, 4 ), k: vec3( kind ? float( .5 ) : V.a, 0, this.param( vid, 5 ).w ), shade: kind > 0 && this.shade ? l.z : null } ); return m;
  }
  leafShadowMaterial() { const m = new THREE.MeshBasicNodeMaterial( { side: THREE.DoubleSide } ); m.name = 'Tree leaf shadow'; m.positionNode = this.leafVertex( 2, true ); return m; }

  barkVertex( shadow, V = null, bake = null ) {
    return Fn( ( builder ) => {
      const N = attribute( 'normal', 'vec4' ), b = attribute( 'bk', 'vec4' ).mul( vec4( ...BARK_UV ) ).toVar(), w = attribute( 'wd', 'vec4' ), [ i0, i1, i2, i3 ] = bake ? this.still( bake.id ) : this.instance(), id = uint( i3.x ).toVar(), P = this.param( id, 8 ).xyz.add( attribute( 'position', 'vec4' ).xyz.mul( this.param( id, 9 ).xyz ) ).toVar(), p5 = this.param( id, 5 ).toVar();
      const sy = i1.x, cy = i1.y, yaw = ( v ) => vec3( v.x.mul( cy ).add( v.z.mul( sy ) ), v.y, v.z.mul( cy ).sub( v.x.mul( sy ) ) ), f = fract( i0.x.mul( .137 ).add( i0.z.mul( .291 ) ) ).mul( 6.283 ).toVar();
      const dist = ( bake ? float( 40 ) : max( length( i0.xyz.add( yaw( P.mul( i0.w ) ) ).sub( u.eye ) ), .3 ) ).toVar(), px = dist.div( bake ? float( 677 ) : u.fovScale ).div( i0.w ).toVar();   // size of one pixel here, in tree units
      const keep = shadow ? float( 1 ) : smoothstep( px.mul( .6 ), px.mul( 1.05 ), b.z ).mul( bake ? float( 1 ) : max( smoothstep( .3, .9, dist ), step( .07, b.z.mul( i0.w ) ) ) ), r = max( b.w, shadow ? float( 0 ) : px.mul( .5 ).min( b.w.mul( 3 ) ) ).mul( keep );
      const local = yaw( P.add( N.xyz.mul( r.sub( b.w ) ) ).mul( i0.w ) ).toVar();
      const world = i0.xyz.add( local ).add( this.sway( i2.xy, u.time, P.y, p5.x, p5.y.mul( i0.w ), w, f ) ).toVar();
      if ( ! shadow ) {
        V.n.assign( yaw( N.xyz ) ); V.b.assign( vec4( b.xy, N.w, P.y.mul( i0.w ) ) );
        if ( bake ) { V.o.assign( vec4( this.param( id, 6 ) ) ); V.x.assign( vec4( b.w, this.param( id, 7 ).y, dist, f ) ); }
        else { V.r.assign( vec3( b.w, i3.x, f ) ); V.m.assign( builder.needsPreviousData() ? i0.xyz.add( local ).add( this.sway( i2.zw, u.timePrev, P.y, p5.x, p5.y.mul( i0.w ), w, f ) ).sub( world ) : vec3( 0 ) ); }
      }
      return bake ? bake.clip( world ) : world;
    } )();
  }
  barkMaterial( tex ) {
    const V = { n: varying( vec3( 0 ), 'bN' ), b: varying( vec4( 0 ), 'bB' ), r: varying( vec3( 0 ), 'bR' ), m: varying( vec3( 0 ), 'bM' ) };
    const m = new THREE.MeshStandardNodeMaterial( { roughness: .9, metalness: 0 } ); m.name = 'Tree bark'; m.positionNode = this.barkVertex( false, V ); m.contextNode = lightweight( V.m );
    const vid = uint( V.r.y.add( .5 ) ), S = barkSurface( { n: V.n, b: V.b, o: this.param( vid, 6 ).toVar(), x: vec4( V.r.x, this.param( vid, 7 ).y, length( positionWorld.sub( u.eye ) ), V.r.z ).toVar() }, tex ); m.colorNode = S.color; m.normalNode = S.normal; m.aoNode = S.ao; m.roughnessNode = S.rough; return m;
  }
  barkShadowMaterial() { const m = new THREE.MeshBasicNodeMaterial(); m.name = 'Tree bark shadow'; m.positionNode = this.barkVertex( true ); return m; }

}

// Direct light multiplied by the baked openness of the crown, on top of the shared foliage model.
export class TreeMaterial extends FoliageMaterial {
  constructor( p ) { super( p ); this.sunVisNode = null; }
  setupLightingModel( b ) { const m = super.setupLightingModel( b ), direct = m.direct.bind( m ), k = this.sunVisNode; if ( k ) m.direct = ( d, bl ) => direct( { ...d, lightColor: d.lightColor.mul( k ) }, bl ); return m; }
}

// Shared by leaf meshes and impostors so that both read the same: V.l = sky, sun openness, distance, along the leaf
export function leafLook( m, V ) {
  const far = smoothstep( 40, float( 190 ), V.l.z ), sky = V.l.x, sun = V.l.y;
  m.wrap = .22; m.through = V.t.w; m.tintThrough = V.t.xyz;
  m.sunVisNode = mix( smoothstep( 0, .34, sun ).mul( .55 ).add( .45 ), smoothstep( .02, .5, sun ), far );       // near: the shadow map does the work
  if ( V.shade ) m.sunVisNode = m.sunVisNode.mul( V.shade );
  const vein = V.k.x ? mix( float( .86 ), float( 1.1 ), smoothstep( 0, .8, V.k.x ) ) : float( 1 );
  m.colorNode = V.c.mul( vein ); m.aoNode = sky.pow( .62 ).mul( .95 ).add( .05 );
  m.thicknessNode = sun.mul( .75 ).add( .25 ).mul( mix( float( 1 ), float( .8 ), far ) );
  m.glossNode = V.k.z.mul( smoothstep( 6, 60, V.l.z ).oneMinus().mul( .8 ).add( .35 ) );
  m.emissiveNode = m.colorNode.mul( V.t.xyz ).mul( u.sunColor ).mul( smoothstep( .05, .75, sun ).mul( treeU.scatter ) ).mul( V.t.w.add( .35 ) ).mul( V.shade ? V.shade.mul( .7 ).add( .3 ) : float( 1 ) );   // sunlight that bounced from leaf to leaf
  m.normalNode = normalize( cameraViewMatrix.mul( vec4( normalize( V.n ), 0 ) ).xyz );
}

// Bark needs a lot of soft noise and trunks fill the screen in a wood, so it comes from one small tiling picture: r 4, g 16, b 8, a 32 cells across
let noiseTex = null;
function barkNoise( n = 128 ) {
  if ( noiseTex ) return noiseTex; let s = 1234567; const R = () => { s = ( Math.imul( s, 1664525 ) + 1013904223 ) >>> 0; return s / 4294967296; }, d = new Uint8Array( n * n * 4 ), q = ( t ) => t * t * ( 3 - 2 * t );
  [ 4, 16, 8, 32 ].forEach( ( m, c ) => { const v = new Float32Array( n * n ); for ( let o = 0, a = 1, k = m; o < 2 && k <= n / 2; o ++, a *= .5, k *= 2 ) { const g = Float32Array.from( { length: k * k }, R ), w = n / k; for ( let j = 0; j < n; j ++ ) for ( let i = 0; i < n; i ++ ) { const x = i / w, y = j / w, X = x | 0, Y = y | 0, A = q( x - X ), B = q( y - Y ), G = ( p, r ) => g[ ( ( Y + r ) % k ) * k + ( X + p ) % k ]; v[ j * n + i ] += a * ( ( G( 0, 0 ) * ( 1 - A ) + G( 1, 0 ) * A ) * ( 1 - B ) + ( G( 0, 1 ) * ( 1 - A ) + G( 1, 1 ) * A ) * B ); } } let lo = 9, hi = - 9; for ( const e of v ) { lo = Math.min( lo, e ); hi = Math.max( hi, e ); } for ( let i = 0; i < n * n; i ++ ) d[ i * 4 + c ] = ( v[ i ] - lo ) / ( hi - lo ) * 255; } );
  const t = noiseTex = new THREE.DataTexture( d, n, n, THREE.RGBAFormat, THREE.UnsignedByteType ); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; t.name = 'Bark noise'; return t;
}

const hash2 = ( p ) => fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ).mul( 43758.5453 ) );
export function barkSurface( V, tex ) {
  const uvb = V.b.xy, layer = V.o.w, isBirch = step( 2.5, layer ), lay = layer.toInt().min( 2 );
  const out = Fn( () => {
    const a = texture( tex.a, uvb ).depth( lay ).toVar(), y = V.b.w, noise = barkNoise(), l0 = V.x.z.mul( .078 ).max( .01 ).log2().max( 0 ), around = ( su, sv, o = 0 ) => texture( noise, vec2( uvb.x.mul( su ), uvb.y.mul( sv ).add( V.x.w.mul( .159 ).add( o ) ) ) ).level( l0.add( 1 ) ).mul( 1.5 ).sub( .75 );
    const nn = normalize( V.n ).toVar(), wx = nn.x.mul( nn.x ), wz = nn.z.mul( nn.z ), pt = positionWorld.div( 2.4 ), land = mix( texture( noise, pt.xy ).level( l0 ), texture( noise, pt.zy ).level( l0 ), wx.div( wx.add( wz ).add( .001 ) ) ).mul( 1.5 ).sub( .75 ).toVar(), col = a.rgb.mul( V.o.xyz ).toVar();
    // birch: papery white, thin dark dashes, black scars, a rough dark foot
    const patches = around( 1, .9 ).toVar(), wob = patches.r;
    // lenticels: two sets of dashes of different length, each nudged off its row, thinning out where the bark is smooth
    const dashes = ( nx, ny, keep, seed ) => { const c0 = uvb.y.add( wob.mul( .02 ) ).mul( ny ), row = floor( c0 ), sh = hash2( vec2( row, seed ) ), qx = uvb.x.mul( nx ).add( sh.mul( 7 ) ), col = floor( qx ), r = hash2( vec2( col.add( seed ), row ) ), r2 = hash2( vec2( row.add( seed ), col.mul( 1.7 ) ) ); return step( keep, r ).mul( smoothstep( r2.mul( .36 ).add( .12 ), r2.mul( .3 ), fract( qx ).sub( .5 ).abs() ) ).mul( smoothstep( r.mul( .22 ).add( .1 ), .04, fract( c0 ).sub( r2.mul( .5 ).add( .25 ) ).abs() ) ); };
    const dash = max( dashes( 5, 34, .74, 3.1 ), dashes( 13, 61, .82, 9.7 ).mul( .6 ) ).mul( smoothstep( - .35, .25, wob ) ).mul( smoothstep( 34, 12, V.x.z ) );
    const big = smoothstep( .33, .55, around( 1, 2.1, .37 ).r ), foot = smoothstep( 1.6, .25, y.add( land.b.mul( .5 ) ) );
    const paper = mix( vec3( .72, .69, .62 ), vec3( .5, .42, .34 ), smoothstep( - .1, .6, patches.b ).mul( .55 ) ), thin = smoothstep( .05, .025, V.x.x );
    const birch = mix( mix( paper, vec3( .055, .048, .042 ), max( dash.mul( .8 ), big.mul( .85 ) ) ), a.rgb.mul( vec3( .42, .38, .34 ) ), foot.mul( .85 ) );
    // Scots pine: grey plates at the foot, orange paper higher up. Young twigs of every tree are smooth and take the green of the leaves
    const isPine = step( 1.5, layer ).mul( isBirch.oneMinus() ), twig = smoothstep( .022, .006, V.x.x );
    col.assign( mix( col, col.mul( vec3( .62, .86, 1.25 ) ), isPine.mul( smoothstep( 7.5, 1.5, y.add( land.r.mul( 2.5 ) ) ) ) ) );
    col.assign( mix( col, vec3( .085, .082, .034 ), twig.mul( .6 ).mul( isBirch.oneMinus() ) ) );
    col.assign( mix( col, mix( birch, vec3( .13, .075, .05 ), thin ), isBirch ) );
    // moss creeps up from the ground and sits on what faces up and north
    const n = nn, nz = land.r.mul( .5 ).add( land.g.mul( .25 ) ).toVar();
    const moss = V.x.y.mul( smoothstep( .1, .62, nz.add( n.y.mul( .55 ) ).add( n.z.negate().mul( .2 ) ).add( smoothstep( 2.4, .1, y ).mul( .55 ) ).add( a.a.sub( .5 ).mul( .5 ) ).sub( .12 ) ) ).mul( isBirch.mul( .6 ).oneMinus() );
    col.assign( mix( col, vec3( .052, .075, .016 ).mul( nz.add( 1.1 ) ), moss.mul( .8 ) ) );
    return vec4( col, moss );
  } )().toVar();
  const nrm = Fn( () => {
    const N = normalize( cameraViewMatrix.mul( vec4( normalize( V.n ), 0 ) ).xyz ).toVar(), t = texture( tex.n, uvb ).depth( lay ).rg.mul( 2 ).sub( 1 ).mul( vec2( 1, - 1 ) ).mul( mix( float( 1.35 ), float( .35 ), isBirch ) ).mul( smoothstep( 45, 12, V.x.z ) ).toVar();
    const q0 = dFdx( positionView ), q1 = dFdy( positionView ), s0 = dFdx( uvb ), s1 = dFdy( uvb ), q1p = cross( q1, N ), q0p = cross( N, q0 );
    const T = q1p.mul( s0.x ).add( q0p.mul( s1.x ) ).toVar(), B = q1p.mul( s0.y ).add( q0p.mul( s1.y ) ).toVar(), k = inverseSqrt( max( max( dot( T, T ), dot( B, B ) ), 1e-12 ) );
    return normalize( T.mul( k ).mul( t.x ).add( B.mul( k ).mul( t.y ) ).add( N ) );
  } )();
  const ra = texture( tex.r, uvb ).depth( lay ).rg;
  return { color: out.rgb, normal: nrm, ao: V.b.z.mul( mix( float( 1 ), ra.g, .8 ) ), rough: mix( ra.r.mul( .4 ).add( .6 ), float( .95 ), out.a ) };
}
