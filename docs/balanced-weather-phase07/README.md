# Phase 07 — 공개 범위와 최소 계약

검토일 2026-12-06(KST). **부분 공개 기술 기반 구현 / 실제 공개 전환 보류**.
운영 v1.1·원장·VOL.01·평가 산식·UI bootstrap은 변경하지 않는다.

## 1. 소스별 범위

`가능`은 기존 소스 이용조건의 충족 범위다. 새 v2.1 발행 승인을 뜻하지 않는다. 원본 파일 전체의 재배포와 수치/자체 분석의 공개를 구분한다.

| 자료 | 원자료 재배포 | 출처 있는 가공 통계 | Rating·Weather | 출처·조건 | 반복 수집 | 추가 확인 |
|---|---|---|---|---|---|---|
| KTO 방한·국민 출국 | 기존 파일별 KOGL-0 수치 활용 근거 유지. 첨부 전체 공개는 본 PR 범위 밖 | 가능: 기존 검증·정의 유지 | 조건부 가능: 수치의 자체 분석이라는 표시 및 별도 발행 승인 | KTO·한국관광통계·기준월·정의·원문 및 정책 링크 | 기존 승인된 XLSX 자동 수집만 유지 | 새 결과의 정확한 승인 범위 |
| TOURGO 일반여행수입·지급 | 기존 승인 수치 2021-01~2026-09. XLS 전체 재배포로 확대하지 않음 | 조건부 가능: 비상업·무료·무광고·출처 표시 | 조건부 가능: 기존 수치 이용조건과 별도로 새 결과 승인 | KCTI TOURGO·일반여행·명목 US$·판본·기간·원문 | 수동 파일 갱신. API 자동 수집은 미승인 | 관측기간 자동 확대 금지; 현 승인 유효기한 2027-02-08 |
| 국내여행 횟수·지출 | 판본별 KOGL-4/KOGL-1 혼재, 66개월 일괄 재배포 미확정 | 비공개 분석은 기관 답변에 대한 운영자 확인. 공개 가공 범위 미확정 | 미확인: 이번 공개 계약에서는 시장 전체 보류 | 국민여행조사·원작성/재공표·판본·잠정치·2023 조사개편 | 비활성. 보관자료 재사용만 | 66개월 판본 전체의 웹 수치·차트·가공 결과 허용 범위 |
| KCTI 관광/여행 생산지수 | JSON 접근·비공개 가공 확인을 원응답 재배포 허락으로 확대하지 않음 | 공개 범위 미확정 | 공개 범위 미확정, 교차 설명 수치도 제외 | KCTI·관광/여행·2020=100·현재 JSON 판본·PDF 차이 | PR #78 수집기는 기본 비활성; 반복 자동 수집 미확정 | 해당 JSON의 공공누리/제3자 권리 및 공개 가공 허용 |
| 숙박업·항공운송업 사업체 종사자 | KCTI 재공표·MOEL 원작성. 재배포 범위 미확정 | 비공개 분석 확인, 웹 공개 미확정 | 이번에는 Rating에 합산하지 않으며 공개 교차 수치도 제외 | 사업체노동력조사·천 명·판본 차이. 피보험자/전체 관광고용과 구분 | 반복 수집 비활성 | 해당 판본의 공개 가공·차트·반복 접근 |
| 국내선 출발 운항·여객 | 공항통계 공개 화면과 엑셀 기능은 확인. 공동 통계 재배포 허용의 증거로 확대하지 않음 | 비공개 분석 확인, 공개 미확정 | 공개 교차 수치 제외 | KAC·국내선·출발·전국 범위·편/명. 좌석/고유 관광객 아님 | 반복 수집 비활성 | 공동 통계 가공 결과·재배포·반복 다운로드 허용 |
| 주요관광지점 평균 입장객 | 기존 보조 자료의 재배포 범위 미확정 | 공개 가공 범위 미확정 | 점수 입력 아님; 이번 공개 출력 제외 | 주요관광지점 입장객통계·명/지점·집계 범위 | 비활성 | 지점당 평균의 웹 수치·차트 공개 및 반복 수집 |

기관 확인은 기존 운영자 확인 정보다. 답변 원문·추가 공개 범위를 새로 확보했다고 보고하지 않는다. 이 표는 정책/이용 근거의 정리이며 기관 허가서나 법률 판단을 대신하지 않는다.

근거 URL:

