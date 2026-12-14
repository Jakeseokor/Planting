// 아이오닉6 차계부(public/ioniq6/index.html) 회귀 테스트
// 실행: node scripts/test-ioniq6.cjs   (Playwright + Chromium 필요)
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');

const FILE = path.join(__dirname, '..', 'public', 'ioniq6', 'index.html');
const URL = 'file://' + FILE;           // 더블클릭으로 여는 것과 같은 방식
const html = fs.readFileSync(FILE, 'utf8');
const SHOT = process.env.SHOT_DIR || '/tmp';
let failed = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) failed++; };
const TABS = ['ledger', 'dash', 'charge', 'odo', 'tire', 'maint', 'set'];

(async () => {
  const code = html.replace(/\/\/.*$/gm, '');
  ok(!/toISOString/.test(code), 'toISOString 미사용');
  ok(!/\b(alert|confirm|prompt)\s*\(/.test(code), 'alert/confirm/prompt 미사용');
  ok(!/<script[^>]+src=|<link[^>]+href=["']https?:/.test(html), '외부 라이브러리 없음');

  const browser = await chromium.launch();
  // 오늘 날짜를 2026-12-06(기준점 기록일)로 고정: 실행하는 날과 상관없이 같은 결과
  const newCtx = browser.newContext.bind(browser);
  browser.newContext = async (o) => { const c = await newCtx(o); await c.clock.setFixedTime(new Date(2026, 11, 6, 12, 0, 0)); return c; };
  const errors = [];
  const newPage = async (opt) => {
    const ctx = await browser.newContext(opt);
    const p = await ctx.newPage();
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    p.on('pageerror', e => errors.push(String(e)));
    p.on('dialog', d => { errors.push('dialog ' + d.type()); d.dismiss(); });
    await p.goto(URL);
    return p;
  };
  const tab = (p, t) => p.click(`nav.tabs button[data-v="${t}"]`);
  const st = p => p.evaluate(() => JSON.parse(localStorage.getItem('ioniq6-ledger')));

  // 1) 첫 화면·기본 데이터
  let p = await newPage({ viewport: { width: 390, height: 860 } });
  ok(await p.$eval('nav.tabs button.on', b => b.textContent) === '차계부', '첫 화면은 차계부');
  let s = await st(p);
  ok(s && s.settings.goalKm === 300000 && s.settings.unitPrice === 340 && s.settings.buyDate === '2023-04-01', '기본 설정 저장');
  ok(s.logs.some(l => l.km === 81701 && l.date === '2026-12-06'), '기준점 81,701km 기록');
  ok((await p.textContent('#nowKm')).includes('81,701km'), '헤더에 현재 km');

  // 2) 선형 보간: 구입일 0km → 2026-12-06 81,701km
  const interp = await p.evaluate(() => { derive(); const a = parseD('2025-01-01'), b = parseD('2026-01-01'); return { y: agg(a, b).dist, tot: agg(parseD('2023-04-01'), parseD('2026-12-07')).dist }; });
  const perDay = 81701 / (Date.UTC(2026, 11, 7) / 864e5 - Date.UTC(2023, 3, 1) / 864e5);
  ok(Math.abs(interp.y - perDay * 365) < 1, `2025년 주행 보간 ${Math.round(interp.y)}km`);
  ok(Math.abs(interp.tot - 81701) < 0.01, '전체 기간 합 = 81,701km');

  // 3) 빠른 입력: 충전 (충전비 자동 = kWh×340) / 주행거리
  await p.fill('#qf [name=km]', '81850');
  await p.fill('#qf [name=kwh]', '40');
  ok(await p.$eval('#qf select[name=place]', e => e.value) === '회사 완속', "빠른 입력 장소 기본값 '회사 완속'");
  ok(await p.$$eval('#qf select[name=place] option', r => r.map(e => e.value).join()) === '회사 완속,집 완속,공용 완속,급속,초급속', '장소 목록(선택 목록)에 회사 완속 추가');
  ok((await p.$$('#view table, #view .plabel, #view .list')).length === 0 && !(await p.textContent('#view')).includes('빠른 입력'), "차계부 탭: 입력칸만('빠른 입력' 제목 없음)");
  for (const dev of ['iPhone 13', 'iPhone SE']) {
    const vc = await browser.newContext({ ...devices[dev] }); const vp = await vc.newPage(); await vp.goto(URL);
    const bottom = await vp.$eval('#qf .ios-btn', e => e.getBoundingClientRect().bottom);
    ok(bottom <= (await vp.evaluate(() => innerHeight)), `${dev}: 저장 버튼이 첫 화면에 보임 (${Math.round(bottom)}px)`);
    await vc.close();
  }
  ok(await p.$eval('#qf [name=km]', e => parseFloat(getComputedStyle(e).fontSize)) >= 20, '입력 글씨 20px 이상');
  await p.fill('#qf [name=kwh]', '40');
  ok(await p.$eval('#qf [name=cost]', e => e.placeholder) === '자동 13,600', '충전비 자동 계산 미리보기');
  await p.selectOption('#qf select[name=place]', '급속');
  await p.click('#qf button[type=submit]');
  s = await st(p);
  let c = s.logs.find(l => l.kind === 'charge');
  ok(c && c.cost === 13600 && c.place === '급속' && c.km === 81850, '빠른 입력 충전 저장(충전비 자동 계산)');
  await p.fill('#qf [name=km]', '81900');
  await p.click('#qf button[type=submit]');
  s = await st(p);
  ok(s.logs.filter(l => l.kind === 'odo').length === 2, '충전량 비우면 주행거리 기록');
  await p.fill('#qf [name=kwh]', '10');
  await p.click('#qf button[type=submit]');
  s = await st(p);
  ok(s.logs.filter(l => l.kind === 'charge').pop().place === '회사 완속', '장소를 안 고르면 회사 완속으로 저장');

  // 4) 2만km 경고
  await p.fill('#qf [name=km]', '150000');
  await p.click('#qf button[type=submit]');
  ok(await p.isVisible('#qmsg .warnbox'), '2만km 이상 큰 값 경고');
  ok((await st(p)).logs.length === 4, '경고 시 저장 안 됨');
  await p.fill('#qf [name=km]', '');
  await tab(p, 'dash');
  ok((await p.textContent('#view')).includes('17,000원'), '대시보드: 기간 카드에 충전비');
  ok(await p.$$eval('#view h2', h => h.map(x => x.textContent.split(' ')[0]).join()) === '전체,이번,그래프로,다가오는,기간별,최근,이', '대시보드 순서: 전체 현황 → 이번 달 → 정비 → 기간별 상세');

  // 5) 기간 전환·이동·표
  for (const m of ['week', 'month', 'year', 'day']) { await p.click(`[data-act=mode][data-v=${m}]`); ok(await p.$$eval('#view tbody tr', r => r.length) > 0, `${m} 표`); }
  await p.click('[data-act=prev]');
  ok((await p.textContent('.plabel')).includes('2026-12-05'), '이전 버튼');
  await p.click('[data-act=today]');
  await p.click('#view tbody tr:nth-child(3)');
  ok((await p.textContent('.plabel')).includes('2026-12-04'), '표 행 클릭 → 그 기간으로 이동');
  await p.click('[data-act=today]');

  // 6) + 기록 → 정비(새 타이어), 이스케이프
  await p.click('.fab');
  await p.click('[data-act=fkind][data-v=service]');
  await p.selectOption('#mf [name=item]', 'tire_new');
  await p.fill('#mf [name=km]', '81900');
  await p.fill('#mf [name=brand]', '<img src=x onerror="window.__xss=1">');
  await p.fill('#mf [name=memo]', '<b>굵게</b>');
  await p.click('#mf button[type=submit]');
  s = await st(p);
  let tt = await p.evaluate(() => { derive(); const t = tireTrack(); return { f: t.front.installKm, r: t.rear.installKm, n: t.pairs.length }; });
  ok(tt.f === 81900 && tt.r === 81900 && tt.n === 4 && s.settings.tireStartKm === 0, '4개 모두 교체 → 앞·뒤 새 쌍 #3·#4(출고 #1·#2는 교체됨, 설정은 그대로)');
  await tab(p, 'tire');
  ok(!(await p.evaluate(() => window.__xss)) && (await p.$$('#view img')).length === 0 && (await p.textContent('#view')).includes('<img'), '입력값 이스케이프');
  // 트레드 측정 → 예측
  await p.click('[data-act=preset][data-v=tread]');
  await p.fill('#mf [name=km]', '91900');
  await p.fill('#mf [name=mmF]', '7');
  await p.fill('#mf [name=mmR]', '7.5');
  await p.click('#mf button[type=submit]');
  await p.click('#mf button[type=submit]').catch(() => {});   // 2만km 경고 아님(1만) → 첫 클릭에 저장
  const ti = await p.evaluate(() => { derive(); const t = tireTrack(); return [t.front.life, t.rear.life, t.front.est]; });
  ok(Math.round(ti[0]) === 50000 && Math.round(ti[1]) === 100000 && !ti[2], `앞·뒤 트레드 따로 → 수명 앞 ${Math.round(ti[0])} / 뒤 ${Math.round(ti[1])}km`);
  // 위치교환 → 앞·뒤 바뀜, 앞 2개만 교체, 위치별 주행거리
  await p.click('[data-act=preset][data-v=rot]');
  await p.fill('#mf [name=km]', '92000');
  await p.click('#mf button[type=submit]');
  await p.click('[data-act=preset][data-v=tire_front]');
  ok(await p.isVisible('#mf [name=brand]') && !(await p.isVisible('#mf [name=mmF]')), '앞 2개 교체: 브랜드 칸만 표시');
  await p.fill('#mf [name=km]', '95000');
  await p.fill('#mf [name=brand]', '미쉐린');
  await p.click('#mf button[type=submit]');
  tt = await p.evaluate(() => { derive(); const t = tireTrack(); const by = n => t.pairs.find(x => x.no === n); return { front: t.front.no, rear: t.rear.no, p3: by(3), p4: by(4), p5: by(5), tl: t.timeline.map(x => x.text) }; });
  ok(tt.front === 5 && tt.rear === 3, '앞=#5(새 타이어), 뒤=#3(위치교환으로 뒤로)');
  ok(tt.p3.km.front === 10100 && tt.p3.km.rear === 3000, `#3: 앞 ${tt.p3.km.front} / 뒤 ${tt.p3.km.rear}km`);
  ok(tt.p4.km.rear === 10100 && tt.p4.km.front === 3000 && tt.p4.pos === 'removed' && tt.p4.removedKm === 95000, `#4: 뒤 ${tt.p4.km.rear} / 앞 ${tt.p4.km.front}km, 95,000km에 제거`);
  ok(tt.p5.brand === '미쉐린' && tt.p5.total === 0, '#5 새로 장착');
  ok(tt.tl.some(x => x.includes('#3') && x.includes('앞→뒤') && x.includes('#4') && x.includes('뒤→앞')), '위치교환 이력: 앞↔뒤 추적');
  ok((await p.textContent('#view')).includes('타이어별 주행 기록'), '타이어 탭: 타이어별 표');
  // 예전 형식 트레드(mm 하나)는 앞뒤 공통으로 처리
  const legacy = await p.evaluate(() => { S.logs.push({ id: 'old-tread', kind: 'service', date: '2026-12-06', km: 95000, memo: '', item: 'tread', mm: 6, cost: null, shop: '', brand: '' }); derive(); const t = tireTrack(); S.logs.pop(); return [t.front.lastTread.mm, t.rear.lastTread.mm]; });
  ok(legacy[0] === 6 && legacy[1] === 6, '예전 트레드 기록(mm) 호환');
  await p.evaluate(() => { derive(); render(); });

  // 7) 2단계 삭제 + 되돌리기
  await tab(p, 'dash');
  const n0 = (await st(p)).logs.length;
  const del = p.locator('[data-act=del]').first();
  await del.click();
  ok((await st(p)).logs.length === n0 && (await del.textContent()).includes('한 번 더'), '첫 클릭은 확인 상태');
  await del.click();
  ok((await st(p)).logs.length === n0 - 1, '두 번째 클릭에 삭제');
  await p.click('.toast button');
  ok((await st(p)).logs.length === n0, '되돌리기');

  // 8) 정비 탭: 완료 기록 → 상태
  await tab(p, 'maint');
  ok(await p.$$eval('#view .list .item', r => r.length) === 20, '정비 항목 20개(일반 17 + 타이어 연결 3)');
  ok(await p.$eval('#view h2', e => e.textContent) === '관리 원칙' && (await p.textContent('#view .tips')).includes('위치교환 1만km'), '정비 탭 맨 위에 관리 원칙');
  const mt = await p.evaluate(() => { derive(); const t = tireTrack(); const m = maintAll(); const g = id => m.find(x => x.item.id === id);
    return { rot: g('rot').dueKm === t.nextRot, f: g('tire_front').dueKm === Math.round(D.cur + t.front.remain), r: g('tire_rear').dueKm === Math.round(D.cur + t.rear.remain), rtxt: g('tire_rear').cycle, order: m.slice(0, 4).map(x => x.item.id).join() }; });
  ok(mt.rot, '정비 위치교환 = 타이어 탭 다음 위치교환');
  ok(mt.f && mt.r, '앞·뒤 타이어 교체 예정 = 각 쌍의 남은 수명');
  ok(mt.rtxt.includes('#3') && mt.rtxt.includes('앞 10,100km'), '뒤 타이어 항목에 쌍 번호·앞/뒤 주행 표시');
  ok(mt.order === 'rot,tread,tire_front,tire_rear', '타이어 항목은 위치교환 다음에 모아 표시');
  await p.click('[data-act=done][data-v=tire_rear]');
  ok(await p.$eval('#mf [name=item]', e => e.value) === 'tire_rear' && await p.isVisible('#mf [name=brand]'), "'완료 기록' → 뒤 타이어 교체 입력");
  await p.click('[data-act=close]');
  ok((await p.textContent('#view')).includes('주기 추정'), '추정 태그');
  await p.click('[data-act=done][data-v=ev]');
  await p.click('#mf button[type=submit]');
  const ev = await p.evaluate(() => { derive(); const m = maint(ITEMS.find(i => i.id === 'ev')); return { est: m.est, due: fmtD(m.dueT) }; });
  ok(!ev.est && ev.due === '2027-12-06', 'EV 점검 완료 → 다음 12개월 뒤');

  // 8-1) 대시보드 정비: 지났거나 1개월 안인 항목만
  await p.evaluate(() => { S.logs.push({ id: 'cabin-old', kind: 'service', date: '2026-01-01', km: 70000, memo: '', item: 'cabin', cost: null, shop: '', mm: null, mmF: null, mmR: null, brand: '' }, { id: 'bfl-old', kind: 'service', date: '2025-01-01', km: 30000, memo: '', item: 'bfl', cost: null, shop: '', mm: null, mmF: null, mmR: null, brand: '' }); persist(); });
  await tab(p, 'dash');
  const dm = await p.evaluate(() => { derive(); const win = addM(D.today, 1) - D.today; const all = maintAll(); return { want: all.filter(x => x.status === 'over' || x.days <= win).map(x => x.item.name).sort().join(), total: all.length }; });
  const shown = (await p.$$eval('#view .dash-maint .item .t', r => r.map(e => e.childNodes[0].textContent.trim()))).sort().join();
  ok(shown === dm.want && dm.want.includes('공조 에어필터') && dm.want.includes('브레이크액') && dm.want.split(',').length < dm.total, `대시보드 정비: 지남·1개월 안 ${dm.want.split(',').length}건만 표시(전체 ${dm.total}건) — ${shown}`);
  await p.evaluate(() => { S.logs = S.logs.filter(l => !['cabin-old', 'bfl-old'].includes(l.id)); persist(); render(); });

  // 9) 백업 가져오기(합치기)
  await tab(p, 'set');
  await p.fill('#impText', JSON.stringify({ logs: [{ id: 'imp1', kind: 'charge', date: '2026-11-01', km: 80000, kwh: 50, cost: 9000, place: '집 완속' }, { kind: 'nope' }] }));
  await p.click('[data-act=import]');
  s = await st(p);
  ok(s.logs.some(l => l.id === 'imp1') && s.logs.length === n0 + 2, '가져오기: 기존 기록 유지 + 추가');
  await p.fill('#impText', '{깨진');
  await p.click('[data-act=import]');
  ok((await st(p)).logs.length === n0 + 2, '깨진 JSON은 무시');

  // 9-1) 설정: 충전 장소 편집(추가·이름 변경·기본값·순서)
  const prow = name => p.locator('#plist .prow', { has: p.locator(`input[name=pname][value="${name}"]`) });
  await p.click('[data-act=padd]');
  await p.locator('#plist [name=pname]').last().fill('마트 완속');
  await prow('급속').locator('[name=pname]').fill('고속도로 급속');
  await prow('집 완속').locator('[name=pdef]').check();
  await prow('집 완속').locator('[data-act=pup]').click();
  await p.click('#pf button[type=submit]');
  s = await st(p);
  ok(s.settings.places.map(x => x.name).join() === '집 완속,회사 완속,공용 완속,고속도로 급속,초급속,마트 완속', '장소 추가·이름 변경·순서 저장');
  ok(s.settings.defaultPlace === '집 완속', '기본 장소 변경 저장');
  ok(s.logs.some(l => l.place === '고속도로 급속') && !s.logs.some(l => l.place === '급속'), '이름 바꾸면 기존 충전 기록도 변경');
  ok(s.settings.places.find(x => x.name === '고속도로 급속').fast === true, '급속 여부 유지');
  await tab(p, 'charge');
  ok(/급속 비율[\s\S]*?[1-9]/.test(await p.textContent('#view')), '바뀐 이름도 급속 비율에 포함');
  await tab(p, 'ledger');
  ok(await p.$eval('#qf select[name=place]', e => e.value) === '집 완속' && (await p.textContent('#qf')).includes('마트 완속'), '빠른 입력에 바뀐 장소·기본값 반영');
  await tab(p, 'set');
  await p.locator('#plist [name=pname]').first().fill('');
  await p.click('#pf button[type=submit]');
  ok(await p.isVisible('#pmsg .errbox'), '빈 장소 이름은 저장 안 됨');
  await tab(p, 'set');
  await p.fill('#sf [name=unitPrice]', '350');
  await p.click('#sf button[type=submit]');
  s = await st(p);
  ok(s.settings.unitPrice === 350 && s.settings.defaultPlace === '집 완속' && s.settings.places.length === 6, '설정 저장해도 장소 목록 유지');
  // 타이어 교체주기 (12V 배터리 교체주기 설정은 없음)
  ok(s.settings.tireLifeKm === 45000 && !('batteryMonths' in s.settings) && !(await p.$('#sf [name=batteryMonths]')), '교체주기: 타이어 4.5만km만 설정(12V 배터리 주기 설정 없음)');
  await p.fill('#sf [name=tireLifeKm]', '60000');
  await p.click('#sf button[type=submit]');
  s = await st(p);
  ok(s.settings.tireLifeKm === 60000, '타이어 교체주기 설정 저장');
  const cyc = await p.evaluate(() => { derive(); const m = maintAll(); const b = m.find(x => x.item.id === 'v12chg'); const tf = m.find(x => x.item.id === 'tire_front'); return { bm: b.item.months, tf: tf.cycle || '' }; });
  ok(cyc.bm === 48, '12V 배터리 교체 정비 항목은 48개월(추정) 유지');
  ok(cyc.tf.includes('60,000km(설정 교체주기)'), `측정값 없는 타이어 수명에 설정 주기 적용 (${cyc.tf.slice(0, 40)})`);
  await p.fill('#sf [name=tireLifeKm]', '45000');
  await p.click('#sf button[type=submit]');
  // 장소별 충전단가
  ok((await p.$$('#plist [name=pprice]')).length === 6, '충전 장소마다 충전단가 칸');
  await prow('고속도로 급속').locator('[name=pprice]').fill('390');
  await prow('집 완속').locator('[name=pprice]').fill('0');
  await p.click('#pf button[type=submit]');
  s = await st(p);
  ok(s.settings.places.find(x => x.name === '고속도로 급속').price === 390 && s.settings.places.find(x => x.name === '집 완속').price === 0 && s.settings.places.find(x => x.name === '마트 완속').price === null, '장소별 충전단가 저장(비우면 기본 단가, 0 = 무료)');
  await prow('마트 완속').locator('[name=pprice]').fill('-5');
  await p.click('#pf button[type=submit]');
  ok((await p.textContent('#pmsg')).includes('충전단가는'), '잘못된 장소 단가 거부');
  await prow('마트 완속').locator('[name=pprice]').fill('');
  await tab(p, 'ledger');
  ok(await p.$eval('#qf [name=unit]', e => e.value) === '0', '기본 장소(집 완속, 무료) 단가 자동 입력');
  await p.selectOption('#qf select[name=place]', '고속도로 급속');
  ok(await p.$eval('#qf [name=unit]', e => e.value) === '390', '장소 선택하면 그 장소 충전단가 자동 입력');
  await p.selectOption('#qf select[name=place]', '마트 완속');
  ok(await p.$eval('#qf [name=unit]', e => e.value) === '350', '단가 없는 장소는 기본 단가');
  await p.selectOption('#qf select[name=place]', '고속도로 급속');
  await p.fill('#qf [name=kwh]', '20');
  ok(await p.$eval('#qf [name=cost]', e => e.placeholder) === '자동 7,800', '장소 단가로 충전비 미리보기(20 × 390)');
  await p.fill('#qf [name=unit]', '400');
  await p.click('#qf .ios-btn');
  s = await st(p);
  ok(s.logs.some(l => l.kind === 'charge' && l.kwh === 20 && l.cost === 8000 && l.place === '고속도로 급속'), '자동 입력된 단가를 고쳐서 저장(20 × 400 = 8,000원)');
  await p.evaluate(() => { S.logs = S.logs.filter(l => !(l.kind === 'charge' && l.kwh === 20 && l.cost === 8000)); persist(); render(); $('#toast').innerHTML = ''; });
  await tab(p, 'set');
  await p.locator('#plist [name=pprice]').first().fill('');
  await p.click('#pf button[type=submit]');

  // 10) 모든 탭 · 가로 넘침 (390 / 1200) · 다크 모드
  for (const [w, scheme] of [[390, 'light'], [1200, 'light'], [390, 'dark']]) {
    const q = await newPage({ viewport: { width: w, height: 900 }, colorScheme: scheme });
    await q.evaluate(d => localStorage.setItem('ioniq6-ledger', d), JSON.stringify(s));
    await q.reload();
    for (const t of TABS) {
      await tab(q, t);
      const o = await q.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      ok(o[0] <= o[1], `${w}px ${scheme} ${t}: 가로 넘침 없음 (${o[0]}≤${o[1]})`);
      if (t === 'ledger' || t === 'dash' || t === 'charge') await q.screenshot({ path: path.join(SHOT, `ioniq6-${w}-${scheme}-${t}.png`), fullPage: true });
    }
    await q.click('.fab');
    ok(await q.isVisible('#mf'), `${w}px 입력 창 열림`);
    await q.keyboard.press('Escape');
  }

  // 11) 빈 상태 안내
  const e = await newPage({ viewport: { width: 390, height: 860 } });
  await e.evaluate(() => localStorage.setItem('ioniq6-ledger', JSON.stringify({ settings: {}, logs: [] })));
  await e.reload();
  await tab(e, 'dash');
  ok((await e.textContent('#view')).includes('아직 기록이 없어요'), '빈 상태 안내(기간별)');
  await tab(e, 'charge');
  ok((await e.textContent('#view')).includes('아직 충전 기록이 없어요'), '빈 상태 안내(충전)');
  // 깨진 저장 데이터
  await e.evaluate(() => localStorage.setItem('ioniq6-ledger', '{broken'));
  await e.reload();
  ok(await e.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('ioniq6-ledger.corrupt.'))), '깨진 데이터 보관 후 새로 시작');

  // 12) 아이폰 홈 화면 앱: 아이콘·메타·설치 안내·오프라인
  const icon = /rel="apple-touch-icon" sizes="180x180" href="data:image\/png;base64,([^"]+)"/.exec(html);
  const png = icon && Buffer.from(icon[1], 'base64');
  ok(png && png.readUInt32BE(16) === 180 && png.readUInt32BE(20) === 180, '홈 화면 아이콘: 180×180 PNG 내장');
  ok(/apple-mobile-web-app-capable" content="yes"/.test(html), '홈 화면 앱 메타 태그');
  const ip = await browser.newContext({ ...devices['iPhone 13'] });
  const ipp = await ip.newPage();
  ipp.on('pageerror', e => errors.push(String(e)));
  await ipp.goto(URL);
  ok(await ipp.isVisible('.install'), '아이폰 Safari: 설치 안내 표시');
  let o = await ipp.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  ok(o[0] <= o[1], `아이폰 13 화면 가로 넘침 없음 (${o[0]}≤${o[1]})`);
  await ipp.click('[data-act=hideInstall]');
  await ipp.reload();
  ok(!(await ipp.isVisible('.install')), '안내 닫기 유지');
  await ip.close();
  const sa = await browser.newContext({ ...devices['iPhone 13'] });
  await sa.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
  const sap = await sa.newPage();
  await sap.goto(URL);
  ok(!(await sap.isVisible('.install')), '홈 화면 앱 실행 시 안내 숨김');
  await sa.close();
  // 오프라인: http로 서빙 → 서비스 워커 등록 → 오프라인에서 다시 열기
  const http = require('http'); let NEWVER = false;
  const DIR = path.dirname(FILE);
  const server = http.createServer((q, r) => {
    const f = q.url.split('?')[0].endsWith('/') ? 'index.html' : path.basename(q.url.split('?')[0]);
    const fp = path.join(DIR, f);
    if (!fs.existsSync(fp)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
    r.end(NEWVER && f === 'index.html' ? fs.readFileSync(fp, 'utf8').replace('<title>', '<title>NEWVER ') : fs.readFileSync(fp));
  });
  await new Promise(r => server.listen(0, r));
  const off = await browser.newContext({ viewport: { width: 390, height: 860 } });
  const op = await off.newPage();
  op.on('pageerror', e => errors.push(String(e)));
  await op.goto(`http://127.0.0.1:${server.address().port}/ioniq6/`);
  await op.evaluate(() => navigator.serviceWorker.ready);
  await op.reload();
  await op.waitForFunction(() => navigator.serviceWorker.controller);
  await op.fill('#qf [name=km]', '82000');
  await op.click('#qf button[type=submit]');
  await off.setOffline(true);
  await op.reload();
  ok((await op.textContent('#nowKm')).includes('82,000km'), '오프라인에서도 열리고 기록 유지');
  // 온라인으로 돌아오면 저장본이 아니라 서버의 새 버전을 바로 보여 줌(한 번 열면 반영)
  await off.setOffline(false); NEWVER = true;
  await op.reload();
  ok(await op.evaluate(() => document.title.includes('NEWVER')), '온라인이면 새 버전을 바로 보여 줌(오래된 저장본 아님)');
  NEWVER = false;
  await op.click('nav.tabs button[data-v="set"]');
  ok(/버전 \d{4}\.\d{2}\.\d{2}/.test(await op.textContent('#ver')), '설정 탭 맨 아래 버전 표시');

  // 12-1) 새로고침해도 작성 중인 입력 유지 + 새로고침 경고
  const dc = await browser.newContext({ viewport: { width: 390, height: 860 } });
  const dp = await dc.newPage();
  dp.on('dialog', d => d.accept());
  dp.on('pageerror', e => errors.push(String(e)));
  await dp.goto(URL);
  ok(await dp.evaluate(() => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return !ev.defaultPrevented; }), '입력 없으면 새로고침 경고 없음');
  await dp.fill('#qf [name=km]', '81800');
  await dp.fill('#qf [name=kwh]', '33.3');
  await dp.selectOption('#qf select[name=place]', '집 완속');
  ok(await dp.evaluate(() => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; }), '입력 중이면 새로고침 경고');
  await dp.click('nav.tabs button[data-v="dash"]');
  await dp.click('nav.tabs button[data-v="ledger"]');
  ok(await dp.$eval('#qf [name=kwh]', e => e.value) === '33.3', '탭을 옮겨도 입력 유지');
  await dp.reload();
  ok(await dp.$eval('#qf [name=km]', e => e.value) === '81800' && await dp.$eval('#qf [name=kwh]', e => e.value) === '33.3' && await dp.$eval('#qf select[name=place]', e => e.value) === '집 완속', '새로고침 후 입력 되살림');
  ok((await dp.textContent('#toast')).includes('되살렸어요'), '되살림 안내 메시지');
  await dp.click('#qf .ios-btn');
  ok(await dp.evaluate(() => localStorage.getItem('ioniq6-ledger.draft') === null), '저장하면 임시 입력 삭제');
  await dp.click('[data-act=add]:visible');
  await dp.click('[data-act=fkind][data-v=charge]');
  await dp.fill('#mf [name=kwh]', '12');
  await dp.fill('#mf [name=memo]', '기록 창 메모');
  await dp.reload();
  ok(await dp.isVisible('#mf') && await dp.$eval('#mf [name=memo]', e => e.value) === '기록 창 메모', '새로고침 후 기록 창도 되살림');
  await dp.click('[data-act=close]');
  ok(await dp.evaluate(() => localStorage.getItem('ioniq6-ledger.draft') === null), '기록 창 취소하면 임시 입력 삭제');
  await dc.close();

  // 12-2) 사용성·보안 점검 항목
  ok(/Content-Security-Policy[^>]+default-src 'none'[^>]+connect-src 'self'/.test(html), 'CSP: 외부 접속·외부 스크립트 차단');
  for (const dev of ['iPhone 13', 'iPhone SE']) {
    const uc = await browser.newContext({ ...devices[dev] }); const up = await uc.newPage();
    up.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await up.goto(URL);
    const r = await up.evaluate(() => { const vw = innerWidth; const bs = [...document.querySelectorAll('nav.tabs button')]; return { hidden: bs.filter(b => { const q = b.getBoundingClientRect(); return q.left < 0 || q.right > vw + 0.5; }).map(b => b.textContent), minH: Math.min(...bs.map(b => b.getBoundingClientRect().height)) }; });
    ok(r.hidden.length === 0 && r.minH >= 44, `${dev}: 탭 7개가 한 화면에 모두 보이고 높이 44px 이상 (${r.hidden.join() || '모두 보임'}, ${Math.round(r.minH)}px)`);
    ok(await up.isHidden('.fab'), `${dev}: 차계부 탭에서는 + 기록 버튼이 입력칸을 가리지 않음(숨김)`);
    await uc.close();
  }
  const up = await newPage({ viewport: { width: 390, height: 860 } });
  await up.click('#qf .ios-sub');
  ok(await up.isVisible('#mf') && await up.$eval('#mf [name=item]', e => !!e), "차계부 탭 '정비·타이어 기록 추가' → 정비 기록 창");
  await up.click('[data-act=close]');
  // 디자인: 아이콘 행·충전량 칩·장소 칩
  ok((await up.$$('#qf .ios-row .ico')).length === 6, '입력 행마다 아이콘');
  // 충전단가: 기본값 = 설정 단가, 바꾸면 충전비 자동 계산에 반영
  ok(await up.$eval('#qf [name=unit]', e => e.value) === '340', '충전단가 기본값 = 설정 단가(340)');
  await up.fill('#qf [name=kwh]', '10'); await up.fill('#qf [name=unit]', '390');
  ok(await up.$eval('#qf [name=cost]', e => e.placeholder) === '자동 3,900', '충전단가 바꾸면 충전비 미리보기 반영');
  ok(await up.evaluate(() => JSON.parse(localStorage.getItem('ioniq6-ledger.draft')).q.unit) === '390', '입력한 충전단가 임시 저장');
  await tab(up, 'dash'); await tab(up, 'ledger');
  ok(await up.$eval('#qf [name=unit]', e => e.value) === '390', '탭을 옮겨도 입력한 충전단가 유지');
  await up.fill('#qf [name=km]', '81720');
  await up.click('#qf .ios-btn');
  ok((await st(up)).logs.some(l => l.kind === 'charge' && l.kwh === 10 && l.cost === 3900), '충전단가 390 × 10kWh = 3,900원 저장');
  ok(await up.$eval('#qf [name=unit]', e => e.value) === '340', '저장 후 충전단가는 설정값으로 돌아감');
  await up.fill('#qf [name=kwh]', '5'); await up.fill('#qf [name=unit]', '0');
  ok(await up.$eval('#qf [name=cost]', e => e.placeholder) === '무료 0', '충전단가 0원 → 무료 미리보기');
  await up.click('#qf .ios-btn');
  ok((await st(up)).logs.some(l => l.kind === 'charge' && l.kwh === 5 && l.cost === 0) && (await up.textContent('#toast')).includes('무료'), '충전단가 0원(무료) 저장');
  await up.fill('#qf [name=kwh]', '5'); await up.fill('#qf [name=unit]', '6000');
  await up.click('#qf .ios-btn');
  ok((await up.textContent('#qmsg')).includes('충전단가는'), '충전단가 5,000원 초과 거부');
  await up.evaluate(() => { S.logs = S.logs.filter(l => l.kind !== 'charge'); persist(); draft = {}; saveDraft(); render(); $('#toast').innerHTML = ''; });
  // 머리글 둘째 줄: 이번 달 주행 / 월평균
  const mon = await up.evaluate(() => { const [a, b] = range('month', D.today); return { mon: kmS(agg(a, b).dist), avg: kmS(D.kpd * 30.4375), w: parseFloat($('#hbarM').style.width) }; });
  ok((await up.textContent('#monKm')) === `이번 달 ${mon.mon} / 월평균 ${mon.avg}` && mon.w >= 0 && mon.w <= 100, `머리글: 이번 달 ${mon.mon} / 월평균 ${mon.avg} 막대(${mon.w}%)`);
  ok((await up.$$('header .hbar')).length === 2 && (await up.$$('header .hcar')).length === 2, '머리글 두 줄 모두 빛나는 막대 + 자동차 아이콘');
  // 차계부 배치: 날짜·장소·계기판·충전량·충전비·충전단가, +10/+20/+50·안내 상자 없음
  ok(await up.$$eval('#qf .ios-row > span', r => r.map(e => e.textContent).join()) === '날짜,장소,계기판,충전량,충전비,충전단가', '입력 순서: 날짜·장소·계기판·충전량·충전비·충전단가');
  ok(!(await up.$('[data-act=kadd]')) && !(await up.$('.ios-info')) && !(await up.textContent('#qf')).includes('비우면'), '+10/+20/+50·하단 안내 삭제');
  // 충전량·충전비가 있으면 충전단가 = 충전비 ÷ 충전량
  await up.fill('#qf [name=kwh]', '30');
  ok(await up.$eval('#qf [name=cost]', e => e.placeholder) === '자동 10,200' && await up.$eval('#qf [name=unit]', e => e.value) === '340', '충전비 비면: 장소 기본 단가로 충전비 미리보기');
  await up.fill('#qf [name=cost]', '12000');
  ok(await up.$eval('#qf [name=unit]', e => e.value + '|' + e.classList.contains('calc')) === '400|true', '충전량 30 + 충전비 12,000 → 충전단가 400(계산값)');
  await up.fill('#qf [name=kwh]', '32');
  ok(await up.$eval('#qf [name=unit]', e => e.value) === '375', '충전량 바꾸면 단가 다시 계산(12,000÷32=375)');
  await up.fill('#qf [name=cost]', '');
  ok(await up.$eval('#qf [name=unit]', e => e.value + '|' + e.classList.contains('calc')) === '340|false', '충전비 지우면 장소 기본 단가로 돌아감');
  await up.fill('#qf [name=cost]', '12000');
  await tab(up, 'dash'); await tab(up, 'ledger');
  ok(await up.$eval('#qf [name=unit]', e => e.value) === '375', '탭을 옮겨도 계산된 단가 유지');
  await up.fill('#qf [name=cost]', ''); await up.fill('#qf [name=kwh]', '');
  ok((await up.$eval('header h1', e => parseFloat(getComputedStyle(e).fontSize))) === 23 && /74, 222, 128|rgb\(74/.test(await up.$eval('header h1', e => getComputedStyle(e).backgroundImage)), '제목: 원래 크기(23px) + 밝은 초록 바탕');
  await up.click('[data-act=qplace][data-v="집 완속"]');
  ok(await up.$eval('#qf select[name=place]', e => e.value) === '집 완속' && await up.$eval('[data-act=qplace].on', e => e.dataset.v) === '집 완속', '장소 칩 → 선택 목록과 연동');
  await up.selectOption('#qf select[name=place]', '회사 완속');
  ok(await up.$eval('[data-act=qplace].on', e => e.dataset.v) === '회사 완속', '선택 목록 → 장소 칩 표시 연동');
  await up.fill('#qf [name=kwh]', '');
  ok((await up.textContent('#nowKm')).includes('목표 30만km') && await up.$eval('#hbarI', e => parseFloat(e.style.width) > 20), '머리글: 목표 진행 막대');
  // 저장 결과 안내 + 되돌리기
  await up.fill('#qf [name=km]', '81750'); await up.fill('#qf [name=kwh]', '20');
  await up.click('#qf .ios-btn');
  ok((await up.textContent('#toast')).includes('충전 20.0kWh · 6,800원 (회사 완속) 저장'), '저장 안내에 kWh·금액·장소 표시');
  await up.click('#toast button');
  ok((await st(up)).logs.filter(l => l.kind === 'charge').length === 0, '빠른 입력 저장 되돌리기');
  // km가 이전 기록보다 작으면 경고
  await up.fill('#qf [name=km]', '80000');
  await up.click('#qf .ios-btn');
  ok((await up.textContent('#qmsg')).includes('보다 적어요') && (await st(up)).logs.length === 1, 'km가 이전 기록보다 작으면 경고(저장 안 함)');
  await up.click('#qf .ios-btn');
  ok((await st(up)).logs.length === 2, '한 번 더 누르면 저장');
  // 대시보드 그래프
  await up.evaluate(() => { S.logs.push(normLog({ id: 'gc1', kind: 'charge', date: '2026-12-05', km: 81600, kwh: 30, cost: 10200, place: '회사 완속' })); persist(); });
  await tab(up, 'dash');
  ok((await up.$$('.dash-charts .card')).length === 4 && (await up.$$('.dash-charts svg')).length >= 3 && !!(await up.$('#view .hero svg.dn')), '대시보드 그래프: 진행률 링 + 월별 주행·비용·장소 비율·전비');
  ok((await up.textContent('.dash-charts')).includes('회사 완속'), '충전 장소 비율에 장소 이름');
  await up.evaluate(() => { S.logs = S.logs.filter(l => l.id !== 'gc1'); persist(); });
  await tab(up, 'ledger');
  // 백업 알림
  await up.evaluate(() => { for (let i = 0; i < 4; i++) S.logs.push(normLog({ id: 'nag' + i, kind: 'odo', date: '2026-12-0' + (i + 1), km: 81000 + i })); persist(); });
  await tab(up, 'dash');
  ok(await up.isVisible('.backup-nag'), '기록 5건 이상·백업 없음 → 대시보드 백업 알림');
  await tab(up, 'set');
  await up.click('[data-act=copy]');
  await tab(up, 'dash');
  ok(!(await up.$('.backup-nag')) && !!(await up.evaluate(() => JSON.parse(localStorage.getItem('ioniq6-ledger.ui')).lastBackup)), '백업하면 알림 사라짐(마지막 백업 날짜 기록)');
  ok(!(await up.evaluate(() => backupText())).includes('lastBackup'), '백업 시각은 기기 설정(백업 파일에 안 들어감)');
  // CSV: BOM·따옴표·수식 주입 방지
  const csv = await up.evaluate(() => { S.logs.push(normLog({ id: 'csv1', kind: 'service', date: '2026-12-06', km: 81701, item: 'etc', cost: 1000, shop: '=HYPERLINK("x")', memo: '쉼표, "따옴표"\n줄바꿈' })); return csvText(); });
  ok(csv.charCodeAt(0) === 0xfeff && csv.startsWith('﻿날짜,종류,계기판km'), 'CSV: 엑셀용 BOM과 머리글');
  ok(csv.includes(`"'=HYPERLINK(""x"")"`) && csv.includes('"쉼표, ""따옴표""\n줄바꿈"'), 'CSV: 수식 주입 방지·따옴표 처리');
  // 가져오기 크기 제한
  await tab(up, 'set');
  await up.evaluate(() => { $('#impText').value = '{"logs":[' + ' '.repeat(5 * 1024 * 1024) + ']}'; });
  await up.click('[data-act=import]');
  ok((await up.textContent('#toast')).includes('5MB 초과'), '가져오기 5MB 초과 거부');
  await up.context().close();

  // 12-3) 저장 버튼마다 자동 백업: 아이폰은 백업 파일 저장(공유 창/다운로드) + 기기 안 최근 5개 + 되돌리기, 제목 아래 간격
  {
    const ac = await browser.newContext({ ...devices['iPhone 13'] }); const ap = await ac.newPage();
    ap.on('pageerror', e => errors.push(String(e))); ap.on('dialog', d => { errors.push('dialog'); d.dismiss(); });
    await ap.goto(URL);
    ok(await ap.evaluate(() => { const h = document.querySelector('.hd h1').getBoundingClientRect(), r = document.querySelector('.hrows').getBoundingClientRect(); return r.top - h.bottom >= 7.5; }), '제목과 아래 줄 간격 넓힘(8px)');
    let dl = ap.waitForEvent('download', { timeout: 5000 }).catch(() => null);
    await ap.fill('#qf [name=km]', '81800'); await ap.fill('#qf [name=kwh]', '20'); await ap.click('#qf .ios-btn');
    dl = await dl;
    ok(dl && /^ioniq6-ledger-2026-12-06\.json$/.test(dl.suggestedFilename()), '아이폰: 빠른 입력 저장 → 백업 파일 자동 저장');
    ok(await ap.evaluate(() => abList().length === 1 && JSON.parse(abList()[0].text).logs.some(l => l.kwh === 20) && JSON.parse(localStorage.getItem('ioniq6-ledger.ui')).lastBackup === '2026-12-06'), '기기 안 자동 백업 1개 + 마지막 백업 날짜 갱신');
    await ap.click('nav.tabs button[data-v="set"]');
    dl = ap.waitForEvent('download', { timeout: 5000 }).catch(() => null);
    await ap.fill('#sf [name=goalKm]', '320000'); await ap.click('#sf [type=submit]');
    ok(!!(await dl), '설정 저장 → 백업 파일 자동 저장');
    dl = ap.waitForEvent('download', { timeout: 5000 }).catch(() => null);
    await ap.click('#pf [type=submit]');
    ok(!!(await dl), '충전 장소 저장 → 백업 파일 자동 저장');
    ok(await ap.$eval('#autoFile', e => e.checked) && (await ap.$$('.ablist [data-act=abrest]')).length === 2, '설정 탭: 자동 저장 켜짐 + 자동 백업 목록(같은 내용은 1개로)');
    await ap.uncheck('#autoFile');
    await ap.click('nav.tabs button[data-v="ledger"]');
    dl = ap.waitForEvent('download', { timeout: 1500 }).catch(() => null);
    await ap.fill('#qf [name=kwh]', '30'); await ap.click('#qf .ios-btn');
    ok(!(await dl) && await ap.evaluate(() => abList().length === 3), '자동 파일 저장 끄면 파일은 안 받고 기기 안 자동 백업만');
    await ap.click('nav.tabs button[data-v="set"]');
    const rb = ap.locator('.ablist [data-act=abrest]').nth(2); await rb.click(); await rb.click();
    const st2 = await st(ap);
    ok(st2.settings.goalKm === 300000 && !st2.logs.some(l => l.kwh === 30) && st2.logs.some(l => l.kwh === 20), '자동 백업 되돌리기(2단계) → 그때 상태로');
    await ac.close();
  }

  // 12-2) 기기 간 동기화: GitHub Gist API를 가짜 서버로 대체해 아이폰(390px)·아이패드(1024px) 두 기기 시뮬레이션
  {
    const TOKEN = 'ghp_TESTTOKEN0123456789abcdef', gists = {}; let gidN = 0, lastFile = '', noT = 0, hold = {};
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS', 'content-type': 'application/json' };
    const mock = (cx, who) => cx.route('https://api.github.com/**', async route => {
      const req = route.request(), u = new globalThis.URL(req.url()), m = req.method();
      const send = (status, body) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
      if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
      if (req.headers()['authorization'] !== 'Bearer ' + TOKEN) return send(401, { message: 'Bad credentials' });
      const view = id => ({ id, files: Object.fromEntries(Object.entries(gists[id].files).map(([k, v]) => [k, { filename: k, content: v, truncated: false }])) });
      if (u.pathname === '/gists' && m === 'POST') { const b = JSON.parse(req.postData()); const id = 'a1b2c3d4e5f6' + (++gidN); gists[id] = { public: b.public, files: Object.fromEntries(Object.entries(b.files).map(([k, v]) => [k, v.content])) }; lastFile = Object.values(b.files)[0].content; return send(201, view(id)); }
      const mm = /^\/gists\/(\w+)$/.exec(u.pathname);
      if (mm && gists[mm[1]] && m === 'GET') { if (!u.searchParams.get('t')) noT++; const v = view(mm[1]); if (hold[who]) await hold[who]; return send(200, v); }   // hold: 예전 내용을 늦게 돌려줌(경쟁 재현)
      if (mm && gists[mm[1]] && m === 'PATCH') { const b = JSON.parse(req.postData()); Object.entries(b.files).forEach(([k, v]) => { if (v === null) delete gists[mm[1]].files[k]; else { gists[mm[1]].files[k] = v.content; lastFile = v.content; } }); return send(200, view(mm[1])); }
      return send(404, { message: 'Not Found' });
    });
    const mk = async (vp, who) => { const cx = await browser.newContext({ viewport: vp }); await mock(cx, who); const pg = await cx.newPage();
      pg.on('console', m => { if (m.type() === 'error' && !/401|404/.test(m.text())) errors.push(m.text()); }); pg.on('pageerror', e => errors.push(String(e))); pg.on('dialog', d => { errors.push('dialog'); d.dismiss(); });
      await pg.goto(URL); return [cx, pg]; };
    const [ca, A] = await mk({ width: 390, height: 844 }, 'A'), [cb, B] = await mk({ width: 1024, height: 768 }, 'B');
    let clk = new Date(2026, 11, 6, 12, 0, 0).getTime();
    const tick = async () => { clk += 60000; await ca.clock.setFixedTime(clk); await cb.clock.setFixedTime(clk); };
    const idle = X => X.waitForFunction(() => !Sync.busy && !Sync.timer, null, { timeout: 8000 });
    const sync = async X => { await X.evaluate(() => Sync.now()); await idle(X); };
    const gist = () => lastFile;   // 마지막으로 올린 기기 파일
    const gistAll = () => Object.values(gists).map(g => Object.values(g.files).join('\n')).join('\n');
    const devFile = async X => gists[Object.keys(gists)[0]].files['ioniq6-ledger.' + await X.evaluate(() => Sync.cfg.dev) + '.json'];
    ok(/connect-src 'self' https:\/\/api\.github\.com https:\/\/gist\.githubusercontent\.com;/.test(html), 'CSP: GitHub Gist API만 추가 허용');
    // 아이폰: 새 Gist 만들기
    await tab(A, 'set');
    ok((await A.$eval('#syTok', e => e.type)) === 'password', '토큰 입력칸은 가려짐(password)');
    await A.fill('#syTok', TOKEN); await A.click('[data-act=symake]');
    await A.waitForSelector('#syId');
    const gid = await A.$eval('#syId', e => e.value);
    ok(gid && gists[gid] && gists[gid].public === false && JSON.parse(gist()).logs.length >= 1, '아이폰: 비공개 Gist 생성 + 기록 올림');
    // 아이폰에서 충전 기록 → 1.5초 뒤 자동 업로드
    await tick(); await tab(A, 'ledger');
    await A.fill('#qf [name=km]', '81900'); await A.fill('#qf [name=kwh]', '33.3'); await A.click('#qf .ios-btn');
    ok(await A.evaluate(() => Sync.busy && !Sync.timer), '저장 버튼 → 기다리지 않고 바로 동기화 시작');
    await idle(A);
    ok(JSON.parse(gist()).logs.some(l => l.kwh === 33.3 && l._mt > 0), '아이폰 저장 → 자동으로 Gist에 올림(수정 시각 포함)');
    // 아이패드: 같은 토큰 + Gist ID로 연결 → 아이폰 기록 받음
    await tab(B, 'set'); await B.fill('#syTok', TOKEN); await B.fill('#syGist', 'https://gist.github.com/someone/' + gid);
    await B.click('[data-act=sylink]'); await B.waitForSelector('#syId'); await idle(B);
    let sb = await st(B);
    ok(sb.logs.some(l => l.kwh === 33.3), '아이패드 연결(Gist 주소 붙여넣기도 됨) → 아이폰 기록을 받음');
    // 아이패드에서 기록 삭제 → 아이폰이 돌아오면 삭제 반영
    await tick(); await tab(B, 'charge');
    const delBtn = B.locator('[data-act=del]').first(); await delBtn.click(); await delBtn.click();
    await B.waitForFunction(() => !!Sync.timer); await idle(B);
    ok(!JSON.parse(gist()).logs.some(l => l.kwh === 33.3) && Object.keys(JSON.parse(gist()).deleted).length === 1, '아이패드 삭제 → Gist에 삭제 표시');
    await A.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await idle(A);
    ok(!(await st(A)).logs.some(l => l.kwh === 33.3), '아이폰으로 돌아오면 삭제가 반영됨');
    // 서로 다른 기록 동시에 추가 → 둘 다 남음 / 같은 설정을 양쪽에서 고치면 나중 것
    await tick(); await A.evaluate(() => { S.logs.push(normLog({ id: 'pa', kind: 'odo', date: '2026-12-06', km: 81950 })); persist(); });
    await tick(); await B.evaluate(() => { S.logs.push(normLog({ id: 'pb', kind: 'odo', date: '2026-12-06', km: 81960 })); persist(); });
    await idle(A); await idle(B); await sync(A); await sync(B);
    ok((await st(A)).logs.some(l => l.id === 'pb') && (await st(B)).logs.some(l => l.id === 'pa'), '양쪽에서 따로 추가한 기록은 모두 남음');
    await tick(); await tab(A, 'set'); await A.fill('#sf [name=goalKm]', '350000'); await A.click('#sf [type=submit]'); await idle(A);
    await tick(); await tab(B, 'set'); await B.fill('#sf [name=goalKm]', '400000'); await B.click('#sf [type=submit]'); await idle(B);
    await sync(A);
    ok((await st(A)).settings.goalKm === 400000 && (await st(B)).settings.goalKm === 400000, '같은 설정을 양쪽에서 고치면 나중에 고친 값(40만km)');
    ok((await A.textContent('#nowKm')).includes('40만'), '받은 설정이 화면(머리글)에 반영');
    // 경쟁: 아이패드가 예전 내용을 읽는 사이 아이폰이 저장해도, 아이패드 저장이 아이폰 기록을 지우지 않음(기기마다 자기 파일)
    await tick(); await B.evaluate(() => { S.logs.push(normLog({ id: 'rb', kind: 'odo', date: '2026-12-06', km: 81962 })); persist(); clearTimeout(Sync.timer); Sync.timer = 0; });
    let release; hold.B = new Promise(r => { release = r; });
    const bRun = B.evaluate(() => Sync.now());
    await new Promise(r => setTimeout(r, 300));
    await tick(); await A.evaluate(() => { S.logs.push(normLog({ id: 'ra', kind: 'odo', date: '2026-12-06', km: 81961 })); persist(); }); await idle(A);
    release(); hold.B = null; await bRun; await idle(B);
    ok(JSON.parse(await devFile(A)).logs.some(l => l.id === 'ra') && JSON.parse(await devFile(B)).logs.some(l => l.id === 'rb'), '경쟁: 예전 내용을 읽은 아이패드가 저장해도 아이폰 기록이 Gist에 남음');
    await sync(B); await sync(A);
    ok((await st(B)).logs.some(l => l.id === 'ra') && (await st(A)).logs.some(l => l.id === 'rb'), '경쟁 뒤 다음 동기화에서 양쪽 모두 반영');
    ok(Object.keys(gists[gid].files).filter(n => /^ioniq6-ledger\.[0-9a-f]+\.json$/.test(n)).length === 2 && !gists[gid].files['ioniq6-ledger.json'], 'Gist: 기기마다 파일 1개(ioniq6-ledger.<기기>.json)');
    ok(noT === 0, 'Gist 읽기에 ?t= 붙여 중간 캐시 피함');
    ok(await A.$eval('#syncChip', e => !e.hidden && /^동기화 \d\d:\d\d$/.test(e.textContent)), '머리글에 동기화 상태(마지막 시각) 표시');
    // 입력 중에는 화면을 다시 그리지 않음
    await tick(); await B.evaluate(() => { S.logs.push(normLog({ id: 'pc', kind: 'odo', date: '2026-12-06', km: 81970 })); persist(); }); await idle(B);
    await tab(A, 'ledger'); await A.click('#qf [name=memo], #qf [name=kwh]'); await A.keyboard.type('12');
    await sync(A);
    ok(await A.$eval('#qf [name=kwh]', e => e.value === '12' && document.activeElement === e) && (await st(A)).logs.some(l => l.id === 'pc'), '입력 중에는 다시 그리지 않고(입력 유지) 데이터만 받음');
    await A.fill('#qf [name=kwh]', '');
    // 토큰은 상태·백업·Gist에 없음
    const tokenLeak = await A.evaluate(tk => localStorage.getItem('ioniq6-ledger').includes(tk) || backupText().includes(tk), TOKEN);
    ok(!tokenLeak && !gistAll().includes(TOKEN), '토큰은 기록·백업·Gist에 들어가지 않음(이 기기 동기화 설정에만)');
    // 마지막 동기화 표시·연결 해제(2단계)
    await tab(B, 'set');
    ok((await B.textContent('#syInfo')).includes('마지막 동기화: 2026-12-06'), '마지막 동기화 시각 표시');
    await B.click('[data-act=syoff]');
    ok(await B.evaluate(() => Sync.on()), '연결 해제: 첫 클릭은 확인 상태');
    await B.click('[data-act=syoff]');
    ok(!(await B.evaluate(() => Sync.on())) && (await st(B)).logs.length > 1 && await B.isVisible('#syTok'), '연결 해제 → 기록은 그대로, 다시 연결 화면');
    // 잘못된 토큰 → 안내
    await B.fill('#syTok', 'ghp_WRONGTOKEN0123456789abcdef'); await B.fill('#syGist', gid); await B.click('[data-act=sylink]');
    await B.waitForSelector('#symsg .warnbox');
    ok((await B.textContent('#symsg')).includes('토큰이 맞지 않') && !(await B.evaluate(() => Sync.on())), '잘못된 토큰 → "토큰이 맞지 않거나 만료" 안내, 연결 안 됨');
    ok(await B.$eval('#syncChip', e => e.hidden), '동기화 꺼지면 머리글 표시 숨김');
    // 예전 버전(단일 파일 ioniq6-ledger.json) Gist에 연결 → 내용을 받고 기기 파일로 옮김
    gists.legacy0000000 = { public: false, files: { 'ioniq6-ledger.json': JSON.stringify({ v: 1, settings: {}, settingsMt: 0, deleted: {}, logs: [{ id: 'old1', kind: 'odo', date: '2026-12-01', km: 81000, _mt: 5 }] }) } };
    await B.fill('#syTok', TOKEN); await B.fill('#syGist', 'legacy0000000'); await B.click('[data-act=sylink]'); await B.waitForSelector('#syId'); await idle(B);
    const lg = gists.legacy0000000.files;
    ok((await st(B)).logs.some(l => l.id === 'old1') && !lg['ioniq6-ledger.json'] && Object.keys(lg).length === 1 && JSON.parse(Object.values(lg)[0]).logs.some(l => l.id === 'old1'), '예전 단일 파일 Gist → 내용 받고 기기 파일로 옮김');
    // 연결 오류면 머리글에 '동기화 안 됨'
    await B.evaluate(() => { Sync.cfg.token = 'ghp_EXPIREDTOKEN0123456789abc'; }); await sync(B);
    ok(await B.$eval('#syncChip', e => !e.hidden && e.textContent === '동기화 안 됨' && e.classList.contains('err')), '동기화 오류 → 머리글 "동기화 안 됨"(빨강)');
    for (const [X, w] of [[A, 390], [B, 1024]]) { await tab(X, 'set'); ok(await X.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `동기화 카드 ${w}px 가로 넘침 없음`); }
    await ca.close(); await cb.close();
  }

  // 13) 아이폰 앱(ios/Ioniq6Ledger.swiftpm): 웹 파일 복사본 일치 · 앱 안 동작
  const APP = path.join(__dirname, '..', 'ios', 'Ioniq6Ledger.swiftpm');
  ok(fs.readFileSync(path.join(APP, 'Web', 'index.html'), 'utf8') === html, '앱의 Web/index.html = public/ioniq6/index.html (cp로 맞추기)');
  const pkg = fs.readFileSync(path.join(APP, 'Package.swift'), 'utf8');
  ok(/\.iOSApplication\(/.test(pkg) && /\.copy\("Web"\)/.test(pkg) && /\.asset\("AppIcon"\)/.test(pkg), 'Package.swift: 앱·웹 파일·아이콘 설정');
  const appIcon = fs.readFileSync(path.join(APP, 'Assets.xcassets', 'AppIcon.appiconset', 'AppIcon.png'));
  ok(appIcon.readUInt32BE(16) === 1024 && appIcon.readUInt32BE(20) === 1024 && appIcon[25] === 2, '앱 아이콘 1024×1024, 투명 없음');
  ok(/ioniq6Backup/.test(fs.readFileSync(path.join(APP, 'LedgerApp.swift'), 'utf8')), 'Swift 쪽 백업 저장 통로 이름 일치');
  const na = await browser.newContext({ ...devices['iPhone 13'] });
  await na.addInitScript(() => { window.__posted = []; window.webkit = { messageHandlers: { ioniq6Backup: { postMessage: m => window.__posted.push(m) } } }; });
  const nap = await na.newPage();
  nap.on('pageerror', e => errors.push(String(e)));
  await nap.goto(URL);
  ok(!(await nap.isVisible('.install')), '아이폰 앱 안: 설치 안내 숨김');
  await nap.click('nav.tabs button[data-v="set"]');
  ok((await nap.textContent('#view')).includes('아이폰 앱으로 실행 중'), '아이폰 앱 안: 실행 중 안내');
  await nap.click('[data-act=dl]');
  const posted = await nap.evaluate(() => window.__posted);
  ok(posted.length === 1 && /^ioniq6-ledger-\d{4}-\d{2}-\d{2}\.json$/.test(posted[0].name) && JSON.parse(posted[0].text).logs.length > 0, '아이폰 앱 안: 백업 파일을 앱 공유 창으로 전달');
  await na.close();
  await off.close();
  server.close();

  ok(errors.length === 0, '콘솔 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
})();
