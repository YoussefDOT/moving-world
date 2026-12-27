// gen.mjs - pure terrain functions for the bake. Everything is periodic on the 4096 m torus.
import * as D from '../../src/world/data.js'; import { L, HALF, wrap, wrapD } from '../../src/world/wrap.js'; import { erosion, ER, EROSION } from '../../src/world/erosion.js';
export { D, L, HALF, wrap, wrapD, ER };

// ---------------------------------------------------------------- noise (same as the prototype)
export function hash( ix, iz, s ) { let h = Math.imul( ix | 0, 0x27d4eb2d ) ^ Math.imul( iz | 0, 0x165667b1 ) ^ s; h = Math.imul( h ^ ( h >>> 15 ), 0x85ebca6b ); h = Math.imul( h ^ ( h >>> 13 ), 0xc2b2ae35 ); return ( h ^ ( h >>> 16 ) ) >>> 0; }
const GX = new Float64Array( 256 ), GZ = new Float64Array( 256 ); for ( let i = 0; i < 256; i ++ ) { GX[ i ] = Math.cos( i / 256 * Math.PI * 2 ); GZ[ i ] = Math.sin( i / 256 * Math.PI * 2 ); }
export function noise( px, pz, s ) { const ix = Math.floor( px ), iz = Math.floor( pz ), fx = px - ix, fz = pz - iz, a = hash( ix, iz, s ) & 255, b = hash( ix + 1, iz, s ) & 255, c = hash( ix, iz + 1, s ) & 255, d = hash( ix + 1, iz + 1, s ) & 255;
	const va = GX[ a ] * fx + GZ[ a ] * fz, vb = GX[ b ] * ( fx - 1 ) + GZ[ b ] * fz, vc = GX[ c ] * fx + GZ[ c ] * ( fz - 1 ), vd = GX[ d ] * ( fx - 1 ) + GZ[ d ] * ( fz - 1 ), ux = fx * fx * fx * ( fx * ( fx * 6 - 15 ) + 10 ), uz = fz * fz * fz * ( fz * ( fz * 6 - 15 ) + 10 );
	return va + ux * ( vb - va ) + uz * ( vc - va ) + ux * uz * ( va - vb - vc + vd ); }
function fbm0( x, z, f, oct, s, gain ) { let a = 1, v = 0, n = 0; for ( let i = 0; i < oct; i ++ ) { v += a * noise( x * f + i * 17.3, z * f - i * 9.1, s + i * 101 ); n += a; a *= gain; f *= 1.97; } return v / n * 1.6; }
export const sat = t => t < 0 ? 0 : t > 1 ? 1 : t, ss = ( a, b, t ) => { t = sat( ( t - a ) / ( b - a ) ); return t * t * ( 3 - 2 * t ); }, mix = ( a, b, t ) => a + ( b - a ) * t;
export const smin = ( a, b, k ) => { const h = sat( .5 + .5 * ( b - a ) / k ); return mix( b, a, h ) - k * h * ( 1 - h ); }, smax = ( a, b, k ) => - smin( - a, - b, k );
// Seamless noise: inside a band at the border the value cross-fades with the noise one world further on. Weight .5 with zero slope at the
// seam makes it C1 there, and dividing by the RMS weight keeps the amplitude from sagging in the band.
export const BAND = 380;
export function fbm( x, z, f, oct, s, gain = .5 ) {
	x = wrap( x ); z = wrap( z ); const ax = Math.abs( x ), az = Math.abs( z ); if ( ax <= HALF - BAND && az <= HALF - BAND ) return fbm0( x, z, f, oct, s, gain );
	const wx = .5 * ss( HALF - BAND, HALF, ax ), wz = .5 * ss( HALF - BAND, HALF, az ), x2 = x > 0 ? x - L : x + L, z2 = z > 0 ? z - L : z + L; let v = ( 1 - wx ) * ( 1 - wz ) * fbm0( x, z, f, oct, s, gain );
	if ( wx > 0 ) v += wx * ( 1 - wz ) * fbm0( x2, z, f, oct, s, gain ); if ( wz > 0 ) v += ( 1 - wx ) * wz * fbm0( x, z2, f, oct, s, gain ); if ( wx > 0 && wz > 0 ) v += wx * wz * fbm0( x2, z2, f, oct, s, gain );
	return v / Math.sqrt( ( wx * wx + ( 1 - wx ) * ( 1 - wx ) ) * ( wz * wz + ( 1 - wz ) * ( 1 - wz ) ) ); }

// ---------------------------------------------------------------- splines
export function catmull( pts, step ) { const out = [], n = pts.length, dim = pts[ 0 ].length;
	for ( let i = 0; i < n - 1; i ++ ) { const p0 = pts[ Math.max( 0, i - 1 ) ], p1 = pts[ i ], p2 = pts[ i + 1 ], p3 = pts[ Math.min( n - 1, i + 2 ) ], m = Math.max( 1, Math.ceil( Math.hypot( p2[ 0 ] - p1[ 0 ], p2[ 1 ] - p1[ 1 ] ) / step ) );
		for ( let j = 0; j < m; j ++ ) { const t = j / m, t2 = t * t, t3 = t2 * t, r = new Array( dim ); for ( let c = 0; c < dim; c ++ ) r[ c ] = c < 2 ? .5 * ( 2 * p1[ c ] + ( p2[ c ] - p0[ c ] ) * t + ( 2 * p0[ c ] - 5 * p1[ c ] + 4 * p2[ c ] - p3[ c ] ) * t2 + ( 3 * p1[ c ] - p0[ c ] - 3 * p2[ c ] + p3[ c ] ) * t3 ) : p1[ c ] == null || p2[ c ] == null ? null : mix( p1[ c ], p2[ c ], t ); out.push( r ); } }
	out.push( pts[ n - 1 ].slice() ); return out; }

