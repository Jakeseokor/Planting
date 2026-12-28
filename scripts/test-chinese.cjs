// 중국어 말동무(public/chinese) 회귀 테스트. 실행: node scripts/test-chinese.cjs (독립된 네 묶음 a·b·c·d 를 동시에 실행, 하나만: … a)   (Playwright + Chromium 필요)
// 음성인식·음성합성·Claude API 는 가짜로 바꿔 검사한다(실제 키·토큰을 쓰지 않는다).
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const DIR = path.join(__dirname, '..', 'public', 'chinese'), SHOT = process.env.SHOT_DIR;
const html = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
const PART = process.argv[2];
if (!PART) { // 묶음마다 따로 실행해 동시에 돌린다
  const { spawn } = require('child_process');
  return void Promise.all(['a', 'b', 'c', 'd'].map(x => new Promise(done => { let t = ''; const c = spawn(process.execPath, [__filename, x]); c.stdout.on('data', d => { t += d; }); c.stderr.on('data', d => { t += d; }); c.on('close', code => { console.log(`[${x}]\n` + t); done(code); }); })))
    .then(codes => { const bad = codes.some(Boolean); console.log(bad ? '실패 있음' : '전체 통과'); process.exit(bad ? 1 : 0); });
}
let failed = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) failed++; };
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', png: 'image/png', jpg: 'image/jpeg' };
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
  Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => window.__voices, get speaking() { return !!window.__busy; }, pending: false, cancel() { window.__busy = false; window.__cx = performance.now(); }, speak(u) { if (window.__stall) { if (performance.now() - (window.__cx || -1e9) < 100 || window.__busy) return; if (u.text === ' ') { window.__busy = true; return; } } if (window.event && window.event.type === 'click') window.__free = true; if (u.text === ' ' || window.__dead || (window.__ios && !window.__free)) return; window.__aud = false; window.__spoken.push({ at: performance.now(), t: u.text, v: u.voice && u.voice.voiceURI, p: u.pitch, r: u.rate }); setTimeout(() => u.onend && u.onend(), 5); } } });
  window.webkitSpeechRecognition = function () {
    this.start = () => { window.__lang = this.lang; window.__starts = (window.__starts || 0) + 1; if (window.__bug && window.__open) window.__clash = true; window.__open = this; if (window.__mute || (window.__bug && (window.__audEver || window.__clash))) return; setTimeout(() => {
      if (window.__err) { this.onerror({ error: window.__err }); return this.onend(); }
      if (window.__say) { const said = window.__say; window.__say = ''; const a = [].concat(said).map(transcript => ({ transcript })); this.onresult({ results: [a] }); }
      if (!window.__hang) { window.__open = null; this.onend(); }
    }, 5); };
    this.stop = () => {}; this.abort = () => { if (window.__open === this) setTimeout(() => { window.__open = null; if (window.__bug) this.onend(); }, 60); };
  };
  window.__played = []; window.__clips = [];
  if (!window.__vo) { let r; Object.defineProperty(window, 'VOICE', { get: () => null, set: v => { r = v; } }); } // 기본은 내장 음성 없이(기기 음성으로 문장을 확인)
  HTMLMediaElement.prototype.play = function () { window.__aud = window.__audEver = true; if (this.src.startsWith('blob:')) { if (window.__noclip) return Promise.reject(new Error('x')); window.__clips.push({ r: this.playbackRate, src: this.src }); this.onerror = null; setTimeout(() => this.onended && this.onended(), 5); return Promise.resolve(); } if (this.src.startsWith('data:audio/mpeg')) { window.__played.push(this.playbackRate); this.onerror = null; setTimeout(() => this.onended && this.onended(), 5); } return Promise.resolve(); }; HTMLMediaElement.prototype.pause = () => {};
  delete window.SpeechRecognition; window.SpeechRecognition = undefined;
};
(async () => {
  const code = html.replace(/\/\/.*$/gm, '');
  ok(!/\b(alert|confirm|prompt)\s*\(/.test(code) && !/toISOString/.test(code), 'alert/confirm/prompt·toISOString 미사용');
  ok(!/(src|href)=["']https?:/.test(html), '외부 라이브러리·CDN 없음');
  await new Promise(r => server.listen(0, r));
  const URL = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(), errors = [], reqs = [], greqs = []; let gst = 200;
  let reply = { status: 200, body: { content: [{ type: 'text', text: '太好了！你去哪儿爬山？\n좋네요! 어디로 등산 가요?\n我喜欢爬山。' }], usage: { input_tokens: 300, output_tokens: 40 }, stop_reason: 'end_turn' } };
  const open = async (vp, opt = {}) => {
    const { claude: _c, stay: _s, vo: _v, ...co } = opt, ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block', ...co });
    await ctx.route('https://api.anthropic.com/**', r => { reqs.push({ h: r.request().headers(), b: r.request().postDataJSON() }); r.fulfill({ status: reply.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(reply.body) }); });
    await ctx.route('https://texttospeech.googleapis.com/**', r => { greqs.push({ u: r.request().url(), h: r.request().headers(), b: r.request().postDataJSON() }); const v = r.request().url().includes('/voices'); r.fulfill({ status: gst, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(gst !== 200 ? {} : v ? { voices: [['Leda', 'FEMALE'], ['Puck', 'MALE'], ['Sulafat', 'FEMALE'], ['Orus', 'MALE'], ['Gacrux', 'FEMALE'], ['Algenib', 'MALE'], ['Aoede', 'FEMALE']].map(([n, g]) => ({ name: 'cmn-CN-Chirp3-HD-' + n, ssmlGender: g })).concat([{ name: 'cmn-CN-Standard-A', ssmlGender: 'FEMALE' }]) } : { audioContent: 'AAAA' }) }); });
    if (opt.vo) await ctx.addInitScript(() => { window.__vo = 1; }); await ctx.addInitScript(MOCK); if (opt.claude) await ctx.addInitScript(opt.claude);
    const p = await ctx.newPage(); p.setDefaultTimeout(6000);
    p.on('console', m => { if (m.type() === 'error' && !/status of (4|529)/.test(m.text())) errors.push(m.text()); });
    p.on('pageerror', e => errors.push(String(e)));
    await p.goto(URL); if (!opt.stay) await p.evaluate(() => document.querySelector('#splash').remove()); return p;
  };
  const st = p => p.evaluate(() => JSON.parse(localStorage.getItem('zh-talk')));
  const shot = async (p, n) => { if (SHOT) await p.screenshot({ path: path.join(SHOT, n + '.png') }); };
  const wide = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  let p = await open({ width: 390, height: 844 }), s;
  const spoken = () => p.evaluate(() => __spoken.map(x => x.t)), sayIt = t => p.evaluate(t => { window.__say = t; }, t);
  const speak = async t => { await sayIt(t); await p.click('.mic'); await p.waitForFunction(() => !rec); await sayIt(''); };
  const go = id => p.evaluate(id => ACT.scene(id), id);

  if (PART === 'a') {
  // 1) 병음·성조·비교·파싱
  const py = s => p.evaluate(s => Core.py(s).filter(o => o.p).map(o => o.p).join(' '), s);
  for (const [a, b] of [['你好！', 'nǐ hǎo'], ['我是新来的。', 'wǒ shì xīn lái de'], ['你说得对。', 'nǐ shuō de duì'], ['我觉得很好', 'wǒ jué de hěn hǎo'], ['只去三天', 'zhǐ qù sān tiān'], ['一只小狗', 'yì zhī xiǎo gǒu'],
    ['您能教我吗', 'nín néng jiāo wǒ ma'], ['有点儿冷', 'yǒu diǎn r lěng'], ['我女儿', 'wǒ nǚ ér'], ['我给您倒酒', 'wǒ gěi nín dào jiǔ'], ['便宜一点儿', 'pián yi yì diǎn r'], ['你想养花呢', 'nǐ xiǎng yǎng huā ne'], ['不贵', 'bú guì'], ['睡不着', 'shuì bu zháo'], ['你看过吗', 'nǐ kàn guo ma'], ['周末过得怎么样', 'zhōu mò guò de zěn me yàng'], ['不过很好', 'bú guò hěn hǎo'], ['停不下来', 'tíng bu xià lái'], ['看不到', 'kàn bu dào'], ['吃饺子', 'chī jiǎo zi'], ['想种花', 'xiǎng zhòng huā']]) { const r = await py(a); ok(r === b, `병음 ${a} → ${r}`); }
  ok(await py('我最近在看中国电视剧。') === 'wǒ zuì jìn zài kàn zhōng guó diàn shì jù' && (await py('用茶代酒吧。')).endsWith('jiǔ ba') && (await py('先打个电话')).includes('dǎ ge') && (await py('一个人')) === 'yí ge rén', '다음자: 看中国·代酒吧·打个');
  ok(await p.evaluate(() => Core.toneLine(Core.py('你好！我们喝茶。'))) === '3 3 / 3 경 1 2', "성조 줄 '3 3 / 3 경 1 2'");
  const cmp = (a, b) => p.evaluate(([a, b]) => Core.compare(a, b).score, [a, b]);
  ok(await cmp('明天早上六点见！', '明天早上6点见') === 100 && await cmp('他在这儿', '她在这儿') === 100 && await cmp('便宜百分之五', '便宜5%') === 100, '숫자·동음자·%도 같은 말로 인정');
  ok(await cmp('我想买苹果。', '今天天气很好') < 40, '다른 문장은 낮은 점수');
  for (const f of ['index.html', 'core.js', 'lessons.js', 'situations.js']) ok(!/301\s*(구|句)|会话\s*301|康玉华|来思平/.test(fs.readFileSync(path.join(DIR, f), 'utf8')), '특정 교재 이름이 없음: ' + f);
  const L = await p.evaluate(() => LES.map(l => ({ id: l.id, ok: !!(CATS.some(c => c[0] === l.cat) && PERSONAS.some(q => q.id === l.who) && l.pat && l.patDesc && l.words.length >= 3 && l.turns.length === 5 && l.a.length === 3 && l.b.length === 3 && l.end.length === 2 && l.turns[4].opts.length === 2 && l.words.every(w => w.length === 2) && [...l.turns, ...l.a, ...l.b, ...l.end].every(t => t.zh && /[가-힣]/.test(t.ko) && t.opts.length >= 2 && t.opts.every(o => /[가-힣]/.test(o.ko) && !o.rzh === !o.rko))) })));
  ok(L.length >= 24 && L.every(l => l.ok) && new Set(L.map(l => l.id)).size === L.length, `장면 ${L.length}개 형식 정상(어느 갈림길이든 주고받기 10번)`);
  const bad = await p.evaluate(() => LES.flatMap(l => [...l.turns, ...l.a, ...l.b, ...l.end].flatMap(t => [t.zh, ...t.opts.flatMap(o => [o.zh, o.rzh])])).filter(z => z && Core.py(z).some(o => Core.isHan(o.c) && !o.p)));
  ok(!bad.length, '모든 글자에 병음이 있음');
  ok(await p.evaluate(() => LES.every(l => [...l.turns, ...l.a, ...l.b, ...l.end].every(t => Core.compare(t.opts[0].zh, t.opts[1].zh).score < 85))), '두 보기가 서로 헷갈리지 않음');

  // 2) 탭·가로 넘침
  for (const [w, h] of [[320, 568], [390, 844], [1200, 900]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const t of ['home', 'talk', 'free', 'review', 'set']) { await p.click(`nav [data-i="${t}"]`); const o = await wide(p); if (w === 390) await shot(p, 'tab-' + t); if (o > 0) ok(false, `${w}px ${t} 가로 넘침 ${o}`); }
  }
  ok(true, '탭 5개 × 320/390/1200px 확인'); await p.setViewportSize({ width: 390, height: 844 });

  // 3) 음성 선택(성별·연령)
  const unfold = () => p.$$eval('#view details', d => d.forEach(x => { x.open = true; }));
  await p.click('nav [data-i="set"]'); await unfold();
  const v = await p.evaluate(() => Object.fromEntries(PERSONAS.map(q => [q.id, pickVoice(q).v.voiceURI.split('.').pop()])));
  ok(v.yu === 'Flo' && v.chen === 'Eddy' && v.li === 'Tingting' && v.zhang === 'Reed' && v.wang === 'Grandma' && v.liu === 'Grandpa', '상대 6명 → 성별·연령에 맞는 음성 ' + JSON.stringify(v));
  ok(!(await p.innerHTML('#view')).includes('Sinji'), '광둥어 음성은 제외');
  await p.selectOption('[data-set="who"]', 'liu'); await p.click('[data-act="vtest"][data-i="liu"]');
  ok(await p.evaluate(() => __spoken.at(-1).v.endsWith('Grandpa')), '들어보기');
  const pickV = (k, n) => p.evaluate(([k, n]) => { const s = document.querySelector(`[data-voice="${k}"]`); s.value = n ? [...s.options].find(o => o.value.includes(n)).value : ''; s.dispatchEvent(new Event('change', { bubbles: true })); }, [k, n]);
  const last = () => p.evaluate(() => __spoken.at(-1).v.split('.').pop()), shownV = k => p.$eval(`[data-voice="${k}"]`, s => s.selectedOptions[0].text);
  await p.selectOption('[data-set="who"]', 'auto'); await pickV('me', 'Flo'); ok(await last() === 'Flo' && (await shownV('me')).startsWith('Flo'), '모범 발음 음성을 고르면 저장되고 바로 들려줌');
  await pickV('all', 'Reed'); ok(await last() === 'Reed' && await p.evaluate(() => PERSONAS.every(q => pickVoice(q).v.name.startsWith('Reed')) && pickVoice(NATIVE).v.name.startsWith('Flo')), '상대 목소리를 고르면 모든 장면의 상대에 적용');
  await p.evaluate(() => { __voices = __voices.map(x => ({ ...x, voiceURI: x.voiceURI + '#2' })); }); await p.click('[data-act="vtest"][data-i="me"]'); ok((await last()).startsWith('Flo'), '기기가 음성 주소를 바꿔도 고른 음성 유지'); await p.evaluate(() => { __voices = __voices.map(x => ({ ...x, voiceURI: x.voiceURI.replace('#2', '') })); readVoices(); });
  await p.selectOption('[data-set="rate"]', '1'); ok(await p.$eval('#vset', d => d.open) && (await st(p)).set.rate === 1, '설정을 바꿔도 펼친 칸이 닫히지 않음'); await p.selectOption('[data-set="rate"]', '0.8');
  await p.reload(); await p.evaluate(() => document.querySelector('#splash').remove()); await p.click('nav [data-i="set"]'); await unfold(); ok((await shownV('me')).startsWith('Flo') && (await shownV('all')).startsWith('Reed'), '다시 열어도 고른 음성 유지'); await pickV('me', ''); await pickV('all', '');

  // 4) 장면 대화: 상대 말 → 내 차례 → 틀리면 말로 설명·모범 발음 → 완벽하면 상대가 이어 말함 (토큰 0)
  await p.click('nav [data-i="talk"]'); ok((await p.$$('.cat')).length === 6 && !(await p.$('.les')), '분야 말풍선 6개'); await p.click('.cat[data-i="hobby"]'); ok((await p.$$('.les')).length === 6, '분야를 누르면 그 분야 대화만'); await shot(p, 'cat');
  await p.click('.hd2 [data-act="cat"]'); await p.click('.cat[data-i="daily"]'); await p.evaluate(() => { __spoken = []; window.__starts = 0; }); await p.click('.les[data-i="d1"]');
  ok((await p.$$('.word')).length >= 3 && (await p.$$('.steps button')).length === 3 && (await p.textContent('.alt')).includes('매일'), '대화 소개: 문형·예문, 단어, 3단계'); await shot(p, 'lesson'); await p.click('.word'); ok((await spoken()).at(-1) === '散步', '단어를 누르면 들려줌'); await p.evaluate(() => { __spoken = []; }); await p.click('.steps [data-act="scene"]');
  await p.waitForFunction(() => __spoken.length === 1 && !T.next && !rec);
  ok((await spoken()).join() === '早上好！你也来散步吗？' && await p.evaluate(() => __spoken[0].v.endsWith('Grandpa') && T.i === 0), '상대 말이 끝나면 내 문장을 대신 읽지 않고 기다림'); await p.click('[data-act="hear"]'); await p.waitForFunction(() => __spoken.length === 2 && !T.next && !rec); ok(await p.evaluate(() => __spoken[1].t === '早上好！我每天都来散步。' && __spoken[1].v.endsWith('Tingting')), '누르면 내 문장 모범 발음');
  ok(await p.evaluate(() => __lang) === 'zh-CN' && !(await p.$('.warn')), '상대 말 뒤 마이크가 저절로 켜지고, 말이 없으면 조용히 기다림');
  ok((await p.$$('.goal')).length === 1 && (await p.textContent('.goal .tl')) === '성조: 3 경 3 / 3 3 1 1 2 4 4', '따라 말할 문장 하나만 + 성조');
  for (const h of [568, 664, 844]) { await p.setViewportSize({ width: h === 568 ? 320 : 390, height: h }); await shot(p, 'scene-' + h); ok(await wide(p) <= 0 && await p.evaluate(h => { const s = document.querySelector('#stage'); return h === 568 || s.scrollHeight <= s.clientHeight + 1; }, h), `${h}px 높이 화면 ${await p.evaluate(() => { const s = document.querySelector('#stage'); return s.scrollHeight - s.clientHeight; })}`); }
  ok(await p.$$eval('.zh', z => z.every(e => [...e.children].every(c => !c.classList.contains('pt')))), '문장부호가 혼자 줄바꿈되지 않음');
  await p.evaluate(() => { __spoken = []; }); await speak('早上好我每天都来');
  await p.waitForFunction(() => __spoken.length > 2 && !T.next && !rec);
  ok((await spoken()).join('|') === '아홉 번째 글자는|안 들렸어요. 또렷하게 말해 보세요.|열 번째 글자는|안 들렸어요. 또렷하게 말해 보세요.|早上好！我每天都来散步。' && await p.evaluate(() => T.i === 0 && __spoken[0].v === 'ko.Yuna' && __spoken[0].r === 1 && __spoken.at(-1).r < 0.6) && (await p.textContent('.fb')).includes('来散步'), '틀리면 어느 글자가 어떻게 달랐는지 한국어로 말해 주고 → 문장을 천천히 → 같은 문장 반복');
  ok((await p.$$('.ch.miss')).length === 2, '틀린 글자 표시'); await p.waitForTimeout(50); await shot(p, 'fix');
  await speak('早上好我每天都来三步'); ok(await p.evaluate(() => T.i === 0 && T.tries === 2), '성조만 달라도 완벽이 아니면 반복');
  await p.waitForFunction(() => !T.next && !rec); await p.evaluate(() => { __spoken = []; }); await sayIt(['早上好我每天都来三步', '早上好我每天都来散步']); await p.click('.mic'); await p.waitForFunction(() => T.i === 1); await sayIt('');
  await p.waitForFunction(() => T.i === 1 && !T.next && !rec); ok((await spoken()).slice(0, 2).join() === '真不错！,' + await p.evaluate(() => T.partner.zh), '완벽하면 상대가 바로 맞장구치고 다음 말');
  await speak('有点儿冷可是空气很好'); await p.waitForFunction(() => T.i === 2 && !T.next && !rec); ok(true, '다른 보기로 말해도 인정');
  await p.click('[data-act="alt"]'); ok((await p.textContent('.goal .ko')).includes('피곤해서'), '다르게 대답하기로 바꾸기'); await p.waitForFunction(() => !T.next && !rec);
  await speak('我要买苹果'); await p.waitForFunction(() => !T.next && !rec); ok((await p.textContent('.fb')).includes('추천') && (await p.textContent('.fb')).includes('我要买苹果') && await p.evaluate(() => T.i === 2), '전혀 다른 말이면 추천 표현을 들려주고 반복');
  for (let i = 2; i < 10; i++) { await p.waitForFunction(i => T.i === i && (!T.next || T.next.mic), i); await p.click('[data-act="skip"]'); if (i === 2) await p.click('.mic'); if (i === 4) ok(await p.evaluate(() => T.path[5] === T.l.a[0]), '첫째 대답 → 갈림길 a'); }
  await p.waitForFunction(() => T.end); await shot(p, 'end');
  s = await st(p); ok(s.done.d1.n === 1 && s.done.d1.best === 10 && Object.keys(s.cards).length === 9, '10번 주고받고 끝: 한 번에 못 했거나 넘긴 9문장 복습에 담김');
  ok(reqs.length === 0, '키가 없으면 API 호출 0회'); 
  await p.evaluate(() => { __spoken = []; }); await p.click('.fin [data-act="recall"]'); await p.waitForFunction(() => T.recall && !T.next && !rec); ok((await spoken()).length === 1 && !(await p.$('.goal .zh')) && (await p.textContent('.goal')).includes('매일 산책'), '2단계: 모범 발음·글자 없이 뜻만 보고 말하기'); await shot(p, 'recall');
  await speak('早上好我每天都来散步'); await p.waitForFunction(() => T.i === 1 && !T.next && !rec); ok(!(await p.$('.goal .zh')), '맞히면 다음 문장도 뜻만'); await speak('你好'); await p.waitForFunction(() => !T.next && !rec); ok(!!(await p.$('.goal .zh')), '못 맞히면 정답을 보여 줌');
  await p.evaluate(() => { T.i = T.n - 1; nextTurn(); }); await p.waitForFunction(() => T.end); s = await st(p); ok(s.done.d1.r === 1 && s.done.d1.n === 1 && s.act.k.includes('les'), '단계별 진도 저장'); await p.click('.fin [data-act="real"]'); await p.waitForFunction(() => T.kind === 'talk' && !T.next && !rec); ok(await p.evaluate(() => T.sc.id === 'd1' && T.les === 'd1'), '3단계: 같은 상황으로 실전 대화'); await p.click('[data-act="quit"]');
  await p.click('nav [data-i="home"]'); ok((await p.$$('.steps li')).length === 6 && !!(await p.$('.steps li.ok')) && (await p.textContent('.steps')).includes('시장에서 과일'), '오늘: 한 일은 ✓, 다음 대화로 넘어감'); await shot(p, 'home');
  // 성조 듣기
  await p.click('.steps [data-act="tone"]'); await p.waitForFunction(() => T.kind === 'tone'); await shot(p, 'tone');
  ok(!(await p.textContent('.tq')).includes(await p.evaluate(() => T.w[1])) && (await spoken()).at(-1) === await p.evaluate(() => T.w[0]), '성조 듣기: 소리만 들려주고 답은 가림');
  for (let i = 0; i < 10; i++) { const [a, b] = await p.evaluate(() => T.tones); await p.click(`[data-act="tpick"][data-i="0${i === 1 ? a % 4 + 1 : a}"]`); await p.click(`[data-act="tpick"][data-i="1${b}"]`); if (i === 1) { ok(await p.evaluate(() => T.right === (T.tones.join('') === '33' ? T.sel[0] === 2 : false)) && !!(await p.$('.tq .zh')), '틀리면 정답·성조 곡선을 보여 줌'); await shot(p, 'tone-miss'); } await p.click('[data-act="tnext"]'); }
  await p.waitForFunction(() => T.end); s = await st(p); ok(Object.values(s.tone).reduce((n, x) => n + x[1], 0) === 10 && s.act.k.includes('tone'), '성조 짝마다 맞힌 횟수 기록'); await shot(p, 'tone-end'); await p.click('[data-act="quit"]');
  ok(await p.evaluate(() => window.TONE_WORDS.every(w => { const c = Core.py(w[0]); return c.length === 2 && c[0].t && c[1].t !== null; }) && new Set(window.TONE_WORDS.map(w => pairOf(w[0]))).size === 20), '성조 낱말 40개: 성조 짝 20가지 모두');
  // 자주 다르게 들린 소리
  ok(await p.evaluate(() => Core.diff('是', '四')[0].k === 'zh-'.replace('zh', 'sh') && Core.diff('买', '卖')[0].k === 't3' && Core.diff('心', '星')[0].k === '-in' && Core.sndTip('sh-').includes('말아') && Core.hasSnd('是的', 'sh-')), '틀린 소리의 종류');
  await p.evaluate(() => { S.snd = { 'zh-': 3, t2: 5 }; save(); }); await p.click('nav [data-i="review"]'); ok((await p.$$('[data-act="weak"]')).length === 2 && (await p.textContent('.steps')).includes('2성'), '복습: 자주 다르게 들린 소리'); await shot(p, 'weak');
  await p.click('[data-act="weak"][data-i="zh-"]'); ok(await p.evaluate(() => T.n > 2 && T.q.every(z => Core.hasSnd(z, 'zh-'))), '그 소리가 든 문장만 연습'); await p.click('[data-act="quit"]');
  ok(await p.evaluate(() => { const o = norm({ v: 2, done: { d1: { n: 2, best: 90 } }, tone: { '12': [1, 2], x: 1 }, snd: { '<b>': 3 }, act: { d: 1, k: ['zz'] } }); return o.done.d1.n === 2 && o.done.d1.r === 0 && o.tone['12'][1] === 2 && !Object.keys(o.snd).length && !o.act.k.length; }), '예전 기록 그대로 읽음, 이상한 값은 버림');
  ok((await p.evaluate(() => LES.filter(l => !patEx(l)).map(l => l.id + ' ' + l.pat))).join() === '', '모든 문형에 대화 속 예문이 있음 ' + (await p.evaluate(() => LES.filter(l => !patEx(l)).map(l => l.id + ' ' + l.pat))).join(' | '));


  await p.evaluate(() => { startScene('h6'); T.i = 3; nextTurn(); }); await p.waitForFunction(() => !T.next && !rec); await speak('我把自己打球的样子拍下来看');
  await p.waitForFunction(() => T.i === 5 && T.goal && !T.next && !rec); ok((await p.textContent('.pt-line .ko')).includes('좋은 방법이네요'), '둘째 대답 → 상대가 그 말에 맞춰 답하고 갈림길 b로'); await shot(p, 'fork'); await p.click('[data-act="quit"]');

  }
  if (PART === 'b') {
  // 5) 음성인식 오류·글자 입력·이벤트가 오지 않을 때
  await go('b3'); await p.waitForFunction(() => !T.next && !rec);
  await p.evaluate(() => { window.__err = 'not-allowed'; }); await p.click('.mic'); await p.waitForSelector('.warn'); ok((await p.textContent('.warn')).includes('마이크'), '마이크 거부 안내'); await p.evaluate(() => { window.__err = ''; });
  await p.waitForSelector('#typed'); await p.fill('#typed', '我们的质量是最好的'); await p.press('#typed', 'Enter'); await p.waitForFunction(() => T.i === 1 && !T.next); ok(true, '글자로도 답할 수 있음');
  await p.click('[data-act="quit"]'); await p.evaluate(() => { window.__sp = speechSynthesis.speak; speechSynthesis.speak = () => {}; }); await go('h1');
  ok(await p.evaluate(() => T.next && T.next.mic), '상대 말 중에 누르면 바로 내 차례'); await p.evaluate(() => { window.__hang = true; }); await speak('还没有安排怎么了');
  await p.waitForFunction(() => T.fb && T.fb.good); ok(true, 'onend 가 안 와도 말이 멈추면 판정'); await p.click('[data-act="quit"]');
  await p.evaluate(() => { window.__hang = false; speechSynthesis.speak = __sp; });

  // 6) 붙여넣기 → 복습
  await p.click('nav [data-i="review"]'); await p.click('details:has(#paste) summary');
  await p.fill('#paste', '1. **我想喝咖啡。**\nWǒ xiǎng hē kāfēi.\n성조: 3 3 1 1 1\n커피 마시고 싶어요.\n<img src=x onerror=alert(1)> 再见！ - 안녕히 가세요 <b>x</b>');
  await p.click('[data-act="paste"]'); s = await st(p); ok(s.cards['我想喝咖啡。'].ko === '커피 마시고 싶어요.' && s.cards['再见！'], '연습 기록 붙여넣기: 병음·성조 줄은 빼고 담음');
  ok(!(await p.$('#view img')) && (await p.innerHTML('#view')).includes('&lt;b'), '입력 이스케이프');
  await p.click('[data-act="review"]'); const z = await p.evaluate(() => T.goal.zh);
  ok(!(await p.$('.goal .zh')) && !!(await p.$('.goal .ko')), '복습은 뜻만 보고 먼저 말하기'); await shot(p, 'review');
  await speak(z); await p.waitForFunction(() => T.i === 1); s = await st(p); ok(s.cards[z].box === 1 && s.cards[z].due > s.cards['再见！'].due - 1, '한 번에 맞히면 다음 복습일이 뒤로');
  const z2 = await p.evaluate(() => T.goal.zh); await speak('你'); await p.waitForFunction(() => !T.next && !rec); ok(!!(await p.$('.goal .zh')), '틀리면 정답을 보여 주고 반복'); await speak(z2); await p.waitForFunction(() => T.i === 2 || T.end); ok((await st(p)).cards[z2].box === 0, '여러 번 만에 맞히면 내일 다시'); await p.click('[data-act="quit"]');

  // 7) 문장 연습 + 표현 판단(AI)
  await p.evaluate(k => localStorage.setItem('zh-talk.key', k), 'sk-ant-test-' + 'a'.repeat(30));
  const good = reply;
  const verdict = t => { reply = { status: 200, body: { ...good.body, content: [{ type: 'text', text: t }] } }; };
  verdict('不合适\n我每天早上散步。\n저는 매일 아침 산책해요.\n질문과 다른 대답이에요.'); await go('d1'); await p.waitForFunction(() => !T.next && !rec); await speak('我要买苹果'); await p.waitForFunction(() => T.fb && !T.busy && !T.next && !rec);
  ok(await p.evaluate(() => T.goal.zh === '我每天早上散步。' && __spoken.at(-1).t === T.goal.zh) && (await p.textContent('.fb')).includes('질문과 다른'), '키가 있으면 표현을 판단해 추천 + 이유'); await shot(p, 'judge');
  await speak('我每天早上散步'); await p.waitForFunction(() => T.i === 1 && !T.next && !rec); ok(true, '추천 표현을 완벽히 말하면 다음');
  verdict('合适\n天气真不错。\n날씨가 정말 좋네요.\n아주 자연스러워요.'); await speak('天气真不错'); await p.waitForFunction(() => T.i === 2); ok(await p.evaluate(() => !T.live), '보기에 없어도 적절한 표현이면 통과'); await p.waitForFunction(() => !T.next && !rec);
  verdict('合适\n我昨天打了高尔夫球。\n어제 골프를 쳤어요.\n자연스러워요.\n真的？打得怎么样？\n정말요? 잘 쳤어요?\n打得很好。\n잘 쳤어요.'); await speak('我昨天打了高尔夫球'); await p.waitForFunction(() => T.i === 3 && T.goal && !T.next && !rec);
  ok(await p.evaluate(() => T.partner.zh === '真的？打得怎么样？' && T.goal.zh === '打得很好。'), 'AI: 내가 한 말에 상대가 응답하고 대화 방향이 바뀜'); await shot(p, 'live');
  verdict('太好了！你跟谁一起打？\n좋네요! 누구랑 쳤어요?\n跟朋友一起打。\n친구랑요.\n跟同事一起打。\n동료랑요.'); const k = reqs.length; await speak('打得很好'); await p.waitForFunction(() => T.i === 4 && T.goal && !T.next && !rec);
  ok(reqs.length === k + 1 && JSON.stringify(reqs.at(-1).b.messages).includes('打得很好') && await p.evaluate(() => T.partner.zh === '太好了！你跟谁一起打？' && T.alts.length === 2), 'AI: 이어지는 대화도 내 대답을 보고 만듦(말마다 1번)');
  reply = { status: 529, body: {} }; await speak('跟朋友一起打'); await p.waitForFunction(() => T.i === 8 && T.goal && !T.next && !rec); ok(await p.evaluate(() => T.partner.zh === T.l.end[0].zh && !T.live), 'AI 연결이 끊기면 준비된 마무리 대화로'); await p.click('[data-act="quit"]');

  // 8) 백업·초기화·깨진 데이터·다크·큰 글자
  await p.click('nav [data-i="set"]'); const openAll = q => q.$$eval('details', d => d.forEach(x => { x.open = true; })); await openAll(p);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="export"]')]); const bk = fs.readFileSync(await dl.path(), 'utf8'); ok(!bk.includes('sk-ant') && JSON.parse(bk).app === 'zh-talk', '백업에 키 없음');
  await p.click('[data-act="reset"]'); ok(Object.keys((await st(p)).cards).length > 0, '지우기 1단계'); await p.click('[data-act="reset"]'); ok(Object.keys((await st(p)).cards).length === 0, '지우기 2단계'); await openAll(p);
  await p.setInputFiles('#file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(bk) }); await p.waitForFunction(() => Object.keys(S.cards).length > 0); ok(true, '백업 불러오기');
  await p.evaluate(() => localStorage.setItem('zh-talk', '{깨짐')); await p.reload(); ok(await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('zh-talk.corrupt.'))) && !!(await p.$('.start')), '깨진 데이터 보관 후 새로 시작');
  }
  if (PART === 'd') {
  const idle = () => p.waitForFunction(() => T && !T.busy && !T.next && !rec), say = t => { reply = { status: 200, body: { content: [{ type: 'text', text: t }], usage: { input_tokens: 300, output_tokens: 40 }, stop_reason: 'end_turn' } }; };
  // 1) AI 없이: 준비된 대화를 이어 붙여 상대가 이끈다
  await p.click('nav [data-i="free"]'); await p.click('[data-act="topic"][data-i="t1"]'); await idle();
  ok(await p.evaluate(() => T.script && T.sc.id === 'd1' && T.partner.zh === '早上好！你也来散步吗？' && __spoken.length === 1) && (await p.textContent('.sc')).includes('공원'), '키 없이 시작: 상황 안내 + 상대가 먼저 말함(따라 말하기를 시키지 않음)');
  await speak('早上好我每天来散步'); await idle();
  ok(await p.evaluate(() => T.partner.zh === '真不错！你穿得这么少，不冷吗？' && T.log.find(m => m.me).fix === '早上好！我每天都来散步。'), '조금 틀려도 대화는 이어지고, 고친 표현은 내 말 아래에'); await shot(p, 'talk-script');
  ok((await p.textContent('.fix')).includes('都') && (await p.textContent('.fix .snd')).includes('안 들렸어요') && (await spoken()).join('|').includes('이렇게 말하면 더 자연스러워요.|일곱 번째 글자는|안 들렸어요. 또렷하게 말해 보세요.|早上好！我每天都来散步。|真不错！你穿'), '빠뜨린 글자를 알려 주고, 올바른 문장을 들려준 뒤 상대가 이어 감');
  await speak('不知道'); await idle(); ok(await p.evaluate(() => REACT.some(r => T.partner.zh === r[0] + '你最近精神怎么样？')), '보기에 없는 말이면 맞장구치고 계속'); ok((await p.textContent('.fix >> nth=-1')).includes('판단하지 못했어요') && (await p.textContent('.fix >> nth=-1')).includes('이렇게 대답할 수도'), '보기에 없는 말에도 피드백: 판단 못 함을 밝히고 예시 대답');
  await p.click('[data-act="help"]'); ok((await p.$$('[data-act="hint"]')).length === 2, '뭐라고 하지? → 할 수 있는 말'); await p.click('[data-act="hint"]'); await idle(); ok((await spoken()).at(-1) === '精神很好，睡得也香。您呢？', '고르면 발음을 들려줌');
  await speak('精神很好睡得也香您呢'); await idle(); ok((await p.textContent('.fix.good')).includes('모두 또렷하게'), '맞게 말해도 피드백'); await shot(p, 'talk-good');
  await speak('我昨天去打高尔夫球了'); await idle(); ok(await p.evaluate(() => T.sc.words.some(w => '我昨天去打高尔夫球了'.includes(w[0]))), '다른 이야기를 꺼내면 그 화제로 넘어감 → ' + await p.evaluate(() => T.sc.title));
  await p.click('[data-act="turn"]'); await idle(); ok(await p.evaluate(() => T.seen.length === 3), '다른 얘기');
  for (let i = 0; i < 26; i++) { const t = await p.evaluate(i => T.path[T.k].opts[i % 2].zh, i); await speak(t); await idle(); }
  ok(await p.evaluate(() => T.seen.length >= 5 && !T.end && new Set(T.seen).size === T.seen.length), '정해진 끝 없이 다음 장면으로 계속'); ok(!reqs.length, '토큰 0'); await p.click('[data-act="quit"]');
  // 2) AI: 상대가 이끄는 대화
  const KEY = 'sk-ant-test-' + 'a'.repeat(30); await p.evaluate(() => { document.querySelector('#ai').open = true; scrollTo(0, 1e5); }); await p.fill('#key', KEY); await p.click('[data-act="keysave"]'); ok(!(await p.innerHTML('body')).includes(KEY), '저장한 키는 화면에 안 보임');
  for (const [w, h] of [[320, 568], [390, 844], [1200, 900]]) { await p.setViewportSize({ width: w, height: h }); ok(await wide(p) <= 0, `대화 탭 ${w}px`); } await p.setViewportSize({ width: 390, height: 844 }); await shot(p, 'talk-tab');
  say('答：你好！我早上坐过了站，差点儿迟到，真不好意思！你今天顺利吗？\n译：안녕하세요! 아침에 내릴 곳을 지나쳐서 늦을 뻔했어요. 오늘 잘 풀렸어요?');
  await p.click('.who [data-i="liu"]'); await p.click('[data-act="topic"][data-i="t3"]'); await idle();
  let q = reqs.at(-1).b; ok(reqs.length === 1 && q.system.includes('爬山') && q.system.includes('刘叔叔') && q.system.includes('由你带动谈话') && q.messages.length === 1 && q.messages[0].role === 'user', '상대가 자기 이야기로 먼저 말을 꺼냄');
  ok(q.model === 'claude-haiku-5-5' && q.thinking.type === 'disabled' && q.max_tokens === 400 && reqs.at(-1).h['x-api-key'] === KEY, 'API 요청 형식');
  say('答：哈哈，我也喜欢爬山！上个月我爬了泰山，累死了。下次我们一起去，好不好？\n译：하하, 저도 등산 좋아해요! 다음에 같이 갈래요?\n改：我周末喜欢去爬山。｜저는 주말에 등산 가는 걸 좋아해요.\n因：시간은 동사 앞에 써요.\n记：주말마다 등산');
  await p.evaluate(() => { __spoken = []; }); await speak('我喜欢去爬山周末'); await idle();
  ok(await p.evaluate(() => { const a = __spoken.map(x => x.t); return a[0] === '이렇게 말하면 더 자연스러워요.' && a[1] === '시간은 동사 앞에 써요.' && a.at(-2) === '我周末喜欢去爬山。' && a.at(-1).startsWith('哈哈') && __spoken.at(-1).v.endsWith('Grandpa'); }) && reqs.length === 2, '무엇을 왜 고쳤는지 한국어로 말해 주고, 고친 문장을 들려준 뒤 상대가 이어서 대답'); const fx = await p.textContent('.fix'); ok(fx.includes('시간은 동사 앞에') && fx.includes('주말에 등산'), '고친 문장·뜻·이유를 내 말 아래에'); await shot(p, 'talk-ai');
  s = await st(p); ok(s.cards['我周末喜欢去爬山。'] && s.memo.join() === '주말마다 등산', '고친 문장은 복습에, 내 이야기는 기억에');
  await p.click('[data-act="follow"]'); await idle(); ok(await p.evaluate(() => T.goal.zh === '我周末喜欢去爬山。'), '원하면 따라 말하기'); await speak('我周末喜欢去爬山'); await p.waitForFunction(() => !T.goal && !T.next && !rec); ok(reqs.length === 2, '따라 말하기는 토큰 0, 끝나면 대화로');
  await p.click('[data-act="micko"]'); ok(await p.evaluate(() => __lang) === 'ko-KR', '한국어로 말하기'); await idle();
  say('答：没问题，慢慢说！\n译：괜찮아요, 천천히 말해요!\n改：我不知道怎么说。｜어떻게 말할지 모르겠어요.\n因：无'); await sayIt('어떻게 말할지 모르겠어요'); await p.click('[data-act="micko"]'); await p.waitForFunction(() => T.partner.zh.startsWith('没问题')); await sayIt(''); await idle(); ok((await p.textContent('.mine:last-of-type .fix, .fix >> nth=-1')).includes('중국어로는'), '한국어로 말하면 중국어 표현을 알려 주고 계속');
  say('答：太好了！\n译：좋네요!\n想：我想去爬山。\n因：짧고 자연스러운 말이에요.'); await speak('我想去怕山'); await idle(); const sn = await p.textContent('.fix >> nth=-1'); ok(sn.includes('怕') && sn.includes('2성은') && sn.includes('자연스러운 말이에요') && (await spoken()).at(-2) === '我想去爬山。', 'AI: 발음이 틀린 글자·성조·요령 + 표현 평가'); await shot(p, 'talk-sound');
  await p.click('[data-act="kbd"]'); await p.fill('#typed', '我想去爬山'); say('答：好！\n译：좋아요!\n因：자연스러워요.'); await p.press('#typed', 'Enter'); await idle(); ok(!(await p.textContent('.fix >> nth=-1')).includes('발음'), '글자로 입력하면 발음은 평가하지 않음');
  say('1. 好啊，一起去！\n좋아요, 같이 가요!\n2. 我更喜欢海边。\n저는 바다가 더 좋아요.\n你爬过什么山？\n어떤 산에 가 봤어요?'); await p.click('[data-act="help"]'); await idle(); await p.click('[data-act="kbd"]'); ok((await p.$$('[data-act="hint"]')).length === 3 && await p.evaluate(() => T.hints[0].zh === '好啊，一起去！'), '뭐라고 하지? → 방향이 다른 대답 3개'); await shot(p, 'talk-hint');
  say('答：对了，我昨天做菜忘了放盐！\n译：참, 어제 요리하는데 소금을 깜빡했어요!'); const tp = await p.evaluate(() => T.topic); await p.click('[data-act="turn"]'); await idle(); ok(await p.evaluate(t => T.topic !== t && T.partner.zh.startsWith('对了'), tp) && reqs.at(-1).b.messages.at(-1).content.includes('换个话题'), '다른 얘기: 상대가 새 화제를 꺼냄');
  await p.click('[data-act="easy"]'); await idle(); ok(reqs.at(-1).b.messages.at(-1).content.includes('更简单'), '쉬운 말로');
  for (let i = 0; i < 12; i++) { await speak('好啊好啊'); await idle(); }
  q = reqs.at(-1).b; ok(q.messages.length <= 16 && q.messages[0].role === 'user' && q.messages.at(-1).role === 'user' && q.system.includes('주말마다 등산') && JSON.stringify(q).length < 2900, `긴 대화도 최근 ${q.messages.length}개, ${JSON.stringify(q).length}자`);
  for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: w === 320 ? 568 : 844 }); ok(await wide(p) <= 0 && await p.evaluate(() => [...document.querySelectorAll('.dock button')].every(b => b.getBoundingClientRect().right <= innerWidth && b.scrollWidth <= b.clientWidth + 1)), `대화 화면 ${w}px ${await p.evaluate(() => [...document.querySelectorAll('.dock button')].filter(b => b.getBoundingClientRect().right > innerWidth || b.scrollWidth > b.clientWidth + 1).map(b => b.textContent.trim()))}`); await shot(p, 'talk-' + w); }
  reply = { status: 401, body: {} }; await speak('你好'); await p.waitForSelector('.warn'); ok((await p.textContent('.warn')).includes('API 키') && await p.inputValue('#typed') === '你好', '오류 안내 + 말한 내용 유지');
  const n = reqs.length; await p.evaluate(() => { S.tok.today = S.set.cap; }); await p.click('[data-act="send"]'); ok(reqs.length === n && (await p.textContent('.warn')).includes('한도'), '하루 한도에서 멈춤');
  await p.evaluate(() => { S.tok.today = 0; }); await p.click('[data-act="quit"]'); s = await st(p); ok(!JSON.stringify(s).includes('sk-ant'), '기록에 키 없음');
  ok(await p.evaluate(() => norm({ set: { cap: 20000 } }).set.cap === 100000 && norm({ v: 2, set: { cap: 20000 } }).set.cap === 20000 && norm({ set: { cap: 5000 } }).set.cap === 5000), '예전 기본 한도만 한 번 올림');
  ok(await p.evaluate(() => { const r = Core.parseTalk('好啊！你呢？\n좋아요! 당신은요?\n我很好。'); return r.zh === '好啊！你呢？' && r.fix === '我很好。' && Core.parseTalk('答：好。\n译：좋아요.\n改：（无）').fix === '' && Core.parseTalk('') === null; }), '형식이 어긋난 답도 읽음');
  say('答：恭喜恭喜！\n译：축하해요!'); await p.fill('#mytopic', '<b>손자</b> 돌잔치'); await p.press('#mytopic', 'Enter'); await idle(); ok(!(await p.$('.talk .top b b')) && reqs.at(-1).b.system.includes('손자'), '직접 정한 이야기 + 이스케이프'); await p.click('[data-act="quit"]');
  // 3) 구글 음성
  await p.click('nav [data-i="set"]'); await p.$$eval('details', d => d.forEach(x => { x.open = true; })); await p.fill('#gkey', 'AIza' + 'b'.repeat(35)); await p.click('[data-act="gsave"]'); await p.waitForFunction(() => engine() === 'g');
  ok(await p.evaluate(() => PERSONAS.map(q => gPick(q).split('-').pop()).join() === 'Leda,Puck,Sulafat,Orus,Gacrux,Algenib') && !(await p.innerHTML('body')).includes('AIza'), '구글 음성: 상대 6명이 모두 다른 목소리'); await shot(p, 'set-google');
  await p.evaluate(() => { __spoken = []; }); await p.selectOption('[data-voice="all"]', 'cmn-CN-Chirp3-HD-Puck'); await p.waitForFunction(() => __played.length === 1); ok(greqs.at(-1).b.voice.name.endsWith('Puck') && await p.evaluate(() => __spoken.length === 0 && __played[0] === 0.8), '고르면 그 목소리로 바로 재생');
  const g = greqs.length; await p.click('[data-act="vtest"][data-i="li"]'); await p.waitForFunction(() => __played.length === 2); ok(greqs.length === g, '같은 문장은 다시 받지 않음'); s = await st(p); ok(s.tts.n === '你好！有空儿一起聊聊天吧。'.length && !JSON.stringify(s).includes('AIza'), '글자 수 집계, 기록에 키 없음');
  gst = 403; await p.click('[data-act="vtest"][data-i="me"]'); await p.waitForFunction(() => __spoken.length === 1); ok(await p.evaluate(() => engine() === 'dev'), '구글 음성이 안 되면 기기 음성으로'); gst = 200;
  await p.evaluate(() => { gOff = false; S.tts = { m: month(), n: GMAX }; }); ok(await p.evaluate(() => engine() === 'dev'), '한 달 글자 한도에서 멈춤');
  await p.evaluate(() => { S.set.eng = 'dev'; __voices = [{ name: 'Tingting', voiceURI: 'Tingting', lang: 'zh-CN' }, { name: 'Meijia', voiceURI: 'Meijia', lang: 'zh-TW' }]; readVoices(); }); ok(await p.evaluate(() => new Set(PERSONAS.map(q => { const x = pickVoice(q); return x.v.name + (x.fit ? q.pitch : q.fp); })).size === 6), '음성이 하나뿐인 기기: 대만 표준어 음성 + 음높이로 6명을 구별');
  // 아이폰: 누른 순간이 아니면 첫 소리가 막힌다(AI 답을 기다린 뒤에 말하는 경우)
  const ip = await open({ width: 390, height: 844 }, { stay: true, claude: () => { window.__ios = true; localStorage.setItem('zh-talk.key', 'sk-ant-test-' + 'a'.repeat(30)); } }); await ip.click('.go'); await ip.click('nav [data-i="free"]'); await ip.click('[data-act="any"]'); await ip.waitForFunction(() => T.partner && !T.next && !rec); ok(await ip.evaluate(() => __spoken.length === 1), '아이폰: AI 답을 기다린 뒤에도 첫마디 소리가 남');
  await ip.evaluate(() => { __dead = true; __spoken = []; document.querySelector('#toast').hidden = true; }); await ip.click('[data-act="line"]'); await ip.waitForFunction(() => !document.querySelector('#toast').hidden, null, { timeout: 8000 }); ok((await ip.textContent('#toast')).includes('무음 모드'), '소리가 끝내 안 나면 이유를 안내');
  // 아이폰: 빈 말이 끝나지 않고, cancel 직후의 말은 버려지는 경우
  const sp = await open({ width: 390, height: 844 }, { stay: true, claude: () => { window.__stall = true; } }); await sp.click('.go'); await sp.click('[data-act="tab"][data-i="set"]'); await sp.click('#vset summary'); await sp.click('[data-act="vtest"][data-i="me"]'); await sp.waitForTimeout(1200); ok(await sp.evaluate(() => __spoken.length === 1), '빈 말이 막혀 있어도 모범 발음이 바로 나옴');
  await sp.click('[data-act="chk"]'); await sp.waitForFunction(() => chk && chk.L[3][1] !== '…', null, { timeout: 9000 }); ok(await sp.evaluate(() => chk.L.slice(1).every(x => x[1].startsWith('재생됨'))) && (await sp.textContent('#chk')).includes('중국어 음성') && (await sp.textContent('.mute')).includes('무음 모드'), '소리 점검: 무음 모드 안내 + 단계별 결과 표시'); await shot(sp, 'check');
  await sp.evaluate(() => { __dead = true; }); await sp.click('[data-act="chk"]'); await sp.waitForFunction(() => chk.L[1][1] !== '…', null, { timeout: 9000 }); ok(await sp.evaluate(() => chk.L[1][1] === '시작 안 됨'), '소리 점검: 막힌 단계 표시');
  // 아이폰: <audio> 를 재생한 뒤 음성인식이 신호 없이 멎는 버그
  const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Mobile/15E148 Safari/604.1';
  const im = await open({ width: 390, height: 844 }, { vo: 1, userAgent: UA, claude: () => { window.__bug = true; } }); await im.mouse.click(5, 5); await im.evaluate(() => { const f = Core.stretch; Core.stretch = (...a) => f(...a).subarray(0, 2400); WATCH[0] = 400; WATCH[1] = 500; S.set.hands = false; startScene('d1'); });
  await im.waitForFunction(() => T.goal && !T.next && !rec); ok(await im.evaluate(() => !window.__audEver && wctx && wctx.state === 'running' && !__spoken.length), '아이폰: 내장 음성을 <audio> 없이 재생'); await im.evaluate(() => { __say = T.goal.zh; }); await im.click('[data-act="mic"]'); await im.waitForFunction(() => T.fb && T.fb.good, null, { timeout: 5000 }); ok(await im.evaluate(() => __starts === 1), '아이폰 마이크: 소리를 들은 뒤 바로 알아들음');
  for (let i = 1; i < 4; i++) { await im.waitForFunction(i => T.i === i && T.goal && !T.next && !rec, i, { timeout: 15000 }); await im.evaluate(() => { __starts = 0; __say = T.goal.zh; }); await im.click('[data-act="mic"]'); await im.waitForFunction(() => T.fb && T.fb.good, null, { timeout: 5000 }); ok(await im.evaluate(() => __starts === 1 && !window.__audEver && !window.__clash), `아이폰 마이크: ${i + 1}번째 문장도 한 번에 알아들음`); }
  // 손대지 않고 주고받기: 상대 말 → 저절로 듣기 → 틀리면 말로 설명 → 다시 듣기 → 맞으면 상대가 이어 말함
  await im.evaluate(() => { S.set.hands = true; __say = '早上好我每天都来'; startScene('d1'); }); await im.waitForFunction(() => T.fb && T.fb.bad, null, { timeout: 9000 }); await im.evaluate(() => { __say = T.goal.zh; }); await im.waitForFunction(() => T.i === 1, null, { timeout: 15000 });
  ok(await im.evaluate(() => !window.__clash && !window.__audEver && !__spoken.length), '아이폰: 버튼을 누르지 않아도 듣고 → 설명하고 → 다시 듣고 → 상대가 이어 말함'); await im.evaluate(() => { quit(); S.set.hands = false; });
  await im.evaluate(() => { startScene('d2'); }); await im.waitForFunction(() => T.goal && !T.next && !rec); await im.evaluate(() => { __mute = true; __starts = 0; }); await im.click('[data-act="mic"]'); await im.waitForFunction(() => __starts === 2, null, { timeout: 5000 }); ok(true, '아이폰 마이크: 신호가 없으면 새 인식기로 다시 켬');
  await im.waitForFunction(() => T.err, null, { timeout: 5000 }); ok(await im.evaluate(() => T.err.includes('지금 말해 주세요') && !rec), '아이폰 마이크: 그래도 안 되면 안내'); ok((await im.textContent('.rl')).includes('아무 신호 없음') && !(await im.evaluate(() => window.__clash)), '안 되면 원인 기록을 펼쳐 볼 수 있음, 인식기가 겹치지 않음');
  await im.click('[data-act="mic"]'); await im.waitForFunction(() => T.stuck, null, { timeout: 5000 }); ok(await im.evaluate(() => T.typing && !!document.querySelector('#typed') && document.querySelector('[data-act="devvoice"]').getBoundingClientRect().bottom <= document.querySelector('.dock').getBoundingClientRect().top + 1), '두 번 안 되면 글자 입력과 기기 음성 전환을 권함'); await shot(im, 'mic-stuck');
  await im.click('[data-act="devvoice"]'); await im.evaluate(() => { __mute = false; __aud = false; __say = T.goal.zh; __starts = 0; }); await im.click('[data-act="mic"]'); await im.waitForFunction(() => T.i > 0 || (T.fb && T.fb.good), null, { timeout: 5000 }); ok(await im.evaluate(() => S.set.eng === 'dev' && !__aud && __starts === 1), '기기 음성으로 바꾸면 <audio> 를 쓰지 않음');
  await im.evaluate(() => { quit(); S.set.eng = 'auto'; ACT.tab('set'); __say = '你好'; }); await im.click('[data-act="mchk"]'); await im.waitForFunction(() => mchk && mchk.L.length, null, { timeout: 9000 }); ok((await im.textContent('#mchk')).includes('들린 말: 你好'), '마이크 점검: 결과 표시'); await im.$eval('#mchk', e => e.scrollIntoView({ block: 'center' })); await shot(im, 'mic-check');
  // 아이폰: 지정하면 '재생됨'인데 소리가 없는 음성
  await im.evaluate(() => { __spoken = []; }); await im.click('[data-act="chk"]'); const cdone = () => im.waitForFunction(() => chk && chk.L[3][1] !== '…', null, { timeout: 9000 }); await cdone();
  ok(await im.evaluate(() => chk.L[3][0].includes('대신 기본 음성') && !__spoken.at(-1).v && !document.querySelector('[data-act="mutev"]')), '아이폰: Tingting 은 지정하지 않고 기본 음성으로');
  ok(await im.evaluate(() => { const L = __spoken.slice(-2); return L[0].t === '第三，你好' && L[1].t === '第四，再见' && L[1].at - L[0].at >= 690; }), '아이폰: 이어 말할 때 사이를 둠, 3번과 4번은 다른 말');
  await im.click('[data-act="chk4"]'); await im.waitForFunction(() => __spoken.at(-2).t === '第四，再见' && chk.L[3][1].startsWith('재생됨'), null, { timeout: 5000 }); ok(true, '소리 점검: 4번만 다시 듣기');
  await im.evaluate(() => { S.set.vmap = { me: 'com.apple.eloquence.zh-CN.Eddy\tEddy (중국어(중국 본토))' }; }); await im.click('[data-act="chk"]'); await im.waitForFunction(() => chk.v && chk.L[3][1].startsWith('재생됨'), null, { timeout: 9000 }); ok(await im.evaluate(() => __spoken.at(-1).v.endsWith('Eddy')), '고른 음성은 그대로 지정');
  await im.click('[data-act="mutev"]'); await im.waitForFunction(() => !chk.v && chk.L[3][1].startsWith('재생됨'), null, { timeout: 9000 }); await im.evaluate(() => say('没有的句子', NATIVE)); await im.waitForFunction(() => __spoken.at(-1).t === '没有的句子'); ok(await im.evaluate(() => !__spoken.at(-1).v && JSON.parse(localStorage['zh-talk']).set.mutev.length === 1), '안 들린다고 한 음성은 기본 음성으로 바꾸고 기억');
  // 내장 음성: 사람마다 미리 만든 목소리. 없는 문장·실패는 기기 음성
  const v = await open({ width: 390, height: 844 }, { vo: 1 }); const vidle = () => v.waitForFunction(() => T && !T.next && !rec);
  await v.evaluate(() => { fWho = 'yu'; ACT.scene('d1'); }); await vidle(); ok(await v.evaluate(() => __clips.length === 1 && __spoken.length === 0 && __clips[0].r === 0.8), '문장 연습: 상대 말을 내장 음성으로');
  await v.evaluate(() => { __clips = []; heard(['早上好我每天都来三步']); }); await vidle(); ok(await v.evaluate(() => __clips.length === 4 && __spoken.length === 0 && __clips[0].r === 1 && __clips.at(-1).r < 0.6), '한국어 설명도 내장 음성으로(무음 모드에서도 들림)'); await v.evaluate(() => quit());
  ok(await v.evaluate(() => { const bad = Core.koAll().filter(t => !clips(t, KOV)); for (const l of LES) for (const t of l.turns) for (const o of t.opts) for (const w of [t.zh, l.turns[0].zh]) for (const x of Core.koSnd(o.zh, Core.diff(o.zh, w)).concat(Core.koSnd(o.zh, Core.diff(o.zh, o.zh.slice(1))))) if (!clips(x.t, KOV)) bad.push(x.t); return bad.length; }) === 0, '말로 하는 설명 문구마다 음성이 있음');
  // 지문 위치
  await v.evaluate(() => { startScene('d1'); }); await vidle(); await v.evaluate(() => { spkOn({ z: T.partner.zh, at: Core.timing(T.partner.zh, 4000) }); }); const now = () => v.evaluate(() => [...document.querySelectorAll('.ch.now b')].map(e => e.textContent).join()); const n1 = await now(); await v.waitForFunction(() => document.querySelector('.pt-line .ch.now b') && document.querySelector('.pt-line .ch.now b').textContent === '步'); ok(n1 === '早' && !(await v.$('.goal .ch.now')), '소리가 나는 글자를 따라 표시'); await shot(v, 'now'); await v.evaluate(() => spkOff()); ok(await now() === '', '끝나면 표시를 지움');
  await v.evaluate(() => { __hang = true; }); await v.click('.mic'); await v.evaluate(() => { T.part = '早上好我每天'; mineMark(); }); ok(await v.evaluate(() => [...document.querySelectorAll('.goal .ch.hit b')].map(e => e.textContent).join('')) === '早上好我每天' && await now() === '都', '내가 말한 글자와 다음 글자를 표시'); await shot(v, 'mine'); await v.evaluate(() => { __hang = false; quit(); });
  await v.evaluate(() => { S.set.first = true; __clips = []; startScene('d1'); }); await vidle(); ok(await v.evaluate(() => __clips.length === 2), '설정을 켜면 모범 발음을 먼저'); await v.evaluate(() => { S.set.first = false; S.set.kov = false; __clips = []; heard(['早上好我每天都来三步']); }); await vidle(); ok(await v.evaluate(() => __clips.length === 1), '설정을 끄면 말로 설명하지 않음'); await v.evaluate(() => { S.set.kov = true; quit(); });
  ok(await v.evaluate(async () => { const o = []; for (const q of [...PERSONAS, NATIVE]) { const u = await vSrc(clips('你好！有空儿一起聊聊天吧。', q)); o.push(u ? await new Promise(r => { const a = document.createElement('audio'); a.onloadedmetadata = () => r(a.duration); a.onerror = () => r(0); a.src = u; }) : 0); } return o.every(n => n > 1 && n < 6) && new Set(o).size > 3; }), '상대 6명 + 모범 발음 모두 음성이 있음');
  ok(await v.evaluate(() => { const bad = []; for (const l of LES) for (const t of [...l.turns, ...l.a, ...l.b, ...l.end]) { for (const q of PERSONAS) { if (!clips(t.zh, q)) bad.push(q.id + t.zh); for (const o of t.opts) if (o.rzh && !clips(o.rzh, q)) bad.push(q.id + o.rzh); } for (const o of t.opts) if (!clips(o.zh, NATIVE)) bad.push('me' + o.zh); } return bad.length; }) === 0, '모든 준비된 문장에 음성이 있음(문장을 고쳤으면 음성도 다시 만들 것)');
  ok(await v.evaluate(() => clips('是吗？真有意思。你最近精神怎么样？', PERSONAS[0]).length === 2 && clips('없는 말', PERSONAS[0]) === null), '맞장구 + 다음 말은 이어서 재생');
  await v.click('nav [data-i="set"]'); await v.click('#vset summary'); ok((await v.$$('[data-act="vclip"]')).length === 7, '설정에서 사람마다 들어보기'); await shot(v, 'set-voice'); await v.evaluate(() => { __spoken = []; __clips = []; }); await v.click('[data-act="vclip"][data-i="liu"]'); await v.waitForFunction(() => __clips.length === 1); await v.click('[data-act="vtest"][data-i="me"]'); await v.waitForFunction(() => __spoken.length === 1); ok(true, '내장 음성·기기 음성 따로 들어보기');
  await v.evaluate(() => { __noclip = true; __spoken = []; }); await v.click('[data-act="vclip"][data-i="liu"]'); await v.waitForFunction(() => __spoken.length === 1); ok(true, '내장 음성이 안 되면 기기 음성으로');
  // 4) 아티팩트: 키 없이 내 클로드로
  const a = await open({ width: 390, height: 844 }, { claude: () => { window.__calls = []; window.__tts = []; window.claude = { use: k => Promise.resolve(k === 'sample' ? async (m, o) => { window.__calls.push({ m, o }); if (window.__fail) throw { code: window.__fail }; return { text: '答：你好呀！\n译：안녕하세요!' }; } : k === 'tts' ? { speak: async (t, o) => { window.__tts.push({ t, o }); }, stop() {} } : null) }; } });
  const k0 = reqs.length; await a.waitForFunction(() => CL.sample && CL.tts); ok(!(await a.$('#key')), '아티팩트에서는 키 입력칸이 없음'); await a.click('nav [data-i="free"]'); await a.click('[data-act="any"]'); await a.waitForFunction(() => T.partner && !T.next && !rec);
  ok(reqs.length === k0 && await a.evaluate(() => __calls.length === 1 && __calls[0].m[0].role === 'user' && __calls[0].m[0].content.includes('由你带动谈话') && __calls[0].o.cache === false && __tts[0].t === '你好呀！' && __tts[0].o.language === 'zh' && __spoken.length === 0), '클로드가 답하고 클로드 음성으로 읽음');
  await a.evaluate(() => { __fail = 'rate_limited'; __say = '你好'; }); await a.click('.mic'); await a.waitForSelector('.warn'); ok((await a.textContent('.warn')).includes('한도'), '클로드 한도 안내');
  }
  if (PART === 'c') {
  const d = await open({ width: 320, height: 568 }, { colorScheme: 'dark' }); await d.click('nav [data-i="set"]'); await d.check('[data-set="big"]'); await shot(d, 'dark-set'); await d.click('nav [data-i="talk"]'); await d.evaluate(() => ACT.scene('b5')); await shot(d, 'dark-scene'); ok(await wide(d) <= 0 && await d.$eval('.mic', e => e.getBoundingClientRect().bottom <= innerHeight), '작은 화면 + 큰 글자');
  { const q = await open({ width: 390, height: 664 }), bad = []; for (const t of ['home', 'free', 'talk', 'review', 'set']) { await q.evaluate(t => { ACT.tab(t); scrollTo(0, 1e6); }, t); if (!await q.evaluate(() => Math.max(...[...document.querySelectorAll('#view>*')].map(e => e.getBoundingClientRect().bottom)) <= document.querySelector('nav').getBoundingClientRect().top)) bad.push(t); } ok(!bad.length, '모든 탭: 맨 아래까지 하단 메뉴에 가리지 않음 ' + bad);
    await q.evaluate(() => { scrollTo(0, 1e6); }); await q.locator('#view details summary').last().click(); await q.waitForTimeout(700); ok(await q.evaluate(() => document.querySelector('[data-act="reset"]').getBoundingClientRect().bottom <= document.querySelector('nav').getBoundingClientRect().top), '백업·초기화를 펼치면 버튼이 바로 보임'); await shot(q, 'set-bottom'); await q.close(); }
  { const q = await open({ width: 390, height: 844 }, { vo: 1 });
    ok(await q.evaluate(() => SITG.length === 25 && SITS.length === 500 && SITG.every(g => g.L.length === 20 && PERSONAS.some(x => x.id === g.who)) && new Set(SITS.map(l => l.id)).size === 500 && new Set(SITS.map(l => l.title + l.cat)).size === 500), '상황 대화 25묶음 × 20 = 500개');
    const bad = await q.evaluate(() => SITS.filter(l => { const L = l.turns.flatMap(t => [t, t.opts[0]]), o = l.turns[1] && l.turns[1].opts[0]; return l.turns.length !== 2 || L.some(x => !x || !/[\u3400-\u9fff]/.test(x.zh) || !/[가-힣]/.test(x.ko) || /[가-힣]/.test(x.zh) || /[\u3400-\u9fff]/.test(x.ko)) || !o.rzh || !/[가-힣]/.test(o.rko) || L.some(x => Core.py(x.zh).some(c => Core.isHan(c.c) && !c.p)); }).map(l => l.id)); ok(!bad.length, '상황 대화: 다섯 줄·뜻·병음 ' + bad);
    const mute = await q.evaluate(() => SITS.filter(l => { const p = whoOf(l), s = (z, w) => (vMap[w.id][vHash(z)] || []).some(x => x[0] === w.id + '/' + l.pack); return !l.turns.every(t => s(t.zh, p) && s(t.opts[0].zh, NATIVE) && (!t.opts[0].rzh || s(t.opts[0].rzh, p))); }).map(l => l.id)); ok(!mute.length, '상황 대화: 모든 문장에 내장 음성 ' + mute.slice(0, 5));
    const py = z => q.evaluate(z => Core.py(z).map(o => o.p).filter(Boolean).join(' '), z);
    ok(await py('帮我切成馅儿。') === 'bāng wǒ qiē chéng xiàn r' && (await py('祝你一切顺利！')).includes('qiè') && await py('周末有空吗？') === 'zhōu mò yǒu kòng ma' && (await py('我姓朴。')).endsWith('piáo') && (await py('明天还给你！')).includes('huán'), '상황 대화 다음자(切·空·朴·还)');
    await q.click('nav [data-i="talk"]'); await q.click('[data-i="sit"]'); ok((await q.$$('.cat')).length === 25 && await wide(q) <= 0, '상황 묶음 25개'); await shot(q, 'sit');
    await q.fill('#sitq', '환불'); ok((await q.textContent('#sitr')).includes('환불하기'), '상황 찾기'); await q.fill('#sitq', '<img src=x>'); ok(!(await q.$('#sitr img')), '찾기 글자 이스케이프'); await q.fill('#sitq', '');
    await q.click('[data-i="sit:trade"]'); await q.click('[data-i="trade-4"]'); ok((await q.$$('.dlg .alt')).length === 5 && await wide(q) <= 0, '상황 대화 다섯 줄'); await shot(q, 'sit-one');
    await q.click('.btn.pri[data-act="scene"]'); for (let i = 0; i < 2; i++) { await q.waitForFunction(i => T.i === i && T.goal, i); await q.evaluate(() => heard([T.goal.zh])); } await q.waitForFunction(() => T.end, null, { timeout: 20000 });
    ok(await q.evaluate(() => S.done['trade-4'].n === 1 && S.act.k.includes('sit') && !S.act.k.includes('les')), '상황 대화를 끝내면 진도 저장'); await q.click('.fin [data-act="quit"]');
    await q.evaluate(() => ACT.real('taxi-1')); ok(await q.evaluate(() => T.kind === 'talk' && T.p.id === 'liu' && T.path[0].zh.includes('去哪儿')), '상황으로 실전 대화'); await q.close(); }
  const am = await open({ width: 390, height: 844 }, { stay: true }); await am.goto(am.url() + '#am'); await am.reload(); ok((await am.textContent('.go')) === '아침 회화 5마디', '알림 링크(#am): 시작 버튼이 아침 회화'); await am.click('.go'); await am.waitForFunction(() => T && T.five && !T.next && !rec); ok(await am.evaluate(() => T.n === 5 && __spoken.length === 1 && !location.hash), '누르면 상대가 먼저 말을 걸고 내 차례를 기다림'); await shot(am, 'am');
  for (let i = 0; i < 5; i++) { await am.waitForFunction(i => T.i === i && T.goal && !T.next && !rec, i); await am.evaluate(() => { __say = T.goal.zh; }); await am.click('.mic'); } await am.waitForFunction(() => T.end); await shot(am, 'am-end');
  ok(await am.evaluate(() => S.act.k.join() === 'am' && !Object.keys(S.done).length) && (await am.textContent('.fin')).includes('5문장 중 5문장'), '5번 주고받으면 끝, 오늘 한 일로 기록'); await am.click('[data-act="quit"]'); await am.reload(); ok((await st(am)).act.k.join() === 'am' && await am.evaluate(() => S.act.k.join() === 'am') && (await am.textContent('.go')) === '시작하기', '다시 열어도 기록 유지'); await am.context().close();
  for (const [w, h] of [[320, 568], [390, 664], [390, 844], [1200, 900]]) { const q = await open({ width: w, height: h }, { stay: true }); await shot(q, 'start-' + h); ok(await wide(q) <= 0 && await q.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); return document.querySelector('.moon img').naturalWidth > 0 && r('.go').bottom <= innerHeight && r('.sp-zh').top > innerHeight * 0.4 && r('.moon img').height > innerHeight * 0.3 && r('.moon div').bottom <= r('.sp-zh').top && getComputedStyle(document.querySelector('.sp')).backgroundImage.includes('start.jpg') && r('.sp h1').bottom <= r('.rib').top + 1 && r('.rib').bottom <= r('.go').top; }), `시작 화면 ${w}×${h}`); if (h === 844) { await q.click('.go'); await q.waitForFunction(() => !document.querySelector('#splash')); ok(true, '시작하기 → 대화 화면'); } await q.close(); }

  // 9) 오프라인
  const oc = await browser.newContext(); const o = await oc.newPage(); await o.goto(URL); await o.evaluate(() => navigator.serviceWorker.ready); await o.reload(); await oc.setOffline(true); await o.reload(); ok(!!(await o.$('.start')) && await o.$eval('.moon img', i => i.naturalWidth > 0), '오프라인에서 열림(사진 포함)');
  }
  ok(!errors.length, '콘솔 오류 없음 ' + errors.slice(0, 3).join(' | '));
  await browser.close(); server.close();
  console.log(failed ? `\n실패 ${failed}건` : '\n모두 통과'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
