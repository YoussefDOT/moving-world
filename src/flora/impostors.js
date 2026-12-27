// Far trees. Every model is baked once from many sides into one layer of a texture array and drawn as one card per tree.
// Nothing here is random per frame or per pixel: a card shows ONE baked view, bent by the baked rounding of its crown, so it turns like a solid thing.
// Where two views meet, and where the real tree hands over to its card, leaf-sized clumps change one after the other. The clumps are fixed to the tree, so a walk past it stays quiet.
import * as THREE from 'three/webgpu';
import { Fn, storage, uniform, uniformArray, vertexIndex, instanceIndex, uint, int, float, vec2, vec3, vec4, sin, cos, asin, atan, max, min, abs, dot, cross, normalize, length, log2, exp2, clamp, mix, floor, ceil, fract, select, smoothstep, step, varying, texture, mrt, positionPrevious, screenCoordinate, cameraProjectionMatrix, cameraViewMatrix } from 'three/tsl';
import { u } from '../core/uniforms.js';
import { TreeMaterial, leafLook, barkSurface, octDecode, unpackTint } from './treegpu.js';

// big trees and low plants have their own sheets. A sheet is 3 rows. Slim models: 12 views at three heights. Wide models: 12 views at eye level in two rows, then 6 from above
const SHEET = [ [ 1536, 1152 ], [ 768, 576 ] ], ROWS = 3, AZ = 12, MARGIN = .965, TAU = 6.2831853;
export const SMALL = /^(shrub|juniper|stump|log|hedge)$/;
const octEncode = ( n ) => { const s = n.div( abs( n.x ).add( abs( n.y ) ).add( abs( n.z ) ) ).toVar(), sg = vec2( select( s.x.greaterThanEqual( 0 ), 1, - 1 ), select( s.y.greaterThanEqual( 0 ), 1, - 1 ) ); return select( s.z.lessThan( 0 ), abs( s.yx ).oneMinus().mul( sg ), s.xy ).mul( .5 ).add( .5 ); };
const basis = ( a, e ) => { const ca = cos( a ), sa = sin( a ), ce = cos( e ), se = sin( e ); return { f: vec3( ce.mul( sa ), se, ce.mul( ca ) ), r: vec3( ca, 0, sa.negate() ), up: vec3( se.mul( sa ).negate(), ce, se.mul( ca ).negate() ), ce, se }; };

// soft blobs with an even spread of values, tiling. One texel is a quarter of a clump
function clumpNoise( n = 128 ) {
  let s = 77; const R = () => { s = ( s * 1664525 + 1013904223 ) >>> 0; return s / 4294967296; }, m = n / 4, g = Float32Array.from( { length: m * m }, R ), v = new Float32Array( n * n ), q = ( t ) => t * t * ( 3 - 2 * t );
  for ( let j = 0; j < n; j ++ ) for ( let i = 0; i < n; i ++ ) { const x = i / 4, y = j / 4, X = x | 0, Y = y | 0, a = q( x - X ), b = q( y - Y ), G = ( p, r ) => g[ ( ( Y + r ) % m ) * m + ( X + p ) % m ]; v[ j * n + i ] = ( G( 0, 0 ) * ( 1 - a ) + G( 1, 0 ) * a ) * ( 1 - b ) + ( G( 0, 1 ) * ( 1 - a ) + G( 1, 1 ) * a ) * b; }
  const o = Array.from( v.keys() ).sort( ( a, b ) => v[ a ] - v[ b ] ), d = new Uint8Array( n * n ); o.forEach( ( k, i ) => { d[ k ] = 2 + i / o.length * 251; } );
  const t = new THREE.DataTexture( d, n, n, THREE.RedFormat, THREE.UnsignedByteType ); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; t.name = 'Tree clumps'; return t;
}

export class ImpostorSet {