// nearest segment on a set of polylines, bucketed, periodic. near() returns the distance; .seg / .t name the point.
export class SegField {
	constructor( lines, cell, reach ) { const n = this.n = L / cell; this.cell = cell; this.reach = reach; let c = 0; for ( const l of lines ) c += l.length - 1;
		this.ax = new Float64Array( c ); this.az = new Float64Array( c ); this.dx = new Float64Array( c ); this.dz = new Float64Array( c ); this.q = new Float64Array( c ); this.len = new Float64Array( c ); this.line = new Int32Array( c ); this.idx = new Int32Array( c );
		const cells = new Map(); let k = 0; lines.forEach( ( l, li ) => { for ( let i = 0; i < l.length - 1; i ++, k ++ ) { const a = l[ i ], b = l[ i + 1 ], dx = b[ 0 ] - a[ 0 ], dz = b[ 1 ] - a[ 1 ]; this.ax[ k ] = a[ 0 ]; this.az[ k ] = a[ 1 ]; this.dx[ k ] = dx; this.dz[ k ] = dz; this.len[ k ] = Math.hypot( dx, dz ); this.q[ k ] = 1 / ( dx * dx + dz * dz || 1 ); this.line[ k ] = li; this.idx[ k ] = i;
			const x0 = Math.floor( ( Math.min( a[ 0 ], b[ 0 ] ) - reach ) / cell ), x1 = Math.floor( ( Math.max( a[ 0 ], b[ 0 ] ) + reach ) / cell ), z0 = Math.floor( ( Math.min( a[ 1 ], b[ 1 ] ) - reach ) / cell ), z1 = Math.floor( ( Math.max( a[ 1 ], b[ 1 ] ) + reach ) / cell );
			for ( let z = z0; z <= z1; z ++ ) for ( let x = x0; x <= x1; x ++ ) { const key = ( ( z % n ) + n ) % n * n + ( ( x % n ) + n ) % n; let g = cells.get( key ); if ( ! g ) cells.set( key, g = [] ); if ( g[ g.length - 1 ] !== k ) g.push( k ); } } } );
		this.start = new Int32Array( n * n + 1 ); for ( const [ key, g ] of cells ) this.start[ key + 1 ] = g.length; for ( let i = 0; i < n * n; i ++ ) this.start[ i + 1 ] += this.start[ i ];
		this.items = new Int32Array( this.start[ n * n ] ); for ( const [ key, g ] of cells ) this.items.set( g, this.start[ key ] ); this.seg = - 1; this.t = 0;
		this.best = new Float64Array( lines.length ).fill( 1e9 ); this.bseg = new Int32Array( lines.length ); this.bt = new Float64Array( lines.length ); this.hit = new Int32Array( lines.length ); this.hits = 0; }
	key( x, z ) { const n = this.n; return ( ( Math.floor( z / this.cell ) % n ) + n ) % n * n + ( ( Math.floor( x / this.cell ) % n ) + n ) % n; }
	near( x, z ) { const k = this.key( x, z ), e = this.start[ k + 1 ]; let bd = this.reach * this.reach, bs = - 1, bt = 0;
		for ( let i = this.start[ k ]; i < e; i ++ ) { const s = this.items[ i ], px = wrapD( x - this.ax[ s ] ), pz = wrapD( z - this.az[ s ] ), dx = this.dx[ s ], dz = this.dz[ s ]; let t = ( px * dx + pz * dz ) * this.q[ s ]; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px - dx * t, ez = pz - dz * t, d = ex * ex + ez * ez; if ( d < bd ) { bd = d; bs = s; bt = t; } }
		this.seg = bs; this.t = bt; return Math.sqrt( bd ); }
	each( x, z ) { // nearest point per line: .hits lines in .hit[], distances in .best[line]
		const k = this.key( x, z ), e = this.start[ k + 1 ], r2 = this.reach * this.reach; this.hits = 0;
		for ( let i = this.start[ k ]; i < e; i ++ ) { const s = this.items[ i ], px = wrapD( x - this.ax[ s ] ), pz = wrapD( z - this.az[ s ] ), dx = this.dx[ s ], dz = this.dz[ s ]; let t = ( px * dx + pz * dz ) * this.q[ s ]; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px - dx * t, ez = pz - dz * t, d = ex * ex + ez * ez; if ( d >= r2 ) continue;
			const l = this.line[ s ]; let f = false; for ( let q = 0; q < this.hits; q ++ ) if ( this.hit[ q ] === l ) { f = true; break; } if ( ! f ) { this.hit[ this.hits ++ ] = l; this.best[ l ] = 1e18; } if ( d < this.best[ l ] ) { this.best[ l ] = d; this.bseg[ l ] = s; this.bt[ l ] = t; } }
		return this.hits; }
}

