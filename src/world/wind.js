// wind.js - one gust field for shaders and audio: the wind you hear is the wind you see. JS and TSL evaluate the same closed form over the same 256 x 256 map.
// Two scrolling layers: broad gust fronts (95 m, 5 m/s, squared so calm is common and gusts are events) and small eddies (23 m, 3.2 m/s).
// Both tiles divide 4096 m exactly, so the field has no seam on the torus. The direction drifts by about +-25 degrees over minutes.
import { DataTexture, LinearFilter, RedFormat, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector4 } from 'three/webgpu'; import { Fn, texture, uniform, vec2, vec4 } from 'three/tsl';
import { L, HALF } from './wrap.js'; import { u } from '../core/uniforms.js';

export const WIND = { t1: L / 43, t2: L / 178, t3: L / 23, v1: 5, v2: 3.2, calm: 1.1, gust: 8.6, swirl: .5, dir: [ .8, .6 ], size: 256 };
// strength per area: misty forest .25, lake .35, meadow .6, golden hill .85, ridge 1.0 (report 02, 5.1)
const STRENGTH = { down: .60, lawn: .40, stair: .55, cloud: 1.0, amber: .85, canola: .65, hearth: .70, lake: .38, bone: .62, lily: .25, hollow: .25, grey: .30 };

// ---- the gust map: R fronts (3 octaves, 4 periods), G eddies (12 periods), B slow swirl (3 periods), A second eddies
function gustMap( n = WIND.size ) {
	const hash = ( x, y, s ) => { let h = Math.imul( x, 374761393 ) ^ Math.imul( y, 668265263 ) ^ Math.imul( s, 1274126177 ); h = Math.imul( h ^ h >>> 13, 1103515245 ); return ( ( h ^ h >>> 16 ) >>> 0 ) / 4294967296 * Math.PI * 2; };
	const perlin = ( x, y, p, s ) => { const X = Math.floor( x ), Y = Math.floor( y ), fx = x - X, fy = y - Y, g = ( i, j ) => { const a = hash( ( X + i ) % p, ( Y + j ) % p, s ); return Math.cos( a ) * ( fx - i ) + Math.sin( a ) * ( fy - j ); }, q = t => t * t * t * ( t * ( t * 6 - 15 ) + 10 ), ux = q( fx ), uy = q( fy ), a = g( 0, 0 ), b = g( 1, 0 ), c = g( 0, 1 ), d = g( 1, 1 ); return a + ( b - a ) * ux + ( c - a + ( a - b - c + d ) * ux ) * uy; };
	const spec = [ [ 4, 3, 11 ], [ 12, 1, 23 ], [ 3, 2, 37 ], [ 12, 2, 53 ] ], out = new Uint8Array( n * n * 4 ), v = new Float32Array( n * n );
	spec.forEach( ( [ p, oct, s ], c ) => { let lo = 9, hi = - 9; for ( let j = 0; j < n; j ++ ) for ( let i = 0; i < n; i ++ ) { let a = 1, q = p, h = 0; for ( let o = 0; o < oct; o ++ ) { h += a * perlin( i / n * q, j / n * q, q, s + o ); a *= .5; q *= 2; } v[ j * n + i ] = h; lo = Math.min( lo, h ); hi = Math.max( hi, h ); } for ( let i = 0; i < n * n; i ++ ) out[ i * 4 + c ] = Math.round( ( v[ i ] - lo ) / ( hi - lo ) * 255 ); } );
	return out; }
const S = 128;                                                             // local strength map, 32 m texels
function strengthMap( field ) { const o = new Uint8Array( S * S ).fill( 153 ); if ( ! field?.world ) return o; const w = new Float32Array( 12 ), k = field.world.biomes.map( id => STRENGTH[ id ] );
	for ( let j = 0; j < S; j ++ ) for ( let i = 0; i < S; i ++ ) { const x = i * 32 - HALF, z = j * 32 - HALF, h = field.height( x, z ); field.biomes( x, z, w ); let s = 0; for ( let q = 0; q < 12; q ++ ) s += w[ q ] * k[ q ]; let m = 0; for ( let a = 0; a < 8; a ++ ) m += field.height( x + Math.cos( a * .785 ) * 130, z + Math.sin( a * .785 ) * 130 ); const expo = Math.max( - 1, Math.min( 1, ( h - m / 8 ) / 26 ) ); s *= 1 + .30 * expo; s += .25 * Math.max( 0, Math.min( 1, ( h - 130 ) / 80 ) ) * ( 1 - s ); s *= 1 - .35 * Math.max( 0, field.canopy( x, z ) - .3 ); o[ j * S + i ] = Math.round( 255 * Math.max( .12, Math.min( 1, s ) ) ); } return o; }

// ---- time: distance the air has travelled, in units of layer speed. Closed form, so any past or future moment can be asked for.
const A1 = .32, T1 = 2 * Math.PI / 411, A2 = .15, T2 = 2 * Math.PI / 173, [ DX, DZ ] = WIND.dir, Q = { x: 0, z: 0, dx: 0, dz: 0 };
function travel( t ) { const n = - A1 / T1 * Math.cos( T1 * t ) - A2 / T2 * Math.cos( T2 * t ), m = A1 * Math.sin( T1 * t ) + A2 * Math.sin( T2 * t ); Q.x = DX * t - DZ * n; Q.z = DZ * t + DX * n; Q.dx = DX - DZ * m; Q.dz = DZ + DX * m; return Q; }
const frac = v => v - Math.floor( v );

