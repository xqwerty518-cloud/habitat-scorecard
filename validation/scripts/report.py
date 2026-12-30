"""53종 표를 results/summary.csv와 report.md의 표로 쓴다."""
import json, csv, pathlib, collections
R = pathlib.Path(__file__).resolve().parents[1]; SP = json.load(open(R / 'raw/species.json'))['sp']
D = {}; [D.update({k: dict(v, group=g) for k, v in json.load(open(R / f'results/{f}.json')).items()}) for f, g in (('land', '육상'), ('fresh', '담수'), ('marine', '해양'))]
KO = dict(temp='온도', hum='습도', water='수원', veg='식생', food='먹이', dist='교란', elev='고도', slope='경사', paddy='논', fwtemp='수온', fdepth='수심', flow='유속', bed='하상', plant='수초', fdist='교란', wtemp='수온', sal='염도', depth='수심', oxy='산소', turb='탁도', mfood='먹이', mdist='교란')
WHY = {
 'otter': '교란만 반대. 도로와 마을 가까운 하천에서 많이 기록됨', 'goral': '기록 3곳. 물에서 먼 곳(약 600m)인데 목표는 물 가까이, 고도도 목표보다 낮음',
 'bear': '지리산 방사 집단이라 뺌. 남은 기록도 보호를 위해 흐려진 좌표뿐', 'crane': '수원. 목표는 물가인데 실제 가운데 값은 물에서 약 270m. 가중치가 큰 논과 먹이 자료가 빠짐',
 'cat': '모든 변수가 비교 지점과 비슷. 넓게 사는 종', 'squirrel': '식생과 교란이 비교 지점과 같음', 'spoonbill': '구분은 되나 약함. 고도는 목표보다 더 낮은 곳(해안)에 있음',
 'marten': '수원과 식생이 비교 지점과 비슷', 'fox': '소백산 방사 집단이라 뺌', 'stork': '방사 전 겨울 기록 13곳뿐. 식생과 수원이 비교 지점보다 덜 맞음',
 'owl': '고도. 목표 약 600m인데 기록의 가운데 값은 약 20m', 'falcon': '고도와 식생. 해안, 섬, 도시에 두루 나타남', 'pondturtle': '기록 6곳. 교란이 어긋남(목표 3, 실제 약 8)',
 'muskdeer': '남은 기록 0개', 'ratsnake': '교란과 식생이 비교 지점과 비슷', 'racerunner': '식생 점수가 낮음. 실제로는 맨모래땅에 가까움', 'woodpecker': '구분은 되지만 점수는 낮음(가운데 40점). 식생 목표 10이 실제 7보다 높음',
 'pitta': '구분은 되지만 점수는 낮음(가운데 42점). 고도 목표 500m인데 실제 약 120m, 수원은 반대', 'flycatcher': '수원이 반대. 목표는 물가인데 실제 가운데 값은 물에서 약 400m', 'narrowmouth': '교란이 반대. 도시 습지에서 많이 기록됨',
 'goldfrog': '두 변수(수원, 고도)만으로 계산. 고도가 대부분을 가름',
 'macrocephala': '논문마다 수심을 적는 방식이 달라 수심 차이가 부풀려졌을 수 있음', 'brevibarba': '하상. 목표는 큰바위 쪽인데 실제는 자갈과 호박돌', 'naktongensis': '지점 자료가 있는 논문(남강)이 기준값 출처라 뺌', 'nigra': '조사 지점 5곳 모두 출현해 비교 지점 없음. 수심이 목표보다 깊게 나옴',
 'tenuicorpa': '하상. 목표보다 작은 돌이 섞인 곳에 많음', 'koreensis': '출현 지점 2곳', 'mylodon': '수심과 하상이 비교 지점과 같음', 'pseudosericeus': '유속과 수초 자료 없음. 하상은 목표(펄)와 달리 자갈이 많음', 'spottedloach': '출현 지점 3곳', 'brevicorpus': '출현 지점 2곳',
 'lenok': '수온과 유속 자료 부족. 북천에서는 여름 수온 23℃가 넘는 곳에서도 채집됨', 'kawamebari': '조사 지점 5곳 모두 출현해 비교 지점 없음', 'cottus': '수온 자료 없음', 'lamprey': '출현 지점 4곳. 하상이 목표(펄, 모래)와 다름', 'signifer': '유속 자료 없음', 'hangiongensis': '출현 지점 1곳. 목표는 큰 돌인데 실제는 잔자갈',
 'majusculus': '근거 부족. 점수 검증에서 뺌', 'porpoise': '교란, 먹이, 탁도 자료 없음. 산소가 목표보다 높음', 'turtle': '위성 추적과 좌초 표본뿐', 'dolphin': '교란, 먹이, 탁도 자료 없음', 'seal': '교란, 먹이, 탁도 자료 없음. 수심이 목표보다 얕음',
 'clithon': '강어귀 염분 자료 없음. 조간대에만 기록돼 수심은 비교 불가', 'fiddlercrab': '조간대에만 기록돼 수심은 비교 불가. 교란 자료 없음'}
