// Grass as real blades. A compute pass places, culls and bends them in five nested rings; every far blade is one particular near blade, so nothing pops.
// Built for a walking camera: how many blades stand is decided by how many the eye can tell apart (a fixed rank per blade against a threshold that moves slowly, so blades grow and sink, never blink),
// no blade is drawn thinner than about one internal pixel, and colour, normal and shade settle into the ground's own far colour before the blades get small.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Return, storage, uniform, uniformArray, instancedArray, instanceIndex, attribute, atomicAdd, atomicStore, atomicLoad,
  uint, int, uvec2, uvec4, ivec2, vec2, vec3, vec4, float, floor, mix, smoothstep, sin, cos, max, min, length, normalize, cross, dot, select, abs, sign, saturate,
  packHalf2x16, unpackHalf2x16, packUnorm4x8, unpackUnorm4x8, packSnorm2x16, unpackSnorm2x16, floatBitsToUint, uintBitsToFloat,
  varying, cameraViewMatrix, faceDirection, positionPrevious
} from 'three/tsl';
import { FoliageMaterial } from './foliage.js';
import { u } from '../core/uniforms.js';
import { calmEye } from './env.js';
import { areaAt, grassTint, fieldColour, noiseAt, canopyAt, coverOf, sheen, lookSizes, patchHeight, WET_LEAF, LAND, landAt } from './tint.js';

// cell doubles per ring. cap = blades that can be drawn
export const RINGS = [ { r0: 0, r1: 4, seg: 6, cap: 90000 }, { r0: 4, r1: 10, seg: 3, cap: 90000 }, { r0: 10, r1: 25, seg: 2, cap: 90000 }, { r0: 25, r1: 60, seg: 1, cap: 70000 }, { r0: 60, r1: 150, seg: 1, cap: 60000 } ];
// 4096 m hold a whole number of cells at every ring ( LAP is a multiple of 16 ), so the same blades stand there after one lap round the world
export const LAP = 240944;
const CELL = 4096 / LAP, TILE = 32, MAX_TILES = 2048, NR = RINGS.length;
export const SHADOW_LAYER = 14;                                                   // seen only by the innermost shadow map

export const pcg2 = /*@__PURE__*/ Fn( ( [ v ] ) => {
  const s = uvec2( v ).toVar(), k = uint( 1664525 ), sh = uvec2( 16, 16 );
  s.assign( s.mul( k ).add( uint( 1013904223 ) ) );
  s.x.addAssign( s.y.mul( k ) ); s.y.addAssign( s.x.mul( k ) ); s.assign( s.bitXor( s.shiftRight( sh ) ) );
  s.x.addAssign( s.y.mul( k ) ); s.y.addAssign( s.x.mul( k ) ); s.assign( s.bitXor( s.shiftRight( sh ) ) );
  return s;
} );
export const u01 = ( v ) => float( v.shiftRight( uint( 8 ) ) ).mul( 1 / 16777216 );
// a cell and its image one lap farther give the same dice. lap: cells of this size in 4096 m
export const cellU = ( c, lap ) => { const n = ivec2( int( lap ) ); return uvec2( c.mod( n ).add( n ).mod( n ) ); };
export const child = ( c, level, lap ) => { const h = pcg2( cellU( c, lap ).add( uint( 1000 ).add( uint( level ).mul( uint( 977 ) ) ) ) ); return c.mul( 2 ).add( ivec2( int( h.x.bitAnd( uint( 1 ) ) ), int( h.y.bitAnd( uint( 1 ) ) ) ) ); };

export class GrassField {