// ---------------------------------------------------------------- macro land
const ridgeL = D.RIDGES.map( r => catmull( r.p, 32 ) ), ridgeF = D.RIDGES.map( ( r, i ) => new SegField( [ ridgeL[ i ] ], 128, Math.max( r.wP, r.wN ) * 1.25 + 60 ) );
// Distance, crest height, side and arc position of a ridge as soft averages over its segments: the plain nearest point jumps where a crest line bends, and
// every jump would stand in the land as a straight wall.
const RD = { d: 0, crest: 0, side: 0, at: 0 }, rdD = new Float64Array( 4096 ), rdT = new Float64Array( 4096 ), rdS = new Float64Array( 4096 );
function ridgeAt( i, x, z ) { const F = ridgeF[ i ], k = F.key( x, z ), a = F.start[ k ], e = F.start[ k + 1 ]; if ( a === e ) return false; let m = 1e9;
	for ( let q = a; q < e; q ++ ) { const s = F.items[ q ], px = wrapD( x - F.ax[ s ] ), pz = wrapD( z - F.az[ s ] ), dx = F.dx[ s ], dz = F.dz[ s ], t = sat( ( px * dx + pz * dz ) * F.q[ s ] ), ex = px - dx * t, ez = pz - dz * t, d = Math.sqrt( ex * ex + ez * ez ), n = q - a; rdD[ n ] = d; rdT[ n ] = t; rdS[ n ] = ( dx * pz - dz * px ) / ( F.len[ s ] * Math.max( d, 1e-3 ) ); if ( d < m ) m = d; }
	if ( m > F.reach ) return false; const lam = 7 + .13 * m, l = ridgeL[ i ], S = ridgeS[ i ]; let W = 0, D0 = 0, C = 0, Q = 0, P = 0;
	for ( let q = a; q < e; q ++ ) { const n = q - a, o = ( rdD[ n ] - m ) / lam; if ( o > 9 ) continue; const s = F.items[ q ], j = F.idx[ s ], t = rdT[ n ], w = Math.exp( - o ) * F.len[ s ]; W += w; D0 += w * rdD[ n ]; C += w * ( l[ j ][ 2 ] + ( l[ j + 1 ][ 2 ] - l[ j ][ 2 ] ) * t ); Q += w * Math.max( - 1, Math.min( 1, rdS[ n ] ) ); P += w * ( S[ j ] + t * ( S[ j + 1 ] - S[ j ] ) ); }
	RD.d = D0 / W; RD.crest = C / W; RD.side = Q / W; RD.at = P / W; return true; }
const ridgeS = ridgeL.map( l => { const s = [ 0 ]; for ( let i = 1; i < l.length; i ++ ) s.push( s[ i - 1 ] + Math.hypot( l[ i ][ 0 ] - l[ i - 1 ][ 0 ], l[ i ][ 1 ] - l[ i - 1 ][ 1 ] ) ); return s; } );
const HIL = D.HILLS.map( H => ( { x: H[ 1 ], z: H[ 2 ], rx: H[ 3 ], rz: H[ 4 ], c: Math.cos( H[ 5 ] * Math.PI / 180 ), s: Math.sin( H[ 5 ] * Math.PI / 180 ), y: H[ 6 ], p: H[ 7 ] } ) );
export function macro( x, z ) {
	x = wrap( x ); z = wrap( z );
	const wx = x + 46 * fbm( x, z, 1 / 420, 2, 11 ), wz = z + 46 * fbm( x, z, 1 / 420, 2, 12 );
	let h = 38 + 11 * fbm( x, z, 1 / 780, 3, 21 ) + 6.5 * fbm( x, z, 1 / 230, 3, 22 ) + 1.5 * fbm( x, z, 1 / 74, 2, 23 );
	h += 26 * ss( - 300, - 1000, z ) - 12 * ss( 300, 900, z ) + 8 * ss( 400, 900, x ) * ss( 200, - 500, z );
	// the far lands: one low country that joins west to east (Long Vale) and north to south (Farwater, under the clouds). Highest near z 1250, lowest at Farwater.
	const vale = Math.max( ss( - 1640, - 1950, x ), ss( 1690, 2040, x ) ), north = Math.max( ss( - 1480, - 1790, z ), ss( 1760, 2040, z ) ), far = 11 + 15 * ss( - 1350, 1250, z ) * ss( 1960, 1450, z ) + 4.5 * fbm( x, z, 1 / 520, 2, 24 ) + 3.4 * fbm( x, z, 1 / 160, 3, 25 );
	h = mix( h, far, 1 - ( 1 - vale ) * ( 1 - north ) );
	const base = h;
	for ( let i = 0; i < D.RIDGES.length; i ++ ) { const R = D.RIDGES[ i ]; if ( ! ridgeAt( i, wx, wz ) ) continue;
		let w = mix( R.wN, R.wP, .5 + .5 * RD.side ); if ( R.taper ) { const e = ridgeS[ i ][ ridgeS[ i ].length - 1 ] - RD.at; if ( RD.at < R.taper[ 0 ] ) w *= mix( .38, 1, ss( 0, R.taper[ 0 ], RD.at ) ); if ( e < R.taper[ 1 ] ) w *= mix( .38, 1, ss( 0, R.taper[ 1 ], e ) ); }   // slim ends, so passes stay open
		const crest = R.vary ? base + ( RD.crest - base ) * ( 1 + R.vary * fbm( x, z, 1 / 230, 3, 37 ) ) : RD.crest, t = sat( RD.d / w ), round = ( 1 - t * t ) * ( 1 - t * t ), sharp = Math.pow( 1 - t, 1.7 ), pr = mix( round, sharp, R.s ); if ( pr <= 0 || crest <= base ) continue;
		const rough = 1 + ( R.s > .4 ? .14 : .05 ) * fbm( x, z, 1 / 260, 3, 31 ) * ( 1 - Math.abs( 2 * t - 1 ) ) * 2;
		h = smax( h, base + ( crest - base ) * pr * rough, 16 * sat( pr * 5 ) * sat( ( crest - base ) / 14 ) + 1e-4 ); }     // k -> 0 at the foot: no seam
	for ( const H of HIL ) { const dx = wrapD( wx - H.x ), dz = wrapD( wz - H.z ), u = ( dx * H.c + dz * H.s ) / H.rx, v = ( - dx * H.s + dz * H.c ) / H.rz, t = Math.sqrt( u * u + v * v ); if ( t >= 1.6 ) continue; const pr = 1 / ( 1 + Math.pow( t / .72, H.p * 2 ) ) * ( 1 - ss( 1.1, 1.6, t ) ); h = smax( h, base + ( H.y - base ) * pr, 8 * sat( pr * 5 ) + 1e-4 ); }
	for ( const O of D.BOWLS ) { const t = Math.hypot( wrapD( x - O[ 1 ] ) / O[ 3 ], wrapD( z - O[ 2 ] ) / O[ 4 ] ) + .07 * fbm( x, z, 1 / 150, 3, 33 ); if ( t < 1 ) h = Math.min( h, mix( O[ 5 ] + 3 * fbm( x, z, 1 / 90, 2, 34 ), h, ss( 1 - O[ 6 ], 1, t ) ) ); }
	for ( const P of D.PADS ) { const d = Math.hypot( wrapD( x - P[ 1 ] ), wrapD( z - P[ 2 ] ) ); if ( d < P[ 3 ] + P[ 5 ] ) h = mix( P[ 4 ] + .06 * ( h - P[ 4 ] ), h, ss( P[ 3 ], P[ 3 ] + P[ 5 ], d ) ); }
	for ( const E of D.EASES ) { const d = Math.hypot( wrapD( x - E[ 1 ] ), wrapD( z - E[ 2 ] ) ) / E[ 3 ]; if ( d < 1 ) h += E[ 4 ] * ( 1 - d * d ) * ( 1 - d * d ); }
	return h; }
