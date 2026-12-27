// ringscript.js - the carved script of the Keepers. Pure JS, no deps. Units: 1 = one glyph cell. y down.
// A sign is up to three concentric arcs that never touch, cross, close or have a centre mark. Arc = [quarters 1..3, facing 0N 1E 2S 3W].
const F = { N: 0, E: 1, S: 2, W: 3 }, A = s => s.split( ' ' ).map( t => [ + t[ 0 ], F[ t[ 1 ] ] ] );
const ADV = 1.06;   // sign advance
export const RING = [ .155, .310, .465 ], GROOVE = .046;   // GROOVE = half width of the V cut
export const CONS = Object.fromEntries( Object.entries( {      // [ middle ring, outer ring ]
	_: '1W 1N', t: '1N 1W', n: '1E 1W', s: '2W 1S', r: '2N 1S', l: '2W 1E', h: '1S 2N', d: '2E 1N', th: '2E 1S', w: '2S 1E', m: '1N 2E', f: '3S 1W',
	y: '1W 3S', g: '1E 3N', p: '2S 3E', b: '2S 3W', k: '3E 2N', v: '3N 2E', sh: '3E 2S', ch: '3W 2S', ng: '2W 3N', j: '2N 3E', z: '3N 2W' } ).map( ( [ k, v ] ) => [ k, A( v ) ] ) );
export const VOWEL = { a: [ 2, 2 ], e: [ 2, 3 ], i: [ 2, 0 ], u: [ 2, 1 ], o: [ 3, 2 ] };   // inner ring

export function encode( text ) { // English spelling -> words -> signs { arcs:[inner,middle,outer] } or { num }
	return text.toLowerCase().replace( /[^a-z0-9\n ]/g, '' ).split( /( |\n)/ ).filter( w => w && w !== ' ' ).map( w => {
		if ( w === '\n' ) return w; if ( /^\d+$/.test( w ) ) return [ ...w ].map( d => ( { num: + d } ) );
		w = w.replace( /ck/g, 'k' ).replace( /ph/g, 'f' ).replace( /qu/g, 'kw' ).replace( /x/g, 'ks' ).replace( /c(?!h)/g, ( m, i ) => /[eiy]/.test( w[ i + 1 ] ?? '' ) ? 's' : 'k' );
		const out = []; for ( let i = 0; i < w.length; ) {
			let c = CONS[ w.slice( i, i + 2 ) ] ? w.slice( i, i + 2 ) : VOWEL[ w[ i ] ] ? '_' : w[ i ]; if ( c !== '_' ) i += c.length;
			const v = VOWEL[ w[ i ] ] ? w[ i ++ ] : ''; if ( ! CONS[ c ] ) continue;
			out.push( { arcs: [ VOWEL[ v ] ?? null, ...CONS[ c ] ], key: ( c === '_' ? '' : c ) + v } ); }
		return out; } ); }

export function layout( text, { width = 7, gap = .5, lead = 1.48 } = {} ) { // -> { glyphs:[{x,y,...}], bars:[x0,x1,y], w, h }
	const glyphs = [], bars = []; let x = 0, y = 0, W = 0; const nl = () => { x = 0; y += lead; };
	for ( const w of encode( text ) ) { if ( w === '\n' ) { nl(); continue; } if ( x && x + w.length > width ) nl();
		w.forEach( ( g, i ) => glyphs.push( { ...g, x: x + i * ADV + .5, y: y + .5 } ) ); bars.push( [ x + .06, x + ( w.length - 1 ) * ADV + .94, y + 1.16 ] ); x += ( w.length - 1 ) * ADV + 1; W = Math.max( W, x ); x += gap; }
	return { glyphs, bars, w: W, h: y + 1.22 }; }

// distance (in cells) from a point to the nearest groove centre line of one sign, relative to the sign centre
export function signDistance( g, px, py ) { let d = 9;
	if ( g.num != null ) { const five = g.num >= 5, n = g.num % 5, x0 = five ? - .16 : - .4;                         // terrace numerals: steps count 1..4, an upright counts 5
		const seg = ( ax, ay, bx, by ) => { const ux = bx - ax, uy = by - ay, t = Math.max( 0, Math.min( 1, ( ( px - ax ) * ux + ( py - ay ) * uy ) / ( ux * ux + uy * uy ) ) ); d = Math.min( d, Math.hypot( px - ax - ux * t, py - ay - uy * t ) ); };
		if ( five ) seg( - .38, - .42, - .38, .42 ); for ( let i = 0; i < n; i ++ ) seg( x0, .42 - i * .24, x0 + ( .8 - ( five ? .22 : 0 ) ) * ( 1 - i / 4.6 ), .42 - i * .24 ); return d; }
	const r = Math.hypot( px, py ), a = Math.atan2( px, - py );
	for ( let k = 0; k < 3; k ++ ) { const s = g.arcs[ k ]; if ( ! s ) continue; const R = RING[ k ], half = s[ 0 ] * Math.PI / 4 - .055 / R; let t = a - s[ 1 ] * Math.PI / 2; t = Math.atan2( Math.sin( t ), Math.cos( t ) );
		d = Math.min( d, Math.abs( t ) <= half ? Math.abs( r - R ) : Math.min( ...[ - half, half ].map( e => { const q = s[ 1 ] * Math.PI / 2 + e; return Math.hypot( px - R * Math.sin( q ), py + R * Math.cos( q ) ); } ) ) ); }
	return d; }

