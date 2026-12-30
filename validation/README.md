# 점수 검증

사이트의 서식지 점수가 실제 출현 기록과 맞는지 53종을 확인한 기록이다. 사이트에는 올라가지 않는다(.vercelignore).

- [summary.md](summary.md) 쉬운 한 페이지 요약
- [report.md](report.md) 53종 표
- [criteria.md](criteria.md) 판정 기준
- [sources.md](sources.md) 자료 출처와 구하지 못한 자료
- [site-draft.md](site-draft.md) 사이트에 넣을 문구 초안

정확한 좌표가 든 원본은 raw/에 있고 git에 올리지 않는다. 결과 파일에는 종별 개수와 요약값만 둔다.

## 다시 실행하기
파이썬 패키지: numpy scipy rasterio shapely pyproj pyarrow requests netCDF4

1. `node validation/scripts/species.mjs`
2. `python validation/scripts/fetch_occ.py` 그다음 `cd validation/scripts && python fetch_pool.py`
3. `python validation/scripts/fetch_overture.py`, `python validation/scripts/build_env.py`
4. WorldClim 2.1의 2.5분 tavg와 vapr 묶음을 raw/wc_tavg.zip, raw/wc_vapr.zip으로 저장
5. Bio-ORACLE ERDDAP에서 위도 32~39, 경도 123~132.5를 받아 raw/mar에 저장: thetao_mean, so_mean, o2_mean(2010년대 표층), bathymetry_mean은 bathy.nc
6. 담수 논문 HTML을 raw/fresh에 저장하고, PDF 논문의 표는 raw/fresh/manual.json에 옮겨 적는다
7. `python validation/scripts/land_points.py`, `fresh_points.py`, `marine_points.py`
8. land, fresh, marine마다 `node validation/scripts/score.mjs land` 뒤에 `python validation/scripts/evaluate.py land`
9. `python validation/scripts/report.py`

GBIF 기록은 계속 늘어나므로 나중에 다시 받으면 숫자가 조금 달라진다.