  constructor( lib, pick ) {
    this.lib = lib; this.sets = [ [], [] ]; for ( const v of lib.variants ) if ( pick( v ) ) { v.sheet = SMALL.test( v.sp.name ) ? 1 : 0; v.layer = this.sets[ v.sheet ].length; this.sets[ v.sheet ].push( v ); }
    const arr = ( w, h, n, name, srgb ) => { const rt = new THREE.RenderTarget( w, h, { depth: n, depthBuffer: false, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true } ), t = rt.texture; t.name = name; t.mipmapsAutoUpdate = false; t.anisotropy = 1; if ( srgb ) t.colorSpace = THREE.SRGBColorSpace; return rt; };
    this.sheets = this.sets.map( ( l, i ) => { const [ w, h ] = SHEET[ i ], n = Math.max( 1, l.length ); return { w, h, colour: arr( w, h, n, 'Tree views ' + i, true ), shape: arr( w / 2, h / 2, n, 'Tree view shapes ' + i ) }; } );
    this.bytes = this.sheets.reduce( ( s, q, i ) => s + q.w * q.h * 5 * 1.334 * this.sets[ i ].length, 0 );
    // a: centre y, half height, radius, swap distance   b: columns, 1 = wide, highest elevation, layer
    this.pa = uniformArray( lib.variants.map( () => new THREE.Vector4() ) ); this.pb = uniformArray( lib.variants.map( () => new THREE.Vector4() ) );
    for ( const v of lib.variants ) { const m = v.meta, y0 = Math.min( 0, Math.max( m.min[ 1 ], - .5 ) ), wide = m.radius * 2 / m.height > .5 ? 1 : 0; this.pa.array[ v.id ].set( ( y0 + m.max[ 1 ] ) / 2, ( m.max[ 1 ] - y0 ) / 2, m.radius, 60 ); this.pb.array[ v.id ].set( wide ? 6 : 12, wide, wide ? .55 : .65, v.layer ?? 0 ); }
    this.ph = uniformArray( lib.variants.flatMap( ( v ) => { const o = this.outline( v.meta.hull ); return [ new THREE.Vector4( ...o.slice( 0, 4 ) ), new THREE.Vector4( ...o.slice( 4 ) ) ]; } ) );
    this.clumps = clumpNoise();
  }

  // Five heights and widths that enclose the model from every side ( meta.hull ) with as little empty card as possible: empty pixels cost as much as full ones
  outline( h ) {
    const n = 32, H = Array.from( { length: n }, ( _, i ) => Math.min( 1, Math.max( h?.[ Math.max( 0, i - 1 ) ] ?? 1, h?.[ i ] ?? 1, h?.[ Math.min( n - 1, i + 1 ) ] ?? 1 ) + .06 ) ), top = ( a, b ) => { let m = 0; for ( let i = a; i < b; i ++ ) m = Math.max( m, H[ i ] ); return m; }; let best = 1e9, out = null;
    for ( let a = 1; a < n - 2; a ++ ) for ( let b = a + 1; b < n - 1; b ++ ) for ( let c = b + 1; c < n; c ++ ) { const s = [ top( 0, a ), top( a, b ), top( b, c ), top( c, n ) ], w = [ s[ 0 ], Math.max( s[ 0 ], s[ 1 ] ), Math.max( s[ 1 ], s[ 2 ] ), Math.max( s[ 2 ], s[ 3 ] ), s[ 3 ] ], area = a * ( w[ 0 ] + w[ 1 ] ) + ( b - a ) * ( w[ 1 ] + w[ 2 ] ) + ( c - b ) * ( w[ 2 ] + w[ 3 ] ) + ( n - c ) * ( w[ 3 ] + w[ 4 ] ); if ( area < best ) { best = area; out = [ a / n, b / n, c / n, ...w ]; } }
    this.saved = ( this.saved ?? 0 ) + 1 - best / ( n * 2 ); return out;
  }
  tileWidth( v ) { return SHEET[ v.sheet ][ 0 ] / this.pb.array[ v.id ].x; }

