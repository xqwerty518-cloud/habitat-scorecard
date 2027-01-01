"""지도에서 지점 고르기에 쓰는 격자(grid/land.json, grid/land.bin)를 만든다. 사이트는 이 파일만 읽고 좌표를 밖으로 보내지 않는다.
먼저 validation/scripts의 build_env.py(고도, 경사, 토지피복)와 fetch_overture.py(도로, 물)를 돌려 둔다. 경계와 논은 아래 함수가 받는다.
자료와 이용 조건: Copernicus DEM GLO-90(출처 표시), Overture/OpenStreetMap(ODbL. 만든 격자도 ODbL), CHELSA 2.1(CC0), EARice10(CC BY 4.0), ESA WorldCover 2021(CC BY 4.0).
멸종위기종 출현 기록은 쓰지 않는다."""
import os, json, gzip, time, pathlib, concurrent.futures as cf
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY='8', GDAL_HTTP_RETRY_DELAY='5')
import numpy as np, rasterio, shapely, rasterio.features as rf, pyarrow.parquet as pq
from rasterio.windows import from_bounds, Window
from rasterio.transform import from_origin
from scipy.signal import fftconvolve
from pyproj import Transformer
ROOT = pathlib.Path(__file__).resolve().parents[1]; RAW = ROOT / 'validation' / 'raw'; MAP = RAW / 'map'; OUT = ROOT / 'grid'
W, E, S, N = 124.5, 132.0, 33.0, 38.7
def fetch_rice():
    """10m 논 지도를 1/1200도 칸의 논 비율로 줄여 0.1도 띠마다 둔다. 이미 받은 띠는 건너뛴다."""
    u = '/vsicurl/https://zenodo.org/api/records/13118409/files/EARice10_2023.tif/content'; d = MAP / 'rice'; d.mkdir(parents=True, exist_ok=True); D = 1200
    todo = [la for la in (round(33 + i * .1, 1) for i in range(58)) if not (d / f'{la:.1f}.npy').exists()]
    if not todo: return
    with rasterio.open(u) as f: T = f.transform
    c0, c1 = int((124 - T.c) / T.a), int((132 - T.c) / T.a); cb = np.floor((T.c + (np.arange(c0, c1) + .5) * T.a - 124) * D).astype(int); ok = (cb >= 0) & (cb < 8 * D)
    def band(la):
        r0, r1 = (int(np.ceil((T.f - x) / -T.e - .5)) for x in (la + .1, la))
        for k in range(6):
            try:
                with rasterio.open(u) as f: a = f.read(1, window=Window(c0, r0, c1 - c0, r1 - r0)) == 1
                break
            except Exception: time.sleep(20 * (k + 1))
        else: raise SystemExit(f'논 지도 {la}도 띠를 받지 못함')
        rb = np.floor((39 - (T.f + (np.arange(r0, r1) + .5) * T.e)) * D).astype(int) - int(round((38.9 - la) * D)); o = np.zeros((120, 8 * D), 'f4'); n = o.copy()
        for i, y in enumerate(rb):
            if 0 <= y < 120: o[y] += np.bincount(cb[ok], weights=a[i][ok], minlength=8 * D); n[y] += np.bincount(cb[ok], minlength=8 * D)
        np.save(d / f'{la:.1f}.npy', o / np.maximum(n, 1))
    with cf.ThreadPoolExecutor(3) as ex: list(ex.map(band, todo))
