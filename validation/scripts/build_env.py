"""3초(약 90m) 격자로 육상 환경 자료를 만들고 해양 격자를 받는다. 결과는 validation/raw/env.npz, marine.nc들."""
import os, pathlib, subprocess, sys, time, zipfile, concurrent.futures as cf
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='6', GDAL_HTTP_RETRY_DELAY='2')
import numpy as np, rasterio
from rasterio.enums import Resampling
RAW = pathlib.Path(__file__).resolve().parents[1] / 'raw'
W, S, E, N = 124, 33, 131, 39; D = 1200                      # 위도 1도 = 1200칸
H, X = (N - S) * D, (E - W) * D
def put(arr, a, lat, lon):                                     # lat, lon은 조각의 남서쪽
    h, w = a.shape; r = (N - lat) * D - h; c = (lon - W) * D
    r0, c0 = max(r, 0), max(c, 0); r1, c1 = min(r + h, H), min(c + w, X)
    if r1 > r0 and c1 > c0: arr[r0:r1, c0:c1] = a[r0 - r:r1 - r, c0 - c:c1 - c]
def rd(url, shape, rs, bands=1):
    for i in range(5):
        try:
            with rasterio.open('/vsicurl/' + url) as f: return f.read(bands, out_shape=shape if isinstance(bands, int) else (len(bands), *shape), resampling=rs)
        except Exception as e:
            if '404' in str(e) or 'does not exist' in str(e) or 'not recognized' in str(e): return None
            time.sleep(2)
def dem(t):
    la, lo = t; n = f'Copernicus_DSM_COG_30_N{la:02d}_00_E{lo:03d}_00_DEM'
    return t, rd(f'https://copernicus-dem-90m.s3.amazonaws.com/{n}/{n}.tif', (D, D), Resampling.nearest)
def ndvi(t):
    la, lo = t; return t, rd(f'https://esa-worldcover-s2.s3.amazonaws.com/ndvi/2021/N{la:02d}/ESA_WorldCover_10m_2021_v200_N{la:02d}E{lo:03d}_NDVI.tif', (D, D), Resampling.average, [1, 3])
def lc(t):
    la, lo = t; return t, rd(f'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{la:02d}E{lo:03d}_Map.tif', (3 * D, 3 * D), Resampling.nearest)
if __name__ == '__main__':
    t1 = [(a, o) for a in range(S, N) for o in range(W, E)]
    elev = np.full((H, X), np.nan, 'f4'); hi = np.full((H, X), 255, 'u1'); lo = hi.copy(); cov = np.zeros((H, X), 'u1')
    with cf.ThreadPoolExecutor(8) as ex:
        a = [ex.submit(dem, t) for t in t1]; b = [ex.submit(ndvi, t) for t in t1]; c = [ex.submit(lc, (la, o)) for la in (33, 36) for o in (123, 126, 129)]
        for f in a:
            t, z = f.result(); print('dem', t, z is not None)
            if z is not None: put(elev, z, *t)
        for f in b:
            t, z = f.result(); print('ndvi', t, z is not None, None if z is None else z.max())
            if z is not None: put(hi, z[0], *t); put(lo, z[1], *t)
        for f in c:
            t, z = f.result(); print('lc', t, z is not None)
            if z is not None: put(cov, z, *t)
    lat = N - (np.arange(H) + .5) / D; dy = 111320 / D
    g = np.where(np.isnan(elev), 0, elev); gy, gx = np.gradient(g); gx /= (dy * np.cos(np.radians(lat)))[:, None]; gy /= dy
    slope = np.degrees(np.arctan(np.hypot(gx, gy))).astype('f4')
    np.savez_compressed(RAW / 'env.npz', elev=elev, slope=slope, ndvi_hi=hi, ndvi_lo=lo, cover=cov)
    print('land', np.unique(cov, return_counts=True))
