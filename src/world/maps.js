// maps.js - the baked world on the GPU. Built from the arrays field.js decoded, so both sides see the same numbers. Everything repeats every 4096 m.
import { DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RedFormat, RepeatWrapping, RGBAFormat, StorageTexture, UnsignedByteType } from 'three/webgpu'; import { Fn, float, floor, fract, instanceIndex, ivec2, max, mix, sqrt, texture, textureLoad, textureStore, uvec2, vec2, vec3, vec4 } from 'three/tsl';
import { L, HALF, uvN } from './wrap.js';
const N = L, M = L / 2;

function make( data, n, format, type, { mips = false, nearest = false, name = '' } = {} ) { const t = new DataTexture( data, n, n, format, type ); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = nearest ? NearestFilter : LinearFilter; t.minFilter = nearest ? NearestFilter : mips ? LinearMipmapLinearFilter : LinearFilter; t.generateMipmaps = mips; if ( mips ) t.anisotropy = 4; t.name = name; t.needsUpdate = true; return t; }
const half = n => { const u = new Uint16Array( n ); return typeof Float16Array === 'function' ? { u, f: new Float16Array( u.buffer ) } : { u, f: new Proxy( u, { set( t, k, v ) { t[ k ] = DataUtils.toHalfFloat( v ); return true; } } ) }; };

// 256 x 256, 4 independent tiling fbm channels, mean .5, soft contrast. A general purpose texture for every surface shader.
function noiseData( n = 256 ) { const o = new Uint8Array( n * n * 4 ), v = new Float32Array( n * n ), h = ( x, y, s ) => { let a = Math.imul( x, 0x27d4eb2d ) ^ Math.imul( y, 0x165667b1 ) ^ Math.imul( s, 0x9e3779b1 ); a = Math.imul( a ^ a >>> 15, 0x85ebca6b ); return ( ( a ^ a >>> 13 ) >>> 0 ) / 4294967296 * 6.2831853; };
	for ( let c = 0; c < 4; c ++ ) { v.fill( 0 ); for ( let k = 0, p = 4, a = 1; k < 6; k ++, p *= 2, a *= .55 ) { const gx = new Float32Array( p * p ), gy = new Float32Array( p * p ); for ( let i = 0; i < p * p; i ++ ) { const t = h( i % p, i / p | 0, c * 31 + k + 1 ); gx[ i ] = Math.cos( t ); gy[ i ] = Math.sin( t ); }
			for ( let j = 0; j < n; j ++ ) for ( let i = 0; i < n; i ++ ) { const x = i / n * p, y = j / n * p, X = x | 0, Y = y | 0, fx = x - X, fy = y - Y, x1 = ( X + 1 ) % p, y1 = ( Y + 1 ) % p, q = t => t * t * t * ( t * ( t * 6 - 15 ) + 10 ), u = q( fx ), w = q( fy ), g = ( a, b, ex, ey ) => gx[ b * p + a ] * ex + gy[ b * p + a ] * ey, A = g( X, Y, fx, fy ), B = g( x1, Y, fx - 1, fy ), C = g( X, y1, fx, fy - 1 ), D = g( x1, y1, fx - 1, fy - 1 ); v[ j * n + i ] += a * ( A + ( B - A ) * u + ( C - A + ( A - B - C + D ) * u ) * w ); } }
		let m = 0, s = 0; for ( const q of v ) m += q; m /= v.length; for ( const q of v ) s += ( q - m ) ** 2; s = Math.sqrt( s / v.length ); for ( let i = 0; i < v.length; i ++ ) o[ i * 4 + c ] = Math.max( 0, Math.min( 255, Math.round( 127.5 + ( v[ i ] - m ) / s * 127.5 / 2.7 ) ) ); }
	return o; }

// Target ground colour per area (TINT in terrain.js, report 03 section 6) over the mean brightness of that area's main scan: a multiplier around 1
const LUM = { down: .13, lawn: .13, stair: .13, cloud: .20, amber: .20, canola: .13, hearth: .20, lake: .11, bone: .32, lily: .12, hollow: .11, grey: .12 };
const lin = c => c <= .04045 ? c / 12.92 : ( ( c + .055 ) / 1.055 ) ** 2.4, tintOf = ( hex, lum ) => [ 1, 3, 5 ].map( i => Math.max( .6, Math.min( 1.4, ( lin( parseInt( hex.slice( i, i + 2 ), 16 ) / 255 ) / lum ) ** .6 ) ) );
const TINT0 = { down: '#626c40', lawn: '#5c6a3a', stair: '#7d8474', cloud: '#7d6037', amber: '#6c5534', canola: '#4a3a1c', hearth: '#6f5220', lake: '#4b4730', bone: '#a3a39c', lily: '#32342c', hollow: '#5a5836', grey: '#40403e' };

