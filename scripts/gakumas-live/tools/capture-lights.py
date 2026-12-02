"""Rebuild per-frame deferred light lists from an F9 capture (global-writes.jsonl, frames.jsonl).

Usage: python -I tools/capture-lights.py <capture dir>  ->  capture-lights.json in the current folder.
Each light is committed at its _ShadowLightIndex write with the current global state (writes are
deduplicated, so unchanged values carry over from the previous light)."""
import json, sys, collections
cap = sys.argv[1]
KEYS = ('_LightPosWS', '_LightColor', '_LightAttenuation', '_LightDirection', '_SpotLightScale', '_SpotLightBias',
        '_SpotLightGuard', '_LightLayerMask', '_CustomLightProperty', '_CookieLightIndex', '_LightFlags')
state = {}
frames = collections.defaultdict(list)
with open(f'{cap}/global-writes.jsonl', encoding='utf-8') as f:
    for line in f:
        d = json.loads(line)
        n = d['name']
        if n in KEYS:
            state[n] = d['value']
        elif n == '_ShadowLightIndex':
            frames[d['frame']].append({'index': d['value'], **{k: state.get(k) for k in KEYS}})
# frame -> live time from frames.jsonl directors
times = {}
with open(f'{cap}/frames.jsonl', encoding='utf-8') as f:
    for line in f:
        d = json.loads(line)
        t = None
        for dr in d.get('directors') or []:
            if dr.get('state') == 1:
                t = dr.get('time'); break
        times[d.get('frame')] = t
out = [{'frame': fr, 'time': times.get(fr), 'lights': frames[fr]} for fr in sorted(frames)]
json.dump(out, open('capture-lights.json', 'w'), indent=0)
print(len(out), 'frames', collections.Counter(len(x['lights']) for x in out).most_common(5))
print('time range', out[0]['time'], out[-1]['time'])
