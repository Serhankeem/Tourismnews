# 목적 기반 Balanced Rating 웹사이트 통합 — 비공개 검수

상태: Draft / 미발행 / 미배포. 기존 v1.1과 VOL.01은 유지한다. 모델은 `international-relative-growth-momentum-v1.0-research.1`이며 PR #83의 계산 파일은 바꾸지 않았다. 한국 국제 관광 흐름의 상대적 성장 활력을 측정하며 산업 경기·국내관광·미래 전망을 대표하지 않는다. 종합 Weather는 생성하지 않는다.

## 최소 연결

기존 선택적 `data/balanced_weather_feed.json`, Pages 조립·바이트 pin, Dispatch 실행 권한 확인, SHA 결합, HMAC, 이력·정정 보존 경로를 재사용한다. 실제 Feed 파일은 이 PR에 포함하지 않는다. 승인된 새 Feed가 없으면 기존 v1.1 화면을 유지한다. schema 3 승인이 있을 때만 홈·상세가 같은 Reader 결과로 전환된다. v2.1 승인이나 candidate-02는 새 모델을 승인하지 않는다.

- `relative-public-contract.cjs`: 기존 엔진의 결과만 최소 공개 계약으로 투영. 최근 12개월 및 사실 기반 분석 원고를 함께 검토 대상으로 묶는다.
- `relative_publication.py`: 별도 candidate kind 및 envelope kind. 정확한 원고·모델/계약/Reader 구현·입력 manifest를 기존 GitHub 권한 확인에 결합한다. 새 승인 서비스·Secret·워크플로는 없다.
- `relative-rating-contract.js`, `relative-rating-reader.js`: 엄격한 필드 allowlist, 기준월·기한 검사와 기존 Macro 검증 상태 확인. 브라우저는 HMAC 승인 주체가 아니다. 서버 Gate와 Pages 조립이 발행을 검증하며 브라우저 pin은 이미 검증된 자산의 바이트 일치를 확인한다.
- `balanced-market-weather-feed.js`: 기존 슬롯과 동일한 단일 결과를 홈·상세에 전달한다. Macro 파일을 추가 다운로드하지 않는다.

## 공개 계약

4개 축의 원값·단위·정의·YoY·평활 YoY·상대점수·합성 기여·공식 출처·잠정/정정 상태, 실제 기준월/분석월, 모델 버전, 참조기간, 최근 최대 12개 점수, 승인 대상 분석 원고와 해석 한계만 포함한다. Domestic, 산업 자료, 구 B/연속형 비교, 전체 입력 이력, 비공개 원본·manifest·내부 ref·API 비밀정보·검토자 정보는 제외한다.

50은 고정한 참조 표본의 평균 비교점수이며 성장률 0% 또는 경기 중립이 아니다. 합성은 반올림 전 유리수로 계산한다. 전월 변화는 화면에 보이는 두 소수점 점수의 차이임을 명시한다. 표시된 기여의 반올림 합계에는 소수점 차이가 생길 수 있다.

TOURGO 수집·게시 범위 2021-01~2026-09 및 기존 허용 기한 2027-02-08을 재검사한다. 최근 12개 점수의 입력 합집합은 50개월이며 각 점수의 39개월 입력 모두를 현재 원장과 대조한다. 정정·누락·정의/단위/권리/health 불일치 시 발행을 거부한다. 발행 이후 원장이 달라지면 재승인 없이 새 점수로 바꾸지 않는다.

현재월과 관측월 시차가 3개월을 초과하면 현재 Rating은 null이다. 역사적 점수·차트·원값·리포트는 명시적으로 닫힌 역사적 관측 영역으로 이동한다. 이용기한 만료나 무결성 오류는 전체 표시를 유보하며 과거 v1.1 점수를 현재 값처럼 대신 표시하지 않는다.

## 실제 데이터 검증 범위

재수집 없이 기존 보관 Macro 증거를 사용했다. 상위 불변 ref는 `260d65d16826f9d4b8c4ebc77977787b72899c48`. KTO 2계열 각 70개월(2021-01~2026-10), TOURGO 2계열 각 69개월(2021-01~2026-09)이다. 기존 파일 해시와 검증된 원장을 재확인했으며 공식 XLSX 독립 재파싱을 새로 수행한 것은 아니다. 잠정·확정 미확인 고지는 유지한다.