// The erosion filter follows the slope. At a sharp crest the slope flips within one 8 m cell and would leave a wall there, so its direction is read from a
// softened copy of the land (about 24 m).
export function soften( g, passes = 8 ) { let a = Float32Array.from( g ), b = new Float32Array( a.length ); for ( let p = 0; p < passes; p ++ ) { for ( let j = 0; j < N8; j ++ ) for ( let i = 0; i < N8; i ++ ) { const r = j * N8; b[ r + i ] = .5 * a[ r + i ] + .25 * ( a[ r + ( ( i + 1 ) & M8 ) ] + a[ r + ( ( i - 1 ) & M8 ) ] ); } for ( let j = 0; j < N8; j ++ ) { const u = ( ( j - 1 ) & M8 ) * N8, d = ( ( j + 1 ) & M8 ) * N8, r = j * N8; for ( let i = 0; i < N8; i ++ ) a[ r + i ] = .5 * b[ r + i ] + .25 * ( b[ u + i ] + b[ d + i ] ); } } return a; }

// periodic bicubic on the 512^2 macro grid (8 m) with analytic slope
const N8 = L / 8, W0 = new Float64Array( 4 ), W1 = new Float64Array( 4 ), G0 = new Float64Array( 4 ), G1 = new Float64Array( 4 ), M8 = N8 - 1;
const cw = ( t, o ) => { o[ 0 ] = ( ( - t + 2 ) * t - 1 ) * t / 2; o[ 1 ] = ( ( 3 * t - 5 ) * t * t + 2 ) / 2; o[ 2 ] = ( ( - 3 * t + 4 ) * t + 1 ) * t / 2; o[ 3 ] = ( t - 1 ) * t * t / 2; }, cd = ( t, o ) => { o[ 0 ] = ( - 3 * t * t + 4 * t - 1 ) / 2; o[ 1 ] = ( 9 * t * t - 10 * t ) / 2; o[ 2 ] = ( - 9 * t * t + 8 * t + 1 ) / 2; o[ 3 ] = ( 3 * t * t - 2 * t ) / 2; };
export const T = { h: 0, x: 0, z: 0 };
export function bicubic( g, x, z ) { const fx = ( x + HALF ) / 8, fz = ( z + HALF ) / 8, ix = Math.floor( fx ), iz = Math.floor( fz ); cw( fx - ix, W0 ); cw( fz - iz, W1 ); cd( fx - ix, G0 ); cd( fz - iz, G1 ); let v = 0, gx = 0, gz = 0;
	for ( let j = 0; j < 4; j ++ ) { const r = ( ( iz + j - 1 ) & M8 ) * N8; let a = 0, b = 0; for ( let i = 0; i < 4; i ++ ) { const h = g[ r + ( ( ix + i - 1 ) & M8 ) ]; a += h * W0[ i ]; b += h * G0[ i ]; } v += a * W1[ j ]; gx += b * W1[ j ]; gz += a * G1[ j ]; }
	T.h = v; T.x = gx / 8; T.z = gz / 8; return v; }
