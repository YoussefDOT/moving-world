// autowalk.js - hands-free "drift": follows the footpaths, looks where it goes, glances at what is worth seeing, stops at views. The mouse always wins.
import { clamp, minJerk, smooth, Crit, DEG } from './springs.js';
import { MOVE } from './move.js'; import { near } from './near.js'; import { wrapD } from '../world/wrap.js';
export const DRIFT = { get speed() { return Math.max( 1.0, MOVE.walk * .8 ); }, maxTurn: 40 * DEG, maxPan: 14 * DEG, gazeCone: 55 * DEG, manualHold: 3, pitch: - 2.5 * DEG, near: [ .5, 1, 1.6, 2.3, 3.1, 4, 5, 6.2 ] };
const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) ), key = ( p ) => Math.round( ( ( p[ 0 ] + 2048 ) % 4096 + 4096 ) % 4096 / 3 ) + ',' + Math.round( ( ( p[ 1 ] + 2048 ) % 4096 + 4096 ) % 4096 / 3 );
// Two paths may meet in the middle of a bridge. The second one then starts at the far end of the deck, not through the parapet.
function throughBridges( paths, crossings ) {
	for ( const c of crossings ) { if ( c.kind !== 'arched bridge' ) continue; const half = c.width / 2 + 8, h = c.heading * DEG, dx = Math.sin( h ), dz = - Math.cos( h );
		const other = crossings.find( ( o ) => o !== c && o.kind === c.kind && o.path !== c.path && Math.hypot( wrapD( o.x - c.x ), wrapD( o.z - c.z ) ) < 4 && o.path < c.path ); if ( ! other ) continue;
		const oh = other.heading * DEG, ox = Math.sin( oh ), oz = - Math.cos( oh ); if ( Math.abs( dx * ox + dz * oz ) > .94 ) continue;
		for ( let i = 0; i < paths.length; i ++ ) for ( const rev of [ false, true ] ) { const P = rev ? paths[ i ].slice().reverse() : paths[ i ], at = ( q ) => Math.hypot( wrapD( q[ 0 ] - other.x ), wrapD( q[ 1 ] - other.z ) ); if ( at( P[ 0 ] ) > 2 ) continue;
			const n = P[ Math.min( 4, P.length - 1 ) ], ux = wrapD( n[ 0 ] - P[ 0 ][ 0 ] ), uz = wrapD( n[ 1 ] - P[ 0 ][ 1 ] ), along = ( ux * ox + uz * oz ) / Math.hypot( ux, uz ); if ( Math.abs( along ) > .94 ) continue;       // this one follows the deck already
			let k = 1; while ( k < P.length - 2 && at( P[ k ] ) < half + 2 ) k ++; const s = Math.sign( along ) || 1, Q = [ P[ 0 ] ]; for ( let d = 3; d <= half + 2; d += 3 ) Q.push( [ P[ 0 ][ 0 ] + ox * s * d, P[ 0 ][ 1 ] + oz * s * d ] ); const e = Q[ Q.length - 1 ], q = P[ k ], ex = wrapD( q[ 0 ] - e[ 0 ] ), ez = wrapD( q[ 1 ] - e[ 1 ] ), m = Math.floor( Math.hypot( ex, ez ) / 3 ); for ( let j = 1; j < m; j ++ ) Q.push( [ e[ 0 ] + ex * j / m, e[ 1 ] + ez * j / m ] ); Q.push( ...P.slice( k ) ); paths[ i ] = rev ? Q.reverse() : Q; break; } }
	return paths;
}
// Where a bank has broken away under a path, step to the side that still stands, as feet do on a real one.
function onFirmGround( paths, crossings, H ) {
	const firm = ( x, z, y ) => { const h = H( x, z ); return Math.abs( h - y ) < .55 && Math.abs( H( x + .6, z ) - H( x - .6, z ) ) < .75 && Math.abs( H( x, z + .6 ) - H( x, z - .6 ) ) < .75; };
	return paths.map( ( P ) => { const n = P.length, off = new Float32Array( n ); let any = false;
		for ( let i = 1; i < n - 1; i ++ ) { const q = P[ i ]; if ( q[ 2 ] === undefined || firm( q[ 0 ], q[ 1 ], q[ 2 ] ) || crossings.some( ( c ) => Math.hypot( wrapD( c.x - q[ 0 ] ), wrapD( c.z - q[ 1 ] ) ) < c.width / 2 + 11 ) ) continue; const tx = P[ i + 1 ][ 0 ] - P[ i - 1 ][ 0 ], tz = P[ i + 1 ][ 1 ] - P[ i - 1 ][ 1 ], l = Math.hypot( tx, tz ) || 1; for ( let d = .6; d < 4; d += .4 ) { const s = [ 1, - 1 ].find( ( s ) => firm( q[ 0 ] - tz / l * d * s, q[ 1 ] + tx / l * d * s, q[ 2 ] ) ); if ( s ) { off[ i ] = s * ( d + .7 ); any = true; break; } } }
		if ( ! any ) return P; const o = off.map( ( v, i ) => { let m = v; for ( let k = - 2; k <= 2; k ++ ) { const u = ( off[ i + k ] ?? 0 ) * ( 1 - .22 * Math.abs( k ) ); if ( Math.abs( u ) > Math.abs( m ) ) m = u; } return m; } );
		return P.map( ( q, i ) => { if ( ! o[ i ] || ! i || i === n - 1 ) return q; const tx = P[ i + 1 ][ 0 ] - P[ i - 1 ][ 0 ], tz = P[ i + 1 ][ 1 ] - P[ i - 1 ][ 1 ], l = Math.hypot( tx, tz ) || 1; return [ q[ 0 ] - tz / l * o[ i ], q[ 1 ] + tx / l * o[ i ], q[ 2 ] ]; } ); } );
}
export class Drift {
	// field.world.paths: [ { pts: [ [ x, z, y ], .. ] } ], landmarks: { name: [ x, z, height ] }, benches: [ [ x, z, heading ] ]
	constructor( world, field, body, rig, rnd = Math.random ) {
		this.w = world; this.b = body; this.r = rig; this.rnd = rnd; this._on = false; this.head = 0; this.rate = new Crit( 3 ); this.think = 0; this.manual = 0; this.g = { yaw: 0, t: 0, T: 1, from: 0, to: 0, hold: 3 }; this.pause = 0; this.pauseYaw = 0; this.wish = { x: 0, z: 0 }; this.blend = new Crit( 1.2 ); this.slow = new Crit( 2.5, 1 );
		const W = field?.world ?? {}; this.paths = throughBridges( onFirmGround( ( W.paths ?? [] ).map( ( p ) => p.pts ).filter( ( p ) => p.length > 2 ), W.crossings ?? [], ( x, z ) => world.height( x, z ) ), W.crossings ?? [] ); this.walked = new Float32Array( this.paths.length ); this.nodes = new Map(); this.paths.forEach( ( P, i ) => { for ( const [ e, k ] of [ [ 0, 0 ], [ 1, P.length - 1 ] ] ) { const q = key( P[ k ] ); if ( ! this.nodes.has( q ) ) this.nodes.set( q, [] ); this.nodes.get( q ).push( [ i, e ] ); } } );
		this.marks = Object.entries( W.landmarks ?? {} ).map( ( [ n, q ] ) => ( { n, x: q[ 0 ], z: q[ 1 ], h: q[ 2 ] } ) ); this.views = ( W.benches ?? [] ).map( ( b ) => ( { x: b[ 0 ], z: b[ 1 ], yaw: - b[ 2 ] * DEG, seen: 0 } ) ); this.at = { path: - 1, k: 0, dir: 1 }; this.goal = { x: 0, z: 0 }; this.time = 0; this.gaze = 0; this.lead = false; this.led = false;   // set by src/track: where the head looks, and whether it is steering
	}
	get on() { return this._on; }
	set on( v ) { v = !! v; if ( v === this._on ) return; this._on = v; if ( v ) { this.head = this.r.yawT; this.target = this.head; this.manual = 0; this.pause = 0; this.think = 0; this.escape = 0; this.blend.set( 0 ); this.slow.set( 1 ); this.rate.set( 0 ); this.g.yaw = this.g.to = this.g.from = 0; this.g.t = 0; this.g.T = 1; this.g.hold = 4; this.join(); } }
	start() { this.on = true; }
	// step onto the nearest path, in the direction we already look
	join() { const p = this.b.p; let bd = 1e18, bi = - 1, bk = 0; for ( let i = 0; i < this.paths.length; i ++ ) { const P = this.paths[ i ]; for ( let k = 0; k < P.length; k ++ ) { const x = wrapD( P[ k ][ 0 ] - p.x ), z = wrapD( P[ k ][ 1 ] - p.z ), d = x * x + z * z; if ( d < bd ) { bd = d; bi = i; bk = k; } } } const A = this.at; A.path = bi; if ( bi < 0 ) return; const P = this.paths[ bi ], a = P[ Math.max( 0, bk - 2 ) ], b = P[ Math.min( P.length - 1, bk + 2 ) ], fx = - Math.sin( this.head ), fz = - Math.cos( this.head ); A.dir = wrapD( b[ 0 ] - a[ 0 ] ) * fx + wrapD( b[ 1 ] - a[ 1 ] ) * fz >= 0 ? 1 : - 1; A.k = bk; }
	follow() { // the point a few metres ahead on the path; at its end choose the next one
		const A = this.at, p = this.b.p, G = this.goal; if ( A.path < 0 ) { G.x = p.x - Math.sin( this.head ) * 20; G.z = p.z - Math.cos( this.head ) * 20; return G; } const ahead = 2.4 + .9 * this.b.speed;
		for ( let n = 0; n < 40; n ++ ) { const P = this.paths[ A.path ], q = P[ A.k ], x = wrapD( q[ 0 ] - p.x ), z = wrapD( q[ 1 ] - p.z ); if ( Math.hypot( x, z ) > ahead ) break; const k = A.k + A.dir; if ( k >= 0 && k < P.length ) { A.k = k; continue; }
			this.walked[ A.path ] ++; const end = A.dir > 0 ? P.length - 1 : 0, L = this.nodes.get( key( P[ end ] ) ) ?? []; let best = null, bs = - 1e9; for ( const e of L ) { if ( e[ 0 ] === A.path ) continue; const Q = this.paths[ e[ 0 ] ], a = Q[ e[ 1 ] ? Q.length - 1 : 0 ], b = Q[ e[ 1 ] ? Q.length - 4 : 3 ] ?? a, t = Math.abs( wrap( Math.atan2( - wrapD( b[ 0 ] - a[ 0 ] ), - wrapD( b[ 1 ] - a[ 1 ] ) ) - this.head ) ), g = this.gaze, s = ( Math.abs( g ) > .09 ? - .4 * this.walked[ e[ 0 ] ] - 3.2 * Math.abs( wrap( Math.atan2( - wrapD( b[ 0 ] - a[ 0 ] ), - wrapD( b[ 1 ] - a[ 1 ] ) ) - this.head - g * 1.6 ) ) : - 2.2 * this.walked[ e[ 0 ] ] - .8 * t ) + 1.2 * this.rnd(); if ( s > bs ) { bs = s; best = e; } }
			if ( ! best ) { A.dir *= - 1; break; } A.path = best[ 0 ]; const Q = this.paths[ best[ 0 ] ]; A.dir = best[ 1 ] ? - 1 : 1; A.k = best[ 1 ] ? Q.length - 1 : 0; }
		const P = this.paths[ A.path ], q = P[ A.k ], o = P[ clamp( A.k - A.dir, 0, P.length - 1 ) ], qx = near( q[ 0 ], p.x ), qz = near( q[ 1 ], p.z ), ox = near( o[ 0 ], p.x ), oz = near( o[ 1 ], p.z ), dq = Math.hypot( qx - p.x, qz - p.z ), dn = Math.hypot( ox - p.x, oz - p.z ), t = dq > dn + .01 ? clamp( ( ahead - dn ) / ( dq - dn ), 0, 1 ) : 1; G.x = ox + ( qx - ox ) * t; G.z = oz + ( qz - oz ) * t; return G;
	}
	// feel the way: feet that walk ahead over the same floors and walls as the body. The nearer the trouble, the dearer the heading
	cost( x, z, y, yaw ) {
		const W = this.w, fx = - Math.sin( yaw ), fz = - Math.cos( yaw ), N = DRIFT.near; let py = y, pd = 0, c = 0;
		for ( let i = 0; i < N.length; i ++ ) {
			const d = N[ i ], X = x + fx * d, Z = z + fz * d, run = d - pd; let h = W.probe( X, Z, py + MOVE.stepUp + run * .7 ).y, bad = 0;
			if ( h < py - .25 ) for ( let e = .25; e < .8; e += .25 ) { const q = W.probe( X + fx * e, Z + fz * e, py + MOVE.stepUp ).y; if ( q > py - .25 ) { h = py; break; } }        // a gap one stride wide, as between stepping stones
			const up = h - py;
			if ( up > .5 + run * .85 || up < - .55 - run * .85 ) bad = 7;
			else if ( W.contacts( X, Z, h + MOVE.stepUp, h + 1.5, .3 ) > 0 ) bad = 5;
			else if ( W.waterY( X, Z ) - h > .8 ) bad = 2.5;
			if ( bad ) return c + bad / ( .6 + d * .5 );
			const s = up / run; c += .12 * s * s; py = h; pd = d;
		}
		return c;
	}
	// no headway for a while: aim further along the path, and after that go back the way we came
	unstick( p ) { const o = this.seen ??= { x: p.x, z: p.z, t: 0, n: 0 }; if ( this.pause > 0 || Math.hypot( wrapD( p.x - o.x ), wrapD( p.z - o.z ) ) > 4 ) { if ( this.pause <= 0 ) { o.x = p.x; o.z = p.z; } o.t = this.time; if ( this.time > ( o.free ?? 0 ) ) o.n = 0; return; } if ( this.time - o.t < 9 ) return; o.t = this.time; o.free = this.time + 20; o.n ++; const A = this.at; if ( A.path < 0 ) return; if ( o.n > 1 ) { A.dir *= - 1; this.free( p ); if ( o.n > 3 ) o.n = 0; } const L = this.paths[ A.path ].length; A.k = clamp( A.k + 3 * A.dir, 0, L - 1 ); }
	// the most open way out from here, held for a few seconds
	free( p ) { let bc = 1e9, by = this.head; for ( let i = 0; i < 16; i ++ ) { const y = this.head + i * Math.PI / 8, c = this.cost( p.x, p.z, p.y, y ) + .05 * this.rnd(); if ( c < bc ) { bc = c; by = y; } } this.escape = 6; this.escapeYaw = by; }
	sees( q ) { const p = this.b.p, x = near( q.x, p.x ), z = near( q.z, p.z ), y0 = p.y + 1.7, y1 = this.w.height( x, z ) + q.h * .8, d = Math.hypot( x - p.x, z - p.z ), n = Math.min( 40, Math.ceil( d / 20 ) ); for ( let i = 1; i < n; i ++ ) { const t = i / n; if ( this.w.height( p.x + ( x - p.x ) * t, p.z + ( z - p.z ) * t ) > y0 + ( y1 - y0 ) * t ) return false; } return true; }
	update( dt, body, rig, mouseMoved ) {
		if ( ! this._on ) return null; const { p } = body; this.time += dt; if ( this.lead ) { this.led = true; this.manual = .6; this.pause = 0; this.escape = 9; this.escapeYaw = rig.yawT; } else if ( this.led ) { this.led = false; this.think = 0; this.at.path >= 0 && this.join(); } if ( mouseMoved ) this.manual = DRIFT.manualHold; else this.manual -= dt;
		if ( ( this.think -= dt ) <= 0 ) { this.think = .2; this.unstick( p ); const G = this.follow(); let gy = Math.atan2( - ( G.x - p.x ), - ( G.z - p.z ) ); if ( this.escape > 0 ) { this.escape -= .2; gy = this.escapeYaw; } let bc = Infinity, by = gy; for ( let i = 0; i <= 8; i ++ ) { const y = gy + ( i & 1 ? 1 : - 1 ) * Math.ceil( i / 2 ) * 16 * DEG, c = this.cost( p.x, p.z, p.y, y ) + 2.6 * ( 1 - Math.cos( y - gy ) ) + .15 * ( 1 - Math.cos( y - this.head ) ); if ( c < bc ) { bc = c; by = y; } } this.target = by;
			if ( this.pause <= 0 ) for ( const v of this.views ) { if ( this.time < v.seen ) continue; const x = wrapD( v.x - p.x ), z = wrapD( v.z - p.z ); if ( x * x + z * z < 64 ) { v.seen = this.time + 900; this.pause = 7 + 6 * this.rnd(); this.pauseYaw = v.yaw; } } }                       // at a bench: stop and look where it looks
		const e = wrap( this.target - this.head ), r = this.rate.step( clamp( e * 1.3, - DRIFT.maxTurn, DRIFT.maxTurn ), dt ); this.head += r * dt; this.pause -= dt; const go = this.slow.step( this.pause > 0 ? 0 : 1 - .86 * smooth( 28 * DEG, 85 * DEG, Math.abs( e ) ), dt ); this.wish.x = - Math.sin( this.head ) * go; this.wish.z = - Math.cos( this.head ) * go;
		// gaze: where the path will be in 1.2 s, then a glance at something worth it, and back
		const g = this.g; g.t += dt; if ( g.t > g.T + g.hold ) { let to = 0; if ( g.to === 0 ) { let bs = .25; for ( const q of this.marks ) { const x = wrapD( q.x - p.x ), z = wrapD( q.z - p.z ), d = Math.hypot( x, z ), a = wrap( Math.atan2( - x, - z ) - this.head ); if ( d < 14 || d > 1500 || Math.abs( a ) > DRIFT.gazeCone ) continue; const s = Math.min( 1, q.h / d * 9 ) * this.rnd(); if ( s > bs && this.sees( q ) ) { bs = s; to = a; } } if ( to === 0 && this.rnd() < .5 ) to = ( this.rnd() * 2 - 1 ) * 22 * DEG; } g.from = g.yaw; g.to = to; g.T = Math.max( 2.5, 1.875 * Math.abs( to - g.from ) / DRIFT.maxPan ); g.t = 0; g.hold = to === 0 ? 5 + 6 * this.rnd() : 3.5 + 4 * this.rnd(); }
		g.yaw = g.from + ( g.to - g.from ) * minJerk( g.t / g.T ); const ahead = ( this.w.height( p.x - Math.sin( this.head ) * 12, p.z - Math.cos( this.head ) * 12 ) - p.y ) / 12, still = this.pause > 0;
		const yaw = still ? this.pauseYaw : this.head + r * 1.2 + g.yaw, pitch = still ? 1.5 * DEG : DRIFT.pitch + clamp( Math.atan( ahead ) * .45, - 7 * DEG, 8 * DEG );
		const b = this.blend.step( this.manual > 0 ? 0 : 1, dt ), k = 1 - Math.exp( - 1.8 * b * dt ), cap = 20 * DEG * dt * b; if ( this.manual <= 0 ) { rig.yawT += clamp( wrap( yaw - rig.yawT ) * k, - cap, cap ); rig.pitchT += clamp( ( pitch - rig.pitchT ) * k, - cap, cap ); }
		return this.wish;
	}
}