def fetch_border():
    """우리나라 땅 경계(Overture divisions, OpenStreetMap 기반). 읽는 함수는 fetch_overture.py 것을 그대로 쓴다."""
    if (MAP / 'kr.parquet').exists(): return
    import pyarrow as pa, pyarrow.compute as pc
    src = ROOT / 'validation' / 'scripts' / 'fetch_overture.py'; ns = {'__file__': str(src)}; exec(src.read_text().split('\nfor name, prefix, cols in')[0], ns)
    def get(a):
        f = pq.ParquetFile(ns['F'](*a), pre_buffer=True); md = f.metadata; ix = {md.schema.column(i).path: i for i in range(md.num_columns)}; o = []
        for g in range(md.num_row_groups):
            c, t, x0, x1, y0, y1 = (md.row_group(g).column(ix[k]).statistics for k in ('country', 'subtype', 'bbox.xmin', 'bbox.xmax', 'bbox.ymin', 'bbox.ymax'))
            if (c is None or c.min <= 'KR' <= c.max) and (t is None or t.min <= 'country' <= t.max) and x0.min <= 127 <= x1.max and y0.min <= 36 <= y1.max:
                b = f.read_row_group(g, columns=['subtype', 'country', 'geometry']); o.append(b.filter(pc.and_(pc.equal(b['country'], 'KR'), pc.equal(b['subtype'], 'country'))))
        return o
    MAP.mkdir(parents=True, exist_ok=True)
    with cf.ThreadPoolExecutor(8) as ex: ts = [t for o in ex.map(get, ns['files'](f"release/{ns['REL']}/theme=divisions/type=division_area/")) for t in o]
    pq.write_table(pa.concat_tables(ts), MAP / 'kr.parquet')
def clip(a, d, w0=124, n0=39):   # 격자 범위로 자르고 동쪽이 모자라면 0으로 채운다
    r0, r1, c0, c1 = (round(x * d) for x in (n0 - N, n0 - S, W - w0, E - w0)); b = a[r0:r1, c0:c1]
    return np.pad(b, ((0, 0), (0, c1 - c0 - b.shape[1])), constant_values=0)
def block(a, n): h, w = a.shape; return a.reshape(h // n, n, w // n, n).transpose(0, 2, 1, 3).reshape(h // n, w // n, n * n)
def nearest(name, classes, pts):
    t = pq.read_table(RAW / f'{name}.parquet'); g = shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False)[np.isin(np.array(t['class'].to_pylist(), dtype=object), classes)])
    g = g[~np.isin(shapely.get_type_id(g), [0, 4])]; g = shapely.transform(g, lambda a: np.column_stack(TR.transform(a[:, 0], a[:, 1])))
    i, d = shapely.STRtree(g).query_nearest(pts, return_distance=True, all_matches=False); o = np.zeros(len(pts)); o[i[0]] = d; print(name, len(g), np.percentile(o, [10, 50, 90, 99]).round(), flush=True); return o
