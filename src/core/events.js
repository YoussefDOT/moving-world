export class Events {
  constructor() { this.map = new Map(); }
  on(name, fn) { let l = this.map.get(name); if (!l) this.map.set(name, l = []); l.push(fn); return () => l.splice(l.indexOf(fn), 1); }
  emit(name, data) { const l = this.map.get(name); if (l) for (let i = 0; i < l.length; i++) try { l[i](data); } catch (e) { console.error('event ' + name, e); } }
}
