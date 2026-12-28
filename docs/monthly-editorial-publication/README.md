# Monthly Editorial Publication Integration v1.0 — 미발행

5구획 전문과 월간 규칙 기반 생성기를 기존 Rating 발행 경로에 결합한다. 모델·가중치·원장·권리 범위·HMAC 알고리즘·GitHub 명시적 승인 검사는 변경하지 않는다. 실제 원고·입력·Candidate·스크린샷은 Git 밖에 보관하며 공개 저장소에는 넣지 않는다. 자동 승인/게시 및 새 스케줄러는 없다.

## 공개 계약과 Reader

기존 schema 3은 계속 읽는다. 새 schema 4는 같은 모델 결과·원값·12개월 추이에 `editorial`을 추가한다. Overall / Inbound / Outbound / Market Signals / Methodology 순서와 제목·부제·요약·소제목·모든 본문을 명시한다. Methodology만 접어서 표시한다.

`editorial`에는 문단 ID, 근거 ID, 공식 필드 경로, 전체 문단 coverage, 원고 SHA, 입력 내용 SHA, 모델/Reader/규칙 버전, 원고 revision·정정 연결을 포함한다. 근거 값은 중복 복사하지 않고 같은 Feed의 원값·YoY·평활 YoY·상대점수·단위·출처를 참조한다. 비공개 원장·내부 manifest·검토자·Secret은 공개 계약에 넣지 않는다.

`monthly-editorial-contract.js`는 구조·범위·필드 연결을 검증한다. 서버의 `monthly-editorial.cjs`는 원고/입력 SHA와 등록 규칙을 재검증한다. 공개 Reader는 승인된 문자열을 text node로만 표시한다. 브라우저가 새 원고나 Rating을 계산하지 않는다. 인증은 기존 서버 Gate/HMAC 및 Pages 조립이 담당하고, 브라우저는 이미 검증된 Feed의 HTML pin·계약·현재 Macro 상태를 확인한다.

## 동일 Candidate에 결합

기존 `private_relative_rating_release_candidate`의 version 2를 사용한다. 별도 서비스·Secret·워크플로를 만들지 않는다. Candidate는 입력 bundle·전체 원고·구현 SHA·검토본 SHA를 가진다. 중복된 검토본 텍스트를 Candidate에 다시 담는 대신, 정확한 전체 검토본을 매 실행마다 재구성해 승인된 Review SHA와 대조한다. 기존 48 KiB Secret 운반 상한과 2 MiB 복원 상한을 유지한다. 바이트 상한 초과는 차단하며 임의로 늘리지 않는다.

`issued_at`은 승인 실행 시각이므로 원고 입력 비교에서만 제외한다. 기준월·분석월·점수·추이·단위·수정 상태·모든 문장은 제외하지 않는다. 최종 Review에는 실제 발행시각을 제외한 전체 계약이 들어간다. GitHub 실행/권한·main/ref·최초 시도·Run title의 Candidate/Review 두 SHA·2시간 실행 유효성 검사는 원래대로 수행한다. transport 복원은 권한 확인 이후다.

원고·문단·근거·Reader가 달라지면 SHA와 재구성 검토본 대조가 실패한다. 이전 v2.1/candidate-02·schema 3 후보의 승인으로 schema 4 전문을 공개하지 않는다. 기존 발행 이력과 VOL.01은 그대로 둔다.

## 월간 운영 흐름 — 현재는 Candidate까지만

| 단계 | 구현/재사용 | 실패 시 |
|---|---|---|
| 공식 통계 검증 | 기존 Runtime의 공식 Macro·archive·config·health 대조 | 유지값을 신규 성공으로 표시하지 않고 차단 |
| 권리·기간 | 기존 KTO/TOURGO collection/publication 조건·유효기한 | Candidate 생성 거부 |
| Rating | 변경 없는 목적 기반 엔진·예상 공통월 | 결측·정의·39개월 이력 불충족 차단 |
| 12개월 추이 | 기존 엔진으로 12개 월 계산, 입력 합집합 50개월 | 없는 월을 채우지 않고 차단 |
| 문안 | 외부 Golden 전문 또는 등록된 규칙 생성기 | 자유 문안은 자동 규칙으로 위장할 수 없음 |
| Fact Check | 필드·단위·기간·전체 coverage·해시·규칙 재생성 대조 | 전체 Candidate 차단 |
| 발행 적격성 | 3개월 최신성·권리·정정/중복 검사 | 오래된 자동 후보/이전 월 재발행 거부 |
| Candidate | 비공개 review.md / review.json / candidate.b64 | 상한 초과·불일치 차단 |
| 승인·게시 | 기존 명시적 수동 Dispatch만 지원 | 승인 없으면 복원·Seal·발행 불가 |

