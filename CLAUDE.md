# CLAUDE.md

이 저장소에는 여섯 개의 앱이 있다.

- 화초 앱(초록 친구): 루트 `index.html` + `src/` (Vite·React). 루트 `index.html`은 Vite 진입점이므로 덮어쓰지 않는다.
- 타이어 수첩: `public/tire/index.html` 단일 파일
- 2027 전국일주 여행계획표: `public/trip/index.html` 단일 파일 (빌드 후 `/trip/`)
- 사주 명식: `public/saju/` (index.html + `saju-core.js` 계산 + `saju-reading.js` 풀이 + `saju-shorts.js` 쇼츠 영상, 빌드 후 `/saju/`). 쇼츠 CLI는 `scripts/saju-shorts/make.mjs`
- 아이오닉6 차계부: `public/ioniq6/index.html` 단일 파일 (빌드 후 `/ioniq6/`), 아이폰 네이티브 앱 `ios/Ioniq6Ledger.swiftpm`. 규칙·데이터 형식은 아래 '아이오닉6 차계부 규칙', 테스트는 `node scripts/test-ioniq6.cjs`
- 중국어 말동무(회화 연습): `public/chinese/` (index.html 화면 + `core.js` 계산 + `lessons.js` 대화 + `situations.js` 상황 대화 500개, 빌드 후 `/chinese/`). 규칙은 아래 '중국어 말동무 규칙', 테스트는 `node scripts/test-chinese.cjs`(네 묶음 동시 실행)

## 전국일주 여행계획표 규칙 (`public/trip/index.html`)

### 형식
- 단일 파일(HTML+CSS+JS). 외부 라이브러리·이미지·웹폰트·CDN 사용 금지. 지도는 인라인 SVG.
- 홈 화면 아이콘(apple-touch-icon)은 180×180 PNG를 data URI로 파일 안에 넣는다(iOS는 SVG 아이콘 미지원).

### 저장·마이그레이션
- 모든 입력은 localStorage 키 `trip2027`에 즉시 자동 저장한다. 키 이름은 바꾸지 않는다.
- 코드 안의 기본 데이터(SEED: `DAYS`, `LUNCH`, `LODGE`, `seedPlan`)와 사용자 상태(`state`)를 분리한다. 상태는 안정적인 id(일정 행 `1a`, 맛집 `c1a`, 가계부 `[일자][항목]`)로만 참조한다. 이미 쓰인 id는 재사용하거나 바꾸지 않고, 새 행에는 새 id를 쓴다.
- 구조나 기본 데이터를 바꿀 때는 `PATCHES`에 **새 id**를 가진 패치를 추가한다. 이미 있는 패치를 고치거나 지우지 않는다. `migrate()`는 `appliedPatches`에 기록된 id를 다시 실행하지 않는다(멱등).
- 사용자가 건드린 행(`touched: true`)은 어떤 패치도 수정하지 않는다. 사용자가 지운 SEED 행(`deletedSeed`)은 다시 넣지 않는다. SEED 문구를 바꾼 뒤 반영하려면 `syncSeed(s)`를 호출하는 새 패치를 추가한다.
- 구버전(v1) 데이터는 `p002-legacy-v1`이 변환하고 원본은 `_legacyV1`에 보존한다. 깨진 JSON은 `trip2027.corrupt.<시각>` 키에 보관한 뒤 기본값으로 시작한다.

### 기기 간 동기화 (GitHub 비공개 Gist)
- 데이터를 바꾸는 코드는 반드시 `touch(키)`를 호출한다(키: `start`, `note:일`, `km:일`, `led:일:항목`, `lp:일`, `le:가게id`, `lg:일`, `r:행id`, `ord:일`). 새 종류의 데이터를 추가하면 `getUnit`/`setUnit`에 키를 추가하고, 기존 데이터에 시각을 찍는 새 패치를 넣는다.
- 합치기(`mergeStates`): 같은 키는 수정 시각(`_mt`)이 늦은 쪽, 다른 키는 둘 다 보존. 초기화·불러오기는 `_epoch`를 올려 다른 기기를 통째로 대체한다.
- 토큰·Gist id는 localStorage `trip2027.sync`에만 둔다. `state`, 백업 JSON, Gist 내용에 토큰을 넣지 않는다. `ui`(보고 있는 탭·일자)는 기기별이라 Gist에 올리지 않는다.
- 동기화가 화면을 다시 그릴 때 입력 중인 칸이 있으면 `safeRender()`로 미룬다.
- 테스트는 GitHub API를 가짜 Gist 서버로 대체해 두 기기(390px·1024px)를 시뮬레이션한다. 실제 토큰을 테스트에 쓰지 않는다.

### UI
- `alert` / `confirm` / `prompt` 사용 금지. 알림은 `toast()`로 띄운다.
- 삭제·초기화·덮어쓰기는 `twoBtn()`을 쓴 2단계 버튼으로 만든다(첫 클릭은 "한 번 더 누르면 실행" 상태, 4초 뒤 해제).
- 모바일 390px과 PC 1200px에서 가로 넘침이 없어야 하고, 콘솔 오류가 없어야 한다. 표 대신 카드형 그리드, `minmax(0,1fr)`, 입력칸 `min-width:0`을 쓴다.

### 정보의 정확성
- 확인되지 않은 가격은 "가격 미확인", 추정 값은 "추정"으로 표기하고 단정하지 않는다. 시간·전화·영업시간·휴무도 같은 방식으로 "미확인"이라고 적는다.
- 전화번호·영업시간·휴무일을 지어내지 않는다. 맛집 후보는 기본 "미검증" 배지로 두고, 사용자가 전화확인 또는 방문확인으로 바꾼다.

