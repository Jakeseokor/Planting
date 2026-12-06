// 전국일주 여행계획표(public/trip/index.html) 회귀 테스트
// 실행: node scripts/test-trip.cjs   (Playwright + Chromium 필요)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const FILE = path.join(__dirname, '..', 'public', 'trip', 'index.html');
const html = fs.readFileSync(FILE, 'utf8');
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? '  ✓ ' : '  ✗ ') + msg); if (!cond) failed++; };

const Sync_ok = s => Array.isArray(s.rows[1]) && s.rows[1].length > 0;

(async () => {
  ok(!/\b(alert|confirm|prompt)\s*\(/.test(html.replace(/\/\/.*$/gm, '')), '코드에 alert/confirm/prompt 없음');

  const icon = /rel="apple-touch-icon" sizes="180x180" href="data:image\/png;base64,([^"]+)"/.exec(html);
  const png = icon && Buffer.from(icon[1], 'base64');
  ok(png && png.readUInt32BE(16) === 180 && png.readUInt32BE(20) === 180, '홈 화면 아이콘: 180×180 PNG data URI 내장');

  const server = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(fs.readFileSync(FILE)); });
  await new Promise(r => server.listen(0, r));
  const URL = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async (ctx) => {
    const p = await ctx.newPage();
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    p.on('pageerror', e => errors.push(String(e)));
    p.on('dialog', d => { errors.push('dialog: ' + d.type()); d.dismiss(); });
    return p;
  };
  const state = p => p.evaluate(() => JSON.parse(localStorage.getItem('trip2027')));
  const tab = (p, name) => p.click(`nav.tabs button[data-tab="${name}"]`);
  const TABS = ['map', 'overview', 'day', 'lunch', 'lodge', 'ledger', 'notes', 'backup'];

  // 1) 각 탭 · 가로 넘침 · 콘솔 오류 (390 / 1200)
  for (const width of [390, 1200]) {
    console.log(`[${width}px] 탭 렌더링·가로 넘침`);
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const p = await newPage(ctx);
    await p.goto(URL);
    for (const t of TABS) {
      await tab(p, t);
      const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      ok(o.sw <= o.cw, `${t}: scrollWidth ${o.sw} ≤ ${o.cw}`);
    }
    await tab(p, 'map');
    await p.screenshot({ path: path.join(process.env.SHOT_DIR || '/tmp', `trip-${width}.png`), fullPage: true });
    await ctx.close();
  }

  // 2) 일정 편집 · 행 추가 · 2단계 삭제 · 정렬 · 저장 유지
  console.log('[일정] 편집·추가·삭제·정렬');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, acceptDownloads: true });
  const p = await newPage(ctx);
  await p.goto(URL);
  await tab(p, 'day');
  await p.fill('[data-row="1a"][data-f="place"]', '수원 집 출발(내가 고침)');
  await p.check('[data-row="1b"][data-f="done"]');
  await p.reload();
  let s = await state(p);
  ok(s.rows[1].find(r => r.id === '1a').place === '수원 집 출발(내가 고침)', '편집 내용이 새로고침 후 유지');
  ok(s.rows[1].find(r => r.id === '1a').touched === true, '편집한 행 touched=true');
  ok(s.rows[1].find(r => r.id === '1b').done === true, '완료 체크 유지');
  const n0 = s.rows[1].length;
  await p.click('[data-act="addRow"]');
  await p.keyboard.type('새벽 산책');
  const newId = (await state(p)).rows[1].at(-1).id;
  await p.fill(`[data-row="${newId}"][data-f="time"]`, '06:00');
  await p.click('[data-act="sortRows"]');
  s = await state(p);
  ok(s.rows[1].length === n0 + 1 && s.rows[1][0].place === '새벽 산책', '행 추가 후 시간순 정렬 → 맨 위');
  await p.click('[data-act="delRow"][data-id="1c"]');
  ok((await state(p)).rows[1].some(r => r.id === '1c'), '✕ 첫 클릭: 아직 삭제 안 됨');
  ok((await p.textContent('[data-act="delRow"][data-id="1c"]')).includes('삭제?'), '✕ 첫 클릭: "삭제?"로 바뀜');
  await p.click('[data-act="delRow"][data-id="1c"]');
  await p.reload();
  s = await state(p);
  ok(!s.rows[1].some(r => r.id === '1c') && s.deletedSeed.includes('1c'), '두 번째 클릭에 삭제, 새로고침 후에도 삭제 유지');

  // 3) 맛집 선택 → 일정 반영, 휴무 경고
  console.log('[맛집] 선택·휴무 경고');
  await tab(p, 'lunch');
  await p.click('[data-act="pickLunch"][data-c="c1b"]');
  s = await state(p);
  ok(s.lunch.pick[1] === 'c1b' && s.rows[1].find(r => r.id === '1d').place.includes('젓국갈비'), '이 가게로 정하기 → 점심 행 반영');
  await p.click('[data-act="closed"][data-c="c1b"][data-w="1"]');
  ok(await p.isVisible('.cand.picked .bad'), '월요일 휴무 표시 → 경고');
  ok((await p.textContent('.cand.picked .meta')).includes('전화 미확인'), '확인 안 된 전화는 "전화 미확인"');

  // 4) 출발일 변경 → 나로우주센터 월요일 휴관 경고
  console.log('[전체현황] 출발일·휴관 경고');
  await tab(p, 'overview');
  await p.fill('[data-start]', '2027-04-15');
  await p.dispatchEvent('[data-start]', 'change');
  await tab(p, 'map');
  ok((await p.textContent('#main')).includes('월요일 휴관'), '출발 4/15 → 5일차(월) 나로우주센터 휴관 경고');

  // 5) 가계부 · 소감
  console.log('[가계부·소감]');
  await tab(p, 'ledger');
  await p.fill('[data-led="1"][data-cat="lunch"][data-kind="actual"]', '13000');
  ok((await p.textContent('#ledSummary')).includes('13,000원'), '실제 입력 → 합계 즉시 반영');
  await tab(p, 'notes');
  await p.fill('[data-note="1"]', '바다가 좋았다');
  await p.reload();
  s = await state(p);
  ok(s.ledger[1].lunch.actual === 13000 && s.notes[1] === '바다가 좋았다', '가계부·소감 저장 유지');

  // 6) JSON 저장 → 초기화(2단계) → 불러오기(2단계)
  console.log('[백업] 저장·초기화·불러오기');
  await tab(p, 'backup');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="export"]')]);
  const backupPath = await dl.path();
  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  ok(backup.notes[1] === '바다가 좋았다', '내보낸 JSON에 입력 포함');
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await p.click('[data-act="copyJson"]');
  await p.waitForTimeout(200);
  const clip = await p.evaluate(() => navigator.clipboard.readText());
  ok(JSON.parse(clip).notes[1] === '바다가 좋았다', 'JSON 복사 → 클립보드에 백업');
  await p.click('[data-act="reset"]');
  ok((await state(p)).notes[1] === '바다가 좋았다', '초기화 첫 클릭: 아직 유지');
  await p.click('[data-act="reset"]');
  ok(!(await state(p)).notes[1], '초기화 두 번째 클릭: 삭제됨');
  await p.setInputFiles('input[type=file]', backupPath);
  await p.waitForSelector('[data-act="applyImport"]');
  await p.click('[data-act="applyImport"]');
  ok(!(await state(p)).notes[1], '불러오기 첫 클릭: 아직 미적용');
  await p.click('[data-act="applyImport"]');
  s = await state(p);
  ok(s.notes[1] === '바다가 좋았다' && s.rows[1].find(r => r.id === '1a').place === '수원 집 출발(내가 고침)', '불러오기 두 번째 클릭: 복원');

  // 7) 구버전(v1) 데이터 복원 · 멱등
  console.log('[마이그레이션] 구버전 복원·멱등·touched 보호');
  const v1 = { version: 1, startDate: '2027-04-20', days: { '1': { items: [{ time: '08:00', type: '이동', place: '옛 계획 출발', note: '옛 메모', done: true }], review: '구버전 소감' } }, expenses: { '2': { '점심': 9000, '충전': 15000 } } };
  await p.evaluate(v => localStorage.setItem('trip2027', JSON.stringify(v)), v1);
  await p.reload();
  s = await state(p);
  ok(s.rows[1].length === 1 && s.rows[1][0].place === '옛 계획 출발' && s.rows[1][0].memo === '옛 메모' && s.rows[1][0].cat === 'move' && s.rows[1][0].done, 'v1 일정 → 새 형식(메모·구분·완료 보존)');
  ok(s.notes[1] === '구버전 소감' && s.ledger[2].lunch.actual === 9000 && s.ledger[2].charge.actual === 15000 && s.startDate === '2027-04-20', 'v1 소감·지출·출발일 보존');
  ok(s.rows[2].length === 8 && s._legacyV1, '나머지 일자는 기본 일정, 원본은 _legacyV1에 보존');
  const before = JSON.stringify(s);
  await p.reload();
  s = await state(p);
  ok(JSON.stringify(s) === before && new Set(s.appliedPatches).size === s.appliedPatches.length, '다시 불러와도 변화 없음(멱등)');

  // 새 동기화 패치가 실행돼도 touched 행은 건드리지 않음
  s.rows[3][0].place = '내가 바꾼 내소사'; s.rows[3][0].touched = true;
  s.rows[3][1].place = '옛 SEED 문구';      // 건드리지 않은 행(옛 코드의 문구라고 가정)
  s.appliedPatches = s.appliedPatches.filter(x => x !== 'p004-sync-seed-2027a');
  await p.evaluate(v => localStorage.setItem('trip2027', JSON.stringify(v)), s);
  await p.reload();
  s = await state(p);
  ok(s.rows[3][0].place === '내가 바꾼 내소사', '패치 재적용: touched 행 유지');
  ok(s.rows[3][1].place !== '옛 SEED 문구', '패치 재적용: 건드리지 않은 행은 최신 SEED로');
  ok(s.appliedPatches.filter(x => x === 'p004-sync-seed-2027a').length === 1, '패치 id 한 번만 기록');

  // 깨진 데이터
  await p.evaluate(() => localStorage.setItem('trip2027', '{broken'));
  await p.reload();
  s = await state(p);
  ok(s.rows[1].length > 0 && await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('trip2027.corrupt'))), '깨진 JSON → 원본 보관 후 기본값으로 시작');

  // 8) 기기 간 동기화 (GitHub Gist API를 가짜 서버로 대체)
  console.log('[동기화] 아이폰 ↔ 아이패드');
  const gists = {}; let gidN = 0, patches = 0;
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS', 'content-type': 'application/json' };
  const mock = async (ctxX) => ctxX.route('https://api.github.com/**', async route => {
    const req = route.request(), u = new globalThis.URL(req.url()), m = req.method();
    const send = (status, body) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    if (req.headers()['authorization'] !== 'Bearer test-token') return send(401, { message: 'Bad credentials' });
    const view = id => ({ id, files: { [gists[id].name]: { content: gists[id].content, truncated: false } } });
    if (u.pathname === '/gists' && m === 'GET') return send(200, Object.keys(gists).map(view));
    if (u.pathname === '/gists' && m === 'POST') { const b = JSON.parse(req.postData()); const id = 'g' + (++gidN); const [name] = Object.keys(b.files); gists[id] = { name, content: b.files[name].content, public: b.public }; return send(201, view(id)); }
    const mm = /^\/gists\/(\w+)$/.exec(u.pathname);
    if (mm && gists[mm[1]] && m === 'GET') return send(200, view(mm[1]));
    if (mm && gists[mm[1]] && m === 'PATCH') { const b = JSON.parse(req.postData()); gists[mm[1]].content = b.files[gists[mm[1]].name].content; patches++; return send(200, view(mm[1])); }
    return send(404, {});
  });
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });   // 아이폰
  const ctxB = await browser.newContext({ viewport: { width: 1024, height: 768 } });  // 아이패드
  await mock(ctxA); await mock(ctxB);
  const A = await newPage(ctxA), B = await newPage(ctxB);
  const syncNow = async X => { await X.evaluate(() => Sync.now()); await X.waitForFunction(() => !Sync.busy && !Sync.timer); };
  const connect = async X => {
    await X.goto(URL); await tab(X, 'backup');
    await X.fill('#syncToken', 'test-token'); await X.click('[data-act="syncConnect"]');
    await X.waitForFunction(() => Sync.on() && Sync.status === 'ok');
  };
  await connect(A);
  const gid = Object.keys(gists)[0];
  ok(gid && gists[gid].public === false, '아이폰 연결 → 비공개 Gist 생성');
  ok((await A.textContent('#syncChip')).includes('동기화됨'), '헤더에 "동기화됨" 표시');
  await tab(A, 'notes'); await A.fill('[data-note="1"]', '아이폰에서 쓴 소감');
  await A.waitForFunction(() => Sync.timer !== null);
  await A.waitForFunction(() => !Sync.timer && !Sync.busy && Sync.status === 'ok', null, { timeout: 8000 });
  ok(JSON.parse(gists[gid].content).notes[1] === '아이폰에서 쓴 소감', '입력 2초 뒤 자동 업로드');

  await connect(B);
  ok(Object.keys(gists).length === 1, '아이패드 연결 → 새 Gist를 만들지 않고 기존 Gist 사용');
  ok((await state(B)).notes[1] === '아이폰에서 쓴 소감', '아이패드가 아이폰 기록을 받아옴');

  // 서로 다른 항목을 동시에 수정 → 둘 다 남음
  await tab(A, 'ledger'); await A.fill('[data-led="2"][data-cat="lunch"][data-kind="actual"]', '11000');
  await tab(B, 'notes'); await B.fill('[data-note="2"]', '아이패드 소감');
  await syncNow(A); await syncNow(B); await syncNow(A);
  let sa = await state(A), sb = await state(B);
  ok(sa.notes[2] === '아이패드 소감' && sa.ledger[2].lunch.actual === 11000 && sb.notes[2] === '아이패드 소감' && sb.ledger[2].lunch.actual === 11000, '다른 항목 동시 수정 → 두 기기 모두 둘 다 보존');

  // 같은 항목 → 나중에 고친 쪽
  await tab(A, 'notes'); await A.fill('[data-note="2"]', '아이폰이 먼저 고침');
  await B.waitForTimeout(20); await B.fill('[data-note="2"]', '아이패드가 나중에 고침');
  await syncNow(A); await syncNow(B); await syncNow(A);
  ok((await state(A)).notes[2] === '아이패드가 나중에 고침' && (await state(B)).notes[2] === '아이패드가 나중에 고침', '같은 항목 → 나중에 고친 쪽이 남음');

  // 행 추가·삭제·완료 체크 전파
  await tab(A, 'day'); await A.click('[data-act="day"][data-d="2"]');
  await A.click('[data-act="delRow"][data-id="2b"]'); await A.click('[data-act="delRow"][data-id="2b"]');
  await A.check('[data-row="2c"][data-f="done"]');
  await A.click('[data-act="addRow"]'); await A.keyboard.type('아이폰에서 추가한 일정');
  await syncNow(A); await syncNow(B);
  sb = await state(B);
  ok(!sb.rows[2].some(r => r.id === '2b') && sb.rows[2].find(r => r.id === '2c').done && sb.rows[2].some(r => r.place === '아이폰에서 추가한 일정'), '행 삭제·완료·추가가 아이패드에 반영');
  ok(sb.rows[2].map(r => r.id).join() === (await state(A)).rows[2].map(r => r.id).join(), '행 순서도 같음');
  await B.reload(); await B.waitForFunction(() => Sync.status === 'ok');
  ok((await B.textContent('#main')).length > 0 && (await state(B)).notes[1] === '아이폰에서 쓴 소감', '아이패드 새로고침 후에도 유지');

  // 토큰은 백업·Gist·state에 없음
  const allA = await A.evaluate(() => localStorage.getItem('trip2027'));
  ok(!allA.includes('test-token') && !gists[gid].content.includes('test-token'), '토큰은 state·백업·Gist에 저장되지 않음');
  ok(!JSON.parse(gists[gid].content).ui, '보고 있는 탭(ui)은 기기별로 따로 — Gist에 없음');

  // 초기화는 다른 기기에도 반영
  await tab(A, 'backup'); await A.click('[data-act="reset"]'); await A.click('[data-act="reset"]');
  await syncNow(A); await syncNow(B);
  ok(!(await state(B)).notes[1] && Sync_ok(await state(B)), '아이폰 초기화 → 아이패드도 초기화');

  // 변화 없으면 업로드하지 않음
  const p0 = patches; await syncNow(A); await syncNow(B);
  ok(patches === p0, '변경 없으면 Gist에 다시 쓰지 않음');

  // 연결 해제(2단계)
  await tab(B, 'backup'); await B.click('[data-act="syncOff"]');
  ok(await B.evaluate(() => Sync.on()), '연결 해제 첫 클릭: 유지');
  await B.click('[data-act="syncOff"]');
  ok(!(await B.evaluate(() => Sync.on())) && !(await B.evaluate(() => localStorage.getItem('trip2027.sync'))), '두 번째 클릭: 해제, 토큰 삭제');

  // 잘못된 토큰 (네트워크 401 로그는 정상이므로 오류 수집에서 제외)
  const ctxC = await browser.newContext({ viewport: { width: 390, height: 844 } }); await mock(ctxC);
  const C = await ctxC.newPage(); await C.goto(URL); await tab(C, 'backup');
  await C.fill('#syncToken', 'wrong'); await C.click('[data-act="syncConnect"]');
  await C.waitForSelector('#main .bad');
  ok((await C.textContent('#main .bad')).includes('토큰이 거부') && !(await C.evaluate(() => Sync.on())), '잘못된 토큰 → 안내 문구, 연결 안 됨');
  for (const X of [A, B]) { const o = await X.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth); ok(o, '동기화 화면 가로 넘침 없음'); }

  ok(errors.length === 0, '콘솔 오류·대화상자 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  server.close();
  console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