export function createWind( field ) {
	const map = gustMap(), str = strengthMap( field ), n = WIND.size, tap = ( A, N, ch, c, U, V ) => { const x = frac( U ) * N - .5, y = frac( V ) * N - .5, X = Math.floor( x ), Y = Math.floor( y ), a = x - X, b = y - Y, x0 = ( X + N ) % N, x1 = ( X + 1 ) % N, y0 = ( Y + N ) % N * N, y1 = ( Y + 1 ) % N * N, p = A[ ( y0 + x0 ) * ch + c ], q = A[ ( y0 + x1 ) * ch + c ], r = A[ ( y1 + x0 ) * ch + c ], s = A[ ( y1 + x1 ) * ch + c ]; return ( p + ( q - p ) * a + ( r - p + ( p - q - r + s ) * a ) * b ) / 255; };
	const out = { u: 0, dx: 0, dz: 0, gust: 0 };
	// u = speed at 2 m height in m/s (calm 0.5 to 1, normal 2 to 4, gusts 5 to 7, ridge up to 9), dx dz = unit direction the air moves to, gust 0..1
	const sample = ( x, z, t = u.time.value ) => { const q = travel( t ), g1 = tap( map, n, 4, 0, x / WIND.t1 - q.x * WIND.v1 / WIND.t1, z / WIND.t1 - q.z * WIND.v1 / WIND.t1 ), g2 = tap( map, n, 4, 1, x / WIND.t2 - q.x * WIND.v2 / WIND.t2, z / WIND.t2 - q.z * WIND.v2 / WIND.t2 ), sw = ( tap( map, n, 4, 2, x / WIND.t3 - q.x / WIND.t3, z / WIND.t3 - q.z / WIND.t3 ) - .5 ) * WIND.swirl * 2, s = tap( str, S, 1, 0, ( x + HALF + 16 ) / L, ( z + HALF + 16 ) / L ), g = ( .75 * g1 * g1 + .25 * g2 );
		const dx = q.dx - q.dz * sw, dz = q.dz + q.dx * sw, l = 1 / Math.sqrt( dx * dx + dz * dz ); const b = boost?.value ?? 0; out.gust = Math.min( 1, g * s * ( 1 + b ) ); out.u = s * ( WIND.calm + WIND.gust * g ) * ( 1 + b ); out.dx = dx * l; out.dz = dz * l; return out; };

	const tex = ( data, w, fmt, name ) => { const t = new DataTexture( data, w, w, fmt, UnsignedByteType ); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = t.magFilter = LinearFilter; t.name = name; t.needsUpdate = true; return t; }, T = tex( map, n, RGBAFormat, 'gusts' ), K = tex( str, S, RedFormat, 'windStrength' );
	// Scroll offsets are kept on the CPU in double precision and wrapped to one tile; the shader only adds velocity * ( time - now ), so it stays exact after hours.
	const boost = uniform( 0 );                                                              // a passing gust, 0..1, set by src/sky/weather.js
	const off = uniform( new Vector4() ), off3 = uniform( new Vector4() ), vel = uniform( new Vector4() ); let last = NaN;
	const sync = () => { const t = u.time.value; if ( t === last ) return; last = t; const q = travel( t ); off.value.set( frac( q.x * WIND.v1 / WIND.t1 ), frac( q.z * WIND.v1 / WIND.t1 ), frac( q.x * WIND.v2 / WIND.t2 ), frac( q.z * WIND.v2 / WIND.t2 ) ); off3.value.set( frac( q.x / WIND.t3 ), frac( q.z / WIND.t3 ), 0, 0 ); vel.value.set( q.dx, q.dz, t, 0 ); };
	for ( const v of [ off, off3, vel ] ) v.onFrameUpdate( () => { sync(); } ); sync();
	// -> vec4( direction x, direction z, gust 0..1, speed m/s ). Use u.time, and u.timePrev for positionPrevious. Valid in every shader stage.
	const windAt = Fn( ( [ xz, time ] ) => { const dt = time.sub( vel.z ), d = vel.xy, a = texture( T, xz.div( WIND.t1 ).sub( off.xy ).sub( d.mul( dt.mul( WIND.v1 / WIND.t1 ) ) ) ).level( 0 ).r, b = texture( T, xz.div( WIND.t2 ).sub( off.zw ).sub( d.mul( dt.mul( WIND.v2 / WIND.t2 ) ) ) ).level( 0 ).g, sw = texture( T, xz.div( WIND.t3 ).sub( off3.xy ).sub( d.mul( dt.div( WIND.t3 ) ) ) ).level( 0 ).b.sub( .5 ).mul( WIND.swirl * 2 ), s = texture( K, xz.add( HALF + 16 ).div( L ) ).level( 0 ).r, g = a.mul( a ).mul( .75 ).add( b.mul( .25 ) ).toVar(), dir = d.add( vec2( d.y.negate(), d.x ).mul( sw ) ).normalize(); return vec4( dir, g.mul( s ).mul( boost.add( 1 ) ).min( 1 ), s.mul( g.mul( WIND.gust ).add( WIND.calm ) ).mul( boost.add( 1 ) ) ); } );
	return { name: 'wind', sample, windAt, boost, dir: () => { const q = travel( u.time.value ), l = Math.hypot( q.dx, q.dz ); out.dx = q.dx / l; out.dz = q.dz / l; return out; }, map: T, strength: K, data: map, sync, update: sync, dispose() { T.dispose(); K.dispose(); } }; }
export const create = async ctx => createWind( ctx.field );