export function eroded( g, gs, x, z ) {
	const h = bicubic( g, x, z ); bicubic( gs, x, z ); const sx = T.x, sz = T.z, sl = Math.sqrt( sx * sx + sz * sz ), mask = mix( .10, 1, ss( 95, 200, h ) ) * ss( .04, .30, sl ), f0 = sat( ( h - 60 ) / 230 ) * 2 - 1, fade = f0 < .1 ? f0 : .1 + .26 * ( 1 - Math.exp( - ( f0 - .1 ) / .26 ) ); ER.ridge = 0;   // the fade target is held under .36: at 1 every summit grew a chimney where its slope passes through zero
	 if ( mask < .004 ) return h;
	// in high country the gully size drifts between 70, 105 and 186 m, so no two flanks repeat the same rib spacing
	const hi = ss( 105, 170, h ), n = hi > 0 ? fbm( x, z, 1 / 610, 2, 36 ) : 0, wb = hi * ss( .06, .34, n ), wf = hi * ss( - .06, - .34, n ), wm = 1 - wb - wf; let dh = 0, r = 0;
	if ( wm > .002 ) { dh += wm * erosion( x, z, sx, sz, fade, EROSION.mid ); r += wm * ER.ridge; } if ( wb > .002 ) { dh += wb * erosion( x, z, sx, sz, fade, EROSION.broad ); r += wb * ER.ridge; } if ( wf > .002 ) { dh += wf * erosion( x, z, sx, sz, fade, EROSION.fine ); r += wf * ER.ridge; }
	ER.ridge = r; return h + dh * mask; }

// ---------------------------------------------------------------- water shapes
const LK = D.LAKES.map( l => { let x0 = 1e9, x1 = - 1e9, z0 = 1e9, z1 = - 1e9; for ( const c of l.c ) { x0 = Math.min( x0, c[ 0 ] - c[ 2 ] ); x1 = Math.max( x1, c[ 0 ] + c[ 2 ] ); z0 = Math.min( z0, c[ 1 ] - c[ 2 ] ); z1 = Math.max( z1, c[ 1 ] + c[ 2 ] ); } const m = l.shore + 40; return { cx: ( x0 + x1 ) / 2, cz: ( z0 + z1 ) / 2, hx: ( x1 - x0 ) / 2 + m, hz: ( z1 - z0 ) / 2 + m }; } );
export function lakeSD( i, x, z ) { // about metres from the shore, negative inside. 1e9 when far away
	const l = D.LAKES[ i ], b = LK[ i ]; if ( Math.abs( wrapD( x - b.cx ) ) > b.hx || Math.abs( wrapD( z - b.cz ) ) > b.hz ) return 1e9;
	if ( l.warp ) { const a = l.warp * fbm( x, z, 1 / 95, 2, 71 ); z += l.warp * fbm( x + a, z, 1 / 95, 2, 72 ); x += a; }
	let d = 1e9; for ( const c of l.c ) d = smin( d, Math.hypot( wrapD( x - c[ 0 ] ), wrapD( z - c[ 1 ] ) ) - c[ 2 ], c[ 2 ] * .35 ); for ( const c of l.island ) d = smax( d, c[ 2 ] - Math.hypot( wrapD( x - c[ 0 ] ), wrapD( z - c[ 1 ] ) ), c[ 2 ] * .3 ); return d; }
// lake floor: a wading shelf, then a smooth shelving bowl. No step at the waterline, 9 m in the middle, never steeper than about 25 degrees
export const lakeBed = ( l, e ) => { const q = - e; if ( l.depth > 5 ) return l.y - Math.min( l.depth, .02 + .055 * q + ( l.depth - 1.2 ) * ss( 9, 62, q ) + .0045 * Math.min( q, 40 ) ); if ( l.depth > 1 ) return l.y - Math.min( l.depth, .02 + .11 * q ); return l.y - l.depth * ss( - .2, .5, q ); };
export function drownedRoad( x, z ) { let d = 1e9; for ( const ln of D.DROWNED_ROAD.lines ) for ( let i = 0; i < ln.length - 1; i ++ ) { const a = ln[ i ], b = ln[ i + 1 ], dx = b[ 0 ] - a[ 0 ], dz = b[ 1 ] - a[ 1 ], px = wrapD( x - a[ 0 ] ), pz = wrapD( z - a[ 1 ] ), t = sat( ( px * dx + pz * dz ) / ( dx * dx + dz * dz ) ); d = Math.min( d, Math.hypot( px - dx * t, pz - dz * t ) ); } return d; }

// rock over the mine: ground at least `cover` above the roof along the tunnel, falling away to the sides like a natural spur
const TUN = D.TUNNEL.p, tunF = new SegField( [ TUN ], 64, 40 ), tunS = [ 0 ]; for ( let i = 1; i < TUN.length; i ++ ) tunS.push( tunS[ i - 1 ] + Math.hypot( TUN[ i ][ 0 ] - TUN[ i - 1 ][ 0 ], TUN[ i ][ 1 ] - TUN[ i - 1 ][ 1 ] ) );
export function tunnelAt( x, z ) { const d = tunF.near( x, z ), s = tunF.seg; if ( s < 0 ) return null; const a = TUN[ tunF.idx[ s ] ], b = TUN[ tunF.idx[ s ] + 1 ], t = tunF.t, k = tunF.idx[ s ]; return { d, s: tunS[ k ] + t * ( tunS[ k + 1 ] - tunS[ k ] ), len: tunS[ TUN.length - 1 ], y: mix( a[ 2 ], b[ 2 ], t ), w: mix( a[ 3 ], b[ 3 ], t ), h: mix( a[ 4 ], b[ 4 ], t ) }; }
export function tunnelCover( x, z, h ) { const q = tunnelAt( x, z ); if ( ! q ) return h; const e = Math.min( q.s, q.len - q.s ), up = q.y + q.h + D.TUNNEL.cover + .5 * fbm( x, z, 1 / 14, 2, 50 ) + .6 - Math.max( 0, q.d - q.w - 1.4 ) * .62, open = ss( .8, 3.2, e ); h = mix( h, smax( h, up, 2.5 ), open * ss( 40, 20, q.d ) );
	for ( const [ a, b ] of [ [ TUN[ 0 ], TUN[ 1 ] ], [ TUN[ TUN.length - 1 ], TUN[ TUN.length - 2 ] ] ] ) { const dx = a[ 0 ] - b[ 0 ], dz = a[ 1 ] - b[ 1 ], l = Math.hypot( dx, dz ), px = x - a[ 0 ], pz = z - a[ 1 ], out = ( px * dx + pz * dz ) / l, d = Math.hypot( px, pz ); h = mix( a[ 2 ], h, Math.max( ss( 2.6, 8, d ), ss( - .4, - 1.6, out ) ) ); }   // level sill in front of each mouth
	return h; }

