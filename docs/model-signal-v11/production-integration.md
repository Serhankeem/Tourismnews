# Model Signal v1.1 홈페이지 연결 — 검수 후보

최신 main `3cf03967`(PR #73 병합)을 기준으로 기존 홈·관광시장 모델 화면의 한 계산/두 렌더 구조에 연결했다. 실제 운영 적용은 이 Draft PR의 별도 병합·배포 승인 후에만 가능하다. 새로운 모형·수집원·승인 서비스는 추가하지 않았다.

## 계산과 단일 결과

- `site/market-signal-v11.js`: PR #73의 **예상 공통월=min(각 최신 관측월)**, 그 월의 실제 관측 존재, 39개월 연속성·최대 3개월 시차·TOURGO 2021-01~2026-09 범위를 브라우저/Node 공통 순수 모듈로 옮겼다. 이전 공통월로 후퇴하지 않는다. 모델 버전은 `model-signal-v1.1.0`이다.
- `site/market-signal-model.js`·`market-signal-registry.js`의 v1.0은 **바이트 그대로 보존**했다. BigInt 유리수·3개월 평활 YoY·직전 24개월 중간순위·50:50·25/50/75 구간을 그대로 호출한다.
- `src/model_signal/v11.cjs`는 독립적인 예상 SHA를 검사한 뒤 같은 공통 모듈을 호출하는 연구용 래퍼다. 기존 고정 스냅샷 검증 기능을 보존하되 운영에 그 고정 SHA를 사용하지 않는다.
- `site/market-signal.js`: `MacroMonitor.database`의 동일한 검증 객체/해시/분석월에는 결과를 재사용한다. 홈과 상세가 별도로 계산하지 않는다. 기준월·버전·각 최신월·공통월 선정 이유는 실제 결과에서 생성한다.

## 원장 무결성과 자동 갱신 경계

기존 파이프라인의 `validate` → `verify_public`(뉴스·Macro 원장 projection·월간 Publication Gate 포함) → 공개 파일 복사 → 재검증/복사 해시 일치 확인을 **유지**한다. 그 뒤에만 `src/pipeline/macro_integrity.py`가 조립된 HTML의 `macro-snapshot-sha256` meta에 해당 Macro 원본 바이트의 SHA-256을 넣고 기존 원자적 Pages 승격을 수행한다. marker가 없거나 중복이면 기존 Pages를 대체하지 않는다. `data/live`·공개 JSON·월간 원고를 쓰지 않는다.

브라우저는 기존 `macro.js`가 이미 받은 Macro 응답 바이트를 한 번 해시하고 Pages HTML의 검증 메타데이터와 비교한다. 최초 정상 로드는 Macro 요청 1회다. 기존 5분 갱신에서 원장이 바뀌어 이전 HTML의 핀과 다르면 **최신 HTML만** no-store로 확인하여 새 조립의 핀을 읽는다. Macro를 중복 요청하지 않는다. 바이트 검증과 기존 통계/금융 쌍 계약 검사를 통과한 새 객체를 동결한 뒤에만 데이터베이스를 교체한다. 월별 갱신·정정마다 새 핀을 사용한다. 캐시가 섞이거나 새 핀을 확인할 수 없으면 모델을 유보하고 다음 정상 갱신에서 복구한다.

**이 체크섬은 인증·전자서명·새 승인 증명이 아니다.** 신뢰 근거는 기존 권리/원장/Publication Gate를 통과한 Pages 조립과 HTTPS 동일 출처다. 내려받은 해시를 자기 자신과 비교하는 방식이 아니다. HTML과 데이터/코드를 모두 제어하는 공격자를 이 체크섬만으로 탐지한다고 주장하지 않는다. 실행 중 DOM/HTML 핀은 새로운 승인 기록도 아니다. 외부 원장이나 승인되지 않은 임의 출처로 변경하지 않는다.

불완전·변조 응답은 기존 Macro 관측/차트를 보존하되 **모델의 양쪽 점수와 날씨는 즉시 유보**한다. 이전 62.50점을 현재 결과처럼 표시하지 않는다. 정의·단위·출처·승인기간·결측·분모·시차 오류도 유보한다. 최신월 불일치 자체는 실패 사유에서 제거하고 선정월 누락을 명시한다. 자료에 값이 없으면 0·보간·이월·단일 계열 100% 재가중을 하지 않는다.

## 실제 스냅샷 및 검증 한계

11월 27일 `e1cdee16`과 재개 후 11월 30일 최신 [`17f245486ac4cc2c9e072e626ad8e3b4752e42e4`](https://github.com/Serhankeem/Tourismnews/tree/17f245486ac4cc2c9e072e626ad8e3b4752e42e4)의 공개 원장을 읽기 전용으로 확보했다. 이전 스냅샷은 보존했다. 11월 30일 Macro 바이트 SHA-256은 `4742bc169e0a296eb4e5d49fd2a6185508fbfa802bc34865afca3846b9ed2d4d`다. 생성/수집시각 갱신으로 앞선 스냅샷의 SHA와 다르지만, 두 스냅샷 모두 2026-11 분석에서 **2026-09 / 62.50 / 구름 조금**이다. 방한객은 자동 수집 KTO XLSX 70개월(2021-01~2026-10), 수입은 수동 TOURGO 원본 69개월(2021-01~2026-09)이다. 전체 공개 Macro는 9개 계열·628개 관측이다.

실제 최신 공개 Macro의 `indicators`와 `tourism_balance`는 해당 비공개 Macro 원장에 현재 정책을 적용한 projection과 정확히 일치했다. VOL.01 및 원래 공개 파일 바이트를 변경하지 않았다. HTML·모델 코드만 바뀌는 로컬 검수 자료는 저장소 밖에 보존했다.

**실제 전체 gated Pages 조립은 이 환경의 `MARKET_WEATHER_SIGNING_KEY` 부재로 `monthly_signing_key_required` / `monthly_publication_gate_rejected`에서 차단됐다.** Secret을 복사·출력·생성·교체하거나 이 게이트를 건너뛰지 않았다. 따라서 실제 스냅샷 UI 검수는 이미 공개된 파일의 로컬 읽기 전용 미러이고, 전체 운영 발행 검증 성공이라고 표현하지 않는다. 전체 조립·롤백·Publication Gate 검증은 별도의 기존 합성 승인/합성 자료 테스트에서 수행한다.

## 검증 및 재현

```bash
cd /workspace/tourismnews
python -m unittest discover -s tests -v
node --test tests/model-signal.test.cjs tests/model-signal-registry.test.cjs \
  tests/model-signal-v11.test.cjs tests/model-signal-v11-parity.test.cjs
# 이미 조립된 Pages의 로컬 전용 미리보기 URL을 지정한다.
TOURISM_TEST_URL=http://127.0.0.1:8098/tourismnews \
  node tests/model-signal-v11-integration.smoke.cjs
```

순수 함수 parity는 브라우저 VM(crypto/Buffer/require 없음)과 Node 래퍼 양쪽에서 정상·각 계열 선행·예상 공통월 누락·39개월 결측·승인기간 초과·정정·정의/단위·시차를 대조한다. v1.0 회귀도 유지한다. 브라우저 테스트는 320/390/768/1440px, WCAG A/AA+2.1 AA, 키보드, 홈/상세 일치, 직접 링크/새로고침, 5분 타이머 갱신·핀 교체·정정·해시 불일치·이전 Macro 보존·모델 유보·복구를 검사한다. 가상 정정/갱신/누락 사례는 격리된 복사본 응답과 합성 핀으로만 시험하며 실제 원장 정정이나 게시 승인이 아니다.

## 병합·운영 적용 전 확인

새 Secret/권한/워크플로 설정은 없다. 기존 `.github/workflows/pipeline.yml`이 이미 `MARKET_WEATHER_SIGNING_KEY`를 수집·조립·배포 경계에 주입하는 구조를 유지한다. 기존 Secret과 승인 범위가 유효해야 실제 조립이 성공한다. 로컬에서 단순 `site/`만 서빙하면 핀이 비어 있어 모델은 유보한다. 검수/운영 모두 조립된 Pages를 사용해야 한다.

승인 후 병합하면 기존 정기/자동 Pages 경로가 새 UI와 snapshot 핀을 같이 조립한다. HTML/JS만 수동 배포하거나 Macro JSON만 임의 복사하지 않는다. 기존 pipeline artifact 무결성·main/data ref 확인과 월간 발행 게이트는 그대로다. 이 PR에서는 수동 Actions·실제 배포·VOL.01 재발행을 실행하지 않는다.

롤백은 이 통합 PR 전체를 되돌려 HTML·loader·static allowlist·조립 변경을 함께 복원하고, 보존된 v1.0으로 같은 기존 파이프라인에서 재조립하는 방식이다. 데이터 원장/승인을 과거로 돌리지 않는다. v1.0은 최신월이 다르면 원래 정책대로 유보할 수 있다. 실패한 새 조립은 기존 공개 Pages를 교체하지 않으며 기존 원자적 승격/복원 테스트를 유지한다.
