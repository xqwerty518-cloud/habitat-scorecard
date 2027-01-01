"""지도에서 지점 고르기의 길잡이(큰 도로, 강, 호수, 지명)를 만든다: grid/lines.json, grid/lines.bin. 환경값 계산에는 쓰지 않는다.
validation/scripts/fetch_overture.py와 tools/map_grid.py를 먼저 돌린다. 자료는 모두 Overture/OpenStreetMap(ODbL)이고 만든 파일도 ODbL이다."""
import json, gzip, re, pathlib, concurrent.futures as cf
import numpy as np, shapely, pyarrow as pa, pyarrow.parquet as pq, pyarrow.compute as pc
ROOT = pathlib.Path(__file__).resolve().parents[1]; RAW = ROOT / 'validation' / 'raw'; MAP = RAW / 'map'; OUT = ROOT / 'grid'
W, N, Q = 124.5, 38.7, 5000                                     # 좌표는 1/5000도(약 20m) 단위 정수
def fetch_names():
    if (MAP / 'names.parquet').exists(): return
    src = ROOT / 'validation' / 'scripts' / 'fetch_overture.py'; ns = {'__file__': str(src)}; exec(src.read_text().split('\nfor name, prefix, cols in')[0], ns)
    def get(a):
        f = pq.ParquetFile(ns['F'](*a), pre_buffer=True); md = f.metadata; ix = {md.schema.column(i).path: i for i in range(md.num_columns)}; o = []
        for g in range(md.num_row_groups):
            c, x0, x1, y0, y1 = (md.row_group(g).column(ix[k]).statistics for k in ('country', 'bbox.xmin', 'bbox.xmax', 'bbox.ymin', 'bbox.ymax'))
            if (c is None or c.min <= 'KR' <= c.max) and x0.min <= 132 and x1.max >= 124 and y0.min <= 39 and y1.max >= 33:
                b = f.read_row_group(g, columns=['id', 'subtype', 'class', 'country', 'names', 'geometry', 'population']); o.append(b.filter(pc.equal(b['country'], 'KR')))
        return o
    with cf.ThreadPoolExecutor(8) as ex: ts = [t for o in ex.map(get, ns['files'](f"release/{ns['REL']}/theme=divisions/type=division/")) for t in o]
    pq.write_table(pa.concat_tables(ts), MAP / 'names.parquet')
def load(f, classes, dims):
    t = pq.read_table(RAW / f); t = t.filter(pc.is_in(t['class'], pa.array(classes))); g = shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False)); return g[np.isin(shapely.get_type_id(g), dims)]
def merged(g, tol, least):                                       # 잇고, 짧은 조각을 빼고, 단순하게
    g = shapely.get_parts(shapely.intersection(g[shapely.intersects(near, g)], near)); g = g[shapely.get_type_id(g) == 1]
    g = shapely.get_parts(shapely.line_merge(shapely.multilinestrings(g))); g = g[shapely.length(g) > least]; return shapely.simplify(g, tol)
def names():
    t = pq.read_table(MAP / 'names.parquet').to_pylist(); o = {}
    for r in t:
        n, s = (r['names'] or {}).get('primary') or '', r['subtype']
        if s == 'region' and n.startswith('세종'): n, s = '세종시', 'county'      # 시군구가 없는 광역시
        k = 0 if s == 'county' and n[-1:] in '시군' else 1 if s == 'county' and n.endswith('구') else 2 if s == 'locality' and re.fullmatch(r'[가-힣\d]+[읍면]', n) else None
        if k is None: continue
        p = shapely.from_wkb(r['geometry']); o.setdefault((n, k, round(p.x, 1), round(p.y, 1)), [n, round(p.y, 3), round(p.x, 3), k])
    return sorted(o.values(), key=lambda v: (v[3], v[0]))
if __name__ == '__main__':
    fetch_names(); kr = shapely.union_all(shapely.from_wkb(pq.read_table(MAP / 'kr.parquet')['geometry'].to_numpy(zero_copy_only=False)))
    near = shapely.union_all([kr.buffer(.002), shapely.intersection(kr.buffer(.06), shapely.box(124, 32, 133, 37.55))]); shapely.prepare(near)   # 섬을 잇는 다리는 남기고 북쪽은 뺀다
    lake = load('water.parquet', ['river', 'lake', 'reservoir', 'water', 'lagoon'], [3, 6]); lake = lake[shapely.intersects(near, lake)]
    lake = shapely.get_parts(shapely.union_all(shapely.make_valid(lake))); lake = lake[(shapely.get_type_id(lake) == 3) & (shapely.area(lake) > 3e-5)]
    rings = [r for p in shapely.get_parts(shapely.simplify(lake, .0006)) for r in shapely.get_rings(p) if shapely.area(shapely.polygons(r)) > 1e-5]
    groups = [('lake', rings), ('river', merged(load('water.parquet', ['river'], [1]), .0005, .02)), ('big', merged(load('roads.parquet', ['motorway', 'trunk'], [1]), .0005, .0012)), ('road', merged(load('roads.parquet', ['primary'], [1]), .0005, .0012))]
    meta, n16, xs, ys = [], [], [], []
    for k, gs in groups:
        L = []
        for g in gs:
            c = np.unique(np.round((shapely.get_coordinates(g) - [W, N]) * [Q, -Q]).astype(int), axis=0, return_index=True)[1]; p = np.round((shapely.get_coordinates(g) - [W, N]) * [Q, -Q]).astype(int)
            p = p[np.r_[True, (np.diff(p, axis=0) != 0).any(1)]]
            if len(c) > 1: L.append(p)
        L.sort(key=lambda p: (p[0][0] // 1000, p[0][1])); a = np.vstack(L); n16 += map(len, L); xs.append(a[:, 0]); ys.append(a[:, 1]); meta.append(dict(key=k, lines=len(L), points=len(a))); print(meta[-1], flush=True)
    planes = lambda v: np.asarray(v).astype('<u2').view('u1').reshape(-1, 2).T.tobytes()
    raw = b''.join(planes(v) for v in (n16, *(np.diff(np.concatenate(a), prepend=0) & 0xffff for a in (xs, ys)))); b = gzip.compress(raw, 9, mtime=0); nm = names()
    (OUT / 'lines.bin').write_bytes(b); (OUT / 'lines.json').write_text(json.dumps(dict(west=W, north=N, per=Q, bytes=len(raw), groups=meta, names=nm), ensure_ascii=False, separators=(',', ':')))
    print('선', len(b) // 1024, 'KB 이름', len(nm), [sum(x[3] == k for x in nm) for k in range(3)], (OUT / 'lines.json').stat().st_size // 1024, 'KB')