### 테스트
- 수정한 뒤에는 `node scripts/test-trip.cjs`(Playwright)를 실행해 모두 통과하는지 확인한다. 이 스크립트는 탭 8개, 390/1200px 가로 넘침, 콘솔 오류, 편집·추가·2단계 삭제·정렬, 맛집 선택, 휴관 경고, 가계부, JSON 저장·초기화·불러오기, v1 복원, 멱등성, touched 보호, 깨진 데이터, 아이콘, 두 기기 동기화를 검사한다.

## 중국어 말동무 규칙 (`public/chinese/`)

- 시작 화면(`#splash`): 배경 그림 `start.jpg`(Canva 이미지 생성으로 만든 붉은 산수·성벽 그림, 글자·사람 없음) + 가운데 둥근 창(`.moon`) 안에 사진 `me.jpg`(사용자가 준 영상의 한 장면) + 아래쪽 도전 문구(사용자가 정한 것이라 유지). 저장소와 주소가 공개이므로 얼굴이 보이는 사진으로 바꾸려면 먼저 사용자에게 확인한다. 사진 속 사람을 실제로 가지 않은 장소에 있는 것처럼 합성하지 않는다.
- 여백: 하단 메뉴에 가리지 않게 `main.wrap{padding-bottom}`을 둔다(`.wrap`이 덮어쓰므로 `main`만 쓰면 적용되지 않는다).
- 디자인: 차분한 회백 바탕 + 흰 카드 + 붉은 강조 한 색(노란 별 배경은 산만해 사용자의 요청으로 없앴다). 색은 CSS 변수(`--bg/--card/--ink/--sub/--pri`(버튼 바탕)`/--pri-t`(글자)`/--gold/--ok/--warn/--t0~t4`)로만 바꾸고 다크 모드 값도 같이 넣는다. 화면마다 강조 버튼(`.btn.pri`)은 1개. 글자는 13px 이상, 누르는 곳은 44px 안팎. 상대는 얼굴 대신 이름 한 글자(`avatar()`). 다른 앱의 로고·캐릭터·이미지는 넣지 않는다.
- 탭: 오늘(`home`, 첫 화면) / 대화(`free`) / 학습(`talk`) / 복습 / 설정.
- 오늘(`VIEW.home`): 하루 목표 링(`set.goal`, `S.days`), 요일 점, 할 일(아침 회화 5마디 → 복습 → `nextStudy()` → 성조 듣기 → 자유 대화). 한 일은 `mark()`가 `S.act={d,k}`에 적는다. 큰 버튼은 아직 안 한 첫 일로 바로 간다.
- 아침 회화 5마디(`startScene(id, false, true)`, `T.five`): 날마다 다른 장면(`amLes`)의 앞부분 5마디만 주고받고 끝낸다. 진도(`S.done`)에는 넣지 않고 `mark('am')`만 한다. 주소 끝에 `#am`을 붙여 열면 시작 화면의 버튼이 아침 회화로 바뀐다(평일 아침 알림이 이 주소를 쓰므로 `#am`을 바꾸지 않는다). 소리는 누른 순간에만 풀리므로 저절로 시작하지 않는다.
- 학습 3단계(`STAGE`): 소개 화면(문형·예문 `patEx`·단어) → ① 보고 대답하기(`scene`) → ② 뜻만 보고 말하기(`recall`: 모범 발음·글자 없이 뜻만, `T.recall`) → ③ 실전 대화(`real`: 같은 상황의 `talk`, 3번 이상 말하면 완료). 진도는 `S.done[id]={n,r,t,best}`(①②③ 횟수). 문형마다 대화 속 예문이 있어야 한다(테스트가 검사, 자동으로 찾은 예문이 알맞지 않으면 `@` 줄 끝에 직접 적는다).
- 상황별 짧은 대화(`situations.js`, 500개 = 25묶음 × 20): 학습 탭 '상황별 짧은 대화'와 오늘 탭 '오늘의 상황'. 상대-나-상대-나-상대 다섯 줄, `Core.parseSits`가 장면과 같은 꼴(`l.sit`, 갈림길 없음)로 만들어 같은 3단계 엔진으로 연습한다. 기록 키는 `묶음-순서`(예: `air-3`)라 순서를 바꾸거나 끼우지 말고 묶음 끝에 더한다. 상대는 묶음마다 정해진 1명(`whoOf`, 설정의 상대 고정과 무관)이고 내장 음성은 묶음마다 `voice/<상대>/x-<묶음>.mp3`와 `voice/me/x-<묶음>.mp3` 둘뿐이다.
- 성조 듣기(`T.kind='tone'`): `lessons.js`의 `TONE_WORDS`(성조 짝 20가지 × 2)를 상대 6명의 목소리로 듣고 성조를 고른다. `S.tone['12']=[맞힘,전체]`로 틀린 짝이 더 자주 나온다. 3성+3성은 앞 글자 2성도 정답.
- 자주 다르게 들린 소리: `Core.diff`의 `k`(`t3` 성조, `zh-` 첫소리, `-ang` 끝소리)를 `S.snd`에 세고, 복습 탭에서 2번 이상인 것 4개를 보여 준다. 누르면 그 소리가 든 문장 8개를 연습하고 횟수를 지운다. 음성인식으로 짐작한 것임을 화면에 밝힌다.
- 대화(`T.kind='talk'`): 상대가 먼저 말을 걸고 이끈다. 따라 말하기를 강제하지 않고, 내 말마다 피드백(`fbHTML`)을 내 말 아래(`.fix`)에 항상 보여 준다: 표현(고친 문장·이유, 맞으면 ✓)과 발음(`Core.diff`: 글자마다 무엇으로 들렸는지 + 요령). 고칠 것이 있으면 올바른 문장을 한 번 들려준 뒤(`after`, `set.fixv`) 상대가 이어 가고 복습에 담는다. 글자로 입력한 말은 발음을 평가하지 않고, AI 없이 보기에 없는 말은 판단하지 못했다고 밝힌다. 끝나는 횟수가 없다. 화제는 `TALKS`·`ROLES`·직접 입력, 첫마디는 상대의 `bio`와 `EVENTS`(오늘의 일)로 매번 달라진다. 도움 버튼: 뭐라고 하지?(대답 3개)·천천히·쉬운 말로·다른 얘기·한국어로(ko-KR 인식).
  - AI가 있으면 `talkPrompt` → 답 형식 `答/译/想/改/因/记`(`想`=잘못 인식된 글자를 바로잡은 원래 하려던 말, 발음 비교용)(`Core.parseTalk`). `记`는 `S.memo`(최대 12개, 설정에서 지우기)에 담아 다음 대화에 쓴다. 최근 `TALK_HISTORY`개만 보낸다. 말마다 1번.
  - AI가 없으면(`T.script`) `lessons.js`의 장면을 끝 부분(`end`)만 빼고 이어 붙인다: 보기와 비슷하면 그 맞장구, 아니면 `REACT`, 다른 장면의 낱말을 말하면 그 장면으로(`scJump`). 토큰 0.
