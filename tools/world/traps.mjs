// traps.mjs - every pit must have a way out (report 11, 4.8 and appendix C). You can step from A to B when the rise is under 45 degrees and you can stand on A
// (slope under 54), or when B lies more than 27 degrees below. Flood backwards from the spawn: what is not reached is a trap.
const DX = [ 1, - 1, 0, 0, 1, 1, - 1, - 1 ], DZ = [ 0, 0, 1, - 1, 1, - 1, 1, - 1 ];
export function reach( h, N, res, start, { climb = 45, stand = 54 } = {} ) { // h: N x N periodic, N a power of two. -> Uint8Array, 1 = can walk home
	const K = N - 1, T = Math.tan( climb * Math.PI / 180 ), S2 = ( Math.tan( stand * Math.PI / 180 ) * res ) ** 2, len = DX.map( ( _, k ) => k < 4 ? res : res * Math.SQRT2 ), q = new Int32Array( N * N ), seen = new Uint8Array( N * N );
	const stands = o => { const i = o & K, r = o - i, a = Math.min( Math.abs( h[ r + ( ( i + 1 ) & K ) ] - h[ o ] ), Math.abs( h[ o ] - h[ r + ( ( i - 1 ) & K ) ] ) ), j = r / N, b = Math.min( Math.abs( h[ ( ( j + 1 ) & K ) * N + i ] - h[ o ] ), Math.abs( h[ o ] - h[ ( ( j - 1 ) & K ) * N + i ] ) ); return a * a + b * b <= S2; };
	let a = 0, b = 0; q[ b ++ ] = start; seen[ start ] = 1; while ( a < b ) { const o = q[ a ++ ], i = o & K, j = ( o - i ) / N; for ( let k = 0; k < 8; k ++ ) { const u = ( ( j + DZ[ k ] ) & K ) * N + ( ( i + DX[ k ] ) & K ); if ( seen[ u ] ) continue; const rise = h[ o ] - h[ u ]; if ( rise < - .5 * len[ k ] || ( rise <= T * len[ k ] && stands( u ) ) ) { seen[ u ] = 1; q[ b ++ ] = u; } } }
	return seen; }
export function removeTraps( h, N, res, start, keep = null, opt = {} ) { // smooths trapped cells and their neighbours until none is left; keep[o] = 1 stays untouched, 2 gives way only when nothing else helps. -> traps before each pass
	const K = N - 1, log = []; for ( let pass = 0; pass < ( opt.maxPass ?? 60 ); pass ++ ) { const seen = reach( h, N, res, start, opt ), cells = new Set(), nb = ( o, k ) => { const i = o & K; return ( ( ( o - i ) / N + DZ[ k ] ) & K ) * N + ( ( i + DX[ k ] ) & K ); }; let traps = 0;
		for ( let o = 0; o < N * N; o ++ ) if ( ! seen[ o ] ) { traps ++; cells.add( o ); for ( let k = 0; k < 8; k ++ ) cells.add( nb( o, k ) ); } log.push( traps ); if ( ! traps ) break;
		const list = [ ...cells ].filter( o => ! keep || ! keep[ o ] || pass > 14 && keep[ o ] === 2 ), nh = list.map( o => .4 * h[ o ] + .15 * ( h[ nb( o, 0 ) ] + h[ nb( o, 1 ) ] + h[ nb( o, 2 ) ] + h[ nb( o, 3 ) ] ) ); list.forEach( ( o, i ) => { h[ o ] = nh[ i ]; } ); }
	return log; }
