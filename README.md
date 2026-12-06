# 초록 친구 – 실내 화초 가이드 (iPad PWA)

그림과 짧은 설명만 보고 실내 화초 15종을 따라 키우는 iPad용 웹앱입니다.
Safari "홈 화면에 추가"로 설치하면 비행기 모드에서도 모든 화면이 열립니다.

```bash
npm install
npm run dev      # 개발 서버 (일러스트 모아 보기: #/gallery)
npm run build    # dist/ 생성 (서비스 워커 포함)
npm run preview  # 빌드 결과 확인
npm run format   # 코드 서식 정리
```

- 화초 데이터: `src/data/plants.ts` (형식: `src/data/types.ts`)
- 문제 해결 데이터: `src/data/troubles.ts`
- 일러스트: `src/components/illustrations/` (viewBox 0 0 200 200, 공통 도구 `kit.tsx`)
- 내 화초 기록: 기기 안 IndexedDB (막힌 환경에서는 localStorage)

## 배포

주소가 `#/plant/...` 형태(HashRouter)이고 빌드 결과가 상대 경로라서, 아래 두 방법 모두 설정 파일 없이 동작합니다.

### claude.ai 아티팩트 (지금 공개 중인 웹 버전)

```bash
npm run build:artifact   # dist-artifact/planting.html (JS·CSS를 넣은 단일 파일)
```

- 서비스 워커를 쓸 수 없는 환경이라 PWA 기능(홈 화면 설치·오프라인)은 빠지고, 화면 이동은 주소 대신 앱 안에서 처리합니다.
- 내 화초 기록은 보는 사람의 브라우저에 따로 저장됩니다.
- **새 화초 추가**: 편집 권한이 있는 사람에게만 "+ 새 화초" 버튼이 보입니다. 이름을 넣으면 AI(claude.ai)가
  기존 화초와 같은 형식으로 정보를 만들고, "도감에 추가"를 누르면 페이지가 그 화초를 담아 새 버전으로 다시 게시됩니다.
  추가한 화초는 페이지 안 `<script id="custom-plants">` 블록에 들어 있으므로, 코드를 고쳐 다시 게시할 때는
  게시된 최신 버전에서 이 블록을 가져와 합쳐야 추가한 화초가 지워지지 않습니다.

### A. GitHub Pages (무료, 이 저장소에 준비됨)

`master` 에 push 하면 GitHub Actions 가 빌드해서 결과를 `gh-pages` 브랜치에 올립니다.

1. 첫 배포가 끝나 `gh-pages` 브랜치가 생기면, 저장소 **Settings → Pages → Build and deployment** 에서
   **Source: Deploy from a branch**, **Branch: `gh-pages` / `(root)`** 로 저장합니다.
2. 1~2분 뒤 주소: **https://jakeseokor.github.io/Planting/**
3. 이후에는 `master` 에 push 할 때마다 자동 배포됩니다. (수동 실행: Actions → Deploy to GitHub Pages → Run workflow)

### B. Vercel

1. https://vercel.com 에 GitHub 계정으로 로그인 → **Add New → Project** → `Planting` 저장소 **Import**.
2. Framework Preset 이 **Vite** 로 자동 선택됩니다(Build `npm run build`, Output `dist`). 그대로 **Deploy**.
3. 발급된 `https://<프로젝트>.vercel.app` 주소를 씁니다. 이후 push 할 때마다 자동 배포됩니다.

## iPad에 설치하기

1. iPad **Safari** 로 배포 주소를 엽니다. (Chrome 등 다른 앱은 홈 화면 앱 설치가 제한됨)
2. 주소창 옆 **공유(□↑) → 홈 화면에 추가 → 추가**.
3. 홈 화면의 **초록 친구** 아이콘으로 한 번 열고, 인터넷이 켜진 상태로 **10초쯤** 둡니다(앱 전체를 기기에 저장하는 시간).

### 오프라인 확인 방법