- 학습 첫 화면: 성조 듣기 → 분야 카드(`CATS`, 3단계 진도 막대) → 그 분야의 대화 말풍선 → 소개 화면.
- 문장 연습 전개: 주고받기 10번 = 앞부분 5번(`turns`) → 5번째 대답에 따라 `a`/`b` 3번 → 마무리(`end`) 2번. 보기에 없는 말을 했고 AI가 알맞다고 하면 `T.live`가 켜져, 그 뒤로는 `followAI()`가 내 대답을 보고 다음 말과 보기 2개를 만든다(말마다 1번). 연결이 안 되거나 한도를 넘으면 준비된 대화로 돌아온다.
- 음성 순서: 구글 음성(키가 있을 때) → 내장 음성(정해진 문장) → 클로드 음성(아티팩트) → 기기 음성. '기기 음성만 쓰기'를 켜면 기기 음성만.
- 내장 음성(`public/chinese/voice/`): 아이폰이 웹에 중국어 음성을 2개만 내줘서, 준비된 문장을 상대 6명 + 모범 발음(`me`) 목소리로 미리 만들어 둔 것(오픈 모델 Kokoro, Apache-2.0). `clips()`가 문장 해시로 찾고, 없으면 기기 음성으로 읽는다. 문장·단어(`lessons.js`, `OPENERS/REACT/BRIDGE`)를 고치거나, 병음(`core.js`)을 고쳐 읽는 소리가 바뀌면 `scripts/chinese-voice.py`로 음성을 다시 만들고 `scripts/build-chinese-voice.mjs pack`으로 묶는다(테스트가 빠진 문장은 잡지만 병음이 바뀐 것은 못 잡는다). 모델에 글자를 넣으면 다음자·경성을 틀리게 읽으므로 반드시 화면 병음을 음소로 넣는다. 장면을 열 때 그 묶음만 받고 `sw.js`의 `VOICE` 캐시에 둔다. 무음 모드에서도 들린다(플레이어로 재생).
- 음성 엔진(`engine()`, 정해지지 않은 말): 구글 음성(키가 있을 때) → 클로드 음성(아티팩트) → 기기 음성. 구글 키·음성 목록은 localStorage `zh-talk.tts`에만 두고 상태·백업·화면에 넣지 않는다. 한 달 `GMAX`자에서 멈추고, 실패하면 기기 음성으로 돌아간다. 빠르기는 `playbackRate`로 바꿔 같은 문장을 다시 받지 않는다. 아이폰 Safari는 내려받은 음성을 웹에 내주지 않는 경우가 있어, 맞는 음성이 없으면 음높이(`fp`)로 상대를 구별한다.
- 아이폰 소리: 첫 소리는 누른 순간에 나야 해서 첫 클릭에서 빈 말·무음을 재생해 풀어 둔다(지우면 AI 대화에서 소리가 안 난다). `speechSynthesis.cancel()`은 `cutTTS()`로만 부르고(쉬고 있을 때는 부르지 않음) 그 뒤 `QUIET`ms 쉬고 말한다. 끝나지 않는 빈 말은 1.5초 뒤 푼다. 설정의 '소리 점검'(`soundCheck`)이 단계별 결과를 보여 준다. 무음 모드에서는 기기 음성만 안 들리고 삐 소리(플레이어)는 들린다(실제 아이폰에서 확인). 그래서 무음 모드 안내(`.mute`)를 점검 버튼 위에 둔다. 시작하지 않으면 기본 음성으로 한 번 더, 그래도 안 되면 알린다.
- 소리 없는 음성: 아이폰 소리 점검에서 4번(중국어 두 번째 말)만 '재생됨'인데 안 들렸다. Tingting 을 지정하지 않아도 같아서, 같은 음성으로 바로 이어 말한 탓으로 보고(추정) 앞말이 끝난 뒤 `gap()`만큼 쉰다. 점검의 '4번만 다시 듣기'(`chk4`)로 이어 말하기 탓인지 가려낸다. Tingting 과 사용자가 '4번만 안 들렸어요'라고 한 음성(`set.mutev`)은 `u.voice`를 정하지 않는다(`usable()`).
- 아이폰 마이크(`recog`): Safari 는 `<audio>` 로 소리를 한 번 내면 그 뒤의 음성인식이 신호 없이 멎는다(첫 문장만 인식됨, WebKit 버그 321436). 그래서 아이폰(`IOS`)에서는 `<audio>`(`player`)를 절대 재생하지 않고 Web Audio(`wPlay`)로 재생한다. 빠르기는 `playbackRate` 대신 `Core.stretch`(음높이 유지)로 바꾼다. 앞의 인식기가 완전히 끝난 뒤에만(`closing`, 최대 0.8초) 소리를 내거나 다시 듣는다. 매번 새 인식기를 만들고, `WATCH`ms 동안 신호가 없으면 한 번 다시 켠다. 두 번 실패하면 글자 입력과 '기기 음성으로 바꾸기'를 권하고, 안내 아래에 최근 세 번의 기록(`rlog`·`rpast`)을 펼쳐 볼 수 있게 둔다. 화면에는 실제로 켜진 뒤에만 '지금 말해 주세요'를 보여 준다. 설정의 '마이크 점검'(`micCheck`)도 단계별 기록을 보여 준다.
- 음성 선택: `set.gmap`(구글)·`set.vmap`(기기) = `{me: 모범 발음, all: 상대 전체, <상대 id>}`, 값은 `URI\t이름`. 고르면 바로 들려준다. 설정을 바꿔 다시 그려도 펼친 `<details>`는 유지한다.
- 문장 연습 흐름(한 문장): 상대 말 → 바로 내 차례(글자를 보고 말하기, 내 문장을 앱이 먼저 읽지 않는다. 혼자 진행하는 것처럼 들린다는 사용자의 말로 바꿈. 설정 `set.first`를 켜면 모범 발음을 먼저) → 틀리면 말로 설명(`tell`) → 문장 전체를 천천히 → 다시 내 차례 → 완벽(`Core.perfect`: 모든 글자 일치, 95% 이상)하면 칭찬 말 없이 상대가 바로 대답. 엔진(`setGoal/heard/perfect/correct/explain/suggest/skip`)은 문장 연습·복습·대화의 '따라 말하기'가 같이 쓴다. 인식 오류로 갇히지 않게 '넘어가기'는 항상 둔다.
- 말로 하는 피드백(`set.kov`): `Core.koSnd`(발음: 몇 번째 글자가 어떻게 들렸고 어떻게 내는지, 최대 2글자)와 `Core.KO`(표현)의 문구를 한국어로 읽는다(`tell`, 목소리 `KOV`). 문구는 모두 `Core.koAll()`에 있고 `voice/ko/tip.mp3`로 미리 만들어 무음 모드에서도 들린다. 문구를 고치거나 늘리면 `scripts/korean-voice.py`로 음성을 다시 만들고 `pack`한다(테스트가 빠진 문구를 잡는다). 모델은 Supertonic 3(OpenRAIL-M, 기계 음성임을 밝혀야 해서 설정 화면에 적어 둔다). AI가 쓴 이유(`why`)는 그때그때 달라 클로드 음성(아티팩트)이나 기기 한국어 음성으로 읽는다.
- 지문 위치: 소리가 나는 글자는 `.now`(`spkOn/spkTick`, 시각은 `Core.timing`이 길이로 어림), 내가 말하는 동안 들린 글자는 `.hit`, 다음 글자는 `.now`(`mineMark`). 문장은 `.zh[data-z]`로 찾으므로 문장을 그릴 때는 반드시 `zhHTML`을 쓴다.
- 문장 연습·복습 화면은 한 번에 한 문장(`T.goal`)만, 대화 화면은 주고받은 말 최근 40개를 보여 준다. 점수·설명을 늘리지 않는다. 자주 안 쓰는 설정은 `<details>`로 접는다.
- 음성이 끝난 뒤 할 일은 `then()`으로 예약한다(`T.next`). 소리 이벤트가 안 와도 마이크 버튼으로 이어 갈 수 있어야 한다.
- 토큰: 장면 대화·복습·병음·성조·채점·음성은 모두 기기 안에서 처리한다. AI는 '대화'와, AI가 연결됐을 때 문장 연습에서 보기와 전혀 다른 말을 한 경우의 표현 판단(`suggest`, 문장당 1번)과 그 뒤 대화 잇기(`followAI`)에만 쓴다. 교정 반복에는 쓰지 않는다. 병음을 AI에게 시키지 않는다. 문장 연습은 최근 대화 `HISTORY`개만 보내고, 하루 한도(`set.cap`)에서 멈춘다. 지시문(`talkPrompt`)에 항목을 늘릴 때는 매번 보내는 비용을 생각한다.
- API 키는 localStorage `zh-talk.key`에만 둔다. 상태(`zh-talk`)·백업·화면·오류 문구에 넣지 않는다. CSP `connect-src`는 `api.anthropic.com`과 `texttospeech.googleapis.com`만 허용한다.
- 대화 추가는 `lessons.js`(형식은 파일 맨 위). 장면 id는 바꾸거나 재사용하지 않는다. 저작권: 특정 교재의 이름을 화면·AI 지시문·주석에 쓰지 않고, 교재의 문장·과 구성·등장인물·문법 설명을 옮기지 않는다(누구나 쓰는 짧은 인사말은 괜찮지만, 되도록 장면에 맞는 구체적인 말로 쓴다). 테스트가 교재 이름이 남았는지 검사한다. 추가한 뒤 병음을 눈으로 확인하고, 틀리면 `core.js`의 `LIGHT`(경성)·`FIX`(다음자)에 넣는다.
- 병음은 `vendor/pinyin-pro.js`(MIT, 3.29.5) + `Core.py()` 보정. `pinyinPro`를 직접 부르지 않는다.
- 아이폰: 전체 화면 웹 앱에서는 음성인식이 막힐 수 있어 `apple-mobile-web-app-capable`과 manifest를 넣지 않는다. 음성인식·합성의 종료 이벤트가 오지 않는 경우가 있어 타이머로 끝낸다.
- 채점은 인식된 글자의 병음 비교라 성조를 직접 재지 않는다. 화면에 '발음 점수'라고 쓰지 않는다.
- 파일을 추가하면 `sw.js`의 `FILES`에 넣고 `CACHE` 숫자를 올린다. 화면이 바뀌면 `APP_VER` 날짜를 올린다.
- 사용자 입력·AI 답은 `esc()`를 거친다. `alert/confirm/prompt` 금지, 삭제는 `arm()` 2단계.
- 아티팩트판: `node scripts/build-chinese-artifact.mjs` → `dist-artifact/chinese/`를 claude.ai 아티팩트로 게시(기능 선언 `sample`·`tts`·`speech`). 같은 소스에서 CSP 태그만 빼고 만든다. `ART`가 참이면 API 키 대신 `claude.use('sample')`로 보는 사람의 클로드를 쓰고, 서비스 워커·백업 파일 저장·구글 음성은 끈다. 기록은 배포 주소와 따로 저장된다.

