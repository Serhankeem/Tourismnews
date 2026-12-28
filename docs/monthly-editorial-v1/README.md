# Monthly Editorial Refinement v1.0 — 비공개 검수

모델 계산·수치·원장·Gate·권리 범위·VOL.01은 변경하지 않는다. 기존 Reader의 차트에 월·0~100 축·50점 점선을 추가하고 게이지를 중립적인 딥블루로 표시한다. 정확한 수치표를 유지하며 좁은 화면의 그래프는 키보드로 가로 이동한다. 그래프 좌표는 표시용이며 모델 점수를 재산정하지 않는다.

[Editorial Guideline v1.0](EDITORIAL-GUIDELINE.md)은 매월 재사용하는 기준이다. 실제 Golden Sample 원고·Fact Check·비교표·스크린샷은 Git 밖에만 보관한다. 이 저장소는 공개이므로 Draft PR도 비공개 전달 수단으로 간주하지 않는다. PR에는 실측 미승인 원고·JSON을 넣지 않는다.

## 비공개 Preview

기존 홈페이지·Reader·Macro 검증 상태·loopback 서버를 재사용한다. 새 모듈은 수집·모델 계산·발행 승인 기능이 없다. 외부 파일의 원고를 다음 구조로 읽는다.

- kind=`private_monthly_editorial_draft`, private_only=true, publication_approved=false.
- editorial_status=pending, publication_status=not_requested.
- 동결된 기존 schema 3 payload 전체의 SHA-256에 결합한다. 문장별 근거 필드는 정확한 값과 경로를 보존한다.
- Overall / Inbound / Outbound / Market Signals / Methodology 5구획. 마지막 구획만 접어서 표시한다.
- 원고 파일 경로는 저장소 밖이어야 한다. 원자료·권리·무결성 오류 시 원고와 점수를 숨긴다. 최신성이 초과되면 원고도 역사적 관측 영역 안에 둔다.

```sh
node tools/monthly_editorial_preview/server.cjs EXTERNAL_MACRO_EVIDENCE EXTERNAL_UNSIGNED_PREVIEW EXTERNAL_EDITORIAL_JSON 8799
```

127.0.0.1 전용이다. 기존 `/private/rating-b`와 새 `/private/editorial.json`은 비공개 서버 안에만 존재하며 공개 Feed 경로로 복사하지 않는다. `check.cjs`의 사실 연결 검사는 편집 승인·경제적 해석 검증을 대신하지 않는다. 문장을 text node로 표시해 임의 HTML은 실행하지 않는다.

## 기존 Candidate 영향

기존 Candidate와 Review는 바이트를 바꾸지 않고 보존한다. Reader 구현이 변경되므로 기존 Candidate의 구현 결합값과 새 코드의 결합값은 달라진다. 기존 Gate는 이를 거부하며 완화하지 않는다. 새 Golden Sample은 **편집 초안**이며 Gate용 Candidate 또는 Review가 아니다. 이번에 새 승인용 candidate.b64·Seal·공개 Feed를 생성하지 않는다.

사용자 원고 검수 후 다섯 구획 전체가 공개 계약·Reader·검토본에 함께 결합되는지 확인하고 새 Candidate/Review SHA를 생성해야 한다. 현재 계약의 title/summary/evidence만으로 이 원고 전체가 이미 결합됐다고 주장하지 않는다. 실제 발행에는 해당 새 판본의 별도 명시적 승인이 필요하다.

## 검증

기존 모델·발행 Gate 회귀에 더해 차트 표시 좌표/축, 근거 변경·누락 차단, 비공개 파일/Host 경계, 문자열의 안전한 렌더링, PC·모바일 및 접근성 검사를 수행한다. 공개 조립의 allowlist에는 비공개 editorial 도구가 추가되지 않는다. 향후 월별 분석의 경제적 타당성과 최종 문체 판단은 사람 편집자가 확인한다.