  constructor( { env, trail } ) {

    this.planes = uniformArray( [ 0, 1, 2, 3 ].map( () => new THREE.Vector4() ) );
    this.density = uniform( 1 ); this.reach = uniform( 1 );                         // the governor's two handles
    this.layers = uniform( new THREE.Vector2( 7.5, 3.6 ) );                           // how many blades deep the sward is drawn, at the feet and far off
    // draws: one per ring, then the two shadow casters ( rings 0 and 1 again with a simpler blade )
    const SH = 2, args = new Uint32Array( ( NR + SH ) * 5 ); let total = 0;
    RINGS.forEach( ( r, i ) => { args[ i * 5 + 4 ] = r.off = total; total += r.cap; } );
    for ( let i = 0; i < SH; i ++ ) args[ ( NR + i ) * 5 + 4 ] = RINGS[ i ].off;
    const argAttr = this.args = new THREE.IndirectStorageBufferAttribute( args, 1 ), argS = storage( argAttr, 'uint', args.length ).toAtomic();
    const A = instancedArray( total, 'uvec4' ), B = instancedArray( total, 'uvec4' ), C = instancedArray( total, 'uvec4' );
    this.tileData = new Int32Array( MAX_TILES * 4 ); this.tileAttr = new THREE.StorageBufferAttribute( this.tileData, 4 ); this.tileCount = 0;
    const tiles = storage( this.tileAttr, 'ivec4', MAX_TILES ).toReadOnly();
    const ringU = uniformArray( RINGS.map( ( r ) => new THREE.Vector4( r.r0, r.r1, r.off, r.cap ) ) ), perM2 = uniformArray( RINGS.map( ( r, i ) => 1 / ( CELL * 2 ** i ) ** 2 ), 'float' );
    const lastR = RINGS[ NR - 1 ].r1;

    this.reset = Fn( () => { atomicStore( argS.element( instanceIndex.mul( uint( 5 ) ).add( uint( 1 ) ) ), uint( 0 ) ); } )().compute( NR ).setName( 'Grass reset' );

    // full width of an ordinary blade as it is drawn, metres: grows with distance, never under about a pixel
    const growth = ( d ) => max( float( 1 ), d.div( 3.2 ).pow( .66 ) ), pxHalf = ( d ) => mix( .46, .70, smoothstep( 5, 30, d ) );

    this.kernel = Fn( () => {

      const tile = tiles.element( instanceIndex.shiftRight( uint( 10 ) ) ).toVar(), ci = instanceIndex.bitAnd( uint( 1023 ) );
      const lvl = tile.z.toVar(), ring = ringU.element( tile.w ).toVar();
      const cell = ivec2( tile.xy ).mul( TILE ).add( ivec2( int( ci.bitAnd( uint( 31 ) ) ), int( ci.shiftRight( uint( 5 ) ) ) ) ).toVar();

      // walk down to the innermost blade this cell stands for
      const id = ivec2( cell ).toVar();
      for ( let l = NR - 1; l >= 1; l -- ) If( lvl.greaterThanEqual( l ), () => { id.assign( child( id, l - 1, LAP >> l ) ); } );
      const h1 = pcg2( cellU( id, LAP ) ).toVar(), r = vec2( u01( h1.x ), u01( h1.y ) ).toVar();
      const xz0 = vec2( id ).add( r ).mul( CELL ).toVar(), d0 = length( xz0.sub( u.eye.xz ) ).toVar();
      If( d0.lessThan( ring.x.sub( .3 ) ).or( d0.greaterThanEqual( ring.y.add( .3 ) ) ), () => { Return(); } );

      // out of sight: the cheapest test first. The margin covers a leaning blade and the pull of its tussock
      const y0 = env.height( xz0 ).toVar(), side = ( i ) => { const p = this.planes.element( i ); return dot( p.xyz, vec3( xz0.x, y0, xz0.y ) ).add( p.w ); };
      const inside = min( min( side( 0 ), side( 1 ) ), min( side( 2 ), side( 3 ) ) ).toVar(); If( inside.lessThan( - 1.6 ), () => { Return(); } );

      const area = areaAt( xz0 ), tipH = area.tip.toVar(), form = area.form.toVar(), hw = area.head.toVar(), crop = smoothstep( .4, .8, area.cover.w ).toVar(), mask = env.mask( xz0 ).toVar();
      const h2 = pcg2( h1.add( uint( 91 ) ) ).toVar(), h4 = pcg2( h2 ).toVar(), rank = u01( h4.x ).toVar(); If( rank.greaterThanEqual( form.y.mul( coverOf( mask.z ) ) ), () => { Return(); } );
      const q = vec2( u01( h2.x ), u01( h2.y ) ).toVar(), q4 = u01( h4.y ).toVar();

      // where nothing grows: the trodden middle of a path, bare patches between tussocks, deep canopy shade, deep or running water
      const pathM = env.path( xz0, mask ).toVar(), patch = noiseAt( xz0, 4096 / 372 ).b.toVar(), seat = env.clear( xz0 ).x.toVar();
      const edge0 = smoothstep( .58, 1.05, pathM ).toVar(); If( edge0.lessThan( .1 ), () => { edge0.assign( max( edge0, smoothstep( .60, .74, noiseAt( xz0, 4096 / 1130 ).g ).mul( select( env.built( xz0 ), 0, .10 ) ) ) ); } );              // a few flat tufts survive on a path of earth
      const wat = env.water( xz0 ).toVar(), flood = max( wat.x, 0 ).toVar(), stream = smoothstep( .10, .45, length( wat.zw ) ).mul( smoothstep( .02, .10, flood ) );
      const alone = smoothstep( .34, .10, form.y.mul( coverOf( mask.z ) ) ).toVar();                       // scattered blades have no neighbours to shade their feet
      const lawn = smoothstep( .34, .15, tipH.w ).toVar();                                                                                   // 1 = a short sward
      const drown = smoothstep( .14, .36, flood ).oneMinus().mul( stream.oneMinus() ).mul( mix( 1, .16, smoothstep( .006, .05, flood ).mul( lawn ) ) ).mul( mix( 1, .55, smoothstep( .02, .10, flood ) ) );      // sedgy shallows keep their grass, a current does not, and a lawn under a puddle is mostly drowned
      const dens = form.y.mul( coverOf( mask.z ) ).mul( drown ).mul( edge0 ).mul( mix( 1, smoothstep( .30, .52, patch ).mul( .75 ).add( .25 ), form.y.oneMinus().mul( 1.6 ).clamp( 0, 1 ) ) ).mul( seat.mul( - .45 ).add( 1 ) ).mul( mix( 1, smoothstep( 26, 7, d0 ).mul( .75 ).add( .05 ), crop ) ).mul( this.density ).toVar();       // under a standing crop only the nearest grass is ever seen
      If( rank.greaterThanEqual( dens ), () => { Return(); } );
      // rock faces and cut banks carry no grass: it thins out from 40 degrees and ends at 52
      const n2 = env.normal( xz0 ).toVar(); dens.mulAssign( smoothstep( .79, .64, length( n2 ) ) ); If( rank.greaterThanEqual( dens ), () => { Return(); } );

      // Enough is enough: count how many blades lie behind each other on a line of sight and keep only as many as close the sward. The far flat field thins out, the slope that faces you stays full.
      const n89 = noiseAt( xz0, lookSizes[ 1 ] ).toVar(), n46 = noiseAt( xz0, lookSizes[ 4 ] ).toVar(), sward = canopyAt( xz0, tipH.w, pathM, mask.w ).mul( seat.mul( - .4 ).add( 1 ) ).mul( patchHeight( tipH.w, n89, n46 ) ).toVar();
      If( inside.lessThan( sward.mul( - 1.3 ).sub( .30 ) ), () => { Return(); } );
      const toEye = vec3( u.eye.x.sub( xz0.x ), calmEye.y.sub( y0 ).sub( sward.mul( .55 ) ), u.eye.z.sub( xz0.y ) ).toVar(), dist0 = length( toEye ).max( .05 ).toVar();
      const facing = dot( toEye, vec3( n2.x, 1, n2.y ) ).div( dist0 ).clamp( .03, 1 ).toVar(), wide = max( growth( d0 ).mul( .0040 ), pxHalf( d0 ).mul( 1.7 ).mul( dist0 ).div( u.fovScale ) ).toVar();
      const deep = perM2.element( tile.w ).mul( wide ).mul( sward.mul( .55 ).div( facing ).add( .02 ) ), need = mix( this.layers.x, this.layers.y, smoothstep( 3, 40, d0 ) ).mul( mix( 1, .36, smoothstep( 20, 52, d0 ).mul( lawn ) ) ).div( deep ).toVar();

      // The next ring has a quarter of these blades. Those survivors take over from their sisters before the border, so the number stays the same and no line shows.
      const kid = child( cell.shiftRight( uvec2( 1, 1 ) ), lvl, int( LAP ).shiftRight( uint( lvl.add( 1 ) ) ) ), last = ring.y.greaterThan( lastR - 1 ), survives = kid.x.equal( cell.x ).and( kid.y.equal( cell.y ) ).and( last.not() );
      const overAt = ( d ) => smoothstep( ring.y.mul( .60 ), ring.y.mul( .985 ), d ), over = overAt( d0 ).toVar();
      // Where the sward ends far away is decided tuft by tuft: some give up at 25 m, some stand to 65. Under a pixel and a half of height a blade is only noise
      const small = sward.mul( u.fovScale ).div( dist0 ).toVar(), hardy = mix( .72, 1.75, smoothstep( .28, .70, patch ) ).toVar(), settle = smoothstep( mix( 1.9, .85, lawn ), mix( 5.2, 2.7, lawn ), small.mul( mix( 1, hardy, lawn.mul( .8 ).add( .2 ) ) ) ).toVar();
      const shareAt = ( o ) => select( survives, mix( min( need, 1 ), min( need.mul( 4 ), 1 ), o ), min( need, 1 ).mul( o.oneMinus() ) ).mul( dens ).mul( settle ), share = shareAt( over ).toVar();
      const span = min( need, 1 ).mul( dens ).mul( settle ).mul( .30 ).max( 1e-4 ).toVar(), grown = share.sub( rank ).div( span ).toVar();                                                           // 0 sunk .. 1 full
      If( grown.lessThan( .10 ), () => { Return(); } );
      const tallAt = ( g ) => smoothstep( 0, 1, g ).mul( .72 ).add( .28 ).mul( smoothstep( .08, .34, g ) );
      // how tall the same blade stood a frame ago, as a share of now: a sinking blade moves too
      const grew = tallAt( shareAt( overAt( length( xz0.sub( u.eyePrev.xz ) ) ) ).sub( rank ).div( span ) ).div( tallAt( grown ).max( .02 ) ).clamp( .2, 2.5 ).toVar();
      const keep = tallAt( grown ).mul( settle.mul( .55 ).add( .45 ) ).mul( smoothstep( lastR * .80, lastR * .99, d0.mul( mix( 1.12, .94, patch ) ) ).oneMinus() ).toVar();
      If( keep.lessThan( 0.06 ), () => { Return(); } );

      // tussock: nearest of 4 jittered points
      const CS = 4096 / 8904, best = float( 9 ).toVar(), cp = vec2( 0 ).toVar(), ch = vec2( 0 ).toVar(), base = ivec2( floor( xz0.div( CS ).sub( 0.5 ) ) ).toVar();
      for ( let j = 0; j < 2; j ++ ) for ( let i = 0; i < 2; i ++ ) {
        const c = base.add( ivec2( i, j ) ), hh = pcg2( cellU( c, 8904 ).add( uint( 555 ) ) ).toVar();
        const p = vec2( c ).add( vec2( u01( hh.x ), u01( hh.y ) ).mul( 0.7 ).add( 0.15 ) ).mul( CS ).toVar(), dd = length( p.sub( xz0 ) ).toVar();
        If( dd.lessThan( best ), () => { best.assign( dd ); cp.assign( p ); const h3 = pcg2( hh ); ch.assign( vec2( u01( h3.x ), u01( h3.y ) ) ); } );
      }
      const xz = mix( xz0, cp, form.z.mul( .42 ).mul( ch.x.mul( .6 ).add( .5 ) ) ).toVar(), d = length( xz.sub( u.eye.xz ) ).toVar();
      If( d.lessThan( ring.x ).or( d.greaterThanEqual( ring.y ) ), () => { Return(); } );
      const root = vec3( xz.x, env.height( xz ).sub( .015 ), xz.y ).toVar();

      const ps = trail.at( xz ).toVar(), ps1 = trail.at( xz, true ).toVar(), canopyH = sward.mul( mix( .72, 1.28, ch.y ) ).toVar();
      const stalk = q4.lessThan( form.w.mul( .7 ).mul( smoothstep( 7, 14, d ) ).mul( smoothstep( 44, 26, d ) ) ).and( canopyH.greaterThan( .07 ) ).toVar(), dead = q.y.lessThan( form.x.mul( .34 ) ).toVar();
      const len = mix( 0.42, 1.16, q.y.oneMinus().pow( .8 ).mul( .35 ).add( q4.mul( .65 ) ) ).toVar();    // many short blades below, fewer long ones on top
      len.assign( select( stalk, mix( 1.18, 1.62, q.x ), len.mul( select( dead, .8, 1 ) ) ) );
      len.assign( mix( len, max( len, .78 ), smoothstep( 8, 26, d ) ) );                                      // far off only the tops are seen
      const slap = smoothstep( .30, .85, d ).mul( .8 ).add( .2 );
      canopyH.mulAssign( mix( 1, mix( 1.25, 2.0, hardy.sub( .7 ) ), smoothstep( 15, 46, d ).mul( lawn ) ) );      // what is still drawn out there are the tufts one would see: the longer ones
      canopyH.mulAssign( mix( 1, .55, smoothstep( .006, .05, flood ).mul( lawn ) ) );
      const height = canopyH.mul( len ).mul( keep ).mul( ps.z.mul( - .48 ).add( 1 ) ).mul( mix( slap, 1, smoothstep( .5, .3, canopyH ) ) ).add( flood.mul( mix( .9, 1.4, q4 ) ).mul( keep ) ).toVar();

      const ang = mix( q.x, ch.x, 0.30 ).mul( 6.28318 * 1.4 ), face = vec2( cos( ang ), sin( ang ) ).toVar();
      const tallness = smoothstep( .15, .8, canopyH ).toVar(), phase = r.y.mul( 6.28318 ).add( ch.x.mul( 3 ) ).toVar();
      const spread = select( stalk, mix( .04, .26, r.x ), mix( .16, .78, r.x ) ).mul( select( dead, 1.5, 1 ) );
      const out = xz.sub( cp ).div( CS ).mul( form.z.mul( .9 ).add( .15 ) );                                   // tussocks open like fountains
      const w0 = env.wind( xz, u.time ).toVar(), w1 = vec3( w0 ).toVar(); If( d.lessThan( 48 ), () => { w1.assign( env.wind( xz, u.timePrev ) ); } );     // farther off a gust moves a blade by less than a tenth of a pixel in a frame
      const comb = w0.xy.mul( hw.w.mul( tallness ).mul( .34 ).mul( noiseAt( xz, 4096 / 67 ).g.add( .4 ) ) );  // long grass keeps the set of the wind
      const rest = face.mul( spread ).add( out ).add( comb ).add( n2.mul( tallness.mul( .55 ) ) ).toVar();
      const stiff = select( stalk, .62, 1 ).mul( smoothstep( .02, .22, canopyH ).mul( .7 ).add( .3 ) ).toVar();
      const bodyR = canopyH.mul( .45 ).add( .34 ).toVar(), bodyK = smoothstep( .10, .5, canopyH ).mul( .95 ).add( .12 ).toVar();
      const bobK = smoothstep( 40, 14, d ).mul( .85 ).add( .15 );                                                 // single blades stop shivering where they are a pixel wide, the gusts still roll
      const leanAt = ( t, prev ) => {
        const g = prev ? w1 : w0, s = prev ? ps1 : ps, dir = g.xy, w = g.z.mul( hw.w ).toVar(), bob = sin( t.mul( mix( 6.2, 2.9, tallness ) ).add( phase ) ).mul( w.mul( .11 ).add( .018 ) ).mul( bobK );
        return { w, L: rest.add( s.xy.mul( s.z.mul( .8 ).add( .9 ) ) ).add( dir.mul( w.mul( .95 ).add( bob ) ).add( vec2( dir.y.negate(), dir.x ).mul( bob.mul( .5 ) ) ).mul( stiff.mul( s.z.mul( - .6 ).add( 1 ) ) ) ).add( trail.body( xz, root.y, bodyR, prev ).mul( bodyK ) ) };
      };
      const solve = ( L ) => {
        const ln = length( L ).max( 1e-3 ).toVar(), th = min( ln, 1.42 ).toVar(), dir = L.div( ln ).toVar(), s = sin( th ).toVar(), c = cos( th ).toVar();
        const droop = select( stalk, .10, mix( .22, .34, tallness ) );
        return { T: vec3( dir.x.mul( s ), c, dir.y.mul( s ) ).mul( height ), B: vec3( dir.x.mul( c ).negate(), s, dir.y.mul( c ).negate() ).mul( height.mul( th.mul( droop ).add( 0.03 ) ) ) };
      };
      const now = leanAt( u.time, false ), a = solve( now.L ), T = a.T.toVar(), Bo = a.B.toVar(), Tp = solve( leanAt( u.timePrev, true ).L ).T.mul( ps1.z.mul( - .48 ).add( 1 ).div( ps.z.mul( - .48 ).add( 1 ) ) ).mul( grew ).toVar();

      const slot = atomicAdd( argS.element( uint( tile.w.mul( 5 ).add( 1 ) ) ), uint( 1 ) ).toVar();
      If( slot.greaterThanEqual( uint( ring.w ) ), () => { Return(); } );
      const o = slot.add( uint( ring.z ) ).toVar();
      const width = select( stalk, .0011, mix( 0.0014, 0.0038, r.x.mul( r.x ).mul( .7 ).add( r.x.mul( .3 ) ) ).mul( mix( 1, 1.12, tallness ) ) ).mul( growth( d ) );

      // Every blade has its own colour at the feet; tussocks keep theirs a little longer; then all of it becomes the colour of the field.
      const own = smoothstep( 34, 6, d ).toVar(), clump = smoothstep( 60, 14, d ).toVar(), field = smoothstep( 12, 46, d ).max( smoothstep( 8, 3, small ).mul( .8 ) ).mul( mix( 1, .62, smoothstep( .12, .42, facing ).mul( smoothstep( 60, 34, d ) ) ) ).toVar();      // on a slope that faces the eye one looks between the blades for longer
      const nz = [ 0, 1, 2, 3, 4 ].map( ( i ) => ( i === 1 ? n89 : i === 4 ? n46 : noiseAt( xz0, lookSizes[ i ] ).toVar() ) ), land = { y: root.y, n: n2 }, tint = grassTint( xz, true, land, nz ).mul( mix( 1, mix( .80, 1.22, ch.x ), clump ) ).mul( mix( 1, mix( .86, 1.14, q.x ), own ) ).toVar();
      tint.assign( mix( tint, tint.mul( vec3( 1.22, 1.04, .70 ) ), ch.y.mul( ch.y ).mul( .8 ).mul( clump ) ) );    // some tussocks lean yellow
      tint.assign( mix( tint, vec3( .36, .275, .125 ).mul( mix( .7, 1.15, q.x ) ), select( dead, own.mul( .70 ).add( .18 ), 0 ) ) );
      const farC = vec3( tint ).toVar(); If( field.greaterThan( .004 ), () => { farC.assign( fieldColour( xz, true, facing, land, nz ).mul( mix( 1, mix( .86, 1.24, ch.x ), smoothstep( 90, 30, d ).mul( .8 ) ) ) ); } );
      const col = mix( select( stalk, hw.xyz.mul( mix( .8, 1.2, q.x ) ), tint ), farC, field.mul( select( stalk, .75, 1 ) ) ).mul( sheen( now.w, canopyH ) );
      const kind = select( stalk, 1, select( dead, mix( 0, .5, own ), 0 ) );
      A.element( o ).assign( uvec4( floatBitsToUint( root.x ), floatBitsToUint( root.y ), floatBitsToUint( root.z ), packUnorm4x8( vec4( col.clamp( 0, 1 ).sqrt(), now.w.clamp( 0, 1 ) ) ) ) );
      B.element( o ).assign( uvec4( packHalf2x16( T.xy ), packHalf2x16( vec2( T.z, Bo.x ) ), packHalf2x16( Bo.yz ), packHalf2x16( vec2( width, field ) ) ) );
      C.element( o ).assign( uvec4( packSnorm2x16( vec2( face.y.negate(), face.x ) ), packHalf2x16( Tp.xy ), packHalf2x16( vec2( Tp.z, d ) ), packUnorm4x8( vec4( n2.mul( 0.5 ).add( 0.5 ), saturate( len.mul( keep ).mul( .62 ).max( alone.mul( .85 ) ) ), kind ) ) ) );

    } )().computeKernel( [ 64 ] ).setName( 'Grass place' );
    this.kernel.dispatchSize = [ 0, 1, 1 ];

    // a full ring must not draw into the records of the next one; the shadow casters draw the same blades
    const caps = uniformArray( RINGS.map( ( r ) => r.cap ), 'uint' );
    this.limit = Fn( () => {
      const c = min( atomicLoad( argS.element( instanceIndex.mul( uint( 5 ) ).add( uint( 1 ) ) ) ), caps.element( instanceIndex ) ).toVar(); atomicStore( argS.element( instanceIndex.mul( uint( 5 ) ).add( uint( 1 ) ) ), c );
      If( instanceIndex.lessThan( uint( SH ) ), () => { atomicStore( argS.element( instanceIndex.add( uint( NR ) ).mul( uint( 5 ) ).add( uint( 1 ) ) ), c ); } );
    } )().compute( NR ).setName( 'Grass limit' );

    // ---------- draw
    const vN = varying( vec3( 0 ), 'gN' ), vS = varying( vec4( 0 ), 'gS' ), vG = varying( vec3( 0 ), 'gG' ), vC = varying( vec4( 0 ), 'gC' ), vD = varying( vec4( 0 ), 'gD' ), vK = varying( float( 0 ), 'gK' );
    const read = () => {
      const a = A.element( instanceIndex ).toVar(), b = B.element( instanceIndex ).toVar(), c = C.element( instanceIndex ).toVar(), b1 = unpackHalf2x16( b.y ).toVar(), at = attribute( 'position', 'vec3' ), t = at.y, x = at.x, k = mix( 0.75, 1.25, t ), t1 = t.oneMinus();
      const root = vec3( uintBitsToFloat( a.x ), uintBitsToFloat( a.y ), uintBitsToFloat( a.z ) ).toVar(), T = vec3( unpackHalf2x16( b.x ), b1.x ).toVar(), Bo = vec3( b1.y, unpackHalf2x16( b.z ) ).toVar();
      const bow = Bo.mul( t.mul( t1 ).mul( 3 ).mul( k ) ).toVar(), p = root.add( T.mul( t ) ).add( bow ).toVar(), s2 = unpackSnorm2x16( c.x );
      return { a, b, c, x, t, k, t1, root, T, Bo, bow, p, S0: vec3( s2.x, 0, s2.y ), e: unpackUnorm4x8( c.w ).toVar(), hwN: unpackHalf2x16( b.w ).toVar() };
    };
    const position = Fn( ( builder ) => {
      const { a, c, x, t, k, t1, root, T, Bo, bow, p, S0, e, hwN } = read(), c2 = unpackHalf2x16( c.z ).toVar(), Tp = vec3( unpackHalf2x16( c.y ), c2.x );
      const tan = normalize( T.add( Bo.mul( t.mul( - 2 ).add( 1 ).mul( k ).add( t.mul( t1 ).mul( 0.5 ) ).mul( 3 ) ) ) ).toVar();
      const V = u.eye.sub( p ).toVar(), dist = length( V ).toVar(), Vn = V.div( dist ).toVar(), S1 = normalize( S0.sub( tan.mul( dot( S0, tan ) ) ) ).toVar();
      const right = normalize( cross( vec3( 0, 1, 0 ), Vn ) ).toVar(), on = smoothstep( 0.55, 1, abs( dot( S1, Vn ) ) ), isStalk = smoothstep( .8, .9, e.w ).toVar();    // edge-on: turn to the camera
      const S = normalize( mix( S1, right.mul( sign( dot( S1, right ).add( 1e-4 ) ) ), max( on.mul( 0.75 ), isStalk ).max( smoothstep( 6, 22, dist ).mul( .8 ) ) ) ).toVar();
      const leaf = t1.mul( t.mul( 2.1 ).add( .72 ) ).max( 0 ).pow( 0.72 );
      const headW = smoothstep( .66, .82, t ).mul( t1.mul( 3.6 ).clamp( 0, 1 ) ).mul( 3.4 ).add( .9 );                               // a stem that ends in a slim head
      const profile = mix( leaf, headW, isStalk ), floorPx = pxHalf( dist ).mul( isStalk.mul( - .3 ).add( 1 ) ).mul( dist ).div( u.fovScale ).mul( t.greaterThan( .999 ).select( .5, 1 ) );      // blunt tips, never thinner than a pixel
      const off = S.mul( x ).mul( max( hwN.x.mul( profile ), floorPx ) ).toVar(), cu = unpackUnorm4x8( a.w ).toVar(), nx = e.xy.mul( 2 ).sub( 1 ).toVar();
      vN.assign( cross( S, tan ) ); vS.assign( vec4( S, x ) ); vG.assign( vec3( nx.x, 1, nx.y ) ); vC.assign( vec4( cu.xyz.mul( cu.xyz ), cu.w ) ); vD.assign( vec4( t, c2.y, e.z, hwN.y ) ); vK.assign( e.w );
      if ( builder.needsPreviousData() ) positionPrevious.assign( root.add( Tp.mul( t ) ).add( bow ).add( off ) );
      return p.add( off );
    } );

    // vD: along the blade 0..1, distance, length share, how far it has become part of the field
    const t = vD.x, set = vD.w, far = max( smoothstep( 3, 24, vD.y ), set ).toVar(), x = vS.w, near = smoothstep( 1.0, 6, vD.y ).oneMinus().toVar();
    const isStalk = smoothstep( .8, .9, vK ).toVar(), isDead = smoothstep( .3, .5, vK ).mul( isStalk.oneMinus() ).toVar();
    const m = this.material = new FoliageMaterial( { side: THREE.DoubleSide } );
    m.positionNode = position();
    const fold = x.mul( mix( .62, .40, near ) ).add( sign( x ).mul( near.mul( .28 ) ) );                                              // the crease along the midrib catches light on one half only
    const nBlade = normalize( vN ).mul( faceDirection ).add( vS.xyz.mul( fold ) ).add( vec3( 0, 0.34, 0 ) );
    m.normalNode = normalize( cameraViewMatrix.mul( vec4( normalize( mix( normalize( nBlade ), normalize( vG ), max( far.mul( .80 ), set ) ) ), 0 ) ).xyz );
    const up = t.mul( vD.z.div( .62 ) ).toVar();                                                                                             // height of this point inside the sward, 0 ground .. 1 top
    const rootShade = mix( mix( mix( .10, .50, far ), 1, smoothstep( 0, .78, up ) ), 1, set.mul( .85 ) );
    const rib = abs( x ), veins = sin( x.mul( 17 ) ).mul( .07 ).add( smoothstep( .16, .03, rib ).mul( .20 ) ).mul( near ).add( 1 );
    m.colorNode = Fn( () => {
      const green = vC.xyz.mul( mix( mix( vec3( .62, .72, .60 ), vec3( 1.04, 1.02, 1 ), smoothstep( 0, .7, t ) ), vec3( 1 ), set ) ).toVar();
      green.assign( mix( green, vec3( .40, .30, .14 ), smoothstep( .80, 1, t ).mul( smoothstep( .35, .9, vD.z.mul( 7.3 ).fract() ) ).mul( .75 ).mul( near ) ) );                          // burnt tips on some
      green.assign( mix( green, green.mul( vec3( 1.35, 1.25, 1.15 ) ).add( vec3( .05, .045, .02 ) ), smoothstep( .16, .0, t ).mul( isDead.oneMinus() ).mul( .55 ).mul( near ) ) );       // pale sheath at the base
      const stem = mix( mix( vec3( .20, .21, .075 ), vC.xyz, .55 ), vC.xyz, set ), stalkC = mix( stem, vC.xyz.mul( sin( t.mul( 310 ).add( x.mul( 2.4 ) ) ).mul( near ).mul( .10 ).add( 1 ) ), smoothstep( .62, .74, t ) );
      return mix( green, stalkC, isStalk ).mul( veins ).mul( mix( rootShade, 1, isStalk.mul( .6 ) ) ).mul( mix( 1, WET_LEAF, u.wetness ) );
    } )();
    m.aoNode = mix( mix( mix( .16, .62, far ), 1, smoothstep( 0, .75, up ) ), .95, set.mul( .85 ) );
    m.thicknessNode = mix( t.mul( .8 ).add( .25 ).mul( smoothstep( .05, .7, up ) ).mul( isDead.mul( - .4 ).add( 1 ) ), .72, set );         // more light through the thin upper part
    m.glossNode = u.wetness.mul( .9 ).add( 1 ).mul( smoothstep( 3.5, 15, vD.y ).oneMinus() ).mul( t ).mul( .60 ).mul( isStalk.oneMinus() ).mul( isDead.mul( - .7 ).add( 1 ) );

    // Past ten metres a blade is a few pixels: everything that is only seen close up is left out, and the rest is worked out at its few corners. Same light, a third of the data per corner.
    const fN = varying( vec3( 0 ), 'gfN' ), fC = varying( vec4( 0 ), 'gfC' ), fT = varying( float( 0 ), 'gfT' );
    const plain = this.farMaterial = new FoliageMaterial( { side: THREE.DoubleSide } );
    plain.positionNode = Fn( ( builder ) => {
      const { a, c, x, t, k, t1, root, T, Bo, bow, p, S0, e, hwN } = read(), c2 = unpackHalf2x16( c.z ).toVar(), Tp = vec3( unpackHalf2x16( c.y ), c2.x ), set = hwN.y;
      const V = u.eye.sub( p ).toVar(), dist = length( V ).toVar(), right = normalize( vec3( V.z, 0, V.x.negate() ) ).toVar(), isStalk = smoothstep( .8, .9, e.w ).toVar(), turn = max( smoothstep( 6, 22, dist ).mul( .8 ).add( .2 ), isStalk );
      const S = normalize( mix( S0, right.mul( sign( dot( S0, right ).add( 1e-4 ) ) ), turn ) ).toVar();
      const leaf = t1.mul( t.mul( 2.1 ).add( .72 ) ).max( 0 ).pow( 0.72 ), profile = mix( leaf, smoothstep( .66, .82, t ).mul( t1.mul( 3.6 ).clamp( 0, 1 ) ).mul( 3.4 ).add( .9 ), isStalk );
      const off = S.mul( x ).mul( max( hwN.x.mul( profile ), pxHalf( dist ).mul( isStalk.mul( - .3 ).add( 1 ) ).mul( dist ).div( u.fovScale ).mul( t.greaterThan( .999 ).select( .5, 1 ) ) ) ).toVar(), cu = unpackUnorm4x8( a.w ).toVar(), nx = e.xy.mul( 2 ).sub( 1 ).toVar();
      const far = max( smoothstep( 3, 24, c2.y ), set ).toVar(), N0 = cross( S, T.add( Bo.mul( t.mul( - 6 ).add( 3 ) ) ) ), nB = normalize( N0.mul( sign( dot( N0, V ) ) ) ).add( S.mul( x.mul( .4 ) ) ).add( vec3( 0, .34, 0 ) );
      fN.assign( mix( normalize( nB ), normalize( vec3( nx.x, 1, nx.y ) ), max( far.mul( .80 ), set ) ) );
      const up = t.mul( e.z.div( .62 ) ).toVar(), shade = mix( mix( mix( .10, .50, far ), 1, smoothstep( 0, .78, up ) ), 1, max( set.mul( .85 ), isStalk.mul( .6 ) ) ), col = cu.xyz.mul( cu.xyz );
      const green = col.mul( mix( mix( vec3( .62, .72, .60 ), vec3( 1.04, 1.02, 1 ), smoothstep( 0, .7, t ) ), vec3( 1 ), set ) ), stalkC = mix( mix( mix( vec3( .20, .21, .075 ), col, .55 ), col, set ), col, smoothstep( .62, .74, t ) );
      fC.assign( vec4( mix( green, stalkC, isStalk ).mul( shade ), mix( mix( mix( .16, .62, far ), 1, smoothstep( 0, .75, up ) ), .95, set.mul( .85 ) ) ) );
      fT.assign( mix( t.mul( .8 ).add( .25 ).mul( smoothstep( .05, .7, up ) ), .72, set ) );
      if ( builder.needsPreviousData() ) positionPrevious.assign( root.add( Tp.mul( t ) ).add( bow ).add( off ) );
      return p.add( off );
    } )();
    plain.normalNode = normalize( cameraViewMatrix.mul( vec4( normalize( fN ), 0 ) ).xyz ); plain.colorNode = fC.xyz.mul( mix( 1, WET_LEAF, u.wetness ) ); plain.aoNode = fC.w; plain.thicknessNode = fT;

    // blades in the shadow map: a third of them, three times as wide, so the map stays steady while they sway
    const shade = this.shadeMaterial = new THREE.MeshBasicNodeMaterial( { side: THREE.DoubleSide } );
    shade.positionNode = Fn( () => { const { x, t, p, root, S0, e, hwN, t1 } = read(), on = e.z.mul( 97.3 ).fract().lessThan( .36 ); return on.select( p.add( S0.mul( x ).mul( max( hwN.x.mul( 2.2 ), .008 ) ).mul( t1.mul( .8 ).add( .2 ) ) ), root.sub( vec3( 0, .2, 0 ) ) ); } )();

    // one buffer with every blade shape, and three objects: close blades, plain blades, shadow casters. Each draws its rings with one indirect call per ring.
    const pos = [], ix = [], shape = ( seg, blunt, i ) => {
      const base = pos.length / 3, first = ix.length;
      for ( let k = 0; k < seg + ( blunt ? 1 : 0 ); k ++ ) { const v = Math.pow( k / seg, 0.9 ); pos.push( - 1, v, 0, 1, v, 0 ); }
      if ( ! blunt ) pos.push( 0, 1, 0 );
      for ( let k = 0; k < seg - ( blunt ? 0 : 1 ); k ++ ) { const a = k * 2; ix.push( a, a + 1, a + 3, a, a + 3, a + 2 ); }
      if ( ! blunt ) ix.push( 2 * seg - 2, 2 * seg - 1, 2 * seg );
      args[ i * 5 ] = ix.length - first; args[ i * 5 + 2 ] = first; args[ i * 5 + 3 ] = base;
    };
    RINGS.forEach( ( r, i ) => shape( r.seg, r.r0 >= 10, i ) ); for ( let i = 0; i < SH; i ++ ) shape( 2 - i, false, NR + i );
    const P = new THREE.BufferAttribute( new Float32Array( pos ), 3 ), I = new THREE.BufferAttribute( new Uint16Array( ix ), 1 ); this.object = new THREE.Group(); this.object.name = 'Grass';
    const draw = ( list, mat, name ) => { const g = new THREE.BufferGeometry(); g.setAttribute( 'position', P ); g.setIndex( I ); g.setIndirect( argAttr, list.map( ( i ) => i * 20 ) ); const o = new THREE.Mesh( g, mat ); o.frustumCulled = false; o.name = name; this.object.add( o ); return o; };
    const isNear = ( i ) => RINGS[ i ].r0 < 10, ids = RINGS.map( ( _, i ) => i ), a0 = draw( ids.filter( isNear ), m, 'Grass near' ), a1 = draw( ids.filter( ( i ) => ! isNear( i ) ), plain, 'Grass far' ); a0.receiveShadow = a1.receiveShadow = true; a1.renderOrder = 1; this.meshes = [ a0, a1 ];
    const shd = draw( ids.slice( 0, SH ).map( ( i ) => NR + i ), shade, 'Grass shade' ); shd.castShadow = true; shd.layers.set( SHADOW_LAYER ); this.casters = [ shd ];
    this._vp = new THREE.Matrix4(); this._fr = new THREE.Frustum(); this._box = new THREE.Box3(); this._y = [ 0, 0 ];
    this.nodes = [ this.reset, this.kernel, this.limit ]; this.records = { A, B, C };                           // read back by dev/motion-check.js
  }

