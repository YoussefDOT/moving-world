// use.js - E does the natural thing in front of you. A thing (door, letter, swing, boat) first, then a bench, else sit down right here.
//   ( ctx.interactables ??= [] ).push( { x, y, z, r = 1.7, id, text, use( player ), when?() } )   text may be a function. y = height of the thing itself
//   ( ctx.seats ??= [] ).push( { x, y, z, yaw, h, id?, text?, live? } )     y = top of the seat, yaw = the way the sitter looks (camera yaw). live: true = keep changing x, y, z, yaw and the sitter goes along
import { wrapD } from '../world/wrap.js'; import { DEG, clamp } from './springs.js'; import { near } from './near.js';
const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );
export function createUse( ctx, player ) {
	ctx.interactables ??= []; ctx.seats ??= []; const { body: b, rig, seat, world } = player, OUT = { id: '', text: '' }, R = { thing: null, seat: null };
	const LM = Object.entries( ctx.field?.world?.landmarks ?? {} ).map( ( [ n, q ] ) => ( { n, x: q[ 0 ], z: q[ 1 ], h: q[ 2 ] } ) ), SUB = { az: 0, d: 0, n: '' };
	// a swing comes and goes: reach a little further for a moving seat.
	// back: the seat is right behind us and we already look the way a sitter does. Then sit back onto it
	const angle = ( x, z ) => Math.abs( wrap( Math.atan2( - x, - z ) - rig.yaw.x ) );
	function look() { // the best thing and the best seat within a hand's or a step's reach
		R.thing = R.seat = null; const p = b.p; let bt = 1e9, bs = 1e9; const I = ctx.interactables, S = ctx.seats;
		for ( let i = 0; i < I.length; i ++ ) { const t = I[ i ], x = wrapD( t.x - p.x ), r = t.r ?? 1.7; if ( x > r || x < - r ) continue; const z = wrapD( t.z - p.z ), d = Math.hypot( x, z ); if ( d > r || Math.abs( ( t.y ?? p.y ) - p.y - .9 ) > 2.2 || t.when && ! t.when( player ) ) continue; const a = d < .45 ? 0 : angle( x, z ); if ( a > 62 * DEG ) continue; const c = d + a * 1.1; if ( c < bt ) { bt = c; R.thing = t; } }
		for ( let l = 0; l < 2; l ++ ) { const Q = l ? world.seats : S; if ( ! Q ) continue; for ( let i = 0; i < Q.length; i ++ ) { const t = Q[ i ], x = wrapD( t.x - p.x ), far = t.moving || t.live ? 2.4 : 1.9; if ( x > far || x < - far ) continue; const z = wrapD( t.z - p.z ), d = Math.hypot( x, z ); if ( d > far || t.y - p.y > 1.1 || t.y - p.y < - .3 || t.taken ) continue; const back = d < ( far > 2 ? far : 1.4 ) && Math.abs( wrap( t.yaw - rig.yaw.x ) ) < 60 * DEG, a = d < .6 || back ? 0 : angle( x, z ); if ( a > 110 * DEG ) continue; const c = d + a * .7; if ( c < bs ) { bs = c; R.seat = t; } } }
		if ( R.thing && R.seat && bs + .5 < bt ) R.thing = null; return R;
	}
	// is there a landmark near this view that one can really see from here?
	const eyeY = () => b.p.y + 1.1, sees = ( q ) => { const x0 = b.p.x, z0 = b.p.z, y0 = eyeY(), x = near( q.x, x0 ), z = near( q.z, z0 ), d = Math.hypot( x - x0, z - z0 ); if ( d < 25 || d > 1900 ) return - 1; const y1 = world.height( x, z ) + q.h * .85, n = Math.min( 60, Math.ceil( d / 14 ) ); for ( let i = 1; i < n; i ++ ) { const t = i / n; if ( world.height( x0 + ( x - x0 ) * t, z0 + ( z - z0 ) * t ) > y0 + ( y1 - y0 ) * t ) return - 1; } return d; };
	function subject( view, cone ) { let best = 0; for ( let i = 0; i < LM.length; i ++ ) { const q = LM[ i ], az = Math.atan2( - wrapD( q.x - b.p.x ), - wrapD( q.z - b.p.z ) ), off = Math.abs( wrap( az - view ) ); if ( off > cone ) continue; const d = sees( q ); if ( d < 0 ) continue; const s = Math.min( 1, q.h / d * 9 ) * ( 1 - .5 * off / cone ) + .05; if ( s > best ) { best = s; SUB.az = az; SUB.d = d; SUB.n = q.n; } } return best ? SUB : null; }
	// a composed frame: the subject at 36 or 64 % across, the horizon low for a sky, high for land seen from above
	function compose( yaw, free ) { const s = subject( yaw, 34 * DEG ); let y = yaw; if ( s && ! free ) { const a = s.az + 14 * DEG, c = s.az - 14 * DEG; y = Math.abs( wrap( a - yaw ) ) < Math.abs( wrap( c - yaw ) ) ? a : c; }
		let hor = - 90, mean = 0; for ( let d = 12, n = 0; d < 900; d *= 1.32, n ++ ) { const h = world.height( b.p.x - Math.sin( y ) * d, b.p.z - Math.cos( y ) * d ); hor = Math.max( hor, Math.atan2( h - eyeY(), d ) / DEG ); if ( d > 40 && d < 500 ) mean = Math.min( mean, h - eyeY() ); } const above = mean < - 22; seat.compose( y, ( clamp( hor, - 6, 12 ) + ( above ? - 5.2 : 4.0 ) ) * DEG ); }
	return {
		look, subject, rest: ( s ) => sit( { seat: s } ),
		// for the small hint: { id, text } of what E would do here
		usable() { if ( seat.active ) { const t = seat.state === 'seated' && look().thing; if ( t?.seated ) { OUT.id = t.id ?? 'use'; OUT.text = typeof t.text === 'function' ? t.text( player ) : t.text; return OUT; } OUT.id = 'stand'; OUT.text = 'stand up'; return OUT; } if ( b.swimming || b.act.on || b.lie || ! b.grounded ) { const r = look(); if ( ! r.thing ) return null; } const r = look(); if ( r.thing ) { OUT.id = r.thing.id ?? 'use'; OUT.text = typeof r.thing.text === 'function' ? r.thing.text( player ) : r.thing.text ?? 'use'; return OUT; } if ( r.seat ) { OUT.id = 'sit'; OUT.text = r.seat.text ?? 'sit down'; return OUT; } if ( ctx.quest?.still ) return null; OUT.id = 'ground'; OUT.text = 'sit down here'; return OUT; },
		act() {
			if ( seat.active ) { const r = look(); if ( seat.state === 'seated' && r.thing?.seated ) { r.thing.use( player ); ctx.events.emit( 'use', r.thing ); return; } seat.rise(); return; }
			const r = look(); if ( r.thing ) { r.thing.use?.( player ); ctx.events.emit( 'use', r.thing ); return; }
			if ( b.act.on || b.lie || b.swimming || ! b.grounded || b.depth > .75 ) return;
			if ( ! r.seat && ctx.quest?.still ) return;                                       // beside a puzzle an E that misses must not sit one down on the ground
			// still walking: come to a stop first, then sit down where that is
			if ( b.gspeed > .16 ) { seat.wait = 1.4; return; } sit( r );
		},
		// every frame while a stop before sitting is on its way
		wait( dt, cancel ) { if ( ! ( seat.wait > 0 ) ) return false; seat.wait -= dt; if ( cancel || b.act.on || b.lie || b.swimming || ! b.grounded ) { seat.wait = 0; return false; } if ( b.gspeed > .10 && seat.wait > 0 ) return true; seat.wait = 0; sit( look() ); return false; }
	};
	function sit( r ) {
			if ( r.seat ) { seat.sit( r.seat ); if ( seat.quiet > .4 && ! seat.live ) compose( r.seat.yaw, true ); return; }
			const s = seat.find( rig.yawT, subject ); seat.sit( s ); if ( seat.quiet > .4 && s.kind !== 'crouch' ) compose( s.yaw, s.kind === 'top' );
	}
}