TR = Transformer.from_crs(4326, 5179, always_xy=True)
# 기준은 검증 때와 같다. 물은 사이트 기준이 하천과 습지라 바다를 뺀다
ROADS = ['motorway', 'trunk', 'primary', 'secondary']; WATER = ['stream', 'river', 'canal', 'ditch', 'drain', 'pond', 'lake', 'reservoir', 'water', 'basin', 'lagoon', 'oxbow', 'tidal_channel', 'fishpond']
if __name__ == '__main__':
    fetch_border(); fetch_rice(); z = np.load(RAW / 'env.npz'); cov = clip(z['cover'], 1200); elev = clip(np.nan_to_num(z['elev']), 1200)
    dok = MAP / 'dokdo.npy'                                     # 131도 동쪽(독도)은 build_env.py 범위 밖이라 따로 받는다
    if not dok.exists():
        with rasterio.open('/vsicurl/https://copernicus-dem-90m.s3.amazonaws.com/Copernicus_DSM_COG_30_N37_00_E131_00_DEM/Copernicus_DSM_COG_30_N37_00_E131_00_DEM.tif') as f: np.save(dok, f.read(1, out_shape=(1200, 1200)))
    r = round((N - 38) * 1200); c = round((131 - W) * 1200); dd = np.load(dok); elev[r:r + 1200, c:] = dd; cov[r:r + 1200, c:][dd > 3] = 60
    G = shapely.union_all(shapely.from_wkb(pq.read_table(MAP / 'kr.parquet')['geometry'].to_numpy(zero_copy_only=False)))
    inside = rf.rasterize([(G, 1)], out_shape=cov.shape, transform=from_origin(W, N, 1 / 1200, 1 / 1200), dtype='u1') == 1
    land = inside & (cov > 0) & (cov != 80)
    la = N - (np.arange(elev.shape[0]) + .5) / 1200; gy, gx = np.gradient(elev); gx /= (111320 / 1200 * np.cos(np.radians(la)))[:, None]; gy /= 111320 / 1200
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    # 250m: 땅 구분(0 바다·물·범위 밖, 1 그 밖의 땅, 2 농경지가 절반 이상, 3 시가지가 절반 이상), 도로, 물
    L3, C3 = block(land, 3), block(cov, 3); ok3 = L3.any(-1); kind = np.where(ok3, 1, 0); kind[ok3 & ((C3 == 40).mean(-1) >= .5)] = 2; kind[ok3 & ((C3 == 50).mean(-1) >= .5)] = 3
    rr, cc = np.where(ok3); P = shapely.points(*TR.transform(W + (cc + .5) / 400, N - (rr + .5) / 400)); road, water = np.zeros(ok3.shape), np.zeros(ok3.shape)
    road[rr, cc] = nearest('roads', ROADS, P); water[rr, cc] = nearest('water', WATER, P)
    # 500m: 고도, 경사는 땅인 칸의 평균. 논은 반경 5km 원 안의 비율
    L6 = block(land, 6); n6 = L6.sum(-1); ok6 = n6 > 0; mean = lambda a: np.where(ok6, np.where(L6, block(a, 6), 0).sum(-1) / np.maximum(n6, 1), 0)
    rice = clip(np.vstack([np.load(MAP / 'rice' / f'{38.7 - i * .1:.1f}.npy') for i in range(58)]), 1200, n0=38.8); rice = block(rice, 6).mean(-1); paddy = np.zeros(ok6.shape); dy = 111.32 / 200
    for r in range(0, rice.shape[0], 100):                      # 위도 0.5도마다 가로 길이를 다시 맞춘다
        dx = dy * np.cos(np.radians(N - (r + 50) / 200)); hy, hx = int(5 / dy), int(5 / dx); y, x = np.ogrid[-hy:hy + 1, -hx:hx + 1]; k = ((y * dy) ** 2 + (x * dx) ** 2 <= 25).astype(float)
        a, b = max(r - hy, 0), min(r + 100 + hy, rice.shape[0]); paddy[r:r + 100] = (fftconvolve(rice[a:b], k / k.sum(), mode='same')[r - a:r - a + 100])[:paddy[r:r + 100].shape[0]]
    paddy = np.where(ok6, np.clip(paddy, 0, 1) * 100, 0)
    with rasterio.open('/vsicurl/https://zhc-c.s3.cloud.switch.ch/chelsa02/chelsa/global/bioclim/bio01/1981-2010/CHELSA_bio01_1981-2010_V.2.1.tif') as f:
        w = from_bounds(W, S, E, N, f.transform).round_offsets().round_lengths(); temp = f.read(1, window=w) * f.scales[0] + f.offsets[0]
    temp = np.where(block(land, 10).any(-1), temp, 0)
    layers, out = [], []
    for k, a, per, q in [('kind', kind, 400, 1), ('road', road, 400, 25), ('water', water, 400, 10), ('elev', mean(elev), 200, 5), ('slope', mean(slope), 200, 1), ('paddy', paddy, 200, 1), ('temp', temp, 120, .1)]:
        v = np.clip(np.round(a / q), -32000, 32000).astype('i2'); d = np.diff(v, axis=1, prepend=0).astype('<i2').view('u1').reshape(v.shape[0], v.shape[1], 2)
        raw = d[..., 0].tobytes() + d[..., 1].tobytes(); out.append(raw); layers.append(dict(key=k, per=per, rows=v.shape[0], cols=v.shape[1], unit=q)); print(k, v.shape, (float(v.min()) * q, float(v.max()) * q), len(gzip.compress(raw, 9)) // 1024, 'KB', flush=True)
    b = gzip.compress(b''.join(out), 9, mtime=0); OUT.mkdir(exist_ok=True); (OUT / 'land.bin').write_bytes(b)
    (OUT / 'land.json').write_text(json.dumps(dict(west=W, north=N, bytes=sum(map(len, out)), layers=layers), ensure_ascii=False)); print('전체', len(b) // 1024, 'KB', '땅', int(ok3.sum()), '칸')
