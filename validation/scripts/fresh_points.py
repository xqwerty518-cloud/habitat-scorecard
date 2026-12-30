"""논문 표에서 조사 지점별 수심, 하상과 채집 여부를 읽어 담수 자료를 만든다.
원문(HTML)은 raw/fresh에 두고, PDF와 그림에서 옮긴 표는 raw/fresh/manual.json에 둔다. 논문 목록은 sources.md."""
import re, html, json, pathlib, collections
RAW = pathlib.Path(__file__).resolve().parents[1] / 'raw'; F = RAW / 'fresh'
SP = [s for s in json.load(open(RAW / 'species.json'))['sp'] if s['hab'] == 'fresh']
NAME = {s['id']: s['latin'] for s in SP}; ALT = {'lenok': 'Brachymystax lenok', 'naktongensis': 'Gobiobotia nakdongensis', 'lamprey': 'Lethenteron reissneri', 'choii': 'choii'}
PAPER = {'99553': '임진강', '89010': '벽계천', '93825': '금강(용담댐 하류)', '45210': '왕피천', '91680': '섬강', '95808': '왕숙천', '96877': '섬강', '90911': '섬강'}
EXCL = {('93825', 'macrocephala'), ('93825', 'brevibarba'), ('93825', 'obesus'), ('2010', 'macrocephala'), ('bangtae', 'tenuicorpa'), ('namgang', 'naktongensis')}
BED = [0, 2, 4, 6, 8, 10]
def tables(t):
    for m in re.findall(r'<table.*?</table>', t, re.S):
        yield [[re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', '', c))).strip() for c in re.findall(r'<t[hd][^>]*/>|<t[hd].*?</t[hd]>', r, re.S)] for r in re.findall(r'<tr.*?</tr>', m, re.S)]
def num(x):
    a = [float(v) for v in re.findall(r'\d+(?:\.\d+)?', x)]; return sum(a) / len(a)
def parse(code):
    T = list(tables((F / f'{code}.html').read_text(errors='ignore'))); st = {}
    e = next(t for t in T if any('epth' in c for r in t for c in r)); hd = next(r for r in e if any('epth' in c for c in r)); cl = next(r for r in e if r and r[-1] == 'B' or 'B' in r and 'C' in r and 'G' in r)
    d = next(i for i, c in enumerate(hd) if 'epth' in c); b = next(i for i, c in enumerate(hd) if 'ottom' in c); k = 1 if 'cm' in hd[d] else 100
    lab = [c for c in cl if c in 'MSGPCB' and c]
    for r in e:
        if r and re.fullmatch(r'\d+', r[0]):
            v = [float(x) if re.fullmatch(r'\d+', x) else 0 for x in r[b:b + len(lab)]]; s = sum(v)
            z = num(r[d]) * (1 if code in ('96877',) else k)      # 96877은 머리글이 m이지만 값은 cm(45~85)
            assert 90 <= s <= 110, (code, r)
            st[int(r[0])] = dict(fdepth=round(z, 1), bed=round(sum(BED['MSGPCB'.index(l)] * x for l, x in zip(lab, v)) / s, 2), sp={})
    n = len(st)
    for t in T:                                                     # 채집 표: 큰 표는 두 조각으로 나뉘어 있다
        cols = None
        for r in t:
            q = []
            for c in [c for c in r if c]:                           # 앞쪽의 1, 2, 3 … 만 지점 번호로 읽는다
                if not re.fullmatch(r'\d+', c) or q and int(c) != q[-1] + 1: break
                q.append(int(c))
            if len(q) >= 4 and q[-1] <= n: cols = q; continue
            if not cols: continue
            j = next((i for i, c in enumerate(r[:2]) if re.match(r'[A-Z][a-z]+ [a-z]+', c)), None)
            if j is None: continue
            for i, nm in NAME.items():
                g, s2 = nm.split()[0], nm.split()[1]
                if ALT.get(i, nm) in r[j] or nm in r[j]:
                    for c, x in zip(cols, r[j + 1:]):
                        if re.fullmatch(r'[\d,]+', x): st[c]['sp'][i] = int(x.replace(',', ''))
    return st
rows = []
for c, river in PAPER.items():
    st = parse(c); print(c, river, len(st), collections.Counter(i for s in st.values() for i in s['sp']))
    rows += [dict(paper=c, river=river, st=k, **v) for k, v in st.items()]
for p in json.load(open(F / 'manual.json')):
    for i, (d, b) in enumerate(zip(p['depth'], p['bed'])):
        s = sum(b); rows.append(dict(paper=p['paper'], river=p['river'], st=i + 1, fdepth=sum(d) / len(d), bed=round(sum(x * y for x, y in zip(BED, b)) / s, 2), sp={k: v[i] for k, v in p['sp'].items() if v[i]}))
        assert 90 <= s <= 110 or p.get('loose'), (p['paper'], i + 1, s)
    print(p['paper'], p['river'], len(p['depth']))
out, info = {}, {}
for s in SP:
    i = s['id']; R = [r for r in rows if (r['paper'], i) not in EXCL]; riv = {r['river'] for r in R if r['sp'].get(i)}; R = [r for r in R if r['river'] in riv]
    ev = lambda q: [dict(fdepth=r['fdepth'], bed=r['bed']) for r in R if bool(r['sp'].get(i)) == q]
    out[i] = dict(occ=ev(True), bg=ev(False)); info[i] = dict(rivers=sorted(riv), papers=sorted({r['paper'] for r in R}))
    if riv: print(s['name'], len(out[i]['occ']), len(out[i]['bg']), sorted(riv))
json.dump(out, open(RAW / 'points_fresh.json', 'w')); json.dump(info, open(RAW.parent / 'results/fresh_rivers.json', 'w'), ensure_ascii=False, indent=1)