export async function createMaps( renderer, field ) {
	const H = field.heights, filterable = renderer.hasFeature ? renderer.hasFeature( 'float32-filterable' ) : true, pause = () => new Promise( r => setTimeout( r, 0 ) );
	const height = make( H, N, RedFormat, FloatType, { name: 'height', nearest: ! filterable } );
	const g4 = new Uint8Array( M * M * 4 ), geoA = field.geo; for ( let i = 0, a = 0, b = 0; i < M * M; i ++, a += 3, b += 4 ) { g4[ b ] = geoA[ a ]; g4[ b + 1 ] = geoA[ a + 1 ]; g4[ b + 2 ] = geoA[ a + 2 ]; g4[ b + 3 ] = 255; }
	const geo = make( g4, M, RGBAFormat, UnsignedByteType, { name: 'geo', mips: true } ), control = make( field.control, M, RGBAFormat, UnsignedByteType, { name: 'control', nearest: true } ), mask = make( field.mask, M, RGBAFormat, UnsignedByteType, { name: 'mask', mips: true } ); await pause();
	const noise = make( noiseData(), 256, RGBAFormat, UnsignedByteType, { name: 'noise', mips: true } );

	// biome weights, 8 m texels, and the ground tint blended from them
	const { TINT } = await import( './terrain.js' ).catch( () => ( {} ) ), ids = field.world.biomes, tints = ids.map( id => tintOf( ( TINT ?? TINT0 )[ id ] ?? TINT0[ id ], LUM[ id ] ) ), bw = [ 0, 1, 2 ].map( () => new Uint8Array( 512 * 512 * 4 ) ), tn = half( 512 * 512 * 4 ), B = field.biome;
	for ( let i = 0; i < 512 * 512; i ++ ) { let r = 0, g = 0, b = 0, s = 0; for ( let k = 0; k < 12; k ++ ) { const w = B[ i * 12 + k ]; bw[ k >> 2 ][ i * 4 + ( k & 3 ) ] = w; s += w; r += w * tints[ k ][ 0 ]; g += w * tints[ k ][ 1 ]; b += w * tints[ k ][ 2 ]; } tn.f[ i * 4 ] = r / s; tn.f[ i * 4 + 1 ] = g / s; tn.f[ i * 4 + 2 ] = b / s; tn.f[ i * 4 + 3 ] = 1; }
	const biome = bw.map( ( d, i ) => make( d, 512, RGBAFormat, UnsignedByteType, { name: 'biome' + i } ) ), tint = make( tn.u, 512, RGBAFormat, HalfFloatType, { name: 'tint' } ); await pause();

	// hydro (report 10, 3.1): water level minus ground, signed and carried 8 m past the shore; turbulence; flow m/s
	const hy = half( M * M * 4 ), lv = field.waterLevel, fl = field.waterFlow, tb = field.waterTurb, y0 = field.levelOf( 0 ), yk = field.levelOf( 1 ) - y0, D = hy.f, ground = i => H[ ( i >> 11 ) * 2 * N + ( i & 2047 ) * 2 ]; let front = [];
	for ( let i = 0; i < M * M; i ++ ) { const o = i * 4; if ( ! lv[ i ] ) { D[ o ] = - 4; continue; } D[ o ] = y0 + yk * lv[ i ] - ground( i ); D[ o + 1 ] = tb[ i ] / 255; D[ o + 2 ] = fl[ i * 2 ] * 2.5 / 127; D[ o + 3 ] = fl[ i * 2 + 1 ] * 2.5 / 127; front.push( i ); }
	{ const seen = new Uint16Array( M * M ), ax = [ 1, - 1, 0, 0, 1, - 1, 1, - 1 ], az = [ 0, 0, 1, - 1, 1, 1, - 1, - 1 ]; for ( const i of front ) seen[ i ] = lv[ i ]; for ( let d = 1; d <= 4; d ++ ) { const next = []; for ( const i of front ) { const x = i & 2047, z = i >> 11; for ( let k = 0; k < 8; k ++ ) { const j = ( ( z + az[ k ] ) & 2047 ) * M + ( ( x + ax[ k ] ) & 2047 ); if ( seen[ j ] ) continue; seen[ j ] = seen[ i ]; D[ j * 4 ] = Math.min( y0 + yk * seen[ i ] - ground( j ), - .03 * d ); next.push( j ); } } front = next; } }
	const hydro = make( hy.u, M, RGBAFormat, HalfFloatType, { name: 'hydro' } ); await pause();

	// ---- helpers. Any world xz, wrapped or not
	const loadH = p => textureLoad( height, p.bitAnd( ivec2( N - 1 ) ) ).r;
	const heightExact = Fn( ( [ xz ] ) => { const q = xz.add( HALF ), i = ivec2( floor( q ) ).toVar(), f = fract( q ).toVar(); return mix( mix( loadH( i ), loadH( i.add( ivec2( 1, 0 ) ) ), f.x ), mix( loadH( i.add( ivec2( 0, 1 ) ) ), loadH( i.add( ivec2( 1, 1 ) ) ), f.x ), f.y ); } );   // same bilinear as field.height, free of the sampler's 8 bit weights
	const heightAt = filterable ? xz => texture( height, uvN( xz ) ).level( 0 ).r : heightExact;

	// normals once, from the height map: nx, nz, ridge, sky visibility, with mips
	const normal = new StorageTexture( N, N ); normal.format = RGBAFormat; normal.type = UnsignedByteType; normal.wrapS = normal.wrapT = RepeatWrapping; normal.magFilter = LinearFilter; normal.minFilter = LinearMipmapLinearFilter; normal.generateMipmaps = true; normal.anisotropy = 8; normal.name = 'normal';
	const build = Fn( () => { const p = ivec2( instanceIndex.mod( N ), instanceIndex.div( N ) ).toVar(), h = ( x, y ) => loadH( p.add( ivec2( x, y ) ) ), gx = h( 1, 0 ).sub( h( - 1, 0 ) ).mul( 2 ).add( h( 1, 1 ).sub( h( - 1, 1 ) ) ).add( h( 1, - 1 ).sub( h( - 1, - 1 ) ) ).div( 8 ), gz = h( 0, 1 ).sub( h( 0, - 1 ) ).mul( 2 ).add( h( 1, 1 ).sub( h( 1, - 1 ) ) ).add( h( - 1, 1 ).sub( h( - 1, - 1 ) ) ).div( 8 ), n = vec3( gx.negate(), 1, gz.negate() ).normalize(), g = texture( geo, vec2( p ).add( 1 ).div( N ) ).level( 0 );
		textureStore( normal, uvec2( p ), vec4( n.xz.mul( .5 ).add( .5 ), g.r, g.g ) ).toWriteOnly(); } )().compute( N * N, [ 64 ] );
	await renderer.computeAsync( build );
	const normalRaw = xz => texture( normal, uvN( xz ) ), normalAt = Fn( ( [ xz ] ) => { const t = normalRaw( xz ).toVar(), n = t.xy.mul( 2 ).sub( 1 ).toVar(); return vec4( vec3( n.x, sqrt( max( float( 1 ).sub( n.dot( n ) ), .002 ) ), n.y ).normalize(), t.w ); } );

	return { height, normal, control, mask, geo, noise, tint, biome, hydro,
		heightAt, heightExact, normalAt, ridgeAt: xz => normalRaw( xz ).z.mul( 2 ).sub( 1 ),
		controlAt: xz => texture( control, uvN( xz, 2 ) ), maskAt: xz => texture( mask, uvN( xz, 2 ) ), horizonAt: xz => texture( geo, uvN( xz, 2 ) ).b, geoAt: xz => texture( geo, uvN( xz, 2 ) ),
		tintAt: xz => texture( tint, uvN( xz, 8 ) ).rgb, biomesA: xz => texture( biome[ 0 ], uvN( xz, 8 ) ), biomesB: xz => texture( biome[ 1 ], uvN( xz, 8 ) ), biomesC: xz => texture( biome[ 2 ], uvN( xz, 8 ) ),
		hydroAt: xz => texture( hydro, uvN( xz, 2 ) ),                    // vec4( depth, turbulence, flow x, flow z )
		dispose() { for ( const t of [ height, normal, control, mask, geo, noise, tint, hydro, ...biome ] ) t.dispose(); } };
}
