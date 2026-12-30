"""GBIF와 OBIS에서 53종의 한국 기록을 받아 validation/raw에 둔다. 가입 없이 되는 검색 API만 쓴다."""
import json, subprocess, sys, time, urllib.parse, urllib.request, pathlib, concurrent.futures as cf
RAW = pathlib.Path(__file__).resolve().parents[1] / 'raw'; RAW.mkdir(exist_ok=True)
SP = json.load(open(RAW / 'species.json'))
def get(u):
    # 응답이 도중에 멈추는 일이 있어 전체 시간을 curl로 제한하고 다시 받는다
    for i in range(8):
        r = subprocess.run(['curl', '-sS', '--compressed', '-m', str(25 + 10 * i), u], capture_output=True)
        try: return json.loads(r.stdout)
        except Exception as e: err = e; time.sleep(1 + i)
    raise RuntimeError(u) from err
API = 'https://api.gbif.org/v1/occurrence/search?country=KR&hasCoordinate=true'
def pages(q, cap=10**9):
    out, off = [], 0
    while True:
        r = get(f'{API}&{q}&limit=300&offset={off}'); out += r['results']; off += 300
        if r['endOfRecords'] or off >= cap: return out
def gbif(s):
    f = RAW / 'gbif' / f"{s['id']}.json"
    if f.exists(): return s['id'], json.load(open(f))
    m = get('https://api.gbif.org/v1/species/match?' + urllib.parse.urlencode({'name': s['latin']}))
    if m.get('rank') not in ('SPECIES', 'SUBSPECIES'): out = []
    else:
        k = m.get('acceptedUsageKey') or m['usageKey']
        n = get(f'{API}&taxonKey={k}&limit=0&facet=year&facetLimit=300')
        if n['count'] <= 3000: out = pages(f'taxonKey={k}')
        else:                       # 뒤쪽 쪽수가 느려서 연도와 달로 나눠 받는다. 연도 없는 기록은 어차피 쓰지 않는다
            ys = [c['name'] for c in n['facets'][0]['counts'] if int(c['name']) >= 2000]
            out = [r for y in ys for mth in range(1, 13) for r in pages(f'taxonKey={k}&year={y}&month={mth}')]
    out = [{k: r[k] for k in KEEP if k in r} | {'ext': [e for e in r.get('extensions', {}) if r['extensions'][e]]} for r in out]
    f.parent.mkdir(exist_ok=True); json.dump(out, open(f, 'w'), ensure_ascii=False); print(s['id'], len(out), flush=True)
    return s['id'], out
KEEP = ['key','datasetKey','decimalLatitude','decimalLongitude','coordinateUncertaintyInMeters','coordinatePrecision','year','month','day','eventDate','basisOfRecord','occurrenceStatus','individualCount','locality','verbatimLocality','stateProvince','county','habitat','waterBody','occurrenceRemarks','eventRemarks','informationWithheld','dataGeneralizations','establishmentMeans','degreeOfEstablishment','lifeStage','samplingProtocol','issues','scientificName','recordedBy','eventID','locationID','depth','dynamicProperties','fieldNotes','institutionCode','references']
if __name__ == '__main__':
    with cf.ThreadPoolExecutor(8) as ex: occ = dict(ex.map(gbif, SP['sp']))
    json.dump(occ, open(RAW / 'gbif.json', 'w'), ensure_ascii=False)
    ds = {r['datasetKey'] for rs in occ.values() for r in rs}
    with cf.ThreadPoolExecutor(6) as ex:
        meta = dict(ex.map(lambda k: (k, {f: d.get(f) for f in ('title', 'license', 'doi', 'pubDate')} if (d := get('https://api.gbif.org/v1/dataset/' + k)) else {}), ds))
    json.dump(meta, open(RAW / 'datasets.json', 'w'), ensure_ascii=False)
    ob = {}
    for s in SP['sp']:
        if s['hab'] != 'marine': continue
        u = 'https://api.obis.org/v3/occurrence?' + urllib.parse.urlencode({'scientificname': s['latin'], 'geometry': 'POLYGON((123 32,132.5 32,132.5 39,123 39,123 32))', 'size': 10000})
        ob[s['id']] = get(u)['results']
    json.dump(ob, open(RAW / 'obis.json', 'w'), ensure_ascii=False)
    print({k: len(v) for k, v in occ.items()}, {k: len(v) for k, v in ob.items()})
