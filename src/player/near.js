import { L } from '../world/wrap.js';
export const near = ( v, ref ) => v + L * Math.round( ( ref - v ) / L );        // the image of a stored coordinate that is closest to where we are
