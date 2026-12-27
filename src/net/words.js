// words.js - what people type or send is text of limited length and nothing else. Small on purpose: the title page needs it before the world is loaded.
export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
export const codeOf = (s) => { s = String(s ?? '').trim(); return (s.match(/[#&?]walk=([a-z0-9]{10,24})/i)?.[1] ?? (/^[a-z0-9]{10,24}$/i.test(s) ? s : ''))?.toLowerCase() || null; };
