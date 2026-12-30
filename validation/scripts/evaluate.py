"""criteria.md의 규칙대로 AUC, Boyce, 95% 범위, 판정을 낸다. 실행: python evaluate.py land|fresh|marine"""
import json, sys, pathlib, numpy as np
from scipy.stats import rankdata, spearmanr
ROOT = pathlib.Path(__file__).resolve().parents[1]; kind = sys.argv[1]; S = json.load(open(ROOT / f'raw/scores_{kind}.json')); P = json.load(open(ROOT / f'raw/points_{kind}.json'))
rng = np.random.default_rng(20261231)
def auc(a, b):
    r = rankdata(np.concatenate([a, b])); return (r[:len(a)].sum() - len(a) * (len(a) + 1) / 2) / (len(a) * len(b))
def boyce(a, b):
    lo, hi = min(a.min(), b.min()), max(a.max(), b.max()); m = np.arange(lo, hi + 1) if hi - lo >= 3 else []; f, x = [], []
    for c in m:
        e = ((b >= c - 5) & (b <= c + 5)).mean()
        if e > 0: f.append(((a >= c - 5) & (a <= c + 5)).mean() / e); x.append(c)
    keep = [i for i in range(len(f)) if i == 0 or f[i] != f[i - 1]]
    return float(spearmanr(np.array(f)[keep], np.array(x)[keep])[0]) if len(keep) > 2 else float('nan')
res = {}
for i, s in S.items():
    a = np.array([o['t'] for o in s['occ']], float); b = np.array([o['t'] for o in s['bg']], float); n = len(a)
    g = 'D' if not n or not s['used'] else 'A' if n >= 30 else 'B' if n >= 10 else 'C'
    if g in 'AB' and s['missShare'] > .5 + 1e-9: g = 'C'      # 환경값을 절반 넘게 못 구하면 기록이 많아도 A, B를 주지 않는다
    d = dict(name=s['name'], grade=g, n=n, bg=len(b), used=s['used'], missing=s['missing'], missShare=round(s['missShare'], 3))
    if n: d['occScore'] = [round(float(q), 1) for q in np.percentile(a, [25, 50, 75])]
    if len(b): d['bgScore'] = [round(float(q), 1) for q in np.percentile(b, [25, 50, 75])]
    fac = {}
    for k in s['used']:
        x = np.array([o['f'][k] for o in s['occ']]); y = np.array([o['f'][k] for o in s['bg']])
        fac[k] = dict(score=round(float(x.mean()), 2) if n else None, value=[round(float(q), 1) for q in np.percentile([p[k] for p in P[i]['occ']], [10, 50, 90])] if n else None)
        if len(y): fac[k]['bgScore'] = round(float(y.mean()), 2); fac[k]['bgValue'] = [round(float(q), 1) for q in np.percentile([p[k] for p in P[i]['bg']], [10, 50, 90])]
        if g in 'AB' and len(y): fac[k]['auc'] = round(float(auc(x, y)), 2)
    d['factors'] = fac
    if s['noBasis']: v = '검증 불가'; d['why'] = '근거 부족'
    elif g == 'D': v = '검증 불가'
    elif s['missShare'] > .5 + 1e-9: v = '판단 보류'; d['why'] = '뺀 가중치가 절반 넘음'
    elif g == 'C' or len(b) < 5: v = '판단 보류'; d['why'] = 'C등급' if g == 'C' else '비교 지점 부족'
    else:
        A = auc(a, b); bs = [auc(rng.choice(a, n), rng.choice(b, len(b))) for _ in range(200)]; lo, hi = np.percentile(bs, [2.5, 97.5]); B = boyce(a, b)
        d.update(auc=round(float(A), 3), lo=round(float(lo), 3), hi=round(float(hi), 3), boyce=None if np.isnan(B) else round(B, 2))
        v = '잘 맞음' if A >= .7 and lo > .6 and B >= .5 else '일부 맞음' if A >= .6 and lo > .5 else '반대로 나옴' if A <= .4 and hi < .5 else '구분하지 못함'
    d['verdict'] = v; res[i] = d
json.dump(res, open(ROOT / f'results/{kind}.json', 'w'), ensure_ascii=False, indent=1)
for i, d in res.items(): print(d['name'], d['grade'], d['n'], d['bg'], d['verdict'], d.get('auc'), (d.get('lo'), d.get('hi')), 'B', d.get('boyce'), '뺀', d['missShare'], d.get('occScore'), d.get('bgScore'), {k: f.get('auc') for k, f in d['factors'].items()})