for i in ('somjinensis', 'semotilus', 'choii', 'pumila', 'brevifasciata', 'obesus', 'phoxinus', 'lamprotula', 'obscura'): WHY[i] = '기준값 출처가 아닌 논문 중 지점별 수심과 하상을 적은 것을 찾지 못함'
D2 = [(s['id'], D.get(s['id']) or dict(name=s['name'], grade='D', n=0, missing=list(s['factors']), missShare=1, verdict='검증 불가', group='육상')) for s in SP]
assert len(D2) == 53 and all(i in WHY for i, _ in D2)
row = lambda i, d: [d['group'], d['name'], d['grade'], d['n'], d['verdict'] + (' (참고용)' if d['grade'] == 'B' and 'auc' in d else ' (근거 부족)' if i == 'majusculus' else ''),
    f"{d['auc']:.2f} ({d['lo']:.2f}~{d['hi']:.2f})" if 'auc' in d else '-', '-' if d.get('boyce') is None else f"{d['boyce']:.2f}", f"{d['occScore'][1]:.0f} / {d['bgScore'][1]:.0f}" if 'auc' in d else '-',
    (', '.join(KO[k] for k in d['missing']) or '없음') + (f" ({d['missShare'] * 100:.0f}%)" if d['missing'] else ''), WHY[i]]
H = ['구분', '종', '등급', '기록 수', '판정', 'AUC (95% 범위)', 'Boyce', '점수 가운데 값 (출현 / 비교)', '빠진 변수 (가중치)', '틀린 원인 또는 이유']
rows = [row(*x) for x in D2]
with open(R / 'results/summary.csv', 'w', newline='', encoding='utf-8-sig') as f: csv.writer(f).writerows([H] + rows)
V = ['잘 맞음', '일부 맞음', '구분하지 못함', '반대로 나옴', '판단 보류', '검증 불가']; C = collections.Counter((d['group'], d['verdict']) for _, d in D2); G = ['육상', '담수', '해양']
cnt = '| 판정 | ' + ' | '.join(G) + ' | 합계 |\n|---|---|---|---|---|\n' + '\n'.join(f"| {v} | " + ' | '.join(str(C[g, v]) for g in G) + f" | {sum(C[g, v] for g in G)} |" for v in V)
gr = collections.Counter((d['group'], d['grade']) for _, d in D2); gt = '| 등급 | ' + ' | '.join(G) + ' | 합계 |\n|---|---|---|---|---|\n' + '\n'.join(f"| {q} | " + ' | '.join(str(gr[g, q]) for g in G) + f" | {sum(gr[g, q] for g in G)} |" for q in 'ABCD')
md = lambda r: '| ' + ' | '.join(map(str, r)) + ' |'
(R / 'report.md').write_text('# 53종 검증 표\n\n기준은 [criteria.md](criteria.md), 자료는 [sources.md](sources.md), 쉬운 요약은 [summary.md](summary.md). 이 파일은 scripts/report.py가 만든다.\n\n## 판정별 종 수\n' + cnt + '\n\n## 등급별 종 수\n' + gt + '\n\n## 종별\n담수의 기록 수는 논문 조사 지점 수다. AUC 0.5는 동전 던지기와 같다. 이 표는 2026-12-31 검증 때의 값으로 계산했다. 그 뒤 논문 근거로 매의 고도 목표를 2에서 1로 바꿨고 표에는 반영하지 않았다.\n\n' + md(H) + '\n' + '|---' * len(H) + '|\n' + '\n'.join(map(md, rows)) + '\n')
print(cnt, '\n', gt); [print(r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8]) for r in rows]