// running water. e = distance from the waterline, negative in the stream. `k` 0 = rill (carved at least 1.9 m wide so a 1 m grid can hold it) .. 1 = river
export const riverK = w => ss( 1.15, 1.9, w );
export const riverHalf = ( w, x, z ) => { const k = riverK( w ); return w * ( 1 + ( k < 1 ? ( 1 - k ) * .22 * fbm( x, z, 1 / 7, 2, 41 ) : 0 ) + ( k > 0 ? k * .35 * fbm( x, z, 1 / 22, 2, 41 ) : 0 ) ); };
export const riverDepth = w => mix( .07 + .20 * w, .25 + .165 * w, riverK( w ) );                                // report 10: about .1 m in a rill, .3 in a brook, .8 to 1.2 in a river
export function riverTarget( e, y, w, dep = riverDepth( w ) ) { const k = riverK( w ); let a = 0, b = 0;   // ground height the water wants at e
	if ( k > 0 ) b = e < 0 ? y - dep * ( 1 - Math.pow( Math.max( 0, 1 + e / w ), 2.2 ) ) - .02 : y - .02 + .37 * ss( - .4, 2.6, e ) - .37 * ss( - .4, 2.6, 0 ) + .02 * e + Math.max( 0, e - 1 ) * .10 + ( e / 46 ) * ( e / 46 ) * 9;
	if ( k < 1 ) { const c = Math.max( w, .95 ), q = ( e + w ) / c, o = e + w - c; a = q < 1 ? y + .03 - ( dep + .03 ) * ( 1 - q * q ) : y + .03 + .10 * ss( 0, 1.0, o ) + .10 * o + ( o / 9 ) * ( o / 9 ) * 1.3; }
	return k <= 0 ? a : k >= 1 ? b : mix( a, b, k ); }
const sq = v => v * v; export const riverRaise = ( h, e, y, w ) => { const k = riverK( w ), a = Math.max( 0, e - 1.9 ), b = Math.max( 0, e - 3.4 ), l = mix( .16 * ss( - .3, .7, e ) - .11 * a - .08 * sq( a ), .36 * ss( - .4, 2.4, e ) - .09 * b - .022 * sq( b ), k ); return Math.max( h, y + l ); };   // a natural levee where the land beside the stream lies lower
export const riverCut = ( h, e, tgt, w, y ) => { const k = riverK( w ), n = mix( .9, 2.6, k ); if ( e < n ) return Math.min( h, tgt ); return Math.max( smin( h, tgt, mix( .8, 4, k ) * ss( n, n * 3.4, e ) + .01 ), Math.min( h, y + mix( .12, .33, k ) ) ); };   // valley sides, but never below the bank
// Hydraulics along a solved course (report 10, 3.4): riffles and pools alternate every six widths, riffles sit where paths ford.
export function hydraulics( Lc, ford = () => 0 ) { const n = Lc.length, s = new Float64Array( n ); for ( let i = 1; i < n; i ++ ) s[ i ] = s[ i - 1 ] + Math.hypot( Lc[ i ][ 0 ] - Lc[ i - 1 ][ 0 ], Lc[ i ][ 1 ] - Lc[ i - 1 ][ 1 ] ); const U = new Float64Array( n ), dep = new Float64Array( n ), turb = new Float64Array( n ); let q = 0;
	for ( let i = 0; i < n; i ++ ) { const c = Lc[ i ], w = c[ 3 ], a = Math.max( 0, i - 2 ), b = Math.min( n - 1, i + 2 ), S = Math.max( 0, ( Lc[ a ][ 2 ] - Lc[ b ][ 2 ] ) / Math.max( 1, s[ b ] - s[ a ] ) ), k = riverK( w ); if ( i ) q += ( s[ i ] - s[ i - 1 ] ) / ( 12 * Math.max( w, .8 ) );
		let r = Math.sin( ( q + .35 * fbm( c[ 0 ], c[ 1 ], 1 / 90, 2, 48 ) ) * Math.PI * 2 ); const f = ford( c[ 0 ], c[ 1 ] ); r = mix( r, 1, f ); const rp = Math.max( 0, r ), rn = Math.max( 0, - r );
		dep[ i ] = riverDepth( w ) * mix( 1 - .3 * rp + .3 * rn, 1 - .55 * rp + .6 * rn, k ); U[ i ] = Math.min( 2.4, manning( S, w ) * ( 1 + .5 * rp - .4 * rn ) );
		const p = Lc[ Math.max( 0, i - 1 ) ], m = Lc[ Math.min( n - 1, i + 1 ) ], d1 = Math.atan2( c[ 1 ] - p[ 1 ], c[ 0 ] - p[ 0 ] ), d2 = Math.atan2( m[ 1 ] - c[ 1 ], m[ 0 ] - c[ 0 ] ), cv = i && i < n - 1 ? Math.abs( Math.atan2( Math.sin( d2 - d1 ), Math.cos( d2 - d1 ) ) ) / Math.max( 1, s[ Math.min( n - 1, i + 1 ) ] - s[ i ] ) : 0, Fr = U[ i ] / Math.sqrt( 9.81 * dep[ i ] );
		turb[ i ] = sat( 1.4 * ( Fr - .35 ) + 2.5 * Math.max( 0, S - .03 ) + .4 * cv * w + .35 * rp ); }
	return { s, U, dep, turb }; }
