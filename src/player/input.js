// input.js - keyboard, raw mouse, gamepad, pointer lock (Chrome 159 on macOS).
import { clamp, DEG } from './springs.js';
import { MOVE } from './move.js';
export const INPUT = {
	raw: 0.0026, adjusted: 0.0034,            // rad per count (unadjusted) / rad per px (OS-accelerated)
	spike: 260,                                // drop single deltas above this when the hand was slow
	padYaw: 135 * DEG, padPitch: 85 * DEG, dead: 0.13, outer: 0.95, curve: 1.7
};
export class Input {
	constructor( el ) {
		this.el = el; this.keys = new Set(); this.dx = this.dy = 0; this.avg = 0; this.sens = 1; this.invertY = false;
		this.locked = false; this.rawOK = true; this.skip = 0; this.escAt = - 1e9; this.selfExit = false; this.edge = new Set(); this.padPrev = [];
		this.grab = null; this.free = false; this.at = { x: null, y: null, id: null, mouse: false };          // free: a browser that cannot capture the mouse ( iPad ). Then the view follows the pointer itself, or a finger that drags
		const on = ( t, n, f ) => t.addEventListener( n, f );
		on( document, 'pointerlockchange', () => {
			this.locked = document.pointerLockElement === el; if ( this.locked ) this.free = false; this.skip = 2; this.dx = this.dy = 0;
			if ( ! this.locked ) { if ( ! this.selfExit ) this.escAt = performance.now(); this.keys.clear(); } this.selfExit = false;
		} );
		on( document, 'mousemove', ( e ) => {
			if ( ! this.locked ) return; if ( this.skip > 0 ) { this.skip --; return; }
			const m = Math.abs( e.movementX ) + Math.abs( e.movementY );
			if ( m > INPUT.spike && this.avg < 40 ) { this.avg += 20; return; }
			this.avg += ( m - this.avg ) * 0.2; this.dx += e.movementX; this.dy += e.movementY;
		} );
		const at = this.at, lost = () => { at.x = at.y = at.id = null; };
		on( window, 'pointerdown', ( e ) => { if ( ! this.free || busy() || e.pointerType === 'mouse' || e.target !== el || at.id !== null ) return; at.id = e.pointerId; at.mouse = false; at.x = e.clientX; at.y = e.clientY; } );
		on( window, 'pointermove', ( e ) => {
			if ( ! this.free ) return; const mouse = e.pointerType === 'mouse'; if ( busy() ) return lost(); if ( ! mouse && e.pointerId !== at.id ) return;
			if ( mouse !== at.mouse ) { at.x = null; at.mouse = mouse; if ( mouse ) at.id = null; } if ( at.x !== null ) { const k = mouse ? 1 : 1.5; this.dx += ( e.clientX - at.x ) * k; this.dy += ( e.clientY - at.y ) * k; } at.x = e.clientX; at.y = e.clientY;
		} );
		for ( const n of [ 'pointerup', 'pointercancel' ] ) on( window, n, ( e ) => { if ( e.pointerId === at.id ) lost(); } );
		on( document, 'pointerout', ( e ) => { if ( ! e.relatedTarget && e.pointerType === 'mouse' ) lost(); } ); on( window, 'blur', lost );
		// a menu or the front door is open: keys belong to it, the walker rests
		const busy = () => document.querySelector( '#pause.on, #title.on, #photo.on' ) || document.querySelector( '#cam' )?.classList.contains( 'choose' ) || document.querySelector( '#gate' )?.isConnected && ! document.body.classList.contains( 'walking' );
		on( window, 'keydown', ( e ) => { if ( document.querySelector && busy() || e.metaKey || e.ctrlKey && e.code !== 'ControlLeft' && ! this.keys.has( 'ControlLeft' ) ) return; if ( ! e.repeat ) { this.keys.add( e.code ); this.edge.add( e.code ); } if ( ( this.locked || e.code === 'Tab' ) && ( e.ctrlKey || /^(Space|Tab|Arrow|Quote|Slash)/.test( e.code ) ) ) e.preventDefault(); } );
		// macOS never sends keyup for keys released while Cmd is held, so Cmd clears everything
		on( window, 'keyup', ( e ) => { if ( e.key === 'Meta' ) this.keys.clear(); else this.keys.delete( e.code ); } );
		on( window, 'blur', () => this.keys.clear() );
		on( document, 'visibilitychange', () => this.keys.clear() );
	}
	// call from a click. If you also want fullscreen, request the lock FIRST: fullscreen consumes the activation.
	async lock() {
		if ( typeof this.el.requestPointerLock !== 'function' ) { this.free = true; this.rawOK = false; return true; }
		const ok = await this.capture(); if ( ! this.locked && navigator.maxTouchPoints > 1 ) setTimeout( () => { if ( ! this.locked && document.pointerLockElement !== this.el ) { this.free = true; this.rawOK = false; } }, 400 ); return ok;      // some tablets have the function, but it does nothing
	}
	async capture() {
		const wait = 1300 - ( performance.now() - this.escAt ); if ( wait > 0 ) await new Promise( ( r ) => setTimeout( r, wait ) );   // Chrome refuses for 1250 ms after Esc
		try { await this.el.requestPointerLock( { unadjustedMovement: true } ); this.rawOK = true; return true; }
		catch ( err ) { if ( err.name !== 'NotSupportedError' ) return false; }
		try { await this.el.requestPointerLock(); this.rawOK = false; return true; } catch { return false; }
	}
	unlock() { this.selfExit = true; document.exitPointerLock(); }    // no cooldown and no gesture needed to re-lock
	// once per frame, immediately before Body/Rig update
	sample( dt, fov, out ) {
		// a free pointer comes to an end at the edge of the screen: while it rests there the view goes on turning, faster the nearer it is
		const F = this.at; if ( this.free && F.mouse && F.x !== null ) { const push = ( v, size ) => { const m = size * .08, a = ( m - v ) / m, b = ( v - size + m ) / m; return b > 0 ? b * b : a > 0 ? - a * a : 0; }; this.dx += push( F.x, innerWidth ) * 560 * dt; this.dy += push( F.y, innerHeight ) * 260 * dt; }
		const k = this.keys, a = ( n ) => k.has( n ) ? 1 : 0;
		let f = Math.max( a( 'KeyW' ), a( 'ArrowUp' ) ) - Math.max( a( 'KeyS' ), a( 'ArrowDown' ) ), r = Math.max( a( 'KeyD' ), a( 'ArrowRight' ) ) - Math.max( a( 'KeyA' ), a( 'ArrowLeft' ) );
		const l = Math.hypot( f, r ); if ( l > 1 ) { f /= l; r /= l; }
		let run = k.has( 'ShiftLeft' ), slow = k.has( 'ControlLeft' ), jump = this.edge.has( 'Space' ), use = this.edge.has( 'KeyE' ), slide = k.has( 'KeyQ' ), slid = this.edge.has( 'KeyQ' ), up = k.has( 'Space' ), down = slow;
		const zoom = Math.tan( fov * DEG / 2 ) / Math.tan( 28 * DEG ), s = ( this.rawOK ? INPUT.raw : INPUT.adjusted ) * this.sens * zoom;
		let yaw = - this.dx * s, pitch = - this.dy * s * ( this.invertY ? - 1 : 1 ); const moved = this.dx !== 0 || this.dy !== 0; this.dx = this.dy = 0;
		const p = navigator.getGamepads?.().find( ( g ) => g && g.connected && g.mapping === 'standard' );
		let padLook = false;
		if ( p ) {
			const stick = ( x, y, e ) => { const m = Math.hypot( x, y ); if ( m < INPUT.dead ) return [ 0, 0 ]; const n = Math.pow( clamp( ( m - INPUT.dead ) / ( INPUT.outer - INPUT.dead ), 0, 1 ), e ) / m; return [ x * n, y * n ]; };
			const L = stick( p.axes[ 0 ], p.axes[ 1 ], 1.2 ), Q = stick( p.axes[ 2 ], p.axes[ 3 ], INPUT.curve ), hit = ( i ) => p.buttons[ i ].pressed && ! this.padPrev[ i ];
			if ( L[ 0 ] || L[ 1 ] ) { r = L[ 0 ]; f = - L[ 1 ]; }
			if ( Q[ 0 ] || Q[ 1 ] ) { yaw -= Q[ 0 ] * INPUT.padYaw * dt * zoom; pitch -= Q[ 1 ] * INPUT.padPitch * dt * zoom * ( this.invertY ? - 1 : 1 ); padLook = true; }
			out.trigger = p.buttons[ 7 ].value; this.mapPad = !! p.buttons[ 8 ]?.pressed; this.showPad = p.buttons[ 6 ]?.value > .4; run ||= p.buttons[ 10 ].pressed; jump ||= hit( 0 ); use ||= hit( 2 ); up ||= p.buttons[ 0 ].pressed; down ||= p.buttons[ 1 ].pressed; slide ||= p.buttons[ 1 ].pressed; slid ||= hit( 1 ); this.padPrev = p.buttons.map( ( b ) => b.pressed );
		} else { out.trigger = 0; this.mapPad = this.showPad = false; }
		// a hand on the map: what would turn the head moves the pen ( src/map/pick.js )
		if ( this.grab ) { this.grab( - yaw, - pitch * ( this.invertY ? - 1 : 1 ), jump ); yaw = pitch = 0; jump = false; }
		if ( f < 0 ) f *= MOVE.back; r *= MOVE.strafe;
		out.f = f; out.r = r; out.jump = jump; out.use = use; out.slide = slide; out.slid = slid; out.up = up; out.down = down; out.yaw = yaw; out.pitch = pitch; out.looked = moved || padLook;
		out.gait = run ? MOVE.jog : slow ? MOVE.stroll : MOVE.walk + ( MOVE.jog - MOVE.walk ) * out.trigger;   // RT blends walk to jog
		this.edge.clear(); return out;
	}
}
