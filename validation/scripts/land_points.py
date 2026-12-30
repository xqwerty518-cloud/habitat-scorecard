"""육상 기록을 거르고 비교 지점을 고른 뒤 환경값을 붙인다. 결과는 raw/points_land.json (좌표가 있어 공개하지 않는다)."""
import json, math, collections, random, zipfile, pathlib, numpy as np, pyarrow.parquet as pq, shapely, rasterio
from pyproj import Transformer
RAW = pathlib.Path(__file__).resolve().parents[1] / 'raw'; OUT = RAW.parent / 'results'; OUT.mkdir(exist_ok=True)
random.seed(1); np.random.seed(1)
W, N, D = 124, 39, 1200
SPJ = json.load(open(RAW / 'species.json'))['sp']; LAND = [s for s in SPJ if s['hab'] == 'land']
meta = json.load(open(RAW / 'datasets.json')) if (RAW / 'datasets.json').exists() else {}
ROADKILL, SOUND, COARSE = '65908f95', '554cbf9d', '12fef816'
SEASON = {'crane': {11, 12, 1, 2}, 'stork': {11, 12, 1, 2}, 'spoonbill': set(range(4, 10)), 'pitta': {6, 7}, 'flycatcher': {6, 7}}
GROUP = {'조류': 'bird', '포유류': 'mammal', '파충류': 'herp', '양서류': 'herp'}
T = Transformer.from_crs(4326, 5179, always_xy=True)
dec = lambda x: len(repr(x).split('.')[1]) if '.' in repr(x) else 0
def why(r, sid=None):
    if r.get('occurrenceStatus') == 'ABSENT': return '부재 기록'
    if r['datasetKey'][:8] == ROADKILL: return '로드킬'
    if r['datasetKey'][:8] == COARSE or 'increased' in str(r.get('informationWithheld')) or 'generali' in str(r.get('dataGeneralizations')).lower(): return '흐려진 좌표'
    if not r.get('year') or r['year'] < 2000: return '2000년 전 또는 연도 없음'
    u = r.get('coordinateUncertaintyInMeters')
    if u is not None and u > 250: return '좌표 오차 250m 초과'
    if u is None and min(dec(r['decimalLatitude']), dec(r['decimalLongitude'])) < 3: return '좌표가 거침'
    if not (33 <= r['decimalLatitude'] < 38.7 and 124.5 <= r['decimalLongitude'] < 131): return '범위 밖'
    if sid in ('bear', 'fox'): return '방사 집단'
    if sid == 'stork' and (r['year'], r.get('month') or 12) >= (2015, 9): return '방사 뒤 기록'
    if sid in SEASON and r.get('month') not in SEASON[sid]: return '계절 밖'
def cell(r):
    x, y = T.transform(r['decimalLongitude'], r['decimalLatitude']); return int(x // 1000), int(y // 1000)
tally = {}; pres = {}
for s in LAND:
    rs = json.load(open(RAW / 'gbif' / f"{s['id']}.json")); c = collections.Counter(); g = {}
    for r in rs:
        w = why(r, s['id'])
        if w: c[w] += 1; continue
        k = cell(r)
        if k in g: c['중복 또는 같은 1km 격자'] += 1
        else: g[k] = r
    pres[s['id']] = g; tally[s['id']] = dict(name=s['name'], raw=len(rs), kept=len(g), dropped=dict(c), sources=dict(collections.Counter(r['datasetKey'] for r in g.values()).most_common(6)))
pool = json.load(open(RAW / 'pool.json')); pc = {}
for g, rs in pool.items():
    d = collections.defaultdict(dict)
    for r in rs:
        if not why(r) and r.get('month'): d[r['month']].setdefault(cell(r), r)
    pc[g] = d
def bg(s):
    ms = SEASON.get(s['id'], set(range(1, 13))); c = {}
    for m in ms:
        for k, r in pc[GROUP[s['cls']]][m].items(): c.setdefault(k, r)
    ks = [k for k in sorted(c) if k not in pres[s['id']]]; random.shuffle(ks); return [c[k] for k in ks[:1000]], len(ks)
back = {s['id']: bg(s) for s in LAND}
pts = {}; idx = lambda r: pts.setdefault((r['decimalLongitude'], r['decimalLatitude']), len(pts))
sets = {s['id']: ([idx(r) for r in pres[s['id']].values()], [idx(r) for r in back[s['id']][0]]) for s in LAND if pres[s['id']]}
xy = np.array(list(pts)); lon, lat = xy[:, 0], xy[:, 1]; px, py = T.transform(lon, lat); P = shapely.points(px, py)
print('지점', len(xy), {k: len(v[0]) for k, v in sets.items()}, flush=True)
def dist(f, bad=None, good=None):
    t = pq.read_table(RAW / f); c = np.array(t['class'].to_pylist(), dtype=object); m = np.isin(c, list(good))
    g = shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False)[m]); g = g[~np.isin(shapely.get_type_id(g), [0, 4])]
    g = shapely.transform(g, lambda a: np.column_stack(T.transform(a[:, 0], a[:, 1])))
    i, d = shapely.STRtree(g).query_nearest(P, return_distance=True, all_matches=False); o = np.full(len(P), np.inf); o[i[0]] = d; return o