export const manning = ( slope, w ) => { const R = riverDepth( w ) * .6, S = Math.max( .0008, slope ), n = Math.max( .04, .32 * Math.pow( S, .38 ) * Math.pow( R, - .16 ) ); return Math.min( 2.2, Math.pow( R, 2 / 3 ) * Math.sqrt( S ) / n ); };   // mean speed m/s, Jarrett's n for steep streams

// ---------------------------------------------------------------- biomes
const NB = D.BIOMES.length, BD = new Float64Array( NB );
export function biomeWeights( x, z, out, k = 11 ) { x = wrap( x ); z = wrap( z ); const wx = x + 300 * fbm( x, z, 1 / 480, 5, 51 ), wz = z + 300 * fbm( x, z, 1 / 480, 5, 52 ); let s = 0, m = 1e9;
	for ( let i = 0; i < NB; i ++ ) { const b = D.BIOMES[ i ]; BD[ i ] = Math.hypot( wrapD( wx - b[ 2 ] ), wrapD( wz - b[ 3 ] ) ) / b[ 4 ]; }
	for ( const a of D.ANCHORS ) { const i = D.BIOME_IDS.indexOf( a[ 0 ] ), d = Math.hypot( wrapD( wx - a[ 1 ] ), wrapD( wz - a[ 2 ] ) ) / a[ 3 ]; if ( d < BD[ i ] ) BD[ i ] = d; }
	for ( let i = 0; i < NB; i ++ ) if ( BD[ i ] < m ) m = BD[ i ]; for ( let i = 0; i < NB; i ++ ) s += out[ i ] = Math.exp( - ( BD[ i ] - m ) * k ); for ( let i = 0; i < NB; i ++ ) out[ i ] /= s; return out; }

// ---------------------------------------------------------------- solvers (main thread)
export const pathL = D.PATHS.map( p => catmull( p.p, 3 ) );                                                      // the lines the land is shaped for
const nearestOf = ( L, q ) => { let b = 0, bd = 1e18; L.forEach( ( c, i ) => { const d = ( c[ 0 ] - q[ 0 ] ) ** 2 + ( c[ 1 ] - q[ 1 ] ) ** 2; if ( d < bd ) { bd = d; b = i; } } ); return b; };
export const pathR = pathL.map( ( P, i ) => { let R = P.map( ( q, j ) => [ q[ 0 ], q[ 1 ], j ] ); for ( const d of D.DETOURS ) { if ( ! D.PATHS[ i ].n.startsWith( d.path + ' ' ) ) continue; const a = d.from ? nearestOf( R, d.from ) : - 1, b = d.to ? nearestOf( R, d.to ) : R.length, k = [ ...( a >= 0 ? [ R[ a ] ] : [] ), ...d.p, ...( b < R.length ? [ R[ b ] ] : [] ) ].map( q => [ q[ 0 ], q[ 1 ] ] ), C = catmull( k, 3 ).map( q => [ q[ 0 ], q[ 1 ], - 1 ] ); R = [ ...R.slice( 0, Math.max( 0, a ) ), ...( a >= 0 ? [ R[ a ], ...C.slice( 1 ) ] : C ) ]; if ( b < P.length ) { R.pop(); R.push( ...P.map( ( q, j ) => [ q[ 0 ], q[ 1 ], j ] ).slice( b ) ); } } return R; } );   // the lines people walk: [ x, z, sample of pathL or -1 ]
export function solveLine( pts, land, { step = 10, drop = .5, fall = .004, y0 = null, y1 = null, maxFall = .30, soft = 0, meet = null } = {} ) { // water height along a course: never uphill, never above its banks
	const Lc = catmull( pts, step ), n = Lc.length, pin = new Array( n ).fill( null ); for ( const q of pts ) if ( q[ 2 ] != null ) { let b = 0, bd = 1e9; Lc.forEach( ( c, i ) => { const d = Math.hypot( c[ 0 ] - q[ 0 ], c[ 1 ] - q[ 1 ] ); if ( d < bd ) { bd = d; b = i; } } ); pin[ b ] = q[ 2 ]; } if ( y0 != null ) pin[ 0 ] = y0; if ( y1 != null ) pin[ n - 1 ] = y1;
	// land = lowest ground within a step across the course, so the water does not hang over a side slope
	const g = Lc.map( ( c, i ) => { const a = Lc[ Math.max( 0, i - 1 ) ], b = Lc[ Math.min( n - 1, i + 1 ) ], dx = b[ 0 ] - a[ 0 ], dz = b[ 1 ] - a[ 1 ], l = Math.hypot( dx, dz ) || 1, w = Math.max( c[ 3 ], 1 ), px = - dz / l * w, pz = dx / l * w; return Math.min( land( c[ 0 ], c[ 1 ] ), .5 * ( land( c[ 0 ] + px, c[ 1 ] + pz ) + land( c[ 0 ] - px, c[ 1 ] - pz ) ) ); } );
	const seg = i => Math.hypot( Lc[ i ][ 0 ] - Lc[ i - 1 ][ 0 ], Lc[ i ][ 1 ] - Lc[ i - 1 ][ 1 ] ), y = new Array( n ); y[ 0 ] = pin[ 0 ] ?? g[ 0 ] - drop;
	for ( let i = 1; i < n; i ++ ) { let k = i, rem = 0; while ( k < n && pin[ k ] == null ) { k ++; if ( k < n ) rem += seg( k ); } if ( pin[ i ] != null ) { y[ i ] = Math.min( pin[ i ], y[ i - 1 ] ); continue; }
		const floor = k < n ? pin[ k ] : - 1e9; y[ i ] = Math.max( floor + Math.min( .001 * rem, Math.max( 0, y[ i - 1 ] - floor ) * .98 ), Math.min( y[ i - 1 ] - fall * seg( i ), g[ i ] - drop ) ); if ( k < n ) y[ i ] = Math.min( y[ i ], floor + rem * maxFall ); y[ i ] = Math.min( y[ i ], y[ i - 1 ] ); }
	if ( meet ) for ( let i = n - 1; i > 0; i -- ) { const m = meet( Lc[ i ][ 0 ], Lc[ i ][ 1 ] ); if ( m == null ) break; if ( y[ i ] > m ) y[ i ] = m; if ( y[ i - 1 ] > y[ i ] + soft * seg( i ) && pin[ i - 1 ] == null ) y[ i - 1 ] = y[ i ] + soft * seg( i ); }   // inside the shore the river is already lake
	if ( soft ) for ( let i = n - 1; i > 0; i -- ) if ( pin[ i ] == null && y[ i - 1 ] > y[ i ] + soft * seg( i ) && pin[ i - 1 ] == null ) y[ i - 1 ] = y[ i ] + soft * seg( i );
	return Lc.map( ( c, i ) => [ c[ 0 ], c[ 1 ], y[ i ], c[ 3 ], g[ i ] ] ); }

