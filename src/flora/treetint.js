// Colour multiplier of one tree, 3 x 6 bit in a float, range 0 .. 1.35
export const packTint = ( r, g, b ) => Math.round( Math.min( 63, r / 1.35 * 63 ) ) + Math.round( Math.min( 63, g / 1.35 * 63 ) ) * 64 + Math.round( Math.min( 63, b / 1.35 * 63 ) ) * 4096;
export const NEUTRAL = packTint( 1, 1, 1 );
