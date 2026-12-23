// 중국어 말동무(public/chinese) 회귀 테스트. 실행: node scripts/test-chinese.cjs   (Playwright + Chromium 필요)
// 음성인식·음성합성·Claude API 는 가짜로 바꿔 검사한다(실제 키·토큰을 쓰지 않는다).
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const DIR = path.join(__dirname, '..', 'public', 'chinese'), SHOT = process.env.SHOT_DIR;
const html = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
let failed = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) failed++; };
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', png: 'image/png' };
const server = http.createServer((q, s) => {
  let f = decodeURIComponent(q.url.split('?')[0]); if (f.endsWith('/')) f += 'index.html';
  const p = path.join(DIR, f); if (!p.startsWith(DIR) || !fs.existsSync(p)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': TYPE[p.split('.').pop()] || 'text/plain' }); s.end(fs.readFileSync(p));
});
// 가짜 음성: window.__say 를 다음 인식 결과로 돌려준다. 읽은 문장은 window.__spoken 에 쌓인다.
const MOCK = () => {
  window.__spoken = []; window.__voices = [['Tingting', 'com.apple.voice.compact.zh-CN.Tingting'], ['Eddy (중국어(중국 본토))', 'com.apple.eloquence.zh-CN.Eddy'], ['Flo (중국어(중국 본토))', 'com.apple.eloquence.zh-CN.Flo'], ['할머니(중국어(중국 본토))', 'com.apple.eloquence.zh-CN.Grandma'], ['할아버지(중국어(중국 본토))', 'com.apple.eloquence.zh-CN.Grandpa'], ['Reed (중국어(중국 본토))', 'com.apple.eloquence.zh-CN.Reed']]
    .map(([name, voiceURI]) => ({ name, voiceURI, lang: 'zh-CN' })).concat([{ name: 'Yuna', voiceURI: 'ko.Yuna', lang: 'ko-KR' }, { name: 'Sinji', voiceURI: 'hk.Sinji', lang: 'zh-HK' }]);
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => window.__voices, cancel() {}, speak(u) { window.__spoken.push({ t: u.text, v: u.voice && u.voice.voiceURI, p: u.pitch, r: u.rate }); setTimeout(() => u.onend && u.onend(), 5); } } });
  window.webkitSpeechRecognition = function () {
    this.start = () => { window.__lang = this.lang; setTimeout(() => {
      if (window.__err) { this.onerror({ error: window.__err }); return this.onend(); }
      if (window.__say) { const said = window.__say; window.__say = ''; const a = [].concat(said).map(transcript => ({ transcript })); this.onresult({ results: [a] }); }
      if (!window.__hang) this.onend();
    }, 5); };
    this.stop = () => {}; this.abort = () => {};
  };
  delete window.SpeechRecognition; window.SpeechRecognition = undefined;
};
(async () => {
  const code = html.replace(/\/\/.*$/gm, '');
  ok(!/\b(alert|confirm|prompt)\s*\(/.test(code) && !/toISOString/.test(code), 'alert/confirm/prompt·toISOString 미사용');
  ok(!/(src|href)=["']https?:/.test(html), '외부 라이브러리·CDN 없음');
  await new Promise(r => server.listen(0, r));
  const URL = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(), errors = [], reqs = [];
  let reply = { status: 200, body: { content: [{ type: 'text', text: '太好了！你去哪儿爬山？\n좋네요! 어디로 등산 가요?\n我喜欢爬山。' }], usage: { input_tokens: 300, output_tokens: 40 }, stop_reason: 'end_turn' } };
  const open = async (vp, opt = {}) => {
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', ...opt });
    await ctx.route('https://api.anthropic.com/**', r => { reqs.push({ h: r.request().headers(), b: r.request().postDataJSON() }); r.fulfill({ status: reply.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(reply.body) }); });
    await ctx.addInitScript(MOCK);
    const p = await ctx.newPage(); p.setDefaultTimeout(6000);
    p.on('console', m => { if (m.type() === 'error' && !/status of 4/.test(m.text())) errors.push(m.text()); });
    p.on('pageerror', e => errors.push(String(e)));
    await p.goto(URL); return p;
  };
  const st = p => p.evaluate(() => JSON.parse(localStorage.getItem('zh-talk')));
  const shot = async (p, n) => { if (SHOT) await p.screenshot({ path: path.join(SHOT, n + '.png') }); };
  const wide = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  // 1) 병음·성조·비교·파싱
  let p = await open({ width: 390, height: 844 });
  const py = s => p.evaluate(s => Core.py(s).filter(o => o.p).map(o => o.p).join(' '), s);
  for (const [a, b] of [['你好！', 'nǐ hǎo'], ['我是新来的。', 'wǒ shì xīn lái de'], ['你说得对。', 'nǐ shuō de duì'], ['我觉得很好', 'wǒ jué de hěn hǎo'], ['只去三天', 'zhǐ qù sān tiān'], ['一只小狗', 'yì zhī xiǎo gǒu'],
    ['您能教我吗', 'nín néng jiāo wǒ ma'], ['有点儿冷', 'yǒu diǎn r lěng'], ['我女儿', 'wǒ nǚ ér'], ['我给您倒酒', 'wǒ gěi nín dào jiǔ'], ['便宜一点儿', 'pián yi yì diǎn r'], ['你想养花呢', 'nǐ xiǎng yǎng huā ne'], ['不贵', 'bú guì']]) { const r = await py(a); ok(r === b, `병음 ${a} → ${r}`); }
  ok(await p.evaluate(() => Core.toneLine(Core.py('你好！我们喝茶。'))) === '3 3 / 3 경 1 2', "성조 줄 '3 3 / 3 경 1 2'");
  const cmp = (a, b) => p.evaluate(([a, b]) => Core.compare(a, b).score, [a, b]);
  ok(await cmp('明天早上六点见！', '明天早上6点见') === 100 && await cmp('他在这儿', '她在这儿') === 100 && await cmp('便宜百分之五', '便宜5%') === 100, '숫자·동음자·%도 같은 말로 인정');
  ok(await cmp('我想买苹果。', '今天天气很好') < 40, '다른 문장은 낮은 점수');
  const L = await p.evaluate(() => LES.map(l => ({ id: l.id, ok: !!(CATS.some(c => c[0] === l.cat) && PERSONAS.some(q => q.id === l.who) && l.pat && l.patDesc && l.words.length >= 3 && l.turns.length === 5 && l.words.every(w => w.length === 2) && l.turns.every(t => t.zh && /[가-힣]/.test(t.ko) && t.opts.length >= 2 && t.opts.every(o => /[가-힣]/.test(o.ko) && !o.rzh === !o.rko))) })));
  ok(L.length >= 24 && L.every(l => l.ok) && new Set(L.map(l => l.id)).size === L.length, `장면 ${L.length}개 형식 정상`);
  const bad = await p.evaluate(() => LES.flatMap(l => l.turns.flatMap(t => [t.zh, ...t.opts.flatMap(o => [o.zh, o.rzh])])).filter(z => z && Core.py(z).some(o => Core.isHan(o.c) && !o.p)));
  ok(!bad.length, '모든 글자에 병음이 있음');
  ok(await p.evaluate(() => LES.every(l => l.turns.every(t => Core.compare(t.opts[0].zh, t.opts[1].zh).score < 85))), '두 보기가 서로 헷갈리지 않음');

  // 2) 탭·가로 넘침
  for (const [w, h] of [[320, 568], [390, 844], [1200, 900]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const t of ['talk', 'free', 'review', 'set']) { await p.click(`nav [data-i="${t}"]`); const o = await wide(p); if (w === 390) await shot(p, 'tab-' + t); if (o > 0) ok(false, `${w}px ${t} 가로 넘침 ${o}`); }
  }
  ok(true, '탭 4개 × 320/390/1200px 확인'); await p.setViewportSize({ width: 390, height: 844 });

  // 3) 음성 선택(성별·연령)
  await p.click('nav [data-i="set"]');
  await p.$$eval('details', d => d.forEach(x => { x.open = true; }));
  const v = await p.evaluate(() => Object.fromEntries(PERSONAS.map(q => [q.id, pickVoice(q).v.voiceURI.split('.').pop()])));
  ok(v.yu === 'Flo' && v.chen === 'Eddy' && v.li === 'Tingting' && v.zhang === 'Reed' && v.wang === 'Grandma' && v.liu === 'Grandpa', '상대 6명 → 성별·연령에 맞는 음성 ' + JSON.stringify(v));
  ok(!(await p.innerHTML('#view')).includes('Sinji'), '광둥어 음성은 제외');
  await p.click('[data-act="vtest"][data-i="liu"]');
  ok(await p.evaluate(() => __spoken.at(-1).v.endsWith('Grandpa')), '들어보기');
  await p.selectOption('[data-voice="li"]', 'com.apple.eloquence.zh-CN.Flo'); ok((await st(p)).set.vmap.li.endsWith('Flo'), '음성 직접 고르기');
  await p.selectOption('[data-voice="li"]', '', { force: true });

  // 4) 장면 대화: 상대 말 → 모범 발음 → 따라 말하기 → 교정 → 완벽하면 다음 (토큰 0)
  const spoken = () => p.evaluate(() => __spoken.map(x => x.t)), sayIt = t => p.evaluate(t => { window.__say = t; }, t);
  const speak = async t => { await sayIt(t); await p.click('.mic'); await p.waitForFunction(() => !rec); await sayIt(''); };
  await p.click('nav [data-i="talk"]'); await p.click('[data-i="future"]'); ok((await p.$$('.les')).length === 4, '주제 필터');
  await p.click('[data-i="all"]'); await p.evaluate(() => { __spoken = []; window.__starts = 0; }); await p.click('[data-act="scene"][data-i="d1"]');
  await p.waitForFunction(() => __spoken.length === 2 && !T.next && !rec);
  ok((await spoken()).join() === '早上好！你也来散步吗？,早上好！我每天都来散步。' && await p.evaluate(() => __spoken[0].v.endsWith('Grandpa') && __spoken[1].v.endsWith('Tingting')), '상대 말 → 내 문장 모범 발음(가장 자연스러운 음성)');
  ok(await p.evaluate(() => __lang) === 'zh-CN' && !(await p.$('.warn')), '모범 발음 뒤 마이크가 저절로 켜지고, 말이 없으면 조용히 기다림');
  ok((await p.$$('.goal')).length === 1 && (await p.textContent('.goal .tl')) === '성조: 3 경 3 / 3 3 1 1 2 4 4', '따라 말할 문장 하나만 + 성조');
  for (const h of [568, 664, 844]) { await p.setViewportSize({ width: h === 568 ? 320 : 390, height: h }); await shot(p, 'scene-' + h); ok(await wide(p) <= 0 && await p.evaluate(h => { const s = document.querySelector('#stage'); return h === 568 || s.scrollHeight <= s.clientHeight + 1; }, h), `${h}px 높이 화면`); }
  ok(await p.$$eval('.zh', z => z.every(e => [...e.children].every(c => !c.classList.contains('pt')))), '문장부호가 혼자 줄바꿈되지 않음');
  await p.evaluate(() => { __spoken = []; }); await speak('早上好我每天都来');
  await p.waitForFunction(() => __spoken.length === 2 && !T.next && !rec);
  ok(await p.evaluate(() => T.i === 0 && __spoken[0].t === '来散步' && __spoken[0].r < __spoken[1].r && __spoken[1].t === '早上好！我每天都来散步。') && (await p.textContent('.fb')).includes('来散步'), '틀리면 그 부분만 천천히 → 전체 다시 → 같은 문장 반복');
  ok((await p.$$('.ch.miss')).length === 2, '틀린 글자 표시'); await p.waitForTimeout(50); await shot(p, 'fix');
  await speak('早上好我每天都来三步'); ok(await p.evaluate(() => T.i === 0 && T.tries === 2), '성조만 달라도 완벽이 아니면 반복');
  await p.waitForFunction(() => !T.next); await p.evaluate(() => { __spoken = []; }); await sayIt(['早上好我每天都来三步', '早上好我每天都来散步']); await p.click('.mic'); await p.waitForFunction(() => T.fb && T.fb.good); await sayIt('');
  await p.waitForFunction(() => T.i === 1 && !T.next && !rec); ok((await spoken()).slice(0, 2).join() === '很好！,真不错！', '완벽하면 칭찬 + 맞장구 뒤 다음 대화');
  await speak('有点儿冷可是空气很好'); await p.waitForFunction(() => T.i === 2 && !T.next && !rec); ok(true, '다른 보기로 말해도 인정');
  await p.click('[data-act="alt"]'); ok((await p.textContent('.goal .ko')).includes('피곤해서'), '다른 표현으로 바꾸기'); await p.waitForFunction(() => !T.next && !rec);
  await speak('我要买苹果'); await p.waitForFunction(() => !T.next && !rec); ok((await p.textContent('.fb')).includes('추천') && (await p.textContent('.fb')).includes('我要买苹果') && await p.evaluate(() => T.i === 2), '전혀 다른 말이면 추천 표현을 들려주고 반복');
  for (let i = 2; i < 5; i++) { await p.waitForFunction(i => T.i === i && (!T.next || T.next.mic), i); await p.click('[data-act="skip"]'); if (i === 2) await p.click('.mic'); }
  await p.waitForFunction(() => T.end); await shot(p, 'end');
  let s = await st(p); ok(s.done.d1.n === 1 && s.done.d1.best === 20 && Object.keys(s.cards).length === 4, '끝: 한 번에 못 했거나 넘긴 4문장 복습에 담김');
  ok(reqs.length === 0, '키가 없으면 API 호출 0회'); await p.click('.fin [data-act="scene"]'); ok(await p.evaluate(() => T.l.id) === 'd2', '다음 대화로'); await p.click('[data-act="quit"]');

  // 5) 음성인식 오류·글자 입력·이벤트가 오지 않을 때
  await p.click('[data-act="scene"][data-i="b3"]'); await p.waitForFunction(() => !T.next && !rec);
  await p.evaluate(() => { window.__err = 'not-allowed'; }); await p.click('.mic'); await p.waitForSelector('.warn'); ok((await p.textContent('.warn')).includes('마이크'), '마이크 거부 안내'); await p.evaluate(() => { window.__err = ''; });
  await p.fill('#typed', '我们的质量是最好的'); await p.press('#typed', 'Enter'); await p.waitForFunction(() => T.i === 1 && !T.next); ok(true, '글자로도 답할 수 있음');
  await p.click('[data-act="quit"]'); await p.evaluate(() => { window.__sp = speechSynthesis.speak; speechSynthesis.speak = () => {}; }); await p.click('[data-act="scene"][data-i="h1"]');
  await p.click('.mic'); ok(await p.evaluate(() => T.next && T.next.mic), '상대 말 중에 누르면 모범 발음으로'); await p.evaluate(() => { window.__hang = true; }); await speak('有空儿有什么事儿');
  await p.waitForFunction(() => T.fb && T.fb.good); ok(true, 'onend 가 안 와도 말이 멈추면 판정'); await p.click('[data-act="quit"]');
  await p.evaluate(() => { window.__hang = false; speechSynthesis.speak = __sp; });

  // 6) 붙여넣기 → 복습
  await p.click('nav [data-i="review"]'); await p.click('details summary');
  await p.fill('#paste', '1. **我想喝咖啡。**\nWǒ xiǎng hē kāfēi.\n성조: 3 3 1 1 1\n커피 마시고 싶어요.\n<img src=x onerror=alert(1)> 再见！ - 안녕히 가세요 <b>x</b>');
  await p.click('[data-act="paste"]'); s = await st(p); ok(s.cards['我想喝咖啡。'].ko === '커피 마시고 싶어요.' && s.cards['再见！'], '연습 기록 붙여넣기: 병음·성조 줄은 빼고 담음');
  ok(!(await p.$('#view img')) && (await p.innerHTML('#view')).includes('&lt;b'), '입력 이스케이프');
  await p.click('[data-act="review"]'); const z = await p.evaluate(() => T.goal.zh);
  ok(!(await p.$('.goal .zh')) && !!(await p.$('.goal .ko')), '복습은 뜻만 보고 먼저 말하기'); await shot(p, 'review');
  await speak(z); await p.waitForFunction(() => T.i === 1); s = await st(p); ok(s.cards[z].box === 1 && s.cards[z].due > s.cards['再见！'].due - 1, '한 번에 맞히면 다음 복습일이 뒤로');
  const z2 = await p.evaluate(() => T.goal.zh); await speak('你'); await p.waitForFunction(() => !T.next && !rec); ok(!!(await p.$('.goal .zh')), '틀리면 정답을 보여 주고 반복'); await speak(z2); await p.waitForFunction(() => T.i === 2 || T.end); ok((await st(p)).cards[z2].box === 0, '여러 번 만에 맞히면 내일 다시'); await p.click('[data-act="quit"]');

  // 7) 자유 대화 + 표현 판단(AI)
  await p.click('nav [data-i="free"]'); await p.click('[data-act="free"]'); ok(!(await p.$('.talk')), '키 없으면 시작 안 함');
  const KEY = 'sk-ant-test-' + 'a'.repeat(30);
  await p.fill('#key', KEY); await p.click('[data-act="keysave"]'); ok(!(await p.innerHTML('body')).includes(KEY), '저장한 키는 화면에 안 보임');
  await p.selectOption('#fwho', 'liu'); await p.click('[data-act="topic"][data-i="2"]'); await p.click('[data-act="free"]'); await p.waitForFunction(() => !T.next && !rec); ok(reqs.length === 0, '첫마디는 토큰 0');
  await speak('我喜欢去爬山'); await p.waitForFunction(() => T.goal && !T.next && !rec); await shot(p, 'free');
  ok(await p.evaluate(() => T.goal.zh === '我喜欢爬山。' && __spoken.at(-1).t === '我喜欢爬山。' && T.log.length === 2), '추천 표현을 들려주고, 따라 말할 때까지 기다림');
  await speak('我喜欢'); await p.waitForFunction(() => !T.next && !rec); ok(reqs.length === 1 && await p.evaluate(() => !!T.goal), '교정 반복은 토큰 0');
  await speak('我喜欢爬山'); await p.waitForFunction(() => !T.goal && !T.next && !rec); ok(await p.evaluate(() => __spoken.at(-1).t === '太好了！你去哪儿爬山？' && __spoken.at(-1).v.endsWith('Grandpa')), '완벽하면 상대가 답함');
  for (let i = 0; i < 5; i++) { await speak('我喜欢爬山'); await p.waitForFunction(n => T.log.length === n && !T.busy && !T.next && !rec, 5 + i * 2); }
  const q = reqs.at(-1);
  ok(q.b.model === 'claude-haiku-5-5' && q.b.max_tokens === 300 && q.h['x-api-key'] === KEY && q.b.thinking.type === 'disabled', 'API 요청 형식');
  ok(q.b.messages.length <= 6 && q.b.messages[0].role === 'user' && q.b.messages.at(-1).role === 'user' && JSON.stringify(q.b).length < 900, `6번째 요청도 최근 ${q.b.messages.length}개, ${JSON.stringify(q.b).length}자`);
  s = await st(p); ok(s.tok.in === 1800 && s.tok.out === 240 && !JSON.stringify(s).includes('sk-ant'), '토큰 집계, 기록에 키 없음');
  const good = reply; reply = { status: 401, body: {} }; await speak('我喜欢爬山'); await p.waitForSelector('.warn'); ok((await p.textContent('.warn')).includes('API 키') && await p.inputValue('#typed') === '我喜欢爬山', '오류 안내 + 말한 내용 유지');
  const n = reqs.length; await p.evaluate(() => { S.tok.today = S.set.cap; }); await p.click('[data-act="send"]'); ok(reqs.length === n && (await p.textContent('.warn')).includes('한도'), '하루 한도에서 멈춤');
  await p.evaluate(() => { S.tok.today = 0; }); await p.click('[data-act="quit"]'); await p.click('nav [data-i="talk"]');
  const verdict = t => { reply = { status: 200, body: { ...good.body, content: [{ type: 'text', text: t }] } }; };
  verdict('不合适\n我每天早上散步。\n저는 매일 아침 산책해요.\n질문과 다른 대답이에요.'); await p.click('[data-act="scene"][data-i="d1"]'); await p.waitForFunction(() => !T.next && !rec); await speak('我要买苹果'); await p.waitForFunction(() => T.fb && !T.busy && !T.next && !rec);
  ok(await p.evaluate(() => T.goal.zh === '我每天早上散步。' && __spoken.at(-1).t === T.goal.zh) && (await p.textContent('.fb')).includes('질문과 다른'), '키가 있으면 표현을 판단해 추천 + 이유'); await shot(p, 'judge');
  await speak('我每天早上散步'); await p.waitForFunction(() => T.i === 1 && !T.next && !rec); ok(true, '추천 표현을 완벽히 말하면 다음');
  verdict('合适\n天气真不错。\n날씨가 정말 좋네요.\n아주 자연스러워요.'); await speak('天气真不错'); await p.waitForFunction(() => T.i === 2); ok(true, '보기에 없어도 적절한 표현이면 통과'); await p.click('[data-act="quit"]');

  // 8) 백업·초기화·깨진 데이터·다크·큰 글자
  await p.click('nav [data-i="set"]'); const openAll = q => q.$$eval('details', d => d.forEach(x => { x.open = true; })); await openAll(p);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="export"]')]); const bk = fs.readFileSync(await dl.path(), 'utf8'); ok(!bk.includes('sk-ant') && JSON.parse(bk).app === 'zh-talk', '백업에 키 없음');
  await p.click('[data-act="reset"]'); ok(Object.keys((await st(p)).cards).length > 0, '지우기 1단계'); await p.click('[data-act="reset"]'); ok(Object.keys((await st(p)).cards).length === 0, '지우기 2단계'); await openAll(p);
  await p.setInputFiles('#file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(bk) }); await p.waitForFunction(() => Object.keys(S.cards).length > 0); ok(true, '백업 불러오기');
  await p.evaluate(() => localStorage.setItem('zh-talk', '{깨짐')); await p.reload(); ok(await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('zh-talk.corrupt.'))) && !!(await p.$('.les')), '깨진 데이터 보관 후 새로 시작');
  const d = await open({ width: 320, height: 568 }, { colorScheme: 'dark' }); await d.click('nav [data-i="set"]'); await d.check('[data-set="big"]'); await shot(d, 'dark-set'); await d.click('nav [data-i="talk"]'); await d.click('[data-act="scene"][data-i="b5"]'); await shot(d, 'dark-scene'); ok(await wide(d) <= 0 && await d.$eval('.mic', e => e.getBoundingClientRect().bottom <= innerHeight), '작은 화면 + 큰 글자 + 다크');

  // 9) 오프라인
  const oc = await browser.newContext(); const o = await oc.newPage(); await o.goto(URL); await o.evaluate(() => navigator.serviceWorker.ready); await o.reload(); await oc.setOffline(true); await o.reload(); ok((await o.$$('.les')).length >= 24, '오프라인에서 열림');
  ok(!errors.length, '콘솔 오류 없음 ' + errors.slice(0, 3).join(' | '));
  await browser.close(); server.close();
  console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
