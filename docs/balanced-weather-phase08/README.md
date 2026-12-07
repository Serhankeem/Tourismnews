# Phase 08 — Inbound/Outbound Feed 발행 연결

**준비 코드와 비공개 리허설 단계. 운영 전환/발행 승인이 아니다.**
PR #80 병합 main을 기준으로 기존 v2.1 엔진·단일 Dispatch 승인·Signing Key·Pages 트랜잭션을 연결했다. 새 수집기·DB·서비스·워크플로는 없다.

## 경로와 공개 범위

- 공개 허용 경로: `site/data/balanced_weather_feed.json` 하나. Feed v2의 `markets`는 승인한 `Inbound`/`Outbound`만 가진다. 하나만 승인할 수도 있다.
- 비공개 발행 이력: `collector_state/balanced_weather_releases.json`. 이전 **승인된 출력**과 결합 해시·Seal만 보존한다. 전체 입력·검토 원고·Runtime·원본 파일은 넣지 않는다. 기존 collector_state와 같이 Pages에서 제외되며 별도의 비공개 Git 저장소를 새로 만드는 것은 아니다.
- 원본 및 연구 입력은 저장소 밖에 보존한다. 후보 전달은 기존 `MARKET_WEATHER_CANDIDATE_B64` Secret을 재사용한다. 현 후보는 기존 48KiB 안전 한도 안에 들어간다. Signing Key 교체/신규 Secret은 필요 없다.
- 기존 월간 `market_weather_index.json`/`market_weather_archive.json` 및 VOL.01은 수정하지 않는다. Balanced 발행 권한으로 월간 파일을 바꿀 수 없고, 월간 발행 권한으로 Balanced 파일을 바꿀 수 없다.

| 포함 | 제외 |
|---|---|
| 선택 시장, 기준월·분석월, 방향·상대 강도·Weather, 원값·YoY·3개월 평균 YoY·개별 상대 강도 | Domestic **키 자체**, 산업 생산·숙박/항공 고용·국내선 운항/여객·관광지점 및 해당 과거 결과·차트 |
| 공식 출처 URL·기관·정의·단위, 잠정/정정 정보, 최신성, 고정 방법론 버전·한계 | 비공개 검토 원고·원장·입력 Manifest·전체 입력 이력·내부 ref·로컬 endpoint·API 키 |
| 승인된 staging 발급시각 `issued_at`, 유효기한·HMAC Seal | 실제 배포 성공일의 선행 확정, 승인 boolean만으로 발행을 허용하는 경로 |

KTO/TOURGO의 기존 근거만 재사용한다. TOURGO는 관측범위 **2021-01~2026-09**, 승인 유효기한 **2027-02-08 KST** 및 비상업·무료·무광고·출처 표시 조건을 그대로 검사한다. 원자료 이용 허용을 새 Weather 발행 승인으로 승계하지 않는다. 제외 자료의 기관 확인을 이번 발행의 추가 선행 과제로 만들지 않는다.

## 연결 동작

1. `release-input.cjs`가 기존 검증 Runtime에서 KTO/TOURGO 네 계열만 분리한다. 기존 공식 Macro 어댑터로 재검증하고 원래 행과 같음을 확인한다. 이 CAS 묶음은 전송용 증거 스냅샷이며 두 번째 운영 원장이 아니다.
2. `python -m src.macro.balanced_publication`은 **비공개** `review.md`, `candidate.b64`, 해시 요약만 만든다. 실제 공개 Feed·Seal·승인 기록을 만들지 않는다. 검토본은 기존 엔진 결과에서 생성한 사실표이며, 숫자/선택 시장/시점을 바꾸면 자동 검증이 실패한다.
3. 기존 Deploy의 SHA 입력 2개와 Candidate Secret으로 `weather_dispatch.from_environment()`가 새 후보 kind를 구분한다. 원래 GitHub 실행/실행자/협업자 권한/최초 attempt/정확한 코드·검토본·후보 해시 검사를 그대로 거친 뒤에만 비공개 Runtime을 복원한다.
4. 선택한 시장과 입력 Manifest를 재확인하고 v2.1을 재계산한다. 후보가 사용하는 39개월 원값·단위·잠정/정정 상태를 실제 트랜잭션의 승인된 Macro와 대조한다. 늦게 도착한 추가 월이 기존 계산창 밖에 있으면 허용하지만 사용한 과거 값이 달라졌으면 새 검토가 필요하다.
5. 승인된 출력만 기존 HMAC으로 Seal하고 disposable stage에 Feed/발행 이력을 쓴다. 정정 판본은 이전 발행본을 지우지 않고 추가한다. 같은 후보는 중복 발행하지 않으며 이미 더 최신 후보가 발행된 뒤 오래된 후보를 재생할 수 없다.
6. 신규 발행에서는 현재 Macro 수집 실패 상태도 거부한다. TOURGO의 수동 갱신 대기와 실제 실패는 구분한다. 정기 재조립은 이미 승인된 판본의 발급시각을 바꾸거나 수집 성공으로 새로 표시하지 않는다. 기존 데이터 저장·Pages 조립·배포 직전 Guard가 **항상** Seal·권리·기한·발행 이력·현재 원장 결합을 재검증한다. 정기 RSS/Deploy는 저장된 Seal을 사용하므로 후보·승인 파일을 매번 다시 넘기지 않는다. 실패 시 새 Pages로 교체하지 않는다.
7. 검증된 조립물에만 Feed 바이트 해시를 HTML에 넣는다. Reader는 해당 pin이 없으면 Feed를 요청하지 않고 기존 v1.1 화면을 유지한다. 이 pin은 이미 검증된 Pages의 바이트 일치 검사이며, 브라우저가 자체적으로 발행 승인을 인증한다는 뜻이 아니다.
8. Feed는 발행 분석월 기준의 동결 판본이다. `current_weather`도 그 분석월 기준이며, 현재 화면은 반드시 Reader의 현재 KST 최신성 필터를 적용한다. 홈·상세는 Reader 결과 하나를 공유한다. 3개월 제한을 넘으면 원래 발행판본을 바꾸지 않고 현재 Weather를 숨기고 역사적 관측으로 표시한다. 시계 변화 확인은 수집/네트워크 요청/Rating 재계산이 아니다. Feed 확인 실패 시 v2.1 값은 지우며 이전 v2.1 또는 다른 v1.1 점수로 조용히 대체하지 않는다. v1.1 원본 DOM과 계산기는 롤백을 위해 보존한다.

