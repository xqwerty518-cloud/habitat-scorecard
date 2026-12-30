"""생물측정망(하천) 파일셋에서 담수 26종이 나온 지점 수를 센다. 원본은 raw/nier에 두고 지점 이름은 결과에 쓰지 않는다."""
import zipfile, io, json, pathlib, collections, sys, openpyxl
R = pathlib.Path(__file__).resolve().parents[1]; SP = [s for s in json.load(open(R / 'raw/species.json'))['sp'] if s['hab'] == 'fresh']
lat = {s['latin']: s['id'] for s in SP}; ko = {s['name']: s['id'] for s in SP}
sites = collections.defaultdict(set); years = collections.defaultdict(set); surveyed = set(); near = collections.Counter(); heads = {}
for f in sorted((R / 'raw/nier').glob('r*.zip')):
    try: z = zipfile.ZipFile(f)
    except zipfile.BadZipFile: print('건너뜀(파일 깨짐)', f.name); continue
    for i in z.infolist():
        if not i.filename.lower().endswith('.xlsx'): continue
        wb = openpyxl.load_workbook(io.BytesIO(z.read(i)), read_only=True, data_only=True)
        for ws in wb:
            if '어류' not in ws.title and '척추' not in ws.title: continue
            it = ws.iter_rows(values_only=True); h = [str(x).strip() for x in next(it)]; heads[f.name, ws.title] = h
            if '학명' not in h: continue
            c = lambda k: next(j for j, x in enumerate(h) if k in x)
            y, st, la, kn = c('년'), c('코드'), c('학명'), c('국명')
            for r in it:
                if r[st] is None: continue
                if '어류' in ws.title: surveyed.add(r[st])
                a, b = str(r[la]).strip(), str(r[kn]).strip(); k = ko.get(b) or lat.get(a)
                if k: sites[k].add(r[st]); years[k].add(str(r[y]))
                elif any(b.endswith(n) or n in b for n in ko): near[b] += 1
if __name__ == '__main__':
    print('어류 조사 지점', len(surveyed), '비슷한 이름', dict(near)); print(sorted({tuple(v) for v in heads.values()}))
    out = {s['id']: dict(name=s['name'], sites=len(sites[s['id']]), years=len(years[s['id']])) for s in SP}
    for v in out.values(): print(v['name'], v['sites'], '지점', v['years'], '개 연도')
    json.dump(dict(surveyed=len(surveyed), species=out), open(R / 'results/nier_counts.json', 'w'), ensure_ascii=False, indent=1)
