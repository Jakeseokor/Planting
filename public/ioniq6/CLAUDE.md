# 아이오닉6 차계부 — 개발 메모

`public/ioniq6/index.html` 단일 파일(HTML+CSS+JS) + 선택 파일 `sw.js`(오프라인 캐시). 빌드·설치 없이 더블클릭으로 열린다. Vite 빌드 시 `/ioniq6/`로 복사된다.

## 아이폰 홈 화면 앱
- `index.html` 안에 iOS 메타 태그와 180×180 PNG `apple-touch-icon`(data URI)을 둔다(iOS는 SVG 아이콘 미지원).
- `sw.js`(같은 폴더)는 http/https로 열렸을 때만 등록하는 오프라인 캐시. 페이지를 캐시에서 바로 보여주고 뒤에서 새 버전을 받는다(다음 실행 때 반영). 캐시 구조를 바꾸면 `CACHE` 이름의 숫자를 올린다. `index.html`은 `sw.js` 없이도(file://) 동작해야 한다.
- 기기별 화면 설정(설치 안내 닫기)은 `ioniq6-ledger.ui` 키. 백업에 넣지 않는다.
- 아이폰에서 백업 파일 저장은 `navigator.share`(파일 공유 → '파일에 저장'), 그 외는 다운로드.

## 규칙
- 외부 라이브러리·CDN·웹폰트 금지. 차트는 직접 그린 인라인 SVG.
- 사용자 입력은 화면에 넣기 전에 반드시 `esc()`를 거친다(템플릿 문자열 안의 모든 문자열 값).
- 날짜는 로컬 달력 날짜 → 정수 '일 번호'(`dn`, `parseD`, `fmtD`)로 다룬다. `toISOString` 금지.
- `alert/confirm/prompt` 금지. 알림은 `toast()`, 삭제는 `arm()` 2단계 버튼 + 6초 되돌리기.
- 수정 후 `node scripts/test-ioniq6.cjs` 실행(탭 7개, 390/1200px 가로 넘침, 다크 모드, 콘솔 오류, 입력·경고·삭제·되돌리기, 이스케이프, 보간, 타이어·정비 계산, 가져오기, 깨진 데이터, 아이콘, 아이폰 설치 안내, 오프라인).

## 데이터 (localStorage `ioniq6-ledger`)
```js
{
  settings: { buyDate:'2023-04-01', goalKm:300000, unitPrice:340, tireStartKm:0, theme:'auto'|'light'|'dark' },
  logs: [
    // 공통: id, kind, date('YYYY-MM-DD'), km(계기판|null), memo
    { kind:'charge', kwh, cost /*비우면 저장 시 kwh×unitPrice*/, place:'집 완속'|'공용 완속'|'급속'|'초급속', eff /*계기판 전비|null*/ },
    { kind:'odo', soh /*%|null*/ },
    { kind:'service', item /*ITEMS id | tread | tire_new | etc*/, cost, shop, mm /*tread*/, brand /*tire_new*/ },
  ]
}
```
- 처음 실행 시 기준점 기록 `seed-base`(2026-12-06, 81,701km, odo)를 넣는다. 구입일 0km는 `settings.buyDate`에서 자동으로 쓴다.
- 키 이름과 필드 이름은 바꾸지 않는다. 읽을 때 `normLog`/`normSettings`로 정리하고, JSON이 깨졌으면 `ioniq6-ledger.corrupt.<시각>`에 보관 후 새로 시작한다.
- 새 타이어(`tire_new`) 기록을 저장하면 `settings.tireStartKm`을 그 km로 바꾼다(기존 값보다 크거나 같을 때).

## 코드 구조 (스크립트 순서)
1. 상수: `BASE`, `DEF_SETTINGS`, `PLACES`, `ITEMS`(정비 항목·주기, `est`=주기 추정, `cool`=냉각수 특수 규칙), `EXTRA`, `TABS`
2. 유틸·날짜 함수, `load/persist/normLog/normSettings`
3. 계산: `derive()`(주행거리 점 목록 `D.pts`, 현재 km `D.cur`, 하루 평균 `D.kpd`), `kmAt(t)` 선형 보간, `agg(a,b)` 기간 합계, `charges()` 전비, `maint(item)` 다음 정비, `tireInfo()`
4. 차트: `barChart`, `lineChart`, `goalChart`
5. 탭 렌더: `renderLedger/Dash/Charge/Odo/Tire/Maint/Set` → `render()`
6. 입력: `openForm/saveForm`(+ 기록 창), `saveQuick`(빠른 입력), `saveSettings`, 백업 `download/copyBackup/importText`
7. 이벤트 위임: `data-act` 속성으로 클릭 처리

## 계산 규칙
- 주행거리 점: 구입일 시작 0km, 각 기록은 그날 끝(일 번호+1)의 계기판 값. 같은 날은 최댓값, 줄어드는 값은 앞 값 유지. 기간 주행 = `kmAt(끝) − kmAt(시작)`. 마지막 기록 이후는 늘지 않는다.
- 기간 전비 = 주행 ÷ 충전량(1~15km/kWh 범위 밖이면 '-'). 충전 기록 전비 = 계기판 값 우선, 없으면 (이번 km − 직전 충전 km) ÷ 이번 kWh.
- 정비 다음 예정: 최근 기록 + 주기(km/개월). 기록 없으면 현재 km·오늘 이후 첫 배수(추정 표시). 냉각수는 최초 20만km/10년, 이후 4만km/2년. 상태: 지남(≤0) / 임박(1,000km 또는 30일 이내) / 여유. 'km 또는 날짜 중 먼저'는 하루 평균 주행으로 km를 날짜로 환산해 비교.
- 타이어 수명: 최근 트레드 측정으로 (8−mm)/주행 = 마모율, 3mm까지 수명. 측정 없으면 45,000km(추정).

## 향후 과제
- 기기 간 동기화(현재는 브라우저별 저장 + 수동 백업)
- 정비 주기 '추정' 항목을 취급설명서 원문으로 재확인
- 충전 기록 CSV 내보내기, 충전소별 단가 통계
- 타이어 장착 km를 새 타이어 기록 수정·삭제 시 자동 재계산
- 겨울/여름 전비 비교, SOH 추이 그래프