1. 제어 센터에서 **비행기 모드** 켜기 (Wi-Fi도 꺼졌는지 확인).
2. 홈 화면 앱을 완전히 닫았다가(앱 전환기에서 위로 밀기) 다시 엽니다.
3. 화초 도감 → 아무 화초 상세, 문제 해결 → 아무 증상, 내 화초 등록까지 열리면 성공입니다.

### 알아 둘 점

- **내 화초 기록은 홈 화면 앱 안에 따로 저장됩니다.** Safari 탭에서 등록한 기록은 홈 화면 앱에 보이지 않으니, 설치 후 홈 화면 앱에서 등록하세요.
- 앱을 지우면 기록도 함께 지워집니다.
- 새 버전을 배포하면, 인터넷이 켜진 상태에서 앱을 한 번 열었다가 **다시 열 때** 반영됩니다.

## 아이오닉6 차계부 (충전·주행·정비·타이어 기록, 별도 앱)

`public/ioniq6/index.html` 단일 파일(+ 오프라인 캐시 `sw.js`). 빌드하면 **https://jakeseokor.github.io/Planting/ioniq6/** 에서 열립니다.
iPhone Safari → 공유 → 홈 화면에 추가 → 홈 화면의 **차계부** 아이콘으로 실행(한 번 연 뒤에는 오프라인 동작).
자세한 사용법은 `public/ioniq6/README.md`.

## 타이어 수첩 (전기차 타이어 교체·위치교환 기록, 별도 앱)

`public/tire/index.html` 단일 파일. 빌드하면 그대로 복사되어 **https://jakeseokor.github.io/Planting/tire/** 에서 열립니다.
iPhone/iPad Safari → 공유 → 홈 화면에 추가. 데이터는 그 기기의 localStorage에만 저장되므로 설정 탭에서 가끔 백업(JSON)을 내보내세요.

- 규칙: 신품은 항상 앞 → 앞 4만 km → 뒤로 이동 → 뒤 4만 km → 폐기 (설정에서 거리 변경 가능)
- 타이어는 앞·뒤 각각 4만 km까지만 사용. 위치교환은 앞 타이어가 앞에서 4만 km 또는 뒤 타이어가 뒤에서 4만 km 중 먼저 닿는 시점에 실행
- 앞을 한 번도 쓰지 않은 뒤 타이어(예: 처음의 B)는 뒤 4만 km가 되면 앞으로 올라가 4만 km를 더 쓰고, 앞 타이어는 뒤로 내려감(폐기·신품 없음). 갈 자리가 없는 쌍은 폐기하고 빈자리에 신품
- 주행거리 입력으로 그 지점을 넘으면 위치교환 화면이 자동으로 열리고, 그 전에는 실행되지 않음(먼저 바꿔야 하면 '비정상 교체')
- 조기 교체 경고: 트레드 3.0mm 이하, 제조(DOT) 6년(5년 주의). km 일정보다 먼저 표시
- 비정상 교체: 사유를 기록하면 이후 일정 자동 재계산 / 트레드 점검 알림 1만 km마다

## 2027 전국일주 여행계획표 (별도 앱)

`public/trip/index.html` 단일 파일입니다. 빌드하면 **https://jakeseokor.github.io/Planting/trip/** 에서 열립니다.
일정은 10일, 1인, 전기차 차박이고 예산은 100만원입니다. 수원에서 출발해 서해랑길 → 남파랑길 → 해파랑길 순으로 반시계 방향으로 돕니다.
탭은 지도·전체현황·일별·맛집·숙박충전·가계부·소감·백업 8개입니다. 입력은 그 기기의 localStorage(`trip2027`)에만 저장되니 백업 탭에서 JSON으로 저장해 두세요.
아이폰·아이패드 자동 동기화: 백업 탭에서 GitHub 토큰(Gists 읽기·쓰기 권한만)으로 각 기기를 한 번씩 연결하면, 내 비공개 Gist를 거쳐 입력이 합쳐집니다.
테스트는 `node scripts/test-trip.cjs`로 실행합니다. 수정할 때 지킬 규칙은 `CLAUDE.md`에 있습니다.
