// colliders.js - everything one can stand on, bump into, duck under or push through. See docs/research/11-real-life-rules.md.
// One rule: a top within a step's height is floor, anything taller is wall. Positions are stored in the base domain, queries take any coordinate (the world is a torus).
// Queries do not allocate. support() and probe() return ONE shared object each: copy what you keep.
//
//   addCircle( x, z, r, y0, y1, walk, mat )            trunk, post, stepping stone, lily pad
//   addBox( x, z, hx, hz, yaw, y0, y1, walk, rise, mat )   wall, bench, dock, table. rise = height gained along local -z: a ramp or a flight of stairs
//   addSurface( x, z, hx, hz, yaw, y, h, n, s, mat )   n x n heights over y: scanned boulder, outcrop
//   addDome( x, z, rx, rz, yaw, y0, y1, p, mat )       boulder: top = y0 + H ( 1 - |u/rx|^p - |v/rz|^p )^(1/p)
//   addHelix( x, z, rIn, rOut, y0, y1, pitch, phase, steps, mat, thick )   spiral stair, pitch = metres per turn (+ = rises with atan2( dz, dx ))
//   addSoft( x, z, r, y0, y1, density, kind )          bush, reeds, hedge: slows, never stops
//   addTunnel( { segs: [ [ x0, y0, z0, x1, y1, z1, halfWidth, headroom ], .. ], mouths: [ { x, y, z, dx, dz, w } ], mat } )   mine. dx, dz point INTO the hill
//   addSeat( { x, y, z, yaw, h, id } )                 goes to ctx.seats
//   addProvider( ( x0, z0, size, add ) => {} )         called once per 32 m tile when somebody comes near; add.circle / box / dome / soft / surface take the arguments above. For tens of thousands of trees
//   addPerson( id, x, z, r, y0, y1 ), movePerson( c, .. )   the other walkers ( src/net )
//   turn( c, yaw, x, z )                               move a box (doors, boats). remove( c )
import { L, wrap, wrapD } from '../world/wrap.js';
import { MOVE } from './move.js';
const CELL = 8, NC = L / CELL, M = NC - 1, PAD = 1.35, TC = 4, NT = NC / TC, KEEP = 160, H = L / 2;
export const POST = 0, BOX = 1, FIELD = 2, DOME = 3, HELIX = 4, SOFT = 5;
const EMPTY = [], TAU = Math.PI * 2, clamp = ( x, a, b ) => x < a ? a : x > b ? b : x;
const DIRX = [ 1, .7071, 0, - .7071, - 1, - .7071, 0, .7071 ], DIRZ = [ 0, .7071, 1, .7071, 0, - .7071, - 1, - .7071 ];
// one shape for every kind, so the engine keeps the queries fast
const blank = () => ( { t: 0, x: 0, z: 0, y0: 0, y1: 0, r: 0, hx: 0, hz: 0, c: 1, sn: 0, walk: true, rise: 0, mat: null, y: 0, s: 1, n: 0, h: null, p: 2, pitch: 0, phase: 0, steps: 0, thick: .2, dens: 0, kind: '', door: null, person: null, tile: - 1, id: null } );