road = dist('roads.parquet', good={'motorway', 'trunk', 'primary', 'secondary'}); print('도로', flush=True)
wat = dist('water.parquet', good={'ocean', 'sea', 'stream', 'river', 'canal', 'ditch', 'drain', 'pond', 'lake', 'reservoir', 'water', 'basin', 'lagoon', 'oxbow', 'tidal_channel', 'fishpond'}); print('물', flush=True)
E = np.load(RAW / 'env.npz'); r0 = ((N - lat) * D).astype(int); c0 = ((lon - W) * D).astype(int)
def win(a, f):
    return np.array([f(a[max(r - 1, 0):r + 2, max(c - 1, 0):c + 2]) for r, c in zip(r0, c0)])
cov = E['cover']; mode = win(cov, lambda w: np.bincount(w.ravel()).argmax())
elev = win(E['elev'], lambda w: np.nanmean(w) if np.isfinite(w).any() else 0.); slope = win(E['slope'], np.nanmean)
veg = {}
for k in ('ndvi_hi', 'ndvi_lo'):
    a = E[k]; land = (cov > 0) & (cov != 80) & (a < 255); lo, hi = np.percentile(a[land], [5, 95])
    veg[k] = np.clip(win(a, lambda w: w[w < 255].mean() if (w < 255).any() else lo) - lo, 0, hi - lo) / (hi - lo) * 10
def wc(name, months):
    z = zipfile.ZipFile(RAW / f'wc_{name}.zip'); o = []
    for m in months:
        with rasterio.open(f'zip://{RAW}/wc_{name}.zip!wc2.1_2.5m_{name}_{m:02d}.tif') as f:
            b = f.read(1, window=((1200, 1400), (7300, 7500))).astype(float); b[b < -100] = np.nan if name == 'tavg' else np.nan
            rr = ((90 - lat) * 24).astype(int) - 1200; cc = ((lon + 180) * 24).astype(int) - 7300; v = b[rr, cc]
            for i in np.where(np.isnan(v))[0]:                 # 바닷가 칸은 이웃 육지 칸으로
                q = b[rr[i] - 2:rr[i] + 3, cc[i] - 2:cc[i] + 3]; v[i] = np.nanmean(q) if np.isfinite(q).any() else np.nan
            o.append(v)
    return np.array(o)
tm, vp = wc('tavg', range(1, 13)), wc('vapr', range(1, 13)); rh = np.clip(100 * vp / (0.6108 * np.exp(17.27 * tm / (tm + 237.3))), 0, 100)
water = np.interp(wat, [0, 50, 150, 300, 500, 1000], [10, 8, 6, 4, 2, 0])
dst = np.where(road <= 500, 8, np.interp(road, [500, 5000, 15000], [4, 2, 0])); dst = np.where(mode == 40, np.maximum(dst, 7), dst); dst = np.where(mode == 50, 10, dst)
el = np.interp(elev, [0, 100, 500, 1000, 1500], [0, 1, 5, 8, 10])
out = {}
for s in LAND:
    if s['id'] not in sets: continue
    ms = sorted(SEASON.get(s['id'], range(1, 13))); mi = [m - 1 for m in ms]; v = veg['ndvi_lo' if s['id'] in ('crane', 'stork') else 'ndvi_hi']
    ev = lambda I: [dict(temp=round(float(tm[mi, i].mean()), 2), hum=round(float(rh[mi, i].mean()), 1), water=round(float(water[i]), 2), veg=round(float(v[i]), 2), dist=round(float(dst[i]), 2), elev=round(float(el[i]), 2), slope=round(float(slope[i]), 1)) for i in I if np.isfinite(tm[:, i]).all()]
    out[s['id']] = dict(occ=ev(sets[s['id']][0]), bg=ev(sets[s['id']][1])); tally[s['id']]['pool'] = back[s['id']][1]
json.dump(out, open(RAW / 'points_land.json', 'w')); json.dump(tally, open(OUT / 'land_records.json', 'w'), ensure_ascii=False, indent=1)
for k, t in tally.items(): print(t['name'], t['raw'], '→', t['kept'], t['dropped'], t.get('pool'))