// Height in metres (<= 0), tangent-space normal and groove mask for a stone face. cell = sign size in metres.
export function bake( text, { width = 7, cell = .085, depth = .007, px = 640, margin = .6, wear = .25, seed = 1 } = {} ) {
	const L = layout( text, { width } ), cw = L.w + 2 * margin, ch = L.h + 2 * margin, py = Math.round( px * ch / cw ), s = cw / px, h = new Float32Array( px * py ), m = new Uint8Array( px * py );
	const hash = ( x, y ) => { let n = Math.imul( x, 374761393 ) + Math.imul( y, 668265263 ) + seed * 1442695041 | 0; n = Math.imul( n ^ n >>> 13, 1274126177 ); return ( ( n ^ n >>> 16 ) >>> 0 ) / 4294967296; };
	const vn = ( x, y ) => { const i = Math.floor( x ), j = Math.floor( y ), u = x - i, v = y - j, a = u * u * ( 3 - 2 * u ), b = v * v * ( 3 - 2 * v ); return ( hash( i, j ) * ( 1 - a ) + hash( i + 1, j ) * a ) * ( 1 - b ) + ( hash( i, j + 1 ) * ( 1 - a ) + hash( i + 1, j + 1 ) * a ) * b; };
	const put = ( x, y, d ) => { const wob = ( vn( x * 5, y * 5 ) - .5 ) * .018, w = GROOVE * ( .85 + .3 * vn( x * 2.3 + 9, y * 2.3 ) ), t = Math.max( 0, 1 - Math.abs( d + wob ) / w ), worn = 1 - wear * vn( x * .7, y * .7 ) * 1.6;
		const i = Math.floor( ( x + margin ) / s ) + Math.floor( ( y + margin ) / s ) * px; if ( t > 0 ) { h[ i ] = Math.min( h[ i ], - depth * Math.min( 1, t * 1.25 ) * worn ); m[ i ] = Math.max( m[ i ], 255 * Math.min( 1, t * 1.6 ) * worn ); } };
	const box = ( x0, y0, x1, y1, f ) => { for ( let j = Math.ceil( ( y0 + margin ) / s ); j < ( y1 + margin ) / s; j ++ ) for ( let i = Math.ceil( ( x0 + margin ) / s ); i < ( x1 + margin ) / s; i ++ ) { const x = ( i + .5 ) * s - margin, y = ( j + .5 ) * s - margin; put( x, y, f( x, y ) ); } };
	for ( const g of L.glyphs ) box( g.x - .52, g.y - .54, g.x + .52, g.y + .54, ( x, y ) => signDistance( g, x - g.x, y - g.y ) );
	for ( const [ a, b, y ] of L.bars ) box( a - .1, y - .1, b + .1, y + .1, ( x, q ) => Math.hypot( x - Math.max( a, Math.min( b, x ) ), q - y ) + .02 );
	const out = new Uint8Array( px * py * 4 ), k = 1 / ( 2 * s * cell ), at = ( i, j ) => h[ Math.max( 0, Math.min( py - 1, j ) ) * px + Math.max( 0, Math.min( px - 1, i ) ) ];
	for ( let j = 0; j < py; j ++ ) for ( let i = 0; i < px; i ++ ) { const nx = ( at( i - 1, j ) - at( i + 1, j ) ) * k, ny = ( at( i, j + 1 ) - at( i, j - 1 ) ) * k, l = 1 / Math.hypot( nx, ny, 1 ), o = ( j * px + i ) * 4; // +Y up, OpenGL convention like three.js
		out[ o ] = ( nx * l * .5 + .5 ) * 255; out[ o + 1 ] = ( ny * l * .5 + .5 ) * 255; out[ o + 2 ] = 255 * ( 1 + h[ j * px + i ] / depth ); out[ o + 3 ] = m[ j * px + i ]; } // B = height, A = groove mask (dirt, lichen, wetness)
	return { data: out, width: px, height: py, size: [ cw * cell, ch * cell ], layout: L }; }

// Compass azimuth for a vertical carved face: puts the fixed sun about 72 deg off the normal, so light rakes across the cuts.
// Of the two solutions, take the one nearer to the side the reader comes from.
export function faceAzimuth( sunAz, sunEl, readerAz, graze = .31 ) {
	const off = Math.acos( Math.min( 1, graze / Math.cos( sunEl * Math.PI / 180 ) ) ) * 180 / Math.PI, w = a => Math.abs( ( ( a % 360 ) + 540 ) % 360 - 180 );
	const a = sunAz + off, b = sunAz - off; return ( ( w( a - readerAz ) < w( b - readerAz ) ? a : b ) + 360 ) % 360; }

export function fitWidth( text, aspect = 1.45 ) { // signs per line that give the block a broad, never upright, shape
	let best = 8, e = 9; for ( let w = 5; w <= 22; w ++ ) { const l = layout( text, { width: w } ), d = Math.abs( Math.log( ( l.w + 1.2 ) / ( l.h + 1.2 ) / aspect ) ); if ( d < e ) { e = d; best = w; } } return best; }
