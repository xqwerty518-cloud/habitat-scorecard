"""비교 지점 후보: GBIF 한국 기록을 무리와 달마다 무작위 쪽에서 뽑는다."""
import json, random, concurrent.futures as cf
from fetch_occ import get, API, RAW, KEEP
random.seed(20261231)
G = {'bird': [212], 'mammal': [359], 'herp': [131, 11592253, 11418114]}
jobs = []
for g, ks in G.items():
    for k in ks:
        for m in range(1, 13):
            n = get(f'{API}&taxonKey={k}&year=2000,2026&month={m}&limit=0')['count']; cap = min(n, 9000)
            want = {'bird': 8, 'mammal': 6, 'herp': 6}[g]
            for o in random.sample(range(0, max(cap - 1, 0) // 300 + 1), min(want, max(cap - 1, 0) // 300 + 1)):
                # 쪽 순서가 한 자료로 쏠리지 않게 연도도 무작위로 나눈다
                jobs.append((g, f'taxonKey={k}&year=2000,2026&month={m}&limit=300&offset={o * 300}'))
def run(j):
    r = get(f'{API}&{j[1]}'); return j[0], [{k: x[k] for k in KEEP + ['speciesKey'] if k in x} for x in r['results']]
out = {g: [] for g in G}
with cf.ThreadPoolExecutor(8) as ex:
    for g, rs in ex.map(run, jobs): out[g] += rs
json.dump(out, open(RAW / 'pool.json', 'w'), ensure_ascii=False); print({k: len(v) for k, v in out.items()})
