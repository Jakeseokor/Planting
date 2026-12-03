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

  ok(errors.length === 0, '콘솔 오류·대화상자 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  server.close();
  console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
