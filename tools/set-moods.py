# tools/set-moods.py patches.json : writes mood changes tried with sky.retune() into src/sky/moods.js
import json, re, sys
p = 'src/sky/moods.js'; s = open(p).read(); P = json.load(open(sys.argv[1])); L = s.split('\n')
fmt = lambda v: '[' + ', '.join(f'{x:g}' for x in v) + ']' if isinstance(v, list) else f'{v:g}'
for id, q in P.items():
    i = j = next(k for k, l in enumerate(L) if l.startswith(f"  M('{id}'"))
    while '})' not in L[j]: j += 1
    blk = '\n'.join(L[i:j + 1])
    for k, v in q.items():
        pat = re.compile(r'(?<![A-Za-z])' + k + r': (\[[^\]]*\]|-?[\d.e-]+)')
        blk = pat.sub(f'{k}: {fmt(v)}', blk, count=1) if pat.search(blk) else blk.replace(' }),', f', {k}: {fmt(v)} }}),')
    L[i:j + 1] = blk.split('\n')
open(p, 'w').write('\n'.join(L))
