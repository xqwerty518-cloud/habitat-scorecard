# 자료 출처

내려받은 날짜는 모두 2026-12-31(한국 시각)이다. WorldClim만 2026-12-30.

## 출현 기록
| 자료 | 기간 | 좌표 정확도 | 이용 조건 | 신청 |
|---|---|---|---|---|
| [GBIF](https://www.gbif.org) 한국 기록 (국립중앙과학관, eBird, iNaturalist, 네이처링 등) | 2000년 이후만 사용 | 오차 250m 이하, 안 적혀 있으면 소수점 3자리 이상 | 자료마다 CC0, CC BY, CC BY-NC | 없음 |
| GBIF의 환경영향평가 기록 | 2007~2023 | 1km 격자로 흐려짐. 쓰지 않음 | 자료마다 다름 | 없음 |
| [OBIS](https://obis.org) 우리나라 둘레 바다 | 2000년 이후만 사용 | 위와 같음 | 자료마다 CC0, CC BY, CC BY-NC | 없음 |
| 논문의 조사 지점별 채집 표 (아래) | 2010~2024 | 지점 단위. 좌표는 쓰지 않음 | 값만 쓰고 표는 싣지 않음 | 없음 |

## 환경 자료
| 자료 | 기간 | 해상도 | 이용 조건 |
|---|---|---|---|
| [Copernicus DEM GLO-90](https://registry.opendata.aws/copernicus-dem/) 고도, 경사 | 2011~2015 | 90m | 출처 표시 |
| [ESA WorldCover 2021 v200](https://esa-worldcover.org) 토지피복, Sentinel-2 식생지수 | 2021 | 10m를 90m로 | CC BY 4.0 |
| [WorldClim 2.1](https://www.worldclim.org) 기온, 수증기압 | 1970~2000 평년 | 2.5분(약 4.5km) | 비상업 |
| [Overture Maps 2026-12-16](https://overturemaps.org) 도로, 물 (OpenStreetMap 기반) | 현재 | 선, 면 | ODbL |
| [Bio-ORACLE v3](https://www.bio-oracle.org) 표층 수온, 염분, 산소, 수심 | 2010~2019 | 0.05도(약 5km) | CC BY 4.0 |

## 담수 논문
| 하천 | 조사 | 지점 | 원문 |
|---|---|---|---|
| 섬강 상류 | 2018~2020 | 35 | https://doi.org/10.13047/KJEE.2024.38.3.246 |
| 섬강 중하류 | 2024 | 15 | https://doi.org/10.13047/KJEE.2026.40.1.65 |
| 섬강 상류(횡성 포동습지) | 2023 | 6 | https://doi.org/10.13047/KJEE.2024.38.5.490 |
| 섬강 | 2010 | 10 | https://koreascience.kr/article/JAKO201124359107874.pdf |
| 임진강 중류 | 2024 | 9 | http://www.envecojournal.org/journal/article.php?code=99553 |
| 벽계천 | 2020 | 7 | http://www.envecojournal.org/journal/article.php?code=89010 |
| 금강(용담댐 하류) | 2023 | 5 | https://doi.org/10.13047/KJEE.2025.39.2.119 |
| 왕숙천 | 2021 | 26 | https://doi.org/10.13047/KJEE.2025.39.5.469 |
| 왕피천 | 2015 | 11 | http://www.envecojournal.org/journal/article.php?code=45210 |
| 북천 | 2020 | 17 | https://koreascience.kr/article/JAKO202230853515186.pdf |
| 방태천 | 2020 | 11 | https://koreascience.kr/article/JAKO202217140244546.pdf |
| 남강 | 2024 | 11 | https://koreascience.kr/article/JAKO202516957604410.pdf |
| DMZ 중부산악(화천, 철원) | 2018 | 24 | https://koreascience.kr/article/JAKO202009835825565.pdf |

## 구하지 못했거나 신청이 필요한 자료
- 국립생태원 [EcoBank](https://www.nie-ecobank.kr) API: 회원 가입과 인증키 신청이 필요하다.
- 전국자연환경조사 원본(어류, 포유류 지점 좌표): EcoBank를 거쳐 신청해야 한다. GBIF에는 일부만 있고 멸종위기종은 거의 빠져 있다.
- 하천 생물측정망(물환경정보시스템): 서버에 연결되지 않아 받지 못했다. 지점별 어류와 수온, 유속, 하상이 함께 있어 담수 26종 검증에 가장 필요한 자료다.
- 국립수산과학원 정선해양관측과 고래류 목시조사 자료: 조사 지점별 원본은 찾지 못했다.
- 경안천, 흑천, 금당천 어류 논문: 원문의 표가 그림 파일이고 그 서버(fulltext.koreascholar.com)가 이 환경에서 막혀 있어 읽지 못했다.
- 달천 논문 원문(www.jeri.or.kr)과 생태와환경 학회지(jksl.or.kr): 막혀 있거나 자동 접속을 막아 쓰지 않았다.
- 사이트 눈금에 맞는 먹이원 자료, 반경 5km 논 비율, 하천 교란, 해양 교란 자료: 찾지 못했다.
