/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
 * If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * JavaScript port of the "Advanced Terrain Erosion Filter" by Rune Skovbo Johansen (2026),
 * https://www.shadertoy.com/view/wXcfWn, https://blog.runevision.com/2026/03/fast-and-gorgeous-erosion-filter.html
 * (read through the bevy_erosion_filter crate). Changes made here: plain JS, no allocation, and the cell lattice
 * repeats every `period` cells so the result tiles on a 4096 m torus.
 * Only this file is MPL-2.0. The rest of the project is not covered by it.
 */
const TAU = Math.PI * 2, sat = t => t < 0 ? 0 : t > 1 ? 1 : t, mix = ( a, b, t ) => a + ( b - a ) * t;
const easeOut = t => { t = 1 - sat( t ); return 1 - t * t; }, smoothStart = ( t, k ) => k <= 0 || t >= k ? t - .5 * k : .5 * t * t / k, powInv = ( t, p ) => 1 - Math.pow( 1 - sat( t ), p );
function hash( ix, iz, s ) { let h = Math.imul( ix | 0, 0x27d4eb2d ) ^ Math.imul( iz | 0, 0x165667b1 ) ^ s; h = Math.imul( h ^ ( h >>> 15 ), 0x85ebca6b ); h = Math.imul( h ^ ( h >>> 13 ), 0xc2b2ae35 ); return ( h ^ ( h >>> 16 ) ) >>> 0; }

// `cells` = lattice cells across the 4096 m torus in the first octave (39 is the 150 m scale of report 03). `amp` = strength * scale in metres.
const base = { gully: .55, detail: 1.5, ridgeR: .1, creaseR: .05, inR: .1, rMul: 2, on: [ 1.25, 1.25, 2.8, 1.5 ], aSlope: .6, aMix: .85, cell: .7, norm: .5, oct: 5, gain: .5 };
export const EROSION = {
	mid:   { ...base, cells: 39, amp: 30 },
	broad: { ...base, cells: 22, amp: 42 },
	fine:  { ...base, cells: 59, amp: 21 },
};
const PH = new Float64Array( 4 );
function phacelle( px, pz, nx, nz, freq, off, norm, period ) {
	const sx = - nz * freq * TAU, sz = nx * freq * TAU, o = off * TAU, ix = Math.floor( px ), iz = Math.floor( pz ), fx = px - ix, fz = pz - iz, hp = period >> 1;
	let c = 0, s = 0, W = 0;
	for ( let i = - 1; i <= 2; i ++ ) { let kx = ix + i; kx -= period * Math.floor( ( kx + hp ) / period );
		for ( let j = - 1; j <= 2; j ++ ) { let kz = iz + j; kz -= period * Math.floor( ( kz + hp ) / period );
			const h = hash( kx, kz, 977 ), vx = fx - i - ( ( h & 65535 ) / 65535 - .5 ), vz = fz - j - ( ( h >>> 16 ) / 65535 - .5 ), q = 2 * ( vx * vx + vz * vz );
			if ( q > 4.4998 ) continue;                                                  // exp(-q) < .01111
			const w = Math.exp( - q ) - .01111, a = vx * sx + vz * sz + o; c += Math.cos( a ) * w; s += Math.sin( a ) * w; W += w; } }
	c /= W; s /= W; const m = Math.max( 1 - norm, Math.sqrt( c * c + s * s ) ); PH[ 0 ] = c / m; PH[ 1 ] = s / m; PH[ 2 ] = sx; PH[ 3 ] = sz; }

export const ER = { dh: 0, ridge: 0 };
// x, z in metres (any coordinate); sx, sz = slope of the land before erosion; fade -1 valley floor .. 1 summit.  -> height change in m, ER.ridge > 0 on ridges, < 0 in creases
export function erosion( x, z, sx, sz, fade, P = EROSION.mid ) {
	let period = P.cells, f = period / 4096, str = P.amp, ft = Math.max( - 1, Math.min( 1, fade ) ), sl = Math.max( 1e-9, Math.sqrt( sx * sx + sz * sz ) ), dh = 0, rm = 1;
	const ri = mix( P.creaseR, P.ridgeR, sat( ft + .5 ) ) * P.inR; let cm = easeOut( smoothStart( sl * P.on[ 0 ], ri * P.on[ 0 ] ) ), rcm = easeOut( sl * P.on[ 2 ] ), rft = ft;
	let gx = mix( sx, sx / sl * P.aSlope, P.aMix ), gz = mix( sz, sz / sl * P.aSlope, P.aMix );
	for ( let i = 0; i < P.oct; i ++ ) {
		const l = Math.sqrt( gx * gx + gz * gz ) || 1; phacelle( x * f, z * f, gx / l, gz / l, P.cell, .25, P.norm, period );
		const zx = PH[ 2 ] * - f, zz = PH[ 3 ] * - f, slp = Math.abs( PH[ 1 ] ), sg = Math.sign( PH[ 1 ] ); gx += sg * zx * str * P.gully; gz += sg * zz * str * P.gully;
		const faded = mix( ft, PH[ 0 ] * P.gully, cm ); dh += faded * str; ft = faded;
		const ro = mix( P.creaseR, P.ridgeR, sat( PH[ 0 ] + .5 ) ) * rm; cm = powInv( cm, P.detail ) * easeOut( smoothStart( slp * P.on[ 1 ], ro * P.on[ 1 ] ) );
		rft = mix( rft, PH[ 0 ] * P.gully, rcm ); rcm *= easeOut( slp * P.on[ 3 ] ); str *= P.gain; f *= 2; period *= 2; rm *= P.rMul; }
	ER.dh = dh; ER.ridge = rft * ( 1 - rcm ); return dh; }