- [KTO 저작권 보호정책](https://knto.or.kr/helpdeskCopyrightguide): 2026-12-06 재확인. 자료별 KOGL과 제3자 권리 구분, 유형별 조건·출처 표시. 기존 `macro_sources.json`의 KTO 통계 KOGL-0 근거를 유지하며 일반 정책만으로 타 자료를 승격하지 않음.
- [TOURGO 일반여행수입·지급](https://know.tour.go.kr/stat/koreaTourIncomeDis19Re.do): 기존 `macro_sources.json`·`operating_policy.json` 승인/이용조건 재사용. 재인증·재수집 없음.
- [국민여행조사 재공표 경로](https://datalab.visitkorea.or.kr/): 기존 C02/C06 판본별 권리 및 운영자 비공개 활용 확인 기록 재사용. 최근 판본의 자유 이용을 과거 전체에 소급하지 않음.
- [KCTI 저작권정책](https://www.kcti.re.kr/web/intropage/intropageShow.do?page_id=4c5529fca34a42939ffef7c67de46a40): 2026-12-06 재확인. 자료별 KOGL 범위 준수, 표시 없는 자료는 사전 협의. 홈페이지 정책만으로 제3자 원작성 통계 전체를 허용하지 않음.
- [KAC 공항통계](https://www.airport.co.kr/www/cms/frCon/index.do?MENU_ID=1250): 2026-12-06 재확인. 출도착·편/명·엑셀 기능은 확인되나 화면에 파생 결과의 공개 재이용 허용 근거는 확인되지 않음.
- [주요관광지점 통계 경로](https://data.kcti.re.kr/): 기존 자료와 범위 기록만 재사용.

## 2. 최소 확장

- `src/balanced_weather/public-contract.cjs`: 기존 runtime을 재호출해 판정한 뒤 allowlist로 투영. 별도 계산 엔진이 아니다. 현재 소스 근거가 있는 Inbound·Outbound만 허용 후보로 처리한다. Domestic은 `rights_pending`, 산업 교차 수치는 빈 배열. 입력의 `publication_approved`·임의 권리 문자열·캐시 결과로 범위를 확대할 수 없다.
- `schemas/balanced_market_weather_public_v1.schema.json` 및 `site/balanced-weather-contract.js`: 시장별 기준월·방향·강도·현재/역사적 Weather·원값/YoY·정의·단위·출처·잠정/정정·최신성만 허용한다. 미확인 시장은 원값뿐 아니라 점수·과거 결과도 비운다. schema는 문서/도구용이며 서버와 Reader는 동일 JS 검사기를 재사용한다. 새 Python 의존성은 없다.
- `src/macro/balanced_publication.py`: 기존 `weather_dispatch.authorize()`로 같은 GitHub 실행·주체·협업자 권한·정확한 검토본 및 후보 해시를 확인한다. 호스트가 제공한 저장소 밖 Phase04 runtime을 기존 store로 검증하고 입력 manifest를 승인 대상에 결합한다. 공식 Macro 어댑터 증거가 없는 대체 파일이나 합성 runtime은 실제 경로에서 허용하지 않는다. 부분 공개의 staging 입력은 KTO/TOURGO 네 계열만 있어도 되며, 보류한 Domestic·산업 자료를 GitHub에 추가 전달하도록 요구하지 않는다.
- 승인 후 `Request.prepare()`만 기존 `weather_release.seal()`과 동일 Signing Key를 재사용한 staging 바이트를 만들 수 있다. `verify_sealed()`는 seal·만료·현재 소스 이용조건·승인기간·39개월 입력 범위를 재검증한다. 기존 월간 아카이브와 VOL.01 seal을 재작성하지 않는다. 기존 권리 검사의 기본 두 지표는 그대로 두고, 검증된 Outbound 쌍을 명시적으로 선택할 수 있도록 확장했다. 한 시장의 권리 차단은 다른 적격 시장을 자동 차단하지 않는다. 새 승인 서비스·Trust pin·Secret·DB는 없다. `issued_at`은 승인된 staging의 발급시각이며 실제 배포 성공일을 생성하거나 확정하지 않는다.
- `site/balanced-market-weather-reader.js`: 기본 비활성 모듈. 자동 fetch·점수 계산·홈페이지 bootstrap 없음. 기존 Reader의 안전한 DOM 생성 함수를 공유한다. 서명 확인은 서버/Pages 경계의 책임이며 브라우저 계약 검사나 seal 문자열을 인증이라고 주장하지 않는다. 홈·상세는 읽기 결과 하나를 공유할 수 있다. 원본 seal은 보존한 채 현재 KST에서 오래된 Weather만 역사적 표시로 전환한다.
- 기존 승인 함수의 저장소명 두 비교만 `casefold()`로 수정했다. 실제 저장소명 `Serhankeem/Tourismnews`를 읽기 전용 GitHub 조회로 확인했다. 다른 저장소, 실행자 ID, 협업자 권한, 실행/후보 해시·유효시간 검증은 유지한다.

**비활성 경계:** 이번 PR은 staging Gate·계약·Reader 라이브러리까지다. 기존 월간 후보/Secret transport와 `runner`/Pages allowlist, 기존 홈페이지에 새 Reader를 자동 연결하지 않는다. 현재 운영 발행 경로는 새 kind를 계속 거부한다. `pipeline.json`의 정적 코드 allowlist에는 새 Reader/계약 JS 두 개만 명시적으로 추가했다. 실행 연결이나 공개 데이터 allowlist 확대는 없다. 실제 승인 전에 공개 자료가 생기지 않도록 실제 v2.1 후보/공개 JSON/승인 기록은 생성하지 않았다. 승인 전의 실제 데이터 검증과 합성 승인/출력 검증을 분리했다.

## 3. 검증 범위

실제 입력은 Phase05의 기존 검증 runtime과 불변 상위 Macro commit `e512db9e8cea5d43dec129df536d49472d35c26e`를 재사용했다. 실제 원본·manifest·수치 출력은 저장소 밖에 유지한다. 소스 요청과 추가 수집은 없다.

- 실제 비공개 계산: 세 시장의 기존 기준월·상대 강도·Weather를 재현했고, Domestic의 현재 Weather null을 유지했다. 수치와 실제 화면은 저장소 밖 비공개 검수 기록에만 보존한다.
- Gate는 합성 입력/합성 GitHub 응답/합성 키로 승인 누락·실행자 권한·원고/후보/입력 해시 변경·권리 철회·만료·출처/단위/기준월·미승인 값 누출을 검증했다. 실제 승인 API 호출이나 Secret 조회/변경 없음.
- Reader도 합성 결과로 홈/상세 동일 표시, Domestic 숫자 미노출, 시계 이동 시 현재 Weather 숨김, 만료·비공개 필드 거부 및 링크 보존을 검증했다.
- Phase06 홈페이지 비공개 통합 검증을 새 코드 기준으로 재사용한다. 현재 홈페이지/월간 발행물은 직접 수정하지 않는다.

테스트 실행:

```bash
python -m unittest discover -s tests -v
node --test tests/balanced-public-contract.test.cjs
# 브라우저 검증은 외부 격리 경로의 명시적 SYNTHETIC envelope가 필요:
node tests/balanced-public-reader.smoke.cjs /absolute/private/SYNTHETIC-envelope.json /absolute/private/result.json
```

전체 Python 회귀 868개를 통과했고, 마지막 시장별 권리 분기 추가 후 기존 월간 Gate 33개와 신규 Gate 13개를 재검증했다. Node 계약 검증 6개, 합성 Reader 브라우저 검증 6개, Phase06 비공개 홈페이지 통합 검증 41개(320/390/768/1440px·접근성 위반 0)를 통과했다. 실행 결과 및 실측 검수 기록은 최종 PR 설명과 비공개 검수 패키지에 기록한다. 원자료·실제 공개용 JSON은 PR에 넣지 않는다.

## 4. 공개 전환 최소 순서

1. **부분 공개 범위 선택:** 현재 근거로는 Inbound·Outbound를 우선 심사할 수 있다. Domestic·생산·고용·항공·관광지점 숫자/차트는 허용 근거 확보 전까지 보류한다. 비공개 분석 허용을 반복 문의할 필요는 없고, 공개 수치/가공 Weather 및 해당 판본·반복 수집 범위만 확인한다.
2. **최종 연결 PR 검수:** 기존 후보 transport에 새 kind의 비공개 입력 결합을 명시적으로 추가하고, 동일 dispatch 권한 확인을 호출하는 staging hook·`verify_sealed()`·공개 파일 allowlist를 연결한다. 기존 월간 파일/reader와 별도인 최소 feed만 허용한다. 실패 시 기존 Pages와 VOL.01을 유지하는 트랜잭션 경계를 사용한다. 새 워크플로나 승인 단계는 필요 없다.
3. **정확한 최종 결과 1회 승인:** 선택 시장·원고/검토본·입력·후보 해시를 고정해 사용자에게 제시하고 기존 GitHub 승인 경로로 발행한다. 승인 없이 원본 또는 새 Rating을 공개하지 않는다. 범위 미확정 시장은 해제하지 않는다.
4. **배포 경계 확인:** seal·권리·기간·allowlist 검증 후에만 별도 승인된 Production 전환을 진행하고 홈·상세·역사적 표시·VOL.01 무결성을 확인한다.

현재 권고는 **부분 공개 심사 진입 가능 / 전체 공개 및 운영 전환 보류**다. 기술 라이브러리의 검증 완료를 현재 홈페이지의 공개 승인 완료로 표현하지 않는다.