  // Lists the tiles in view. yRange( x, z, size, out ) -> out = [ min, max ] of the land in that square
  update( camera, yRange ) {
    const c = camera.position, n = this.tileData, box = this._box, reach = this.reach.value, px = 1.62 * u.fovScale.value / 2.0; let k = 0;
    this._vp.multiplyMatrices( camera.projectionMatrix, camera.matrixWorldInverse );
    this._fr.setFromProjectionMatrix( this._vp, camera.coordinateSystem, camera.reversedDepth );
    for ( let i = 0; i < 4; i ++ ) { const p = this._fr.planes[ i ]; this.planes.array[ i ].set( p.normal.x, p.normal.y, p.normal.z, p.constant ); }
    for ( let ri = 0; ri < RINGS.length; ri ++ ) {
      const r = RINGS[ ri ], r1 = ri === RINGS.length - 1 ? r.r1 * reach : r.r1, s = CELL * ( 1 << ri ) * TILE, cx = Math.floor( c.x / s ), cz = Math.floor( c.z / s ), m = Math.ceil( r1 / s ) + 1;
      for ( let j = - m; j <= m; j ++ ) for ( let i = - m; i <= m; i ++ ) {
        const x = ( cx + i ) * s, z = ( cz + j ) * s, nx = Math.max( x - c.x, 0, c.x - x - s ), nz = Math.max( z - c.z, 0, c.z - z - s );
        if ( nx * nx + nz * nz > ( r1 + .3 ) * ( r1 + .3 ) ) continue;
        const fx = Math.max( Math.abs( x - c.x ), Math.abs( x + s - c.x ) ), fz = Math.max( Math.abs( z - c.z ), Math.abs( z + s - c.z ) );
        if ( r.r0 > .3 && fx * fx + fz * fz < ( r.r0 - .3 ) * ( r.r0 - .3 ) ) continue;
        const near = Math.sqrt( nx * nx + nz * nz ), cell = landAt( x + s * .5, z + s * .5 ); if ( LAND.any[ cell ] === 0 || near > LAND.h[ cell ] * px || ( near > 26 && LAND.crop[ cell ] === 1 ) ) continue;       // nothing grows there, too small to see, or hidden under a crop
        const y = yRange( x, z, s, this._y ); box.min.set( x - 0.5, y[ 0 ] - 0.3, z - 0.5 ); box.max.set( x + s + 0.5, y[ 1 ] + 1.4, z + s + 0.5 );
        if ( k < MAX_TILES && this._fr.intersectsBox( box ) ) { const o = 4 * k ++; n[ o ] = cx + i; n[ o + 1 ] = cz + j; n[ o + 2 ] = ri; n[ o + 3 ] = ri; }
      }
    }
    this.tileCount = k; this.tileAttr.needsUpdate = true; this.kernel.dispatchSize[ 0 ] = k * 16;
  }

}