export class World {
	// height(x,z) must be the SAME function the terrain mesh uses. water(x,z) -> level or -Infinity. material(x,z) -> { surface, rough, hard, wet }
	constructor( { height, water = () => - Infinity, material = () => GRASS, flow = null, holes = [] } ) {
		Object.assign( this, { height, waterY: water, material, flow } ); this.cells = new Array( NC * NC ).fill( null ); this.count = 0; this.layer = - 1; this.holes = holes; this.hole = null;
		this.tubes = []; this.mouths = []; this.providers = []; this.seats = []; this.tiles = new Uint8Array( NT * NT ); this.live = []; this.pool = []; this.tick = 0; this.used = new Uint32Array( NT * NT ); this.loading = - 1;
		this.out = floorRecord(); this.pr = floorRecord(); this.tube = { i: - 1, d: 1e9, y: 0, ex: 0, ez: 0, top: 0 }; this.hits = Array.from( { length: 24 }, () => ( { nx: 0, nz: 0, depth: 0, top: 0, bot: 0, thin: false, c: null } ) ); this.nHits = 0; this.soft = 0; this.softC = null;
		const w = this, own = {}; for ( const k of [ 'Circle', 'Box', 'Surface', 'Dome', 'Soft', 'Helix' ] ) own[ k.toLowerCase() ] = ( ...a ) => w[ 'add' + k ]( ...a ); this.adder = own;
		this.grid = { clear() { w.cells.fill( null ); w.count = 0; w.tiles.fill( 0 ); w.live.length = 0; w.tubes.length = 0; w.mouths.length = 0; }, get size() { return w.count; } };
	}
	// ---------------------------------------------------------------- building
	make( t, x, z, y0, y1, walk, mat ) { const c = this.loading >= 0 && this.pool.pop() || blank(); c.t = t; c.x = wrap( x ); c.z = wrap( z ); c.y0 = y0; c.y1 = y1; c.walk = walk; c.mat = mat ?? null; c.r = c.hx = c.hz = c.rise = c.dens = 0; c.c = 1; c.sn = 0; c.h = null; c.door = null; c.person = null; c.id = null; c.tile = this.loading; return c; }
	insert( c, ex, ez ) { this.count ++; ex += PAD; ez += PAD; const a = Math.floor( ( c.x - ex + H ) / CELL ), b = Math.floor( ( c.x + ex + H ) / CELL ), d = Math.floor( ( c.z - ez + H ) / CELL ), e = Math.floor( ( c.z + ez + H ) / CELL ); for ( let j = d; j <= e; j ++ ) for ( let i = a; i <= b; i ++ ) { const k = ( j & M ) * NC + ( i & M ); ( this.cells[ k ] ??= [] ).push( c ); } return c; }
	add( c, ex, ez ) { return this.insert( Object.assign( blank(), c, { x: wrap( c.x ), z: wrap( c.z ) } ), ex, ez ); }                     // raw record, older callers
	addCircle( x, z, r, y0, y1, walk = false, mat ) { const c = this.make( POST, x, z, y0, y1, walk, mat ); c.r = r; return this.insert( c, r, r ); }
	addBox( x, z, hx, hz, yaw, y0, y1, walk = false, rise = 0, mat ) { const c = this.make( BOX, x, z, y0, y1, walk, mat ), e = Math.hypot( hx, hz ); c.hx = hx; c.hz = hz; c.c = Math.cos( yaw ); c.sn = Math.sin( yaw ); c.rise = rise; return this.insert( c, e, e ); }
	addSurface( x, z, hx, hz, yaw, y, h, n, s = 1, mat ) { let m = 0; for ( let i = 0; i < h.length; i ++ ) if ( h[ i ] > m ) m = h[ i ]; const c = this.make( FIELD, x, z, y, y + m * s, true, mat ), e = Math.hypot( hx, hz ); c.hx = hx; c.hz = hz; c.c = Math.cos( yaw ); c.sn = Math.sin( yaw ); c.y = y; c.h = h; c.n = n; c.s = s; return this.insert( c, e, e ); }
	addDome( x, z, rx, rz, yaw, y0, y1, p = 2.4, mat ) { const c = this.make( DOME, x, z, y0, y1, true, mat ), e = Math.max( rx, rz ); c.hx = rx; c.hz = rz; c.c = Math.cos( yaw ); c.sn = Math.sin( yaw ); c.p = p; return this.insert( c, e, e ); }
	addHelix( x, z, rIn, rOut, y0, y1, pitch, phase = 0, steps = 0, mat, thick = .25 ) { const c = this.make( HELIX, x, z, y0, y1, true, mat ); c.hx = c.hz = rOut; c.r = rIn; c.pitch = pitch; c.phase = phase; c.steps = steps; c.thick = thick; return this.insert( c, rOut, rOut ); }
	addSoft( x, z, r, y0, y1, density = .6, kind = 'bush' ) { const c = this.make( SOFT, x, z, y0, y1, false, null ); c.r = r; c.dens = density; c.kind = kind; return this.insert( c, r, r ); }
	addTunnel( { segs, mouths = [], mat = STONE } ) { const id = this.tunnels = ( this.tunnels ?? 0 ) + 1; for ( const s of segs ) this.tubes.push( { x: wrap( s[ 0 ] ), y: s[ 1 ], z: wrap( s[ 2 ] ), dx: wrapD( s[ 3 ] - s[ 0 ] ), dy: s[ 4 ] - s[ 1 ], dz: wrapD( s[ 5 ] - s[ 2 ] ), w: s[ 6 ], hr: s[ 7 ], mat, id } ); for ( const m of mouths ) { const l = Math.hypot( m.dx, m.dz ) || 1; this.mouths.push( { x: wrap( m.x ), y: m.y, z: wrap( m.z ), dx: m.dx / l, dz: m.dz / l, w: m.w, id } ); } return id; }
	// the baked world: openings, and the mine from its centre line [ x, z, floor, half width, height ]. The portal plane sits just inside each end, where the land is still flat
	addWorld( w ) { this.holes = w.holes ?? []; const T = w.tunnel; if ( ! T?.length ) return; const n = T.length - 1, end = ( a, b ) => { const l = Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ), dx = ( b[ 0 ] - a[ 0 ] ) / l, dz = ( b[ 1 ] - a[ 1 ] ) / l; return { x: a[ 0 ] + dx * .25, y: a[ 2 ], z: a[ 1 ] + dz * .25, dx, dz, w: Math.max( 1.2, a[ 3 ] ) }; };
		const segs = []; for ( let i = 0; i < n; i ++ ) { const a = T[ i ], b = T[ i + 1 ]; segs.push( [ a[ 0 ], a[ 2 ], a[ 1 ], b[ 0 ], b[ 2 ], b[ 1 ], ( a[ 3 ] + b[ 3 ] ) / 2, ( a[ 4 ] + b[ 4 ] ) / 2 ] ); } this.addTunnel( { segs, mouths: [ end( T[ 0 ], T[ 1 ] ), end( T[ n ], T[ n - 1 ] ) ] } ); }
	// another walker: solid, but no floor to land on and nothing to climb. moved every frame, so it is filed again only after it has left the padding of its cells
	addPerson( id, x, z, r, y0, y1 ) { const c = this.addCircle( x, z, r, y0, y1 ); c.person = id; c.fx = c.x; c.fz = c.z; return c; }
	movePerson( c, x, z, r, y0, y1 ) { x = wrap( x ); z = wrap( z ); const far = Math.abs( wrapD( x - c.fx ) ) + Math.abs( wrapD( z - c.fz ) ) > .8; if ( far ) { c.x = c.fx; c.z = c.fz; this.remove( c ); } c.x = x; c.z = z; c.r = r; c.y0 = y0; c.y1 = y1; if ( far ) { c.fx = x; c.fz = z; this.insert( c, r, r ); } return c; }
	addSeat( s ) { this.seats.push( s ); return s; }
	addProvider( fn ) { this.providers.push( fn ); this.flush(); return fn; }
	remove( c ) { let n = 0; const e = ( c.t === POST || c.t === SOFT ? c.r : Math.hypot( c.hx, c.hz ) ) + PAD + 2, a = Math.floor( ( c.x - e + H ) / CELL ), b = Math.floor( ( c.x + e + H ) / CELL ), d = Math.floor( ( c.z - e + H ) / CELL ), f = Math.floor( ( c.z + e + H ) / CELL ); for ( let j = d; j <= f; j ++ ) for ( let i = a; i <= b; i ++ ) { const l = this.cells[ ( j & M ) * NC + ( i & M ) ]; if ( ! l ) continue; const k = l.indexOf( c ); if ( k >= 0 ) { l[ k ] = l[ l.length - 1 ]; l.pop(); n ++; } } if ( n ) this.count --; return c; }
	turn( c, yaw, x = c.x, z = c.z ) { const far = Math.abs( wrapD( x - c.x ) ) + Math.abs( wrapD( z - c.z ) ) > .8; if ( far ) this.remove( c ); c.c = Math.cos( yaw ); c.sn = Math.sin( yaw ); c.x = wrap( x ); c.z = wrap( z ); if ( far ) this.insert( c, Math.hypot( c.hx, c.hz ), Math.hypot( c.hx, c.hz ) ); return c; }   // small moves stay inside the 1 m padding
	// ---------------------------------------------------------------- tiles fed by providers
	flush() { for ( const t of this.live ) this.drop( t ); this.live.length = 0; this.tiles.fill( 0 ); }
	load( t ) { this.tiles[ t ] = 1; this.used[ t ] = this.tick; if ( ! this.providers.length ) return; const i = t % NT, j = ( t / NT ) | 0, was = this.loading; this.loading = t; try { for ( const p of this.providers ) p( i * CELL * TC - H, j * CELL * TC - H, CELL * TC, this.adder ); } catch ( e ) { console.error( 'collider provider', e ); } this.loading = was; this.live.push( t ); }
	drop( t ) { const i0 = ( t % NT ) * TC, j0 = ( ( t / NT ) | 0 ) * TC; for ( let j = j0 - 2; j < j0 + TC + 2; j ++ ) for ( let i = i0 - 2; i < i0 + TC + 2; i ++ ) { const l = this.cells[ ( j & M ) * NC + ( i & M ) ]; if ( ! l ) continue; for ( let k = l.length - 1; k >= 0; k -- ) { const c = l[ k ]; if ( c.tile !== t ) continue; l[ k ] = l[ l.length - 1 ]; l.pop(); if ( c.t >= 0 ) { c.t = - 1 - c.t; this.count --; this.pool.push( c ); } } } this.tiles[ t ] = 0; }
	// once per frame: keep the tiles round the walker warm, forget the far ones
	focus( x, z ) { this.tick ++; if ( ! this.providers.length ) return; const S = CELL * TC, a = Math.floor( ( x + H ) / S ), b = Math.floor( ( z + H ) / S ); let n = 0; for ( let r = 0; r <= 1 && n < 2; r ++ ) for ( let j = - r; j <= r; j ++ ) for ( let i = - r; i <= r; i ++ ) { const t = ( ( b + j ) & ( NT - 1 ) ) * NT + ( ( a + i ) & ( NT - 1 ) ); this.used[ t ] = this.tick; if ( ! this.tiles[ t ] && n < 2 ) { this.load( t ); n ++; } }   // at most two per frame
		if ( this.live.length > KEEP ) { let o = 0, u = Infinity; for ( let i = 0; i < this.live.length; i ++ ) if ( this.used[ this.live[ i ] ] < u ) { u = this.used[ this.live[ i ] ]; o = i; } if ( u < this.tick ) { this.drop( this.live[ o ] ); this.live[ o ] = this.live[ this.live.length - 1 ]; this.live.pop(); } } }
	near( x, z ) { const i = Math.floor( ( x + H ) / CELL ) & M, j = Math.floor( ( z + H ) / CELL ) & M, t = ( j >> 2 ) * NT + ( i >> 2 ); if ( this.tiles[ t ] === 0 ) this.load( t ); return this.cells[ j * NC + i ] || EMPTY; }
	// ---------------------------------------------------------------- height of the top of c under (x,z), or -Infinity. yMax matters for spiral stairs: the turn below it
	top( c, x, z, yMax = Infinity ) {
		const dx = wrapD( x - c.x ), dz = wrapD( z - c.z ), t = c.t;
		if ( t === POST ) return dx * dx + dz * dz <= c.r * c.r ? c.y1 : - Infinity;
		if ( t === HELIX ) { const r = Math.hypot( dx, dz ); if ( r < c.r || r > c.hx ) return - Infinity; const P = Math.abs( c.pitch ); let u = ( Math.atan2( dz, dx ) / TAU - c.phase ) * Math.sign( c.pitch ); u -= Math.floor( u ); if ( c.steps ) u = Math.floor( u * c.steps ) / c.steps; let y = c.y0 + P * u; const cap = Math.min( yMax, c.y1 + .01 ); if ( y > cap ) return - Infinity; return y + P * Math.floor( ( cap - y ) / P ); }
		if ( t === SOFT ) return - Infinity;
		const lx = dx * c.c - dz * c.sn, lz = dx * c.sn + dz * c.c; if ( Math.abs( lx ) > c.hx || Math.abs( lz ) > c.hz ) return - Infinity;
		if ( t === BOX ) return c.rise ? c.y1 + c.rise * ( .5 - lz / ( 2 * c.hz ) ) : c.y1;
		if ( t === DOME ) { const q = Math.pow( Math.abs( lx ) / c.hx, c.p ) + Math.pow( Math.abs( lz ) / c.hz, c.p ); return q >= 1 ? - Infinity : c.y0 + ( c.y1 - c.y0 ) * Math.pow( 1 - q, 1 / c.p ); }
		const n = c.n, u = ( lx / c.hx + 1 ) * .5 * ( n - 1 ), v = ( lz / c.hz + 1 ) * .5 * ( n - 1 ), i = Math.min( n - 2, u | 0 ), j = Math.min( n - 2, v | 0 ), a = u - i, b = v - j, o = j * n + i, h = c.h, y = ( h[ o ] * ( 1 - a ) + h[ o + 1 ] * a ) * ( 1 - b ) + ( h[ o + n ] * ( 1 - a ) + h[ o + n + 1 ] * a ) * b;
		return y > .02 ? c.y + y * c.s : - Infinity;
	}
	inTube( x, z ) { const o = this.tube, T = this.tubes; let d0 = 1e9; o.i = - 1; for ( let i = 0; i < T.length; i ++ ) { const s = T[ i ], px = wrapD( x - s.x ), pz = wrapD( z - s.z ); if ( Math.abs( px ) > 200 || Math.abs( pz ) > 200 ) continue; const t = clamp( ( px * s.dx + pz * s.dz ) / ( s.dx * s.dx + s.dz * s.dz || 1 ), 0, 1 ), ex = px - s.dx * t, ez = pz - s.dz * t, d = Math.hypot( ex, ez ) - s.w; if ( d < d0 ) { d0 = d; o.i = i; o.d = d; o.y = s.y + s.dy * t; o.ex = ex; o.ez = ez; o.top = o.y + s.hr; } } return o; }
	// ---------------------------------------------------------------- the floor under a foot that can reach up to yMax
	// -> { y, nx, ny, nz, gx, gz (slope dy/dx, dy/dz), kind (-1 land, -2 tunnel, else type), c, surface, rough, hard, wet, face (top of a boulder side above reach, or -Infinity), faceC }
	support( x, z, yMax, o = this.out ) {
		let best = - Infinity, m = null, face = - Infinity, faceC = null; const l = this.near( x, z );
		for ( let i = 0; i < l.length; i ++ ) { const c = l[ i ], t = c.t; if ( t === SOFT || c.door || c.person ) continue; if ( t === POST && c.r < .12 && ! c.walk ) continue; const y = this.top( c, x, z, yMax ); if ( y <= yMax ) { if ( y > best ) { best = y; m = c; } } else if ( ( t === DOME || t === FIELD ) && y > face && c.y0 < yMax + 1.4 ) { face = y; faceC = c; } }
		o.face = face; o.faceC = faceC; o.c = m; let land = false;
		if ( this.layer >= 0 ) { const q = this.inTube( x, z ); if ( q.i >= 0 && q.y > best ) { const s = this.tubes[ q.i ], len = s.dx * s.dx + s.dz * s.dz || 1; o.y = q.y; o.gx = s.dy * s.dx / len; o.gz = s.dy * s.dz / len; o.kind = - 2; o.c = null; this.skin( o, s.mat, false, x, z ); return this.norm( o ); } }
		else {
			// 5-tap footprint: the body averages bumps smaller than a foot
			const h = this.height, e = .30, h0 = h( x, z ), a = h( x + e, z ), b = h( x - e, z ), f = h( x, z + e ), n = h( x, z - e ), y = h0 * .5 + ( a + b + f + n ) * .125;
			const cut = this.cut( x, z ); if ( cut && cut.floor > best && cut.floor <= yMax ) { o.y = cut.floor; o.gx = o.gz = 0; o.kind = - 1; o.c = null; this.skin( o, EARTH, false, x, z ); return this.norm( o ); }     // a doorway cut into the hill
			// inside something built below the land (a cellar, the Cool Room): the land is a roof, not a floor
			land = y > best && ! ( m && ( yMax < y - .8 || cut ) );
			if ( land ) { o.y = y; o.gx = ( a - b ) / ( 2 * e ); o.gz = ( f - n ) / ( 2 * e ); o.kind = - 1; o.c = null; this.skin( o, null, true, x, z ); return this.norm( o ); }
		}
		if ( ! m ) { o.y = - 1e9; o.gx = o.gz = 0; o.kind = - 1; o.nx = o.nz = 0; o.ny = 1; return o; }
		o.y = best; o.kind = m.t; o.gx = o.gz = 0;
		if ( m.t === BOX && m.rise ) { const g = - m.rise / ( 2 * m.hz ); o.gx = g * m.sn; o.gz = g * m.c; }
		else if ( m.t === DOME || m.t === FIELD ) { const e = .15, a = this.top( m, x + e, z ), b = this.top( m, x - e, z ), f = this.top( m, x, z + e ), n = this.top( m, x, z - e ), s = ( p, q ) => p > - 1e8 && q > - 1e8 ? ( p - q ) / ( 2 * e ) : p > - 1e8 ? ( p - best ) / e : q > - 1e8 ? ( best - q ) / e : 0; o.gx = s( a, b ); o.gz = s( f, n ); }
		else if ( m.t === HELIX ) { const dx = wrapD( x - m.x ), dz = wrapD( z - m.z ), r = Math.hypot( dx, dz ) || 1, g = m.pitch / ( TAU * r ); o.gx = - dz / r * g; o.gz = dx / r * g; }
		this.skin( o, m.mat, m.mat === null, x, z ); return this.norm( o );
	}
	cut( x, z ) { for ( let i = 0; i < this.holes.length; i ++ ) { const h = this.holes[ i ], a = wrapD( x - h.x ), b = wrapD( z - h.z ); if ( a * a + b * b < h.r * h.r ) return h; } return null; }
	norm( o ) { const i = 1 / Math.hypot( o.gx, 1, o.gz ); o.nx = - o.gx * i; o.ny = i; o.nz = - o.gz * i; return o; }
	skin( o, mat, land, x, z ) { const s = land ? this.material( x, z ) : mat ?? STONE; o.surface = s.surface ?? s.name; o.rough = s.rough; o.hard = s.hard; o.wet = s.wet ?? 0; }
	probe( x, z, yMax ) { return this.support( x, z, yMax, this.pr ); }                                       // same answer in a second record
	// ---------------------------------------------------------------- walls. Fills this.hits[ 0 .. nHits ) for a body circle at (x,z) that spans y0 .. y1. depth < 0: that far away still
	contacts( x, z, y0, y1, r, skin = 0 ) {
		const l = this.near( x, z ), H = this.hits; let n = 0; this.soft = 0; this.softC = null;
		for ( let i = 0; i < l.length && n < H.length; i ++ ) {
			const c = l[ i ], t = c.t; if ( t === HELIX ) continue; const dx = wrapD( x - c.x ), dz = wrapD( z - c.z );
			if ( t === SOFT ) { const d = 1 - Math.hypot( dx, dz ) / c.r; if ( d > 0 && y0 < c.y1 && y1 > c.y0 ) { const q = c.dens * Math.min( 1, d * 2.5 ); if ( q > this.soft ) { this.soft = q; this.softC = c; } } continue; }
			if ( c.y1 + Math.max( 0, c.rise ) <= y0 + 1e-3 || c.y0 >= y1 ) continue; let nx, nz, dep, top = c.y1;
			if ( t === POST ) { const d = Math.hypot( dx, dz ) || 1e-6; dep = c.r + r - d; if ( dep <= - skin ) continue; nx = dx / d; nz = dz / d; }
			else {
				const lx = dx * c.c - dz * c.sn, lz = dx * c.sn + dz * c.c; if ( Math.abs( lx ) > c.hx + r + skin || Math.abs( lz ) > c.hz + r + skin ) continue;
				if ( t === BOX ) {
					const qx = clamp( lx, - c.hx, c.hx ), qz = clamp( lz, - c.hz, c.hz ); if ( c.rise ) { top = c.y1 + c.rise * ( .5 - qz / ( 2 * c.hz ) ); if ( top <= y0 + 1e-3 ) continue; }
					let ex = lx - qx, ez = lz - qz, d = Math.hypot( ex, ez ); if ( d > 1e-6 ) { ex /= d; ez /= d; dep = r - d; if ( dep <= - skin ) continue; } else { const a = c.hx - Math.abs( lx ), b = c.hz - Math.abs( lz ); if ( a < b ) { ex = Math.sign( lx ) || 1; ez = 0; dep = a + r; } else { ex = 0; ez = Math.sign( lz ) || 1; dep = b + r; } }
					nx = ex * c.c + ez * c.sn; nz = - ex * c.sn + ez * c.c;
				} else { // boulder: the feet may be under its flank, the chest and the eye must keep clear of it
					let gx, gz; if ( t === DOME ) { const p = c.p - 1, u = Math.sign( lx ) * Math.pow( Math.abs( lx ) / c.hx, p ) / c.hx, v = Math.sign( lz ) * Math.pow( Math.abs( lz ) / c.hz, p ) / c.hz, k = Math.hypot( u, v ) || 1; gx = u / k; gz = v / k; nx = gx * c.c + gz * c.sn; nz = - gx * c.sn + gz * c.c; }
					else { gx = gz = 0; for ( let k = 0; k < 8; k ++ ) { const y = this.top( c, x + DIRX[ k ] * r, z + DIRZ[ k ] * r ); if ( y > y0 ) { gx -= DIRX[ k ] * ( y - y0 ); gz -= DIRZ[ k ] * ( y - y0 ); } } const k = Math.hypot( gx, gz ); if ( k < 1e-4 ) continue; nx = gx / k; nz = gz / k; }
					// walk in along the slope of the flank: a face is where it rises faster than one can walk, higher than one can step
					const feet = y0 - MOVE.stepUp; let a = feet, b = feet, s = - 1, y = feet; for ( let k = 0; k < 9; k ++ ) { const q = this.top( c, x - nx * k * .08, z - nz * k * .08 ); y = q > - 1e8 ? q : feet; if ( y > y0 && y - a > .27 ) { s = k ? k * .08 - .04 : 0; break; } a = b; b = y; } if ( s < 0 ) continue;
					const up = this.top( c, x - nx * ( s + .3 ), z - nz * ( s + .3 ) ) - feet, k = clamp( ( up - .5 ) / .7, 0, 1 ); dep = .08 + ( r - .08 ) * k * k * ( 3 - 2 * k ) - s; if ( dep <= - skin ) continue; top = Math.max( feet + up, y );
				}
			}
			const o = H[ n ++ ]; o.nx = nx; o.nz = nz; o.depth = dep; o.top = top; o.bot = c.y0; o.c = c; o.thin = t === POST ? c.r < 1.2 : t === BOX ? c.hx < 1.2 && c.hz < 1.2 : true;
		}
		if ( this.layer >= 0 && n < H.length ) { const q = this.inTube( x, z ), over = q.d + r; if ( q.i >= 0 && over > - skin && this.gate( x, z ) > .35 ) { const d = Math.hypot( q.ex, q.ez ) || 1, o = H[ n ++ ]; o.nx = - q.ex / d; o.nz = - q.ez / d; o.depth = over; o.top = 1e9; o.bot = - 1e9; o.c = null; o.thin = false; } }
		return this.nHits = n;
	}
	collide( px, pz, y0, y1, r, out ) { const n = this.contacts( px, pz, y0, y1, r, MOVE.skin ); for ( let i = 0; i < n; i ++ ) out.push( this.hits[ i ] ); }                         // older callers
	// lowest thing overhead that a person at height y would hit
	ceiling( x, z, y, r = 0 ) { let lo = Infinity; if ( this.layer >= 0 ) { const q = this.inTube( x, z ); if ( q.i >= 0 ) lo = q.top; } const l = this.near( x, z ); for ( let i = 0; i < l.length; i ++ ) { const c = l[ i ]; if ( c.t === HELIX ) { const t = this.top( c, x, z, y + .5 ); if ( t > - 1e8 ) { const u = t + Math.abs( c.pitch ) - c.thick; if ( u < lo && t + Math.abs( c.pitch ) <= c.y1 + .01 ) lo = u; } continue; } if ( c.t !== BOX || c.door || c.y0 < y + .9 || c.y0 >= lo ) continue; const dx = wrapD( x - c.x ), dz = wrapD( z - c.z ), lx = dx * c.c - dz * c.sn, lz = dx * c.sn + dz * c.c; if ( Math.abs( lx ) < c.hx + r && Math.abs( lz ) < c.hz + r ) lo = c.y0; } return lo; }
	// ---------------------------------------------------------------- portals: crossing the mouth plane swaps land for tunnel floor
	gate( x, z, y ) { for ( let i = 0; i < this.mouths.length; i ++ ) { const m = this.mouths[ i ], a = wrapD( x - m.x ), b = wrapD( z - m.z ), s = a * m.dx + b * m.dz; if ( Math.abs( s ) < 2 && Math.abs( b * m.dx - a * m.dz ) < m.w + .3 && ( y === undefined || Math.abs( y - m.y ) < 1.6 ) ) { this.gateId = m.id; return s; } } return 9; }
	pass( p ) { if ( ! this.mouths.length ) return false; const s = this.gate( p.x, p.z, p.y ); if ( s === 9 ) return false; const was = this.layer; if ( was < 0 ) { if ( s >= 0 ) this.layer = this.gateId; } else if ( s < 0 ) this.layer = - 1; return was !== this.layer; }
	// which layer a saved or teleported point belongs to
	// Where does somebody stand who should be at about ( x, y, z )? Exactly here when a floor is within a hand's breadth of y, else the nearest floor with room for a body, sideways and up or down alike.
	// -> { x, y, z, layer } or null when nothing is near ( then y meant nothing )
	// strict: even the exact spot must have room ( used when nobody told us a height )
	stand( x, z, y, reach = 4, strict = false ) {
		const o = this.spot ??= { x: 0, y: 0, z: 0, layer: - 1 }, keep = this.layer; let best = reach + 1.5, got = false; const under = y < this.height( x, z ) - 1.5;       // a height well under the open ground means a room below it
		const take = ( X, Z, f, layer, far, exact ) => { const dy = Math.abs( f - y ), cost = far + dy; if ( cost >= best ) return; this.layer = layer; if ( strict || ! exact || dy > .35 ) { if ( this.ceiling( X, Z, f, .1 ) - f < 1.5 ) return; const n = this.contacts( X, Z, f + .45, f + 1.6, .30 ); for ( let i = 0; i < n; i ++ ) if ( this.hits[ i ].depth > .02 ) return; } best = cost; got = true; o.x = X; o.y = f; o.z = Z; o.layer = layer; };
		for ( let r = 0; r <= reach && ( r === 0 || r < best ); r += .4 ) { const N = r ? 16 : 1; for ( let k = 0; k < N; k ++ ) { const X = x + Math.cos( k * .3927 ) * r, Z = z + Math.sin( k * .3927 ) * r, q = this.inTube( X, Z ), land = this.height( X, Z );
			if ( q.i >= 0 && q.d < ( r ? - .35 : - .05 ) && land > q.y + 1.2 ) take( X, Z, q.y, this.tubes[ q.i ].id, r, ! r );
			this.layer = - 1; let last = - Infinity; for ( const up of [ .3, 1.2, 2.4, 4 ] ) { this.layer = - 1; const f = this.support( X, Z, y + up, this.pr ), h = f.y, open = f.kind === - 1 && ! this.cut( X, Z ); if ( h === last || h < - 1e8 ) continue; last = h; take( X, Z, h, - 1, r + ( open && under ? 3 : 0 ), ! r ); }
		} if ( ! r && ! strict && best < .35 ) break; }
		this.layer = keep; return got ? o : null;
	}
	locate( x, z, y ) { this.layer = - 1; if ( ! this.tubes.length || y === undefined ) return; const q = this.inTube( x, z ); if ( q.i >= 0 && q.d < - .05 && Math.abs( q.y - y ) < 1.2 && this.height( x, z ) > q.y + 1.2 ) this.layer = this.tubes[ q.i ].id; }
	clearance( x, z ) { let m = 9; const l = this.near( x, z ); for ( let i = 0; i < l.length; i ++ ) { const c = l[ i ]; if ( c.t === SOFT ) { m = Math.min( m, Math.max( .3, Math.hypot( wrapD( x - c.x ), wrapD( z - c.z ) ) - c.r ) ); continue; } if ( c.walk && ! c.rise && c.t === BOX || c.t === HELIX ) continue; m = Math.min( m, Math.hypot( wrapD( x - c.x ), wrapD( z - c.z ) ) - ( c.t ? Math.min( c.hx, c.hz ) : c.r ) ); } return m; }
}
const floorRecord = () => ( { y: 0, nx: 0, ny: 1, nz: 0, gx: 0, gz: 0, kind: - 1, c: null, face: - Infinity, faceC: null, rough: 0, hard: .5, wet: 0, surface: 'grass' } );
const GRASS = { surface: 'grass', rough: .3, hard: .25, wet: 0 }, STONE = { surface: 'stone', rough: .25, hard: .95, wet: 0 }, EARTH = { surface: 'dirt', rough: .25, hard: .5, wet: .2 };
