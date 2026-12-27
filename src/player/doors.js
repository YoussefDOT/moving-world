// doors.js - doors and gates. They give way when you walk at them, away from you, and stay as you left them. E moves them too.
//   const d = ctx.addDoor( { x, y, z,            hinge, at floor level
//     yaw,                                       closed leaf runs from the hinge along ( cos yaw, 0, - sin yaw ), like an object with rotation.y = yaw
//     w: .95, h: 2, t: .05, max: 100, rate: 6,   metres, degrees, spring rate 1/s
//     swing: 0,                                  + 1 or - 1: opens one way only. 0: away from whoever comes
//     closes: 0,                                 seconds after which it falls shut on its own, 0 = never
//     id, text, mat, onTurn( angle, speed ) } )  -> { angle, target, open( side ), shut() }     angle in radians, + = rotation.y grows
import { wrapD } from '../world/wrap.js'; import { DEG, clamp } from './springs.js';
export function createDoors( ctx, player ) {
	const list = [], b = player.body, W = player.world;
	class Door {
		constructor( o ) { Object.assign( this, { w: .95, h: 2, t: .05, max: 100, rate: 6, swing: 0, closes: 0, id: 'door', text: null, mat: null, onTurn: null }, o ); this.angle = this.v = this.target = 0; this.away = 0; this.wait = 0; this.c = W.addBox( o.x, o.z, this.w / 2, this.t / 2, o.yaw, o.y - .1, o.y + this.h, false, 0, this.mat ); this.c.door = this; this.place(); }
		place() { const a = this.yaw + this.angle; W.turn( this.c, a, this.x + Math.cos( a ) * this.w / 2, this.z - Math.sin( a ) * this.w / 2 ); this.onTurn?.( this.angle, this.v ); }
		sideOf( p ) { const x = wrapD( p.x - this.x ), z = wrapD( p.z - this.z ); return x * Math.sin( this.yaw ) + z * Math.cos( this.yaw ) >= 0 ? 1 : - 1; }     // which face of the closed leaf somebody stands at
		open( side = this.sideOf( b.p ) ) { const s = this.swing || side; if ( ! this.target ) ctx.events.emit( 'door', { x: this.x, y: this.y + 1, z: this.z, id: this.id, open: true } ); this.target = s * this.max * DEG; }     // + side: the free edge runs from them
		shut() { if ( this.target ) ctx.events.emit( 'door', { x: this.x, y: this.y + 1, z: this.z, id: this.id, open: false } ); this.target = 0; this.wait = 2.5; }
		// asked by the body on contact: true = go through, it is swinging out of the way
		gives( body, hit ) { if ( this.wait > 0 || Math.abs( this.angle ) > 50 * DEG ) return true; if ( ! this.target && body.wantMove && hit.depth > - .16 ) { const A = this.yaw + this.angle, x = wrapD( body.p.x - this.x ), z = wrapD( body.p.z - this.z ); this.open( x * Math.sin( A ) + z * Math.cos( A ) >= 0 ? 1 : - 1 ); } return Math.abs( this.v ) > .6; }
		update( dt ) {
			if ( this.wait > 0 ) this.wait -= dt; const p = b.p, x = wrapD( p.x - this.x ), z = wrapD( p.z - this.z ), d = Math.hypot( x, z ); if ( d > 14 && ! this.v ) return; const up = Math.abs( p.y - this.y ) < 1.4;
			if ( up && b.wantMove && d < 2.4 ) { const c = Math.cos( this.yaw ), s = Math.sin( this.yaw ), along = x * c - z * s, off = x * s + z * c, vo = b.v.x * s + b.v.z * c; if ( along > - .15 && along < this.w + .15 && Math.abs( off ) < .95 && off * vo < - .05 && ! this.target && Math.abs( this.angle ) < .3 ) this.open(); }   // a hand on it half a step before you arrive
			this.away = d > 3.5 && ! ctx.net?.nearby( this.x, this.z, 3 ) ? this.away + dt : 0; if ( this.closes && this.target && this.away > this.closes ) this.shut();
			const e = this.target - this.angle, w = this.target ? this.rate : 2.2; let a = e * w * w - 2 * .85 * w * this.v;
			// somebody in the arc: a closing leaf waits
			const A = this.yaw + this.angle, al = x * Math.cos( A ) - z * Math.sin( A ), of = x * Math.sin( A ) + z * Math.cos( A ); if ( ! this.target && ( up && al > 0 && al < this.w + .2 && Math.abs( of ) < .52 || this.v && ctx.net?.nearby( this.x + Math.cos( A ) * this.w * .5, this.z - Math.sin( A ) * this.w * .5, .6 ) ) ) { this.v *= Math.exp( - 20 * dt ); a = 0; }
			if ( Math.abs( e ) < 1e-3 && Math.abs( this.v ) < 1e-3 ) { if ( this.v ) { this.angle = this.target; this.v = 0; this.place(); } return; } this.v = clamp( this.v + a * dt, - 4.5, 4.5 ); this.angle += this.v * dt; if ( Math.abs( this.angle ) > this.max * DEG ) { this.angle = Math.sign( this.angle ) * this.max * DEG; this.v *= - .15; } this.place();
		}
	}
	ctx.addDoor = ( o ) => { const d = new Door( o ); list.push( d ); ctx.interactables.push( { get x() { return d.x + Math.cos( d.yaw ) * d.w * .5; }, get z() { return d.z - Math.sin( d.yaw ) * d.w * .5; }, y: o.y + 1, r: 1.7, id: d.id, text: () => o.text ?? ( d.target ? 'close' : 'open' ), use() { d.target ? d.shut() : d.open(); } } ); return d; };
	return { list, update( dt ) { for ( let i = 0; i < list.length; i ++ ) list[ i ].update( dt ); } };
}