## 아이오닉6 차계부 규칙 (`public/ioniq6/`)

`public/ioniq6/index.html` 단일 파일(HTML+CSS+JS) + 선택 파일 `sw.js`(오프라인 캐시). 빌드·설치 없이 더블클릭으로 열린다. Vite 빌드 시 `/ioniq6/`로 복사된다. 이 폴더에는 문서(.md)를 두지 않는다(그대로 공개 배포되므로).

### 아이폰 홈 화면 앱
- `index.html` 안에 iOS 메타 태그와 180×180 PNG `apple-touch-icon`(data URI)을 둔다(iOS는 SVG 아이콘 미지원).
- `sw.js`(같은 폴더)는 http/https로 열렸을 때만 등록하는 오프라인 캐시. 온라인이면 서버의 새 버전을 먼저 받고(HTTP 캐시 건너뜀 `no-cache`, 3초 안에 못 받으면 저장본), 오프라인이면 저장본을 보여 준다. 캐시 구조를 바꾸면 `CACHE` 이름의 숫자를 올린다. 새 서비스 워커가 화면을 넘겨받으면(`controllerchange`) '새 버전을 받았어요 · 다시 열기' 토스트.
- 설정 탭 맨 아래 `#ver`에 `APP_VER`(배포 날짜)를 보여 준다. 사용자에게 보이는 기능을 바꿔 배포할 때 날짜를 올린다. `index.html`은 `sw.js` 없이도(file://) 동작해야 한다.
- 기기별 화면 설정(설치 안내 닫기)은 `ioniq6-ledger.ui` 키. 백업에 넣지 않는다.
- 작성 중인 입력은 `ioniq6-ledger.draft`(`{q: 빠른 입력, m: 기록 창}`)에 입력할 때마다 임시 저장한다. 새로고침·탭 이동 후 되살리고, 저장·취소하면 지운다. 입력 중이면 `beforeunload`로 새로고침 경고(PC 브라우저; 아이폰 Safari는 경고 창이 없어 임시 저장이 대신 지킨다). 백업에 넣지 않는다.
- 아이폰에서 백업 파일 저장은 `navigator.share`(파일 공유 → '파일에 저장'), 그 외는 다운로드. 파일 저장은 모두 `saveFile(이름, 내용, mime, 완료)`를 거친다(JSON 백업·CSV 공통).
- 저장 버튼(빠른 입력 `saveQuick`·기록 창 `saveForm`·`saveSettings`·`savePlaces`)은 끝에 `afterSave()`를 부른다: ① `autoSnap()` 이 기기 안 자동 백업(`ioniq6-ledger.autobak`, 최근 `AB_MAX`=5개, 같은 내용은 건너뜀, 공간 부족이면 오래된 것부터 버림) ② 동기화가 켜져 있으면 1.5초 기다리지 않고 바로 `Sync.now()` ③ `autoFileOn()`이면 백업 파일 저장(`saveFile(..., quiet=true)`, 아이폰·아이패드는 공유 창). `autoFile`은 기기별 설정(`ioniq6-ledger.ui`, 기본: iOS 켜짐·그 외 꺼짐), 설정 탭 백업 카드의 체크박스. 자동 백업 목록에서 '파일'·'되돌리기'(2단계, 되돌리기 전 상태도 자동 백업). 새 저장 버튼을 만들면 `afterSave()`를 붙인다.
- 마지막 백업 날짜는 `ioniq6-ledger.ui`의 `lastBackup`(백업 파일 저장·복사 시). 기록 5건 이상이고 30일 넘게 백업하지 않았으면 대시보드 맨 위에 백업 알림.

### 아이폰 네이티브 앱 (`ios/Ioniq6Ledger.swiftpm`)
- Swift Playgrounds(iPad·Mac)와 Xcode(Mac)에서 바로 여는 앱 패키지. SwiftUI + WKWebView로 `Web/index.html`을 보여준다. `public/` 밖이라 웹에 배포되지 않는다.
- `Web/index.html`은 `public/ioniq6/index.html`의 복사본이다. 웹 앱을 고친 뒤에는 반드시 `cp public/ioniq6/index.html ios/Ioniq6Ledger.swiftpm/Web/index.html` (테스트가 같은지 검사한다).
- 앱 안에서는 `window.webkit.messageHandlers.ioniq6Backup`이 있으므로 `NATIVE`=true: 설치 안내를 숨기고, 백업 파일 저장은 이 통로로 앱에 넘겨 공유 창을 띄운다. 통로 이름을 바꾸면 `LedgerApp.swift`도 같이 바꾼다.
- 상단 여백은 웹 쪽 `header{padding-top:env(safe-area-inset-top)}`가 처리한다(앱은 `ignoresSafeArea`).
- 앱 아이콘: `Assets.xcassets/AppIcon.appiconset/AppIcon.png` 1024×1024, 투명 없음(RGB).
- 이 저장소 환경에는 Swift가 없어 빌드 확인은 Mac/iPad에서 한다.

### 기기 간 동기화 (내 GitHub 비공개 Gist, 아이폰 ↔ 아이패드)
- 설정 탭 '기기 간 동기화'(`syncCard`): 첫 기기에서 토큰(classic, `gist` 권한) → '새 Gist 만들기', 다른 기기에서 같은 토큰 + Gist ID(주소 붙여넣기도 됨) → '기존 Gist에 연결'. Gist에는 **기기마다 파일 하나** `ioniq6-ledger.<기기id>.json` = `{v:2, app, dev, at, settings, settingsMt, logs, deleted}`(기기 id는 `Sync.cfg.dev`, 연결할 때 새로 만듦). 각 기기는 자기 파일만 PATCH하고 읽을 때는 모든 기기 파일을 `mergeStates`로 합친다 — 한 파일을 같이 덮어쓰면 예전 내용을 읽은 기기가 다른 기기의 새 기록을 지우는 경쟁이 생기므로 하나로 되돌리지 않는다. 예전 단일 파일 `ioniq6-ledger.json`과 반년(`STALE_DEV`) 넘게 안 쓴 다른 기기 파일은 합친 뒤 지운다(PATCH에서 `null`). 읽기 주소에 `?t=시각`을 붙여 중간 캐시를 피한다.
- 토큰·Gist id는 `ioniq6-ledger.sync`(`Sync.cfg`: token, gistId, dev, last, err)에만 둔다. 상태·백업·Gist 내용에 토큰을 넣지 않는다. 토큰 입력칸은 password, 연결 후 다시 보여 주지 않는다.
- 수정 시각은 `persist()`가 중앙에서 찍는다: 마지막 저장 스냅숏(`snap`)과 비교해 바뀐 기록 `_mt`, 지운 기록 `S.deleted[id]`, 바뀐 설정 `S.settingsMt`(`stampChanges`). 그래서 데이터를 바꾸는 코드는 `persist()`만 부르면 된다. 동기화로 받은 내용은 `persist(false)`(시각을 새로 찍지 않음). 시각을 찍으면 1.5초 뒤 자동 업로드(`Sync.later`).
- 합치기(`mergeStates`): 기록은 id별로 `_mt`가 늦은 쪽, 지운 시각이 더 늦거나 같으면 삭제. 설정은 `settingsMt`가 늦은 쪽(같으면 이 기기). 삭제 표시는 1년(`DEL_KEEP`) 뒤 버린다.
- 동기화 시점(`Sync.now`, 동시에 하나만, 도중 요청은 끝난 뒤 한 번 더): 열 때, `visibilitychange`(앱으로 돌아올 때 / 떠날 때 보낼 것이 있으면)·`pagehide`, `online`, 보고 있을 때 20초마다, 저장 후 1.5초(저장 버튼은 즉시).
- 머리글 `#syncChip`(`syncChip()`): 동기화가 켜져 있을 때만 '동기화 HH:MM' / '동기화 중…' / 오류면 '동기화 안 됨'(빨강). 누르면 설정 탭. 받은 내용 반영은 `safeRender()`(입력 중·기록 창이 열려 있으면 미뤘다가 입력이 끝나면 그림).
- 동기화가 켜져 있고 오류가 없으면 대시보드 백업 알림을 띄우지 않는다.
- 테스트는 `context.route`로 가짜 Gist 서버를 만들어 두 기기(390px·1024px)를 시뮬레이션하고, `clock.setFixedTime`으로 시각을 1분씩 넘기며 검사한다. 실제 토큰을 쓰지 않는다.

### 규칙
- 외부 라이브러리·CDN·웹폰트 금지. 차트는 직접 그린 인라인 SVG.
- 보안: `<meta http-equiv="Content-Security-Policy">`로 외부 접속·외부 스크립트를 막는다(`default-src 'none'`, `connect-src 'self' https://api.github.com https://gist.githubusercontent.com` — 동기화용 GitHub만 허용). 외부 주소를 쓰는 기능을 넣으면 CSP도 같이 고친다. 가져오기는 5MB(`MAX_IMPORT`)까지. CSV 내보내기는 `=,+,-,@`로 시작하는 글자 앞에 `'`를 붙여 수식 주입을 막는다.
- 사용성: 탭 이름은 짧게(차계부·대시보드·충전·주행·타이어·정비·설정) 390px에서 7개가 한 줄에 다 보이게, 터치 영역 44px(`.btn` 40, `.btn.sm` 36). 차계부 탭에서는 `+ 기록`(FAB)을 숨기고 저장 아래 '정비·타이어·메모 기록 추가' 버튼을 둔다.
- 빠른 입력 저장 후 토스트에 kWh·금액·장소를 보여 주고 6초 되돌리기. 계기판 km가 2만km 이상 크거나 그날까지의 기록보다 작으면 `kmCheck`가 경고하고 한 번 더 누르면 저장.
- 디자인: 네이비 글래스 카드 + 시안 강조(다크 모드가 기준 시안). 색은 CSS 변수(`--surface` 카드 배경, `--glass-bd` 테두리, `--accent`/`--accent2` 그라데이션, `--glow`, `--c0~c5` 그래프 색)로만 바꾼다. 아이콘은 `ICONS`/`ico(이름)` 인라인 SVG(이모지 대신). 머리글은 현재/목표 km + 진행 막대(`#hbarI`) + 자동차 아이콘.
- 머리글(`.hrows` 그리드, 두 줄): ① 현재/목표 km + 진행 막대(`#hbarI`) ② 이번 달 주행/월평균(`D.kpd×30.4375`) 막대(`#hbarM`, 100% 상한). 둘 다 빛나는 막대 + 자동차 아이콘(370px 이하에서는 아이콘 숨김).
- 빠른 입력 충전단가(`unit`, 원/kWh): 기본값은 선택한 장소의 단가 `placeUnit(장소)`(장소에 `price`가 없으면 `settings.unitPrice`). 장소를 바꾸면(선택 목록·칩) 그 장소 단가를 다시 채우고, 사용자가 고칠 수 있다. 충전량과 충전비가 모두 있으면 `qUnitSync`가 충전비 ÷ 충전량(소수 1자리)으로 계산해 보여준다(`.calc`, 강조색). 충전비를 지우면 장소 단가로 돌아간다. 충전비를 넣은 저장은 단가 범위 검사를 하지 않는다. 0원 = 무료(충전비 0), 0~5,000원 범위, 비우면 장소 단가. 이 기록의 충전비 자동 계산에만 쓰고 설정은 바꾸지 않는다. 기록에는 `cost`만 저장. 임시 저장(`draft.q.unit`) 대상. 기록 창(`saveForm`)도 충전비를 비우면 kWh × `placeUnit(장소)`.
- 빠른 입력 순서: 날짜 → 장소(+ 장소 칩: 목록 앞 4개, `qplace`, 선택 목록과 서로 연동) → 계기판 → 충전량 → 충전비 → 충전단가. 행마다 아이콘. 충전량 더하기 칩·하단 안내 문구는 두지 않는다. 화면 높이 720px 이하·600px 이하에서 단계적으로 줄여 저장 버튼이 첫 화면에 보이게 한다.
- 제목 '아이오닉6 차계부'(`.hd h1`)는 밝은 초록 그라데이션 바탕(#4ade80→#a7f3d0) + 짙은 초록 글씨, 23px(높이 720/600px 이하 19/17px). 제목과 아래 줄(`.hrows`) 간격 8px.
- 그래프 함수: `barChart`, `lineChart`(아래 영역 채움 `gArea`), `goalChart`, `ringChart`(진행률 링), `donutChart`(비율), `stackChart`(2계열 누적), `last12()`. 그라데이션 정의(`gBar`, `gArea`, `gRing`)는 body의 숨은 SVG `<defs>`에 한 번만 둔다.
- 사용자 입력은 화면에 넣기 전에 반드시 `esc()`를 거친다(템플릿 문자열 안의 모든 문자열 값).
- 날짜는 로컬 달력 날짜 → 정수 '일 번호'(`dn`, `parseD`, `fmtD`)로 다룬다. `toISOString` 금지.
- `alert/confirm/prompt` 금지. 알림은 `toast()`, 삭제는 `arm()` 2단계 버튼 + 6초 되돌리기.
- 테스트는 오늘 날짜를 2026-12-06으로 고정한다(`clock.setFixedTime`). 날짜에 따라 결과가 바뀌는 검사를 넣을 때도 이 고정을 전제로 한다.
- 수정 후 `node scripts/test-ioniq6.cjs` 실행(탭 7개, 390/1200px 가로 넘침, 다크 모드, 콘솔 오류, 입력·경고·삭제·되돌리기, 이스케이프, 보간, 타이어·정비 계산, 가져오기, 깨진 데이터, 아이콘, 아이폰 설치 안내, 오프라인).

### 데이터 (localStorage `ioniq6-ledger`)
```js
{
  settings: { buyDate:'2023-04-01', goalKm:300000, unitPrice:340, tireStartKm:0 /*기존 앞 타이어 장착 km*/, tireRearStartKm:null /*기존 뒤, null=앞과 같음*/, theme:'auto'|'light'|'dark',
              places:[{name:'회사 완속', fast:false, price:null}, …] /*충전 장소 목록·순서, fast=급속 비율 포함, price=장소 충전단가 원/kWh(0=무료, null=기본 단가)*/, defaultPlace:'회사 완속',
              tireLifeKm:45000 /*타이어 교체주기: 트레드 측정값 없을 때 수명, 1만~20만*/ },
  logs: [
    // 공통: id, kind, date('YYYY-MM-DD'), km(계기판|null), memo, _mt(수정 시각 ms, 동기화용|없음)
    { kind:'charge', kwh, cost /*비우면 저장 시 kwh×충전단가(장소 단가 또는 unitPrice)*/, place /*장소 이름(문자열). 목록에서 지운 장소 이름도 그대로 둔다*/, eff /*계기판 전비|null*/ },
    { kind:'odo', soh /*%|null*/ },
    { kind:'service', item /*ITEMS id | tread | tire_front | tire_rear | tire_new | etc*/, cost, shop, mmF, mmR /*tread 앞·뒤 mm*/, mm /*예전 형식: 앞뒤 공통*/, brand /*tire_front·tire_rear·tire_new*/ },
  ],
  settingsMt: 0 /*설정 수정 시각 ms*/, deleted: { /*기록 id: 지운 시각 ms (동기화용, 1년 보관)*/ }
}
```
- 충전 장소: 기본 목록은 `DEF_PLACES`(회사 완속·집 완속·공용 완속·급속·초급속, 기본값 회사 완속). 설정 탭 '충전 장소'에서 추가·이름 변경·충전단가·순서·급속 여부·기본값을 바꾼다(`savePlaces`, 단가는 0~5,000 또는 비움). 이름을 바꾸면 기존 충전 기록의 `place`도 바꾸고, 지운 장소의 기록은 그대로 둔다. 급속 판정은 `isFast(이름)`(목록에 없으면 이름에 '급속'이 있는지로 짐작). 설정 저장(`saveSettings`)은 장소 목록을 유지해야 한다.
- 처음 실행 시 기준점 기록 `seed-base`(2026-12-06, 81,701km, odo)를 넣는다. 구입일 0km는 `settings.buyDate`에서 자동으로 쓴다.
- 키 이름과 필드 이름은 바꾸지 않는다. 읽을 때 `normLog`/`normSettings`로 정리하고, JSON이 깨졌으면 `ioniq6-ledger.corrupt.<시각>`에 보관 후 새로 시작한다.
- 타이어 기록은 설정을 바꾸지 않는다. `tireTrack()`이 기록을 다시 재생해 계산하므로, 기록을 고치거나 지우면 자동으로 다시 계산된다. (예전 버전은 `tire_new` 저장 시 `tireStartKm`을 바꿨으므로 그런 데이터에는 0km짜리 기존 쌍이 생기는데, 화면에서는 숨긴다.)

### 코드 구조 (스크립트 순서)
1. 상수: `BASE`, `DEF_SETTINGS`, `PLACES`, `ITEMS`(정비 항목·주기, `est`=주기 추정, `cool`=냉각수 특수 규칙, `v12chg` 12V 배터리 교체는 48개월 추정 고정 — 설정 항목 없음), `EXTRA`, `TABS`
2. 유틸·날짜 함수, `load/persist/normLog/normSettings`
3. 계산: `derive()`(주행거리 점 목록 `D.pts`, 현재 km `D.cur`, 하루 평균 `D.kpd`), `kmAt(t)` 선형 보간, `agg(a,b)` 기간 합계, `charges()` 전비, `maint(item)`·`maintAll()` 다음 정비, `tireTrack()` 타이어
4. 차트: `barChart`, `lineChart`, `goalChart`
5. 탭 렌더: `renderLedger`(입력칸만, 제목 없음, 아이폰 설정 앱 스타일 `ios-*`, 장소는 선택 목록, 저장 버튼이 첫 화면에 보이게 — 설치 안내는 저장 버튼 아래) / `renderDash`(전체 현황(진행률 링 + 목표 그래프) → 이번 달 요약(지난달 대비) → 그래프로 보기(월별 주행·월별 비용 누적·충전 장소 비율 도넛·월별 전비) → 다가오는 정비(지났거나 1개월 안만) → 기간별 상세 `renderPeriod`) / `renderMaint`(맨 위 관리 원칙 `TIPS` → 정비 항목 → 정비 기록) / `renderCharge/Odo/Tire/Set` → `render()`
6. 입력: `openForm/saveForm`(+ 기록 창), `saveQuick`(빠른 입력), `saveSettings`, `placeRow/savePlaces`(충전 장소), 백업 `download/copyBackup/importText`
7. 이벤트 위임: `data-act` 속성으로 클릭 처리

### 계산 규칙
- 주행거리 점: 구입일 시작 0km, 각 기록은 그날 끝(일 번호+1)의 계기판 값. 같은 날은 최댓값, 줄어드는 값은 앞 값 유지. 기간 주행 = `kmAt(끝) − kmAt(시작)`. 마지막 기록 이후는 늘지 않는다.
- 기간 전비 = 주행 ÷ 충전량(1~15km/kWh 범위 밖이면 '-'). 충전 기록 전비 = 계기판 값 우선, 없으면 (이번 km − 직전 충전 km) ÷ 이번 kWh.
- 정비 다음 예정: 최근 기록 + 주기(km/개월). 기록 없으면 현재 km·오늘 이후 첫 배수(추정 표시). 냉각수는 최초 20만km/10년, 이후 4만km/2년. 상태: 지남(≤0) / 임박(1,000km 또는 30일 이내) / 여유. 'km 또는 날짜 중 먼저'는 하루 평균 주행으로 km를 날짜로 환산해 비교.
- 타이어(`tireTrack`): 앞 2개·뒤 2개를 한 '쌍'(#번호)으로 본다. 설정의 앞/뒤 장착 km에서 기존 쌍 2개로 시작해, 타이어 기록(`rot`, `tread`, `tire_front`, `tire_rear`, `tire_new`)을 날짜→km→입력 순으로 재생한다.
  - `rot`: 앞·뒤 쌍을 맞바꾼다. `tire_front`/`tire_rear`: 그 위치의 쌍을 제거하고 새 쌍 장착. `tire_new`: 둘 다.
  - 쌍마다 앞에서·뒤에서 달린 km를 따로 쌓고, 위치 이력(`hist`)과 전체 이력(`timeline`)을 만든다. 기록 이전 주행은 처음 위치에서 달린 것으로 본다.
  - 수명: 그 쌍의 최근 트레드로 (8−mm) ÷ 그 쌍의 총 주행 = 마모율, 3mm까지. 측정 없으면 설정의 타이어 교체주기 `tireLifeKm`(기본 45,000km).
  - 정비 탭 연결(`maintAll`): 일반 항목 + `TIRE_MAINT`(트레드 측정 1만km 추정, 앞/뒤 타이어 교체). 위치교환(`rot`)의 다음 예정은 `tireTrack().nextRot`, 앞/뒤 교체 예정은 현재 km + 그 쌍의 남은 수명(3,000km 이내 '임박'). 대시보드 '다가오는 정비'도 같은 목록에서 상태 '지남'이거나 1개월 안(`days ≤ 한 달`)인 것만 보여준다.
  - 다음 위치교환: 마지막 `rot` 또는 `tire_new` + 1만km. 목표까지 필요 개수: 앞·뒤 각각 (목표 − 현재 쌍이 끝나는 km) ÷ 평균 수명, 2개씩.

### 향후 과제
- 정비 주기 '추정' 항목을 취급설명서 원문으로 재확인
- 충전소별 단가 통계
- 겨울/여름 전비 비교, SOH 추이 그래프