  bake( renderer, tex ) {
    const { lib } = this, id = uniform( 0 ), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera( - 1, 1, 1, - 1, 0, 1 );
    const V = { n: varying( vec3( 0 ), 'kN' ), c: varying( vec3( 0 ), 'kC' ), l: varying( vec4( 0 ), 'kL' ), k: varying( vec3( 0 ), 'kK' ) }, W = { n: varying( vec3( 0 ), 'kbN' ), b: varying( vec4( 0 ), 'kbB' ), o: varying( vec4( 0 ), 'kbO' ), x: varying( vec4( 0 ), 'kbX' ) }, vz = varying( float( 0 ), 'kZ' );
    const clip = ( p ) => {
      const a = this.pa.element( uint( id ) ), b = this.pb.element( uint( id ) ), k = instanceIndex, cols = uint( b.x ), col = float( k.mod( cols ) ), row = float( k.div( cols ) ), top = step( 24, float( k ).add( b.y.mul( 12 ) ) ).mul( b.y );     // wide: tiles 12.. look from above
      const az = mix( float( k.mod( uint( AZ ) ) ).div( AZ ), float( k.mod( uint( 6 ) ) ).div( 6 ), top ).mul( TAU ), el = mix( row.mul( .5 ).mul( b.y.oneMinus() ), float( 1 ), top ).mul( b.z );
      const B = basis( az, el ), q = p.sub( vec3( 0, a.x, 0 ) ).toVar(), x = dot( q, B.r ).div( a.z ).mul( MARGIN ), y = dot( q, B.up ).div( a.y.mul( B.ce ).add( a.z.mul( B.se ) ) ).mul( MARGIN ), z = dot( q, B.f ).div( a.z.mul( B.ce ).add( a.y.mul( B.se ) ) ).mul( .5 ).add( .5 ).clamp( 0, 1 ).toVar();
      vz.assign( z );
      return vec4( col.add( .5 ).add( x.mul( .5 ) ).div( b.x ).mul( 2 ).sub( 1 ), float( 1 ).sub( row.add( .5 ).sub( y.mul( .5 ) ).div( ROWS ).mul( 2 ) ), ( renderer.reversedDepthBuffer ? z : z.oneMinus() ).mul( .98 ).add( .01 ), 1 );
    };
    const mk = ( vertexNode, color, normal, sky ) => { const m = new THREE.NodeMaterial(); m.side = THREE.DoubleSide; m.vertexNode = vertexNode; m.fog = false; m.lights = false; m.fragmentNode = mrt( { albedo: vec4( color, 1 ), shape: vec4( octEncode( normalize( normal ) ), vz, sky ) } ); return m; };
    const leaf = new THREE.Mesh( lib.leafGeometry( 1 ), mk( lib.leafVertex( 1, false, V, { id, clip } ), V.c, V.n, V.l.x ) ), S = barkSurface( W, tex ), bark = new THREE.Mesh( lib.barkGeometry(), mk( lib.barkVertex( false, W, { id, clip } ), S.color, W.n, W.b.z ) );
    // Multisampled work sheets, then a copy that spreads colours, normals and light into the empty texels ( no dark rims in the smaller mips )
    const work = SHEET.map( ( [ w, h ], i ) => { const rt = new THREE.RenderTarget( w, h, { count: 2, samples: 4, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true } ); [ 'albedo', 'shape' ].forEach( ( n, k ) => { rt.textures[ k ].name = n; rt.textures[ k ].minFilter = THREE.LinearMipmapLinearFilter; rt.textures[ k ].generateMipmaps = true; } ); rt.textures[ 0 ].colorSpace = THREE.SRGBColorSpace; return this.sets[ i ].length ? rt : null; } );
    const copy = ( rt, half ) => { const m = new THREE.NodeMaterial(); m.fog = false; m.lights = false; const [ w, h ] = half ? [ rt.width / 2, rt.height / 2 ] : [ rt.width, rt.height ], uvp = screenCoordinate.xy.div( vec2( w, h ) ), t0 = texture( rt.textures[ 0 ] ), t1 = texture( rt.textures[ half ? 1 : 0 ] );
      m.fragmentNode = Fn( () => { const o = half ? 1 : 0, c0 = t0.sample( uvp ).level( o ).a.toVar(), acc = vec4( t1.sample( uvp ).level( o ).rgb, c0 ).toVar(), sky = half ? t1.sample( uvp ).level( o ).a.toVar() : null;
        for ( let l = o + 1; l < 8; l ++ ) { const a = t0.sample( uvp ).level( l ).a.toVar(), c = t1.sample( uvp ).level( l ).toVar(), k = acc.a.oneMinus().mul( a.mul( 6 ).min( 1 ) ).div( a.max( .004 ) ).toVar(); acc.rgb.addAssign( c.rgb.mul( k ) ); if ( half ) sky.addAssign( c.a.mul( k ) ); acc.a.addAssign( a.mul( k ) ); }
        const e = acc.a.max( .01 ), r = acc.rgb.div( e ); return half ? vec4( r, sky.div( e ) ) : vec4( r, c0 ); } )(); return new THREE.QuadMesh( m ); };
    const copies = work.map( ( rt ) => rt && [ copy( rt, false ), copy( rt, true ) ] );
    const saved = { rt: renderer.getRenderTarget(), mrt: renderer.getMRT(), color: renderer.getClearColor( new THREE.Color() ), alpha: renderer.getClearAlpha() };
    renderer.setMRT( null ); renderer.setClearColor( 0x000000, 0 );
    const args = new THREE.IndirectStorageBufferAttribute( new Uint32Array( 5 * 16 ), 1 ), off = []; leaf.geometry.setIndirect( args, off ); const bargs = new THREE.IndirectStorageBufferAttribute( new Uint32Array( 5 ), 1 ); bark.geometry.setIndirect( bargs, 0 );
    leaf.frustumCulled = bark.frustumCulled = false; scene.add( leaf, bark );
    this.sets.forEach( ( list, s ) => list.forEach( ( v, k ) => {
      id.value = v.id; const wide = this.pb.array[ v.id ].y, tiles = wide ? 18 : 36, CH = 32768; off.length = 0;
      for ( let q = 0; q < v.count; q += CH ) { args.array.set( [ Math.min( CH, v.count - q ) * 12, tiles, 0, ( v.leafBase + v.meta.far + q ) * 8, 0 ], off.length * 5 ); off.push( off.length * 20 ); } args.needsUpdate = true; leaf.visible = v.count > 0;
      const b = v.bark[ 0 ]; bargs.array.set( [ b.count, tiles, b.first, b.base, 0 ] ); bargs.needsUpdate = true; bark.visible = b.count > 0;
      renderer.setRenderTarget( work[ s ] ); renderer.render( scene, cam );
      [ this.sheets[ s ].colour, this.sheets[ s ].shape ].forEach( ( rt, i ) => { if ( k === list.length - 1 ) rt.texture.mipmapsAutoUpdate = true; renderer.setRenderTarget( rt, k ); copies[ s ][ i ].render( renderer ); rt.texture.mipmapsAutoUpdate = false; } );
    } ) );
    renderer.setRenderTarget( saved.rt ); renderer.setMRT( saved.mrt ); renderer.setClearColor( saved.color, saved.alpha );
    leaf.material.dispose(); bark.material.dispose(); leaf.geometry.dispose(); for ( const c of copies ) c?.forEach( ( q ) => q.material.dispose() ); for ( const w of work ) w?.dispose();
  }