정기 수집이나 새 Feed의 자동 발행은 활성화하지 않았다. 신규/정정 데이터를 발행하려면 새 정확한 후보에 대한 기존 1회 승인이 필요하다. 이미 발행한 Feed의 단순 재배포에는 새 승인이 필요하지 않다.

## 비공개 검증

- 실제 검증 입력과 현재 data/live의 불변 커밋을 별도로 기록하고 사용한 네 계열의 39개월 계산창이 일치하는지 확인했다. 실제 수치·해시·화면은 저장소 밖 검수 패키지에만 보존한다.
- 실제 데이터는 비공개 Renderer로 검수했다. **실제 승인 없이 실제 공개 Feed 또는 실제 Seal을 생성하지 않았다.**
- 발행→저장→Pages→RSS 리허설은 명시적으로 합성한 값·GitHub 응답·Signing Key·로컬 bare Git을 사용했다. 실운영 인증·게시 성공이라고 보고하지 않는다.
- 승인/검토·후보·입력 변조, 제외 시장, Seal/이력/정정, 중복, 원장 변경, 오류 시 기존 Pages 보존, 기존 월간 파일 보존을 검증한다.
- 2026-12/2027-01 시계 이동, 만료, HTML pin 없음/불일치, 홈·상세 일치, 320/390/768/1440px, 키보드·접근성을 검수한다.
- 기존 Python 전체 회귀와 기존 월간 발행 테스트를 수행한다. 최종 건수/CI는 PR 설명 및 비공개 검수 기록에 기록한다.

```bash
python -m unittest discover -s tests -v
# 로컬에 실제 비공개 검수 서버와 별도의 합성 Pages 서버가 있을 때만:
node tests/balanced-feed-integration.smoke.cjs http://127.0.0.1:8799/ http://127.0.0.1:8800/ /absolute/private/review-directory
```

브라우저 검수의 실제 기대값 파일·원본·실행 결과·스크린샷은 Git 밖에 있다. 없는 자료를 샘플로 바꾸어 실측 성공이라고 표시하지 않는다.

## 최종 승인 이후 실행 순서 — 이번에는 실행하지 않음

1. PR 코드/CI와 비공개 검토본·PC/모바일 화면을 확인한다. 공개 범위는 Inbound/Outbound만이다. 사용자가 PR 병합 및 **정확한 검토본·후보**의 발행을 명시적으로 승인해야 한다.
2. 승인된 코드를 main에 병합한 후, 운영자는 기존 `MARKET_WEATHER_CANDIDATE_B64`에 승인된 `candidate.b64`를 등록한다. 내용을 채팅/로그에 출력하지 않는다. 기존 Signing Key는 유지한다.
3. 기존 **Deploy latest code with durable data** → **Run workflow**, branch `main`을 선택한다. `monthly_manuscript_sha256`에는 `review.json`의 **review_sha256**, `monthly_candidate_sha256`에는 **candidate_sha256**을 입력한다. 두 해시는 정확한 선택 시장·검토본·동결 입력을 결합하는 기존 1회 발행 승인이다. 새 Secret 값이나 승인 문자열을 입력하지 않는다.
4. 기존 Gate·data/live 트랜잭션·Guard가 성공한 경우에만 기존 Pages가 승인된 Feed를 전달한다. 실제 발행/배포 성공일은 성공 후 확인하며 이 준비 단계에서 생성하지 않는다.
5. 실패 run의 **Re-run은 금지**다(최초 attempt 검사). 원인과 저장/배포 상태를 확인한 후, 입력이 같으면 새 workflow_dispatch를 사용한다. 데이터 저장은 성공했고 배포만 실패했다면, 저장된 Seal을 검증하는 일반 Deploy(해시 입력 비움)로 재조립할 수 있다. 무결성/권리 오류는 우회하지 않는다.

분석월이 바뀌거나 사용한 39개월 값/통계 상태가 정정되면 후보와 검토본을 새로 준비해 승인받는다. 원본 Snapshot은 보존한다. TOURGO 허용기간을 자동 확대하지 않으며 2027-02-08 전에 기존 운영 정책에 따른 갱신/중단 결정을 한다.

롤백은 공개 데이터 전체 초기화가 아니라, Feed/이력 인식과 Gate·allowlist를 보존한 채 HTML의 새 Reader 연결만 해제해 v1.1 UI로 돌아가는 방식이다. 새 파일 형식을 모르는 과거 커밋을 통째로 배포하지 않는다. 승인된 월간 원고·Macro·발행 이력을 덮어쓰지 않는다. 운영 롤백·배포도 별도 사용자 승인 대상이다.

**추가 모델 연구나 새로운 시스템 개발은 필요하지 않다. 남은 것은 코드 검수/병합과 정확한 두 시장 결과물의 최종 발행 판단이다.**
