// words.js - what people type or send is text of limited length and nothing else. Small on purpose: the title page needs it before the world is loaded.
export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
// A code has six signs, none of which looks like another ( no i, l, o, 0, 1 ). The meeting point wants longer names, so the code is only the end of the name of the room.
export const SIGNS = 'abcdefghjkmnpqrstuvwxyz23456789', CODE = 6, ROOM = 'mwwalk';
export const newCode = () => { let s = ''; while (s.length < CODE) for (const b of crypto.getRandomValues(new Uint8Array(12))) if (b < 248 && s.length < CODE) s += SIGNS[b % SIGNS.length]; return s; };
/** a code, an invite link, or an old link with twelve letters -> the name of the room, or null */
export const codeOf = (s) => { s = String(s ?? '').trim(); s = (s.match(/[#&?]walk=([a-z0-9]{6,24})/i)?.[1] ?? s.replace(/[\s\-·.]/g, '')).toLowerCase(); return s.length === CODE && [...s].every((c) => SIGNS.includes(c)) ? ROOM + s : /^[a-z0-9]{10,24}$/.test(s) ? s : null; };
export const shortOf = (room) => (room?.startsWith(ROOM) && room.length === ROOM.length + CODE ? room.slice(ROOM.length) : room ?? '');
