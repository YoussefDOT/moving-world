// Shared by the walker's Node tests: the real baked map, the real body, camera and gait, and a set of test props.
import { readFileSync, existsSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
export const ROOT = [ process.env.MW, fileURLToPath( new URL( '../../', import.meta.url ) ), '/Volumes/Sigma Drive/Vibe Coding/Moving world' ].find( r => r && existsSync( r + '/public/world/map/world.json' ) );
import { World } from '../../src/player/colliders.js'; import { Body, MOVE } from '../../src/player/body.js'; import { Gait, GAIT, stepRate } from '../../src/player/gait.js'; import { Rig, CAM } from '../../src/player/rig.js'; import { wrap, wrapD } from '../../src/world/wrap.js';
export { World, Body, MOVE, Gait, GAIT, stepRate, Rig, CAM, wrap, wrapD };
const swimFile = [ '../../src/player/swim.js' ].map( f => new URL( f, import.meta.url ) ).find( existsSync ); export const Swim = swimFile ? await import( swimFile ) : null;
let F; export async function field() { if ( F ) return F; const { createField } = await import( '../../src/world/field.js' ); return F = await createField( { json: async p => JSON.parse( readFileSync( ROOT + '/public' + p ) ), bin: async p => { const b = readFileSync( ROOT + '/public' + p ); return b.buffer.slice( b.byteOffset, b.byteOffset + b.length ); } } ); }
export function rng( s ) { return () => ( s = ( s * 48271 ) % 2147483647 ) / 2147483647; }
export const colliders = f => { const flow = { x: 0, z: 0 }, w = new World( { height: f.height, water: ( x, z ) => f.water( x, z )?.y ?? - Infinity, material: f.surface, flow: ( x, z ) => { const q = f.water( x, z ); flow.x = q?.vx ?? 0; flow.z = q?.vz ?? 0; return flow; } } ); w.addWorld( f.world ); return w; };
const NOFLOW = { x: 0, z: 0 };
export function body( w ) { const b = new Body( w ); if ( Swim ) { b.swim = new Swim.Swim( b, w, ( x, z ) => w.flow ? w.flow( x, z ) : NOFLOW ); } return b; }
// flat test world, or any height function
export const plain = ( height = () => 0, o = {} ) => new World( { height, material: () => ( { surface: o.surface ?? 'grass', rough: .3, hard: .3, wet: 0 } ), water: o.water, flow: o.flow } );
// a walker with everything the game has. step( dt, ix, iz ) uses world directions; drive( dt, f, r ) uses the view
export class Walker { constructor( w, seed = 3 ) { const r = rng( seed ); this.b = body( w ); this.g = new Gait( r ); this.r = new Rig( r ); this.w = w; this.wish = { x: 0, z: 0 }; this.ctl = { look: { x: 0, y: 0, z: - 1 }, up: false, down: false }; this.t = 0; }
	place( x, z, yaw = 0, y ) { this.b.place( x, z, y ); this.r.yawT = yaw; this.r.yaw.set( yaw ); this.r.reset(); return this; }
	step( dt, ix, iz, gait = MOVE.walk, jump = false ) { const { b, r, ctl } = this, cp = Math.cos( r.pitch.x ); ctl.look.x = - Math.sin( r.yaw.x ) * cp; ctl.look.z = - Math.cos( r.yaw.x ) * cp; ctl.look.y = Math.sin( r.pitch.x ); this.wish.x = ix; this.wish.z = iz; b.lag = r.lag; b.update( dt, this.wish, gait, jump, ctl ); this.g.update( dt, b ); this.t += dt; if ( b.swim ) { this.ev = b.swim.events.length ? b.swim.events.map( e => e.type ) : this.ev; b.swim.events.length = 0; } this.w.focus( b.p.x, b.p.z ); return r.update( dt, b, this.g ); }
	drive( dt, f, s = 0, gait, jump ) { const y = this.r.yaw.x, a = Math.sin( y ), c = Math.cos( y ); return this.step( dt, - a * f + c * s, - c * f - a * s, gait, jump ); } }
// trees, rocks and bushes the way the plant builders will feed them: per tile, from a hash
export function wilds( w, f, { trees = 40000, rocks = 6000, bushes = 8000, keep = () => true } = {} ) { const T = 4096 / 32, per = n => n / ( T * T ); return w.addProvider( ( x0, z0, s, add ) => {
	let h = Math.imul( x0 + 5000, 73856093 ) ^ Math.imul( z0 + 9000, 19349663 ) | 1; const R = () => ( ( h = Math.imul( h ^ h >>> 15, 0x2c1b3c6d ) + 0x297a2d39 | 0 ) >>> 0 ) / 4294967296, cx = x0 + s / 2, cz = z0 + s / 2, dens = ( ( Math.sin( cx / 210 ) * Math.cos( cz / 170 ) + 1 ) / 2 ) ** 2 * 2.6;
	const many = q => Math.floor( q ) + ( R() < q % 1 ? 1 : 0 ); let x, z; const spot = () => { x = x0 + R() * s; z = z0 + R() * s; return keep( x, z ) && ! f.water( x, z ); };
	for ( let i = many( per( trees ) * dens ); i > 0; i -- ) if ( spot() ) { const y = f.height( x, z ); add.circle( x, z, .12 + .38 * R() * R(), y - 1, y + 12 ); }
	for ( let i = many( per( rocks ) ); i > 0; i -- ) if ( spot() ) { const y = f.height( x, z ), r = .4 + 2.2 * R() * R(), H = r * ( .5 + .6 * R() ); add.dome( x, z, r, r * ( .6 + .6 * R() ), R() * 6.28, y - .3 * H, y + H * .9, 2 + R() * 2 ); }
	for ( let i = many( per( bushes ) ); i > 0; i -- ) if ( spot() ) { const y = f.height( x, z ); add.soft( x, z, .8 + R(), y - .5, y + 1.6, .4 + .6 * R() ); } } ); }
// a hut, a round tower with a spiral stair, a mine, a wall, a dock
export function buildings( w, f ) { const P = {}; { const hx = - 1016, hz = 742, y = f.height( hx, hz ) + .2, b = ( x, z, a, c, y0, y1 ) => w.addBox( hx + x, hz + z, a, c, 0, y + y0, y + y1, true, 0 ); b( 0, 0, 4.2, 3.2, - 1, 0 ); b( 0, - 3, 4.12, .125, - .5, 2.5 ); b( - 4, 0, .125, 3, - .5, 2.5 ); b( 4, 0, .125, 3, - .5, 2.5 ); b( - 2.29, 3, 1.71, .125, - .5, 2.5 ); b( 2.29, 3, 1.71, .125, - .5, 2.5 ); b( 0, 3, .6, .125, 2.05, 2.5 ); b( - 2.6, - 1.6, .8, .45, 0, .75 );
		w.addBox( hx + 2.2, hz - 2.3, .45, 1.6, - Math.PI / 2, y - .1, y, true, 2.5 ); b( - .6, - 1.9, 1.2, .9, 2.38, 2.5 ); P.hut = { x: hx, z: hz, y }; }
	{ const x = 340, z = - 640, y = f.height( x, z ), Rw = 5.2, n = 20; for ( let i = 1; i < n - 1; i ++ ) { const a = ( i + .5 ) / n * 6.2832; w.addBox( x + Math.cos( a ) * Rw, z + Math.sin( a ) * Rw, .3, Rw * Math.sin( Math.PI / n ) + .02, - a, y - 2, y + 20, true, 0 ); } w.addBox( x, z, 4.9, 4.9, 0, y - 3, y + .05, true, 0 ); w.addHelix( x, z, 1.6, 4.6, y, y + 16, 4.0, 0, 20 ); P.tower = { x, z, y }; }
	if ( f.world.tunnel ) { const T = f.world.tunnel; P.mine = { path: T.map( q => [ q[ 0 ], q[ 1 ] ] ), T }; }
	return P; }
// what core/settings.js does with the pace slider
export function setPace( pace ) { MOVE.walk = pace; MOVE.jog = Math.min( pace * 1.95, 7 ); MOVE.stroll = pace * .6; GAIT.stride = 1.25 * ( pace / 1.7 ) ** .62; GAIT.runLo = pace * 1.28; GAIT.runHi = pace * 1.8; }
