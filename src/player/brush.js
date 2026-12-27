// brush.js - what the body touches while it moves through plants: leaves at shoulder and hip height on both sides, stems round the legs.
// It slows the walk softly (body.plants) and tells the sound engine: events 'brush' { kind, density 0..1, speed, side -1 left .. 1 right, x, y, z }.
// Reads ctx.trees.foliageAt( x, z, y ) and ctx.plants.at( x, z ) when their builders provide them ( number, or { density, kind, height } ), else estimates from the placed bushes and the baked grass map.
import { Crit, clamp, smooth } from './springs.js';
const DRAG = { grass: .14, dry: .16, flower: .08, fern: .16, crop: .34, reed: .5, bush: .85, leaf: .55, needle: .6, willow: .35 }, TALL = /shrub|hazel|hawthorn|juniper|blossom|hedge|yew/, KIND = { juniper: 'needle', yew: 'needle', spruce: 'needle', pine: 'needle', umbrella: 'needle', willow: 'willow', heroWillow: 'willow', shrub: 'bush', hazel: 'bush', hawthorn: 'bush', hedge: 'bush' };
const HEIGHT = [ 1.45, .95 ];
export class Brush {
	constructor( ctx, player ) { this.ctx = ctx; this.p = player; this.slow = new Crit( 5 ); this.tick = 0; this.w = new Float32Array( 12 ); this.last = new Float32Array( 3 ); this.touch = 0;
		this.ev = [ 0, 1, 2 ].map( () => ( { kind: 'leaf', density: 0, speed: 0, side: 0, x: 0, y: 0, z: 0 } ) ); this.hit = { density: 0, kind: 'leaf', height: 1 }; this.q = { x: 0, y: 0, z: 0 };
		// fallback: bushes known to the tree module, as soft ellipsoids
		this.bush = ( i, X, Z ) => { const M = this.M, o = i * 8, v = M.lib.variants[ M.trees[ o + 5 ] ], s = M.trees[ o + 3 ], H = v.H * s, R = v.R * s; if ( H > 6 || R < .2 ) return; const sp = v.key.replace( /\d+$/, '' ); if ( ! TALL.test( sp ) ) return; const q = this.q, dx = q.x - X, dz = q.z - Z, dy = ( q.y - M.trees[ o + 1 ] - H * .5 ) / ( H * .52 ), r = Math.sqrt( ( dx * dx + dz * dz ) / ( R * R * .85 ) + dy * dy ), d = clamp( ( 1 - r ) * 2.4, 0, 1 ); if ( d > this.hit.density ) { this.hit.density = d; this.hit.kind = KIND[ sp ] ?? 'leaf'; } };
	}
	leaves( x, z, y ) { const h = this.hit, T = this.ctx.trees; h.density = 0; h.kind = 'leaf'; if ( T?.foliageAt ) { const r = T.foliageAt( x, z, y ); if ( typeof r === 'number' ) h.density = r; else if ( r ) { h.density = r.density ?? r.d ?? 0; h.kind = r.kind ?? r.species ?? 'leaf'; } return h; }
		const M = this.M ??= this.ctx.modules?.trees ?? null; if ( M?.around && M.trees ) { this.q.x = x; this.q.y = y; this.q.z = z; M.around( x, z, 4, this.bush ); } return h; }
	stems( x, z ) { const h = this.hit, P = this.ctx.plants, F = this.ctx.field; h.density = 0; h.kind = 'grass'; h.height = .5; if ( P?.at ) { const r = P.at( x, z ); if ( typeof r === 'number' ) h.density = r; else if ( r ) { h.density = r.density ?? r.d ?? 0; h.kind = r.kind ?? r.species ?? 'grass'; h.height = r.height ?? .5; } return h; }
		if ( ! F?.grass || ! F.biomes ) return h; const off = smooth( .7, 2.4, F.pathDist( x, z ) ), g = F.grass( x, z ); F.biomes( x, z, this.w ); const w = this.w, crop = w[ 5 ], dry = w[ 3 ] + w[ 4 ] + w[ 8 ], wood = w[ 9 ] + w[ 10 ], lawn = w[ 1 ]; h.kind = crop > .5 ? 'crop' : wood > .5 ? 'fern' : dry > .5 ? 'dry' : 'grass'; h.height = crop > .5 ? 1.15 : lawn > .5 ? .06 : .55; h.density = off * g * ( crop > .5 ? 1 : .75 ); return h; }
	update( dt ) {
		if ( this.tick ++ & 1 ) return; const { ctx, p: P } = this, b = P.body, p = b.p, v = b.speed, yaw = P.rig.yaw.x, rx = Math.cos( yaw ) * .30, rz = - Math.sin( yaw ) * .30; let slow = 0; this.touch = 0;
		if ( P.seated || b.lie || b.depth > 1.1 ) { this.slow.step( 0, dt * 2 ); b.plants = this.slow.x; return; }
		for ( let i = 0; i < 2; i ++ ) { const y = p.y + HEIGHT[ i ], l = this.leaves( p.x - rx, p.z - rz, y ), a = l.density, ka = l.kind, r = this.leaves( p.x + rx, p.z + rz, y ), c = r.density, m = Math.max( a, c ); if ( m < .03 ) { this.last[ i ] = 0; continue; } const kind = a > c ? ka : r.kind, side = ( c - a ) / ( a + c ); slow = Math.max( slow, m * ( DRAG[ kind ] ?? .5 ) * ( i ? 1 : .7 ) ); this.say( i, kind, m, v, side, p.x + rx * side, y, p.z + rz * side ); }
		if ( b.grounded && b.ground.kind === - 1 && b.depth < .5 ) { const s = this.stems( p.x, p.z ), d = s.density * smooth( .06, .75, s.height ); if ( d > .03 ) { slow = Math.max( slow, d * ( DRAG[ s.kind ] ?? .15 ) ); this.say( 2, s.kind, d, v, 0, p.x, p.y + Math.min( .7, s.height * .6 ), p.z ); } else this.last[ 2 ] = 0; } else this.last[ 2 ] = 0;
		b.plants = this.slow.step( clamp( slow, 0, 1 ), dt * 2 );
	}
	// stronger on the way in, then as dense as it is; silent when nothing moves
	say( i, kind, d, v, side, x, y, z ) { this.last[ i ] += ( d - this.last[ i ] ) * .12; this.touch = Math.max( this.touch, d ); if ( v < .08 ) return; const e = this.ev[ i ]; e.kind = kind; e.density = clamp( d * ( 1 + 1.1 * Math.max( 0, d - this.last[ i ] ) ), 0, 1 ); e.speed = v; e.side = side; e.x = x; e.y = y; e.z = z; this.ctx.events.emit( 'brush', e ); }
}