  // trees: Float32Array 8 per tree: x, y, z, scale, yaw, variant, tint, spare
  draws( trees, count ) {
    const L = 4096; this.treeS = storage( new THREE.StorageBufferAttribute( trees, 4 ), 'vec4', count * 2 ).toReadOnly();
    const list = ( cap, name ) => { const ids = new Uint32Array( cap ), attr = new THREE.StorageBufferAttribute( ids, 1 ); attr; return { ids, attr, node: storage( attr, 'uint', cap ).toReadOnly(), n: 0, cap, name }; };
    // sheet: which textures. depth: true depth per pixel, so neighbours pass through each other like solid crowns
    const build = ( l, sheet, { shadow = false, depth = false } ) => {
      const tC = this.sheets[ sheet ].colour.texture, tS = this.sheets[ sheet ].shape.texture, HT = SHEET[ sheet ][ 1 ] / ROWS, WT = SHEET[ sheet ][ 0 ];
      const X = { ray: varying( vec3( 0 ), 'iRay' ), eye: varying( vec3( 0 ), 'iEye' ), a: varying( vec4( 0 ), 'iA' ), b: varying( vec4( 0 ), 'iB' ), v: varying( vec4( 0 ), 'iV' ), q: varying( vec4( 0 ), 'iQ' ), c: varying( vec4( 0 ), 'iC' ), m: varying( vec3( 0 ), 'iM' ), s: varying( float( 1 ), 'iS' ) };
      const vertex = Fn( ( builder ) => {
        const word = l.node.element( instanceIndex ).toVar(), id = word.bitAnd( uint( 0xffffff ) ).toVar(), t0 = this.treeS.element( id.mul( uint( 2 ) ) ).toVar(), t1 = this.treeS.element( id.mul( uint( 2 ) ).add( uint( 1 ) ) ).toVar(), vi = uint( t1.y ), a = this.pa.element( vi ).toVar(), b = this.pb.element( vi ).toVar(), s = shadow ? t0.w.mul( select( word.greaterThan( uint( 0xffffff ) ), float( 1.32 ), float( 1 ) ) ).toVar() : t0.w;                              // a marked caster stands for two
        const xz = t0.xz.add( floor( u.eye.xz.sub( t0.xz ).div( L ).add( .5 ) ).mul( L ) ), c = vec3( xz.x, t0.y.add( a.x.mul( s ) ), xz.y ).toVar(), toEye = u.eye.sub( c ).toVar(), dist = length( toEye ).toVar();
        const F = ( shadow ? normalize( u.sunDir ) : toEye.div( dist ) ).toVar(), right = normalize( cross( vec3( 0, 1, 0 ), F ) ).toVar(), upc = cross( F, right ).toVar(), se = abs( F.y ), ce = F.y.mul( F.y ).oneMinus().max( 0 ).sqrt();
        const grow = shadow ? float( 1 ) : dist.div( max( dist.sub( a.z.mul( s ).mul( .8 ) ), dist.mul( .5 ) ) ), swap = a.w.mul( s ), fade = shadow ? float( 1 ) : dist.sub( swap.mul( .90 ) ).div( swap.mul( .06 ) ).clamp( 0, 1 ).mul( smoothstep( 2040, 1900, max( abs( toEye.x ), abs( toEye.z ) ) ) );       // near the far side of the torus everything dissolves
        const k = vertexIndex.shiftRight( uint( 1 ) ), h0 = this.ph.element( vi.mul( uint( 2 ) ) ).toVar(), h1 = this.ph.element( vi.mul( uint( 2 ) ).add( uint( 1 ) ) ).toVar(), row = ( a, b, c, d, e ) => select( k.equal( uint( 0 ) ), a, select( k.equal( uint( 1 ) ), b, select( k.equal( uint( 2 ) ), c, select( k.equal( uint( 3 ) ), d, e ) ) ) );
        const wide = mix( row( h0.w, h1.x, h1.y, h1.z, h1.w ), float( 1 ), smoothstep( .1, .3, se ) ), cx = float( vertexIndex.bitAnd( uint( 1 ) ) ).mul( 2 ).sub( 1 ).mul( wide ), cy = row( float( 0 ), h0.x, h0.y, h0.z, float( 1 ) ).mul( 2 ).sub( 1 ), on = step( .001, fade );
        const hh = a.y.mul( ce ).add( a.z.mul( se ) ).mul( s ).toVar(), px = cx.mul( a.z.mul( s ).mul( grow ) ), py = cy.mul( hh.mul( grow ) ), w = c.add( right.mul( px ).mul( on ) ).add( upc.mul( py ).mul( on ) ).toVar();
        const sy = sin( t1.x ), cY = cos( t1.x ), un = ( v ) => vec3( v.x.mul( cY ).sub( v.z.mul( sy ) ), v.y, v.x.mul( sy ).add( v.z.mul( cY ) ) );
        const e = un( shadow ? F.mul( 1000 ) : toEye.div( s ) ).toVar(), d = normalize( e );
        X.eye.assign( e ); X.ray.assign( shadow ? un( F ).negate() : un( w.sub( c ) ).div( s ).sub( e ) ); if ( shadow ) X.eye.assign( e.add( un( w.sub( c ) ).div( s ) ) );
        const pxm = dist.div( u.fovScale ).div( s ).toVar();                                                                  // one internal pixel, in tree metres
        const cell = float( .5 ).mul( exp2( ceil( log2( max( 1, pxm.mul( 5 ) ) ) ) ) );                                        // clumps are half a metre, or a few pixels when that is more
        X.a.assign( a ); X.b.assign( b );
        X.v.assign( vec4( atan( d.x, d.z ).div( TAU ).add( 1 ).mul( AZ ), asin( d.y.clamp( - 1, 1 ) ).div( b.z ).clamp( 0, 1 ).mul( select( b.y.greaterThan( .5 ), float( 1 ), float( 2 ) ) ), fade, shadow ? float( 1 ) : log2( max( float( HT ).mul( pxm ).div( a.y.mul( ce ).add( a.z.mul( se ) ).mul( 2 ) ), float( WT ).div( b.x ).mul( pxm ).div( a.z.mul( 2 ) ) ).max( .01 ) ) ) );
        X.q.assign( vec4( t1.xyz, dist ) ); X.c.assign( vec4( c, s ) ); X.m.assign( vec3( vec2( px, py ).div( s ).div( cell.mul( 32 ) ).add( vec2( fract( t0.x.mul( .713 ) ), fract( t0.z.mul( .371 ) ) ) ), pxm ) );
        if ( ! shadow ) X.s.assign( this.lib.shade ? this.lib.shade.soft( c.add( upc.mul( py ) ).add( u.sunDir.mul( a.z.mul( s ).mul( .9 ).add( .8 ) ) ), a.z.mul( s ).mul( .7 ).clamp( 1, 4 ), 32 ) : float( 1 ) );
        if ( builder.needsPreviousData?.() ) positionPrevious.assign( w );
        return w;
      } )();
      const hit = Fn( () => {
        const a = X.a, b = X.b, wide = b.y.greaterThan( .5 ), n = shadow ? float( .5 ) : texture( this.clumps, X.m.xy ).level( 0 ).r.toVar(), k = n.sub( .5 ).mul( .34 ).add( .5 ).toVar(), j = floor( X.v.y.add( k ) ).toVar(), above = wide.and( j.greaterThan( .5 ) ).toVar();
        const naz = select( above, float( AZ / 2 ), float( AZ ) ).toVar(), i = floor( X.v.x.mul( naz.div( AZ ) ).add( k ) ).toVar(); i.assign( i.sub( floor( i.div( naz ) ).mul( naz ) ) );
        const row = select( wide, select( above, float( 2 ), floor( i.div( 6 ) ) ), j ).toVar(), col = select( wide, i.sub( floor( i.div( 6 ) ).mul( 6 ) ), i ).toVar();
        const B = basis( i.div( naz ).mul( TAU ), select( wide, j, j.mul( .5 ) ).mul( b.z ) ), f = B.f.toVar(), r = B.r.toVar(), up = B.up.toVar(), o = X.eye, d = normalize( X.ray ).toVar(), df = dot( d, f ).min( - .05 ).toVar(), of = dot( o, f ).toVar(), hy = a.y.mul( B.ce ).add( a.z.mul( B.se ) ).toVar(), hz = a.z.mul( B.ce ).add( a.y.mul( B.se ) ).toVar();
        // position on the sheet where the ray is at depth z ( - 1 back .. 1 front ): a straight line p0 + z * dp
        const at = ( z ) => { const q = o.add( d.mul( z.mul( hz ).sub( of ).div( df ) ) ); return vec2( dot( q, r ).div( a.z ), dot( q, up ).div( hy ) ).mul( MARGIN ); };
        // The rounding of the whole crown, taken from strongly blurred depth, moves the picture; single leaves do not. So it turns like a solid tree and stays as sharp as it was baked.
        const p0 = at( float( 0 ) ).toVar(), dp = at( float( 1 ) ).sub( p0 ).toVar(), uvOf = ( p ) => vec2( col.add( .5 ).add( p.x.mul( .5 ) ).div( b.x ), row.add( .5 ).sub( p.y.mul( .5 ) ).div( ROWS ) ), lay = int( b.w ), z = float( 0 ).toVar();
        const round = ( z ) => texture( tS, uvOf( p0.add( dp.mul( z ) ).clamp( - .96, .96 ) ) ).depth( lay ).level( float( sheet ? 2 : 3 ).max( X.v.w ) ).b.mul( 2 ).sub( 1 );
        if ( ! shadow ) { z.assign( round( z ).mul( .85 ) ); z.assign( round( z ) ); z.assign( mix( z, round( z ), .6 ) ); }
        const p = p0.add( dp.mul( z ) ).toVar();
        return vec4( uvOf( p ), z.mul( hz ).sub( of ).div( df ), step( max( abs( p.x ), abs( p.y ) ), .999 ).mul( step( n, X.v.z.mul( 1.02 ) ) ) );
      } )().toVar();
      const lay = int( X.b.w ), fine = X.v.w.sub( .75 ).max( 0 ), tA = texture( tC, hit.xy ).depth( lay ).level( fine ).toVar(), crumb = depth ? smoothstep( .08, .2, texture( tC, hit.xy ).depth( lay ).level( fine.add( 2.6 ) ).a ) : float( 1 ), cov = tA.a.mul( X.v.w.max( 0 ).mul( .16 ).add( 1 ) ).mul( hit.w ).mul( crumb );       // crumb: no specks floating beside the crown
      if ( shadow ) { const m = new THREE.MeshBasicNodeMaterial( { side: THREE.DoubleSide } ); m.name = 'Tree cards shadow'; m.positionNode = vertex; m.maskShadowNode = cov.greaterThan( .4 ); return m; }
      const tB = texture( tS, hit.xy ).depth( lay ).level( fine.sub( .6 ).max( 0 ) ).toVar();
      const sy = sin( X.q.x ), cy = cos( X.q.x ), nl = octDecode( tB.rg ).toVar(), nw = vec3( nl.x.mul( cy ).add( nl.z.mul( sy ) ), nl.y, nl.z.mul( cy ).sub( nl.x.mul( sy ) ) ).toVar(), sky = tB.a;
      const m = new TreeMaterial( { side: THREE.DoubleSide } ); m.name = l.name; m.positionNode = vertex;
      const ndl = dot( nw, u.sunDir ), sun = clamp( sky.mul( .95 ).add( ndl.mul( sky.mul( 1.25 ).min( .7 ) ) ), 0, 1 );
      leafLook( m, { n: nw, c: tA.rgb.mul( unpackTint( X.q.z ) ), l: vec4( sky, sun, X.q.w, 1 ), t: this.lib.param( uint( X.q.y ), 4 ), k: vec3( .55, 0, .2 ), shade: this.lib.shade ? X.s : null } );
      const hp = X.eye.add( normalize( X.ray ).mul( hit.z ) ), surf = X.c.xyz.add( vec3( hp.x.mul( cy ).add( hp.z.mul( sy ) ), hp.y, hp.z.mul( cy ).sub( hp.x.mul( sy ) ) ).mul( X.c.w ) ).toVar();
      m.maskNode = cov.greaterThan( .5 );
      if ( depth ) { const q = cameraProjectionMatrix.mul( cameraViewMatrix.mul( vec4( surf, 1 ) ) ); m.depthNode = q.z.div( q.w ); }
      return m;
    };
    const geo = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute( 'position', new THREE.BufferAttribute( new Float32Array( 30 ), 3 ) ); g.setIndex( [ 0, 1, 2, 3 ].flatMap( ( i ) => [ 0, 1, 2, 2, 1, 3 ].map( ( v ) => v + i * 2 ) ) ); g.instanceCount = 0; return g; };
    const mesh = ( cap, name, sheet, o = {} ) => { const l = list( cap, name ), m = new THREE.Mesh( geo(), build( l, sheet, o ) ); m.frustumCulled = false; m.name = name; m.matrixAutoUpdate = false; m.list = l; m.castShadow = !! o.shadow; m.receiveShadow = false; return m; };                              // the sun is read at the five heights of the card
    this.near = mesh( 1500, 'Tree cards near', 0, { depth: true } ); this.far = mesh( 26000, 'Tree cards far', 0 ); this.low = mesh( 8000, 'Tree cards low', 1 ); this.shade = mesh( 5000, 'Tree card shadows', 0, { shadow: true } );
    this.main = [ this.near, this.far, this.low ]; return this;
  }
  flush( mesh ) { const l = mesh.list; mesh.geometry.instanceCount = l.n; mesh.visible = l.n > 0; if ( l.n ) { l.attr.clearUpdateRanges(); l.attr.addUpdateRange( 0, l.n ); l.attr.needsUpdate = true; } }

}