반복 실행의 추적은 비공개 `readiness.json`과 입력·원고·구현·검토본 해시로 남긴다. 이 기록의 성공 플래그는 발행 권한이 아니다. 실패는 안전한 오류 코드와 `blocked`, 자동 승인/게시 false를 남긴다.

## 재현 명령 — 실제 발행 없음

```sh
# Golden: 기존 원고의 모든 문장·근거와 동결 내용을 검증 후 새 unsigned 후보
python -m src.macro.relative_publication --runtime EXTERNAL_RUNTIME --output NEW_EXTERNAL_OUTPUT --editorial GOLDEN_JSON --editorial-source ORIGINAL_PRIVATE_PROJECTION --at TIMESTAMP

# 월간 규칙 기반 후보: 승인/게시를 실행하지 않음
python -m src.macro.relative_publication --runtime EXTERNAL_RUNTIME --output NEW_EXTERNAL_OUTPUT --generate-editorial --at TIMESTAMP
```

Golden 입력은 PR #85 비공개 파일을 사용한다. 출처 payload의 발행시각 외 내용이 새 계산과 다르면 그대로 승격하지 않는다. 새로운 월에는 그 월 자료로 규칙 문안을 생성하고 사람이 검토한다. 외부 Golden 파일과 자동 생성 문안을 같은 것으로 표시하지 않는다.

`--previous-private-review`는 이전 unsigned projection의 중복/정정 사전 점검이다. 이 파일은 승인 근거가 아니다. 실제 발행 경계는 기존 HMAC으로 검증된 이력을 별도로 읽어 검사한다. 같은 Candidate는 idempotent no-op, 다른 후보의 같은 월은 원고 revision 증가·직전 원고 SHA·정정 사유를 요구한다. 이전 월로 되돌아가는 발행과 schema 4에서 구 계약으로의 조용한 축소는 거부한다. 같은 월의 schema 3→4 전환도 명시적 human revision/이전 내용 SHA가 필요하다.

정정 후보는 `--revision e2 --supersedes PRIOR_MANUSCRIPT_SHA --correction-note TEXT`를 함께 사용하고 새 Review/Candidate를 수동 승인해야 한다. 기존 기록을 덮어쓰지 않는다.

## 검증 범위의 한계

규칙 생성 문장은 등록된 결정적 문장과 필드만 허용하며, 해시를 다시 계산해도 자유 문장·인과·전망을 끼워 넣으면 규칙 대조가 실패한다. 단위·정의·권리·기간·현재 빈티지의 수치 일치는 기존 공식 원장 검증을 재사용한다.

사람이 쓴 Golden Sample은 원문 전체 보존·근거 연결·입력 일치를 검증하지만, 문장의 경제적 타당성을 일반 NLP 도구로 입증했다고 주장하지 않는다. 그 의미 검수는 사람이 새 Review 전문을 읽고 수행한다. 자동 승인 적격으로 승격하지 않는다. 50은 고정 참조 표본의 평균 비교점수이며 경기 중립/성장률 0%가 아니다.

현재 TOURGO 기간 2021-01~2026-09·유효기한 2027-02-08을 유지한다. 2027-01에 같은 9월 자료가 남으면 자동 신규 후보 생성은 최신성으로 차단된다. 이미 승인된 과거 관측의 Reader는 기존 규칙대로 현재 Rating을 null로 전환하고 역사적 영역에 보존한다. 기한 만료는 전체 표시를 차단한다.

## 발행 전 남은 순서

Draft 검수·병합 여부 결정 → 병합 코드/현재 원장으로 새 unsigned Candidate 및 전체 Review 생성 → 수치·5구획 전문·차트·원고/Reader SHA 검수 → 해당 두 SHA에 대한 별도 명시적 게시 승인 → 운영자가 기존 보호된 새 Dispatch 실행. 이번 PR은 이 순서 중 비공개 생성·검증까지만 수행한다.

[자동 승인 정책 후보](AUTOMATIC-APPROVAL-PROPOSAL.md)는 설계안이며 실행 코드가 읽는 정책이나 실제 권한이 아니다.

운반 용량은 월별 입력·원고 분량에 따라 달라진다. 현재 후보가 상한에 가깝더라도 근거를 누락하거나 검증·상한을 완화하지 않는다. 향후 상한 초과는 자동 중단 조건이며, 해당 시점에 보존 원장을 바꾸지 않는 최소 입력 스냅샷 전달 방식을 별도로 검수해야 한다. 현재 월간 영구 자동 갱신이 무조건 보장된다고 주장하지 않는다.