// longitudinal path profiles. pins: Map line -> [ [index, y] ] (fords and spits)
export function solvePaths( sample, pins = new Map(), bounds = () => [ - 1e9, 1e9 ] ) { // bounds: lowest and highest ground a path may take at a point (lake rims, river valleys)
	const R = pathL.map( ( Lp, i ) => { const raw = Lp.map( p => sample( p[ 0 ], p[ 1 ] ) ), len = Lp.map( ( p, j ) => j ? Math.hypot( p[ 0 ] - Lp[ j - 1 ][ 0 ], p[ 1 ] - Lp[ j - 1 ][ 1 ] ) : 0 ); let y = raw.slice(); for ( let it = 0; it < 60; it ++ ) { const q = y.slice(); for ( let j = 1; j < y.length - 1; j ++ ) q[ j ] = .25 * y[ j - 1 ] + .5 * y[ j ] + .25 * y[ j + 1 ]; y = q; } return { y, raw, len, max: D.PATHS[ i ].grade ?? D.PATH_KINDS[ D.PATHS[ i ].kind ].grade, pin: pins.get( i ) ?? [], lim: Lp.map( p => bounds( p[ 0 ], p[ 1 ] ) ) }; } );
	// junctions: every path end is tied to the nearest sample of any other path within 4 m
	const ties = []; const find = ( i, j ) => { for ( const t of ties ) if ( t.some( q => q[ 0 ] === i && q[ 1 ] === j ) ) return t; const t = [ [ i, j ] ]; ties.push( t ); return t; };
	pathL.forEach( ( Lp, i ) => { for ( const j of [ 0, Lp.length - 1 ] ) { const t = find( i, j ); pathL.forEach( ( M, k ) => { if ( k === i ) return; let bd = 16, b = - 1; M.forEach( ( q, m ) => { const x = wrapD( q[ 0 ] - Lp[ j ][ 0 ] ), z = wrapD( q[ 1 ] - Lp[ j ][ 1 ] ), d = x * x + z * z; if ( d < bd ) { bd = d; b = m; } } ); if ( b >= 0 && ! t.some( q => q[ 0 ] === k && Math.abs( q[ 1 ] - b ) < 3 ) ) { const o = ties.find( u => u !== t && u.some( q => q[ 0 ] === k && Math.abs( q[ 1 ] - b ) < 3 ) ); if ( o ) { for ( const q of o ) t.push( q ); ties.splice( ties.indexOf( o ), 1 ); } else t.push( [ k, b ] ); } } ); } } );
	for ( let it = 0; it < 4000; it ++ ) { let worst = 0; for ( const r of R ) { const y = r.y; for ( let j = 0; j < y.length; j ++ ) { const b = r.lim[ j ]; if ( y[ j ] < b[ 0 ] ) y[ j ] = b[ 0 ]; if ( y[ j ] > b[ 1 ] ) y[ j ] = b[ 1 ]; } for ( const p of r.pin ) y[ p[ 0 ] ] = p[ 1 ]; for ( let j = 1; j < y.length; j ++ ) { const d = y[ j ] - y[ j - 1 ], m = r.max * r.len[ j ]; if ( Math.abs( d ) > m ) { const e = ( Math.abs( d ) - m ) * .5 * Math.sign( d ); y[ j - 1 ] += e; y[ j ] -= e; worst = Math.max( worst, Math.abs( e ) ); } } if ( it < 400 ) for ( let j = 1; j < y.length - 1; j ++ ) y[ j ] += .02 * ( y[ j - 1 ] - 2 * y[ j ] + y[ j + 1 ] ); }
		for ( const t of ties ) { let s = 0; for ( const q of t ) s += R[ q[ 0 ] ].y[ q[ 1 ] ]; s /= t.length; for ( const q of t ) R[ q[ 0 ] ].y[ q[ 1 ] ] = s; } if ( it > 3000 && worst < .002 ) break; }
	return R; }