2024-03~2026-09의 기존 31개 결과와 124개 축 점수를 변경 없는 정확 산술로 재현했다. 2026-09는 **47.68**이며 최근 12개월 투영값도 기존 연구 결과와 일치한다. 현재 빈티지 회고 분석이며 당시 정보 기반 백테스트가 아니다.

## 재현 및 검수

실제 자료는 Git 밖에 보관하며 승인·Seal 없는 비공개 검수본만 만든다.

```sh
node tools/relative_rating_preview/prepare.cjs EXISTING_EVIDENCE NEW_EXTERNAL_DIR KST_OR_UTC_TIMESTAMP
node tools/relative_rating_preview/server.cjs EXISTING_EVIDENCE NEW_EXTERNAL_DIR/preview 8799
PYTHONPATH=tests python -m unittest test_relative_publication
node --test tests/relative-rating-contract.test.cjs
```

서버는 loopback 전용이다. 실제 unsigned 검수 화면과 가짜 GitHub 권한·가짜 키로 만든 합성 Pages 리허설을 분리한다. 합성 성공은 실제 게시 승인이 아니다. 브라우저 smoke는 두 격리 서버(8799 실제 private, 8800 합성 Pages)를 대상으로 `node tests/relative-rating-integration.smoke.cjs EXTERNAL_OUTPUT`으로 실행한다.

검수 항목: 320/390/768/1440px 넘침, 실제 홈·상세 47.68 일치, 원값/출처, 키보드 링크·뒤로가기, axe WCAG A/AA, 2027-01 역사적 전환, 2027-02-09 기한 만료 차단, Feed 변조 차단, 콘솔 오류. 전용 Python 테스트는 권한 없는 실행·재실행·PR 실행·변조·원장 정정·이용조건·구 승인 재사용 차단 및 Pages 경계·VOL.01 보존을 검사한다.

## 공개 전 최소 순서

1. 이 Draft 코드와 비공개 화면 검수 후 사용자가 별도로 병합 여부 결정.
2. 병합된 정확한 코드·현재 승인 범위·검증 원장으로 새 비공개 candidate와 검토본 생성. 개발 중 candidate를 그대로 승인하지 않는다.
3. 수치·최근 추이·분석 원고·출처 전체와 candidate/review SHA를 사람이 확인하고 해당 판본의 게시를 명시적으로 승인. 기존 r2/r3 또는 candidate-02 승인 승계 금지.
4. 승인 후에만 운영자가 기존 Secret 전달 및 기존 보호된 새 workflow_dispatch 실행. 최초 실행·main/ref·GitHub 실행 주체/권한·2시간 유효성 검사를 그대로 적용한다. 실패 Run 재실행으로 승인 검사를 우회하지 않는다.
5. 기존 Gate가 현재 원장·권리·입력/구현 해시를 다시 검사한 뒤 Seal·Feed·이력을 생성하고 기존 Pages가 검증한다. 오류 시 기존 공개 사이트를 보존한다.

이 PR에서는 위 3~5단계를 수행하지 않는다. 롤백은 새 모델 Feed를 운영자가 승인된 기존 발행 경로로 철회한 뒤 이전 검증된 Pages 배포본을 복구하는 방식이다. 데이터 원장 강제 롤백이나 과거 점수의 현재 값 재사용은 하지 않는다. 새 Feed가 없는 코드 상태는 기존 v1.1을 유지한다.

## 로컬 검증 결과

- 전체 Python 899개 통과(추가한 dispatch 라우팅 검사까지 포함한 전용 12개도 별도 통과).
- 전체 Node 단위·계약·엔진 155개 통과.
- 31개월/124축 정확 산술 재계산과 기존 연구 core SHA 일치, 최근 12개월 투영 일치.
- 실제 미승인 candidate는 `manual_main_dispatch_required`로 복원·서명 이전 차단.
- 실제 원본/검수본과 스크린샷은 `/workspace/work/relative-rating-integration/`에만 보존하며 저장소에는 포함하지 않는다.
