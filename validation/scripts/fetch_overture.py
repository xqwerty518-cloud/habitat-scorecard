"""Overture Maps(OpenStreetMap 기반)에서 한반도 남쪽의 도로와 물(하천, 호수)을 받는다. 필요한 행 묶음만 읽는다."""
import io, re, sys, time, pathlib, concurrent.futures as cf, requests, urllib.parse
import pyarrow.parquet as pq, pyarrow as pa, pyarrow.compute as pc
REL = '2026-12-16.0'; HOST = 'https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/'
BB = (124.5, 33.0, 131.1, 38.7); RAW = pathlib.Path(__file__).resolve().parents[1] / 'raw'
S = requests.Session()
def ranged(url, a, b):
    for i in range(7):
        try:
            r = S.get(url, headers={'Range': f'bytes={a}-{b}'}, timeout=90); r.raise_for_status(); return r.content
        except Exception as e: err = e; time.sleep(1 + 2 * i)
    raise err
class F(io.RawIOBase):
    def __init__(s, url, size): s.u, s.n, s.p = url, size, 0
    def readable(s): return True
    def seekable(s): return True
    def tell(s): return s.p
    def seek(s, o, w=0): s.p = o if w == 0 else s.p + o if w == 1 else s.n + o; return s.p
    def read(s, n=-1):
        n = s.n - s.p if n is None or n < 0 else min(n, s.n - s.p)
        if n <= 0: return b''
        d = ranged(s.u, s.p, s.p + n - 1); s.p += len(d); return d
def files(prefix):
    out, tok = [], ''
    while True:
        t = S.get(HOST + '?list-type=2&prefix=' + urllib.parse.quote(prefix) + (('&continuation-token=' + urllib.parse.quote(tok, safe='')) if tok else ''), timeout=60).text
        out += re.findall(r'<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>', t); m = re.search(r'<NextContinuationToken>([^<]+)<', t)
        if not m: return [(HOST + k, int(n)) for k, n in out if k.endswith('.parquet')]
        tok = m[1]
def one(a, cols):
    u, n = a; f = pq.ParquetFile(F(u, n), pre_buffer=True); md = f.metadata
    ix = {md.schema.column(i).path: i for i in range(md.num_columns)}; want = []
    for g in range(md.num_row_groups):
        s = {k: md.row_group(g).column(ix['bbox.' + k]).statistics for k in ('xmin', 'xmax', 'ymin', 'ymax')}
        if s['xmin'].min <= BB[2] and s['xmax'].max >= BB[0] and s['ymin'].min <= BB[3] and s['ymax'].max >= BB[1]: want.append(g)
    if not want: return None
    t = f.read_row_groups(want, columns=cols + ['bbox']); b = t['bbox'].combine_chunks()
    x = lambda k: pc.struct_field(b, k)
    m = pc.and_(pc.and_(pc.less(x('xmin'), BB[2]), pc.greater(x('xmax'), BB[0])), pc.and_(pc.less(x('ymin'), BB[3]), pc.greater(x('ymax'), BB[1])))
    return t.filter(m).drop(['bbox'])
for name, prefix, cols in [('roads', f'release/{REL}/theme=transportation/type=segment/', ['geometry', 'subtype', 'class']), ('water', f'release/{REL}/theme=base/type=water/', ['geometry', 'subtype', 'class'])]:
    fs = files(prefix)
    with cf.ThreadPoolExecutor(12) as ex: ts = [t for t in ex.map(lambda a: one(a, cols), fs) if t is not None and len(t)]
    t = pa.concat_tables(ts); pq.write_table(t, RAW / f'{name}.parquet'); print(name, len(fs), len(t), t.group_by('class').aggregate([('class', 'count')]).to_pylist()[:40], flush=True)
