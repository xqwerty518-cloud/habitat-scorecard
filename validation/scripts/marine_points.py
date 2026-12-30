"""해양 6종의 기록을 거르고 Bio-ORACLE 값을 붙인다."""
import json, pathlib, collections, numpy as np
from netCDF4 import Dataset
RAW = pathlib.Path(__file__).resolve().parents[1] / 'raw'; rng = np.random.default_rng(1)
g = json.load(open(RAW / 'gbif.json')); ob = json.load(open(RAW / 'obis.json')); SP = [s for s in json.load(open(RAW / 'species.json'))['sp'] if s['hab'] == 'marine']
def lay(n, v):
    d = Dataset(RAW / f'mar/{n}.nc'); return np.ma.filled(np.ma.masked_invalid(d[v][0]).astype(float), np.nan), np.array(d['latitude'][:]), np.array(d['longitude'][:])
T, la, lo = lay('thetao_mean', 'thetao_mean'); S = lay('so_mean', 'so_mean')[0]; O = lay('o2_mean', 'o2_mean')[0]; Z = lay('bathy', 'bathymetry_mean')[0]
ok = np.isfinite(T) & np.isfinite(S) & np.isfinite(O) & np.isfinite(Z) & (Z < 0)
ev = lambda i, j: dict(wtemp=round(float(T[i, j]), 2), sal=round(float(S[i, j]), 2), oxy=round(float(O[i, j]) * .032, 2), depth=round(float(np.interp(-Z[i, j], [0, 20, 50, 100, 1000], [0, 3, 5, 7, 10])), 2))
dec = lambda x: len(repr(x).split('.')[1]) if '.' in repr(x) else 0
box = [(i, j) for i, j in zip(*np.where(ok)) if 33 <= la[i] <= 38.7 and 124 <= lo[j] <= 131]
out, tally = {}, {}
for s in SP:
    c = collections.Counter(); cells = {}; k = s['id']; tide = k in ('clithon', 'fiddlercrab')
    rs = [(r, r['datasetKey'][:8]) for r in g[k]] + [(r, 'obis') for r in ob[k]]
    for r, d in rs:
        b = str(r.get('basisOfRecord', '')).upper().replace('_', ''); y = r.get('year') or r.get('date_year'); u = r.get('coordinateUncertaintyInMeters'); t = str(r.get('occurrenceRemarks')).lower(); n = str(r.get('datasetName', '')).lower()
        w = ('위성 추적' if 'MACHINE' in b else '표본(좌초, 혼획 포함)' if not tide and ('PRESERVED' in b or 'MATERIAL' in b) else '사체' if 'dead' in t or 'carcass' in t else
             '2000년 전 또는 연도 없음' if not y or int(y) < 2000 else '흐려진 좌표' if 'increased' in str(r.get('informationWithheld')) else '좌표 오차 250m 초과' if u is not None and float(u) > 250 else
             '좌표가 거침' if u is None and min(dec(r['decimalLatitude']), dec(r['decimalLongitude'])) < 3 else '생사 확인 불가' if k == 'porpoise' and (d in ('50c9509d', '080ffaf0') or 'inaturalist' in n) else None)
        if w: c[w] += 1; continue
        i, j = np.abs(la - r['decimalLatitude']).argmin(), np.abs(lo - r['decimalLongitude']).argmin()
        if not ok[i, j]:                                             # 바닷가 기록은 두 칸(약 10km) 안의 가장 가까운 바다 칸으로
            q = [(abs(a - i) + abs(b2 - j), a, b2) for a in range(max(i - 2, 0), i + 3) for b2 in range(max(j - 2, 0), j + 3) if a < len(la) and b2 < len(lo) and ok[a, b2]]
            if not q: c['바다 칸 없음'] += 1; continue
            _, i, j = min(q)
        if (i, j) in cells: c['중복 또는 같은 칸'] += 1
        cells[i, j] = 1
    bg = [box[q] for q in rng.choice(len(box), 1000, replace=False) if box[q] not in cells]
    tally[k] = dict(name=s['name'], raw=len(rs), kept=len(cells), dropped=dict(c)); print(s['name'], len(rs), len(cells), dict(c))
    out[k] = dict(occ=[], bg=[]) if tide else dict(occ=[ev(*q) for q in cells], bg=[ev(*q) for q in bg])
json.dump(out, open(RAW / 'points_marine.json', 'w')); json.dump(tally, open(RAW.parent / 'results/marine_records.json', 'w'), ensure_ascii=False, indent=1)
