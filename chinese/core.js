// 중국어 회화 핵심 계산: 병음·성조, 말한 문장 비교, 대화 파싱, 붙여넣기 파싱, 복습 간격.
// 화면(DOM)과 무관하다. 브라우저에서는 window.Core, Node 테스트에서는 module.exports.
(function (root) {
  const isHan = c => /[\u3400-\u9fff]/.test(c);
  const MARKS = { '\u0304': 1, '\u0301': 2, '\u030c': 3, '\u0300': 4 };
  const strip = p => p.normalize('NFD').replace(/[\u0304\u0301\u030c\u0300]/g, '').normalize('NFC');
  const toneOf = p => { for (const c of p.normalize('NFD')) if (MARKS[c]) return MARKS[c]; return 0; };

  // 마지막 글자를 경성으로 읽는 낱말
  const LIGHT = ('早上 晚上 时候 朋友 地方 便宜 漂亮 舒服 客气 关系 意思 东西 名字 衣服 生意 商量 麻烦 明白 认识 喜欢 休息 消息 眼睛 ' +
    '星星 先生 打算 头发 学生 清楚 厉害 告诉 事情 多少 豆腐 窗户 丈夫 暖和 热闹 聪明 大夫 师傅 力气 脾气 福气 运气 耳朵 嘴巴 西瓜 ' +
    '饺子 橘子 家里 车里 心里 手里 桌上 身上 手上 路上 台上 子上 车上 床上').split(' ');
  const DOUBLE = '看走尝试聊等想说听坐问谢爸妈哥姐弟妹爷奶星太叔舅';
  // [문장 속 낱말, 고칠 글자 위치, 병음]: 라이브러리가 자주 틀리는 다음자
  const FIX = [
    ['对不起', 1, 'bu'], ['差不多', 1, 'bu'], ['看不清', 1, 'bu'], ['听不清', 1, 'bu'], ['听不懂', 1, 'bu'], ['看不懂', 1, 'bu'], ['用不着', 1, 'bu'],
    ['自己种', 2, 'zhòng'], ['倒酒', 0, 'dào'], ['倒茶', 0, 'dào'], ['倒水', 0, 'dào'], ['一言为定', 2, 'wéi'], ['星期一次', 2, 'yí'],
    ['睡不着', 1, 'bu'], ['看不到', 1, 'bu'], ['跟不上', 1, 'bu'], ['停不下', 1, 'bu'], ['打不好', 1, 'bu'], ['了不起', 1, 'bu'], ['听不见', 1, 'bu'], ['来不及', 1, 'bu'], ['睡不着', 2, 'zháo'], ['想种', 1, 'zhòng'], ['单一点', 1, 'yì'],
    ['中国', 0, 'zhōng'], ['代酒吧', 2, 'ba'], ['当天就', 0, 'dàng'],
    ['切成', 0, 'qiē'], ['切一', 0, 'qiē'], ['切菜', 0, 'qiē'], ['切到', 0, 'qiē'], ['切西', 0, 'qiē'], ['有空\u0001', 1, 'kòng'], ['有空吗', 1, 'kòng'], ['有空常', 1, 'kòng'],
    ['人干\u0001', 1, 'gàn'], ['干完', 0, 'gàn'], ['天假', 1, 'jià'], ['得到假', 2, 'jià'], ['请得到', 1, 'de'], ['您倒一', 1, 'dào'], ['倒着贴', 0, 'dào'], ['倒和到', 0, 'dào'], ['倒掉', 0, 'dào'],
    ['数到', 0, 'shǔ'], ['炸酱', 0, 'zhá'], ['炸鸡', 0, 'zhá'], ['划痕', 0, 'huá'], ['系好', 0, 'jì'], ['还给你', 0, 'huán'], ['还车', 0, 'huán'], ['月还\u0001', 1, 'huán'], ['红参', 1, 'shēn'],
    ['大城市', 0, 'dà'], ['补给', 1, 'gěi'], ['人为这', 1, 'wèi'], ['喝酒吧', 2, 'ba'], ['条多重', 2, 'zhòng'], ['流血', 1, 'xiě'], ['种点儿', 0, 'zhòng'], ['中了大奖', 0, 'zhòng'], ['中了分', 0, 'zhòng'],
    ['朴部长', 0, 'piáo'], ['姓朴', 1, 'piáo'], ['有个人', 1, 'ge'], ['那得', 1, 'děi'], ['也得出去', 1, 'děi'], ['老朴', 1, 'piáo'], ['别扎着', 2, 'zháo'],
  ];

  function rawPinyin(text) {
    const lib = root.pinyinPro || (typeof require === 'function' && root.__pinyinPro);
    return lib.pinyin(text, { type: 'all' });
  }

  // 문장 → [{c: 글자, p: 병음|null, t: 성조 0~4 | 'r'(儿化) | null(문장부호)}]
  function py(text) {
    const s = String(text || '');
    if (!s) return [];
    const out = [];
    for (const x of rawPinyin(s)) {
      if (x.isZh) out.push({ c: x.origin, p: x.pinyin });
      else out.push({ c: x.origin, p: null });
    }
    const str = out.map(o => (o.p && o.c.length === 1 ? o.c : '\u0001')).join('');
    const light = i => { if (out[i] && out[i].p) out[i].p = strip(out[i].p); };
    const each = (w, fn) => { for (let i = str.indexOf(w); i >= 0; i = str.indexOf(w, i + 1)) fn(i); };
    for (let i = 0; i < out.length; i++) {
      const o = out[i], a = str[i - 1] || '', b = str[i + 1] || '';
      if (!o.p) continue;
      if (o.c === '得' && o.p === 'dé' && isHan(a) && !/[获取赢所]/.test(a) && !/[到意罪分奖]/.test(b)) o.p = 'de';
      if (o.c === '只') o.p = /[一两几二三四五六七八九十这那每]/.test(a) ? 'zhī' : 'zhǐ';
      if (o.c === '教') o.p = /[室授育师练材会堂]/.test(b) || /[请宗佛]/.test(a) ? 'jiào' : 'jiāo';
      if (o.c === '了' && o.p === 'liǎo' && !/[解不得]/.test(b) && !/[不得]/.test(a)) o.p = 'le';
      if (o.c === '谁') o.p = 'shéi';
      if (o.c === '呢') o.p = 'ne';
      if (o.c === '个' && (/[一二两三四五六七八九十百千半几这那哪每多上下整洗]/.test(a) || !/[人子性别体]/.test(b))) o.p = 'ge';
      if (o.c === '过' && /[吃喝看听说读写学做去来到走爬弹唱打踢问见用住坐买卖想试教出当开养种拍玩]/.test(a) && !/[来去得程期生节年]/.test(b)) o.p = 'guo'; // 경험의 过
      if (o.c === a && DOUBLE.includes(o.c)) light(i);
      if (o.c === '儿' && isHan(a) && !/[女婴幼少孤男胎]/.test(a) && !/[子童歌女科]/.test(b)) { o.p = 'r'; o.t = 'r'; }
    }
    for (const w of LIGHT) each(w, i => light(i + w.length - 1));
    for (const [w, k, p] of FIX) each(w, i => { out[i + k].p = p; });
    for (const o of out) if (o.t === undefined) o.t = o.p ? toneOf(o.p) : null;
    return out;
  }

  // "3 3 경 1 1" (문장부호는 ' / ', 儿化의 r 은 음절이 아니므로 뺀다)
  function toneLine(cells) {
    let r = '';
    for (const o of cells) {
      if (typeof o.t === 'number') r += (r && !r.endsWith(' ') ? ' ' : '') + (o.t || '경');
      else if (o.t === null && r && !r.endsWith('/ ') && /[，。！？、；：,.!?;:]/.test(o.c)) r += ' / ';
    }
    return r.replace(/ \/ $/, '').trim();
  }

  // 음성인식이 숫자로 적은 것을 한자로: 25→二十五, 5%→百分之五, 7:30→七点三十, 2027年→二零二七年
  const D = '零一二三四五六七八九';
  function num2zh(n) {
    n = Number(n);
    if (n < 10) return D[n];
    if (n >= 1e8) return String(n).replace(/\d/g, d => D[d]);
    if (n >= 1e4) { const r = n % 1e4; return num2zh(Math.floor(n / 1e4)) + '万' + (r ? (r < 1000 ? '零' : '') + num2zh(r) : ''); }
    let s = '', zero = false;
    for (const [v, u] of [[1000, '千'], [100, '百'], [10, '十'], [1, '']]) {
      const d = Math.floor(n / v) % 10;
      if (d) { s += (zero ? '零' : '') + D[d] + u; zero = false; } else if (s && n % v) zero = true;
    }
    return n < 20 ? s.replace(/^一十/, '十') : s;
  }
  function normNum(t) {
    return String(t)
      .replace(/(\d{4})(?=年)/g, m => m.replace(/\d/g, d => D[d]))
      .replace(/(\d+)\s*[%％]/g, (_, n) => '百分之' + num2zh(n))
      .replace(/(\d{1,2})[:：](\d{2})(?!\d)/g, (_, h, m) => num2zh(h) + '点' + (Number(m) ? num2zh(m) : ''))
      .replace(/\d+/g, n => num2zh(n));
  }

  // 비교용 음절. 이어 읽을 때 성조가 바뀌는 一·不 와 경성은 성조를 따지지 않는다. 두 가지 2(二·两)는 같게 본다.
  function syl(text) {
    const r = [];
    py(normNum(text)).forEach((o, i) => {
      if (typeof o.t !== 'number') return;
      const c = o.c === '两' ? '二' : o.c;
      r.push({ i, c, b: c === '二' ? 'er' : strip(o.p), t: '一不二'.includes(c) ? 0 : o.t });
    });
    return r;
  }
  const near = (a, b) => (a.b !== b.b ? 0 : a.c === b.c || !a.t || !b.t || a.t === b.t ? 1 : 0.5);
  // 목표 문장과 들린 문장 → {score 0~100, marks: 목표 글자 위치별 'ok'|'tone'|'miss'}
  function compare(target, said) {
    const A = syl(target), B = syl(said), n = A.length, m = B.length;
    const T = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
      T[i][j] = Math.max(T[i - 1][j], T[i][j - 1], T[i - 1][j - 1] + near(A[i - 1], B[j - 1]));
    const marks = {};
    A.forEach(a => { marks[a.i] = 'miss'; });
    for (let i = n, j = m; i > 0 && j > 0;) {
      const w = near(A[i - 1], B[j - 1]);
      if (w && T[i][j] === T[i - 1][j - 1] + w) { marks[A[i - 1].i] = w === 1 ? 'ok' : 'tone'; i--; j--; }
      else if (T[i][j] === T[i - 1][j]) i--; else j--;
    }
    return { score: n + m ? Math.round(200 * T[n][m] / (n + m)) : 0, marks };
  }
  // 틀린 글자마다 무엇으로 들렸는지: [{c,p, kind:'tone'|'sound'|'miss', hc,hp, tip}]
  const split = b => { const m = b.match(/^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?(.*)$/); return [m[1] || '', m[2]]; };
  const TONE_TIP = ['짧고 가볍게', '1성은 높고 평평하게 내요', '2성은 아래에서 위로 올려요', '3성은 낮게 눌러요', '4성은 위에서 아래로 뚝 떨어뜨려요'];
  function tip(a, h) {
    const [i, f] = split(a.b), [hi, hf] = split(h.b);
    if (i !== hi) {
      if (/^(zh|ch|sh|r)$/.test(i)) return `${i}는 혀끝을 말아 올려요`;
      if (/^[zcs]$/.test(i)) return `${i}는 혀끝을 윗니 뒤에 붙여요`;
      if (/^[jqx]$/.test(i)) return `${i}는 입을 옆으로 벌리고 혀를 평평하게 해요`;
      if (i === 'f') return 'f는 윗니를 아랫입술에 살짝 대요';
      if (i === 'l') return 'l은 혀끝을 윗잇몸에 댔다 떼요';
      if (/^[ptk]$/.test(i)) return `${i}는 숨을 세게 내보내요`;
      if (/^[bdg]$/.test(i)) return `${i}는 숨을 거의 내지 않아요`;
    }
    if (f !== hf) {
      if (/ü/.test(f) || (/^[jqxy]$/.test(i) && /^u/.test(f))) return '입술을 동그랗게 모은 채 ‘이’라고 해요';
      if (/ng$/.test(f) && !/ng$/.test(hf)) return '끝을 ‘ㅇ’ 받침처럼 콧소리로 내요';
      if (/n$/.test(f) && /ng$/.test(hf)) return '끝을 ‘ㄴ’ 받침처럼 혀끝을 붙여요';
    }
    return '';
  }
  // 틀린 소리의 종류: 't3' 성조, 'zh-' 첫소리, '-ang' 끝소리
  function sndKey(a, h, tone) {
    if (tone) return 't' + a.t;
    const x = split(a.b), y = split(h.b);
    if (x[0] !== y[0] && x[1] !== y[1]) return ''; // 전혀 다른 글자는 소리의 버릇으로 보지 않는다
    return x[0] !== y[0] ? (x[0] ? x[0] + '-' : '') : '-' + x[1];
  }
  const SND_TIP = { 'h-': '목 안쪽에서 숨을 긁듯이 내요', 'n-': '혀끝을 윗잇몸에 붙이고 콧소리로 내요', 'm-': '두 입술을 붙였다 떼요', 'w-': '입술을 동그랗게 모아요', 'y-': '‘이’에서 시작해요', '-e': '입을 옆으로 살짝 벌리고 ‘으어’처럼 내요', '-uo': '‘우’에서 ‘오’로 이어요', '-ou': '‘오’에서 ‘우’로 닫아요', '-ie': '‘이’에서 ‘에’로 이어요', '-u': '입술을 동그랗게 내밀어요' };
  function sndTip(k) {
    if (/^t\d$/.test(k)) return TONE_TIP[+k[1]];
    if (SND_TIP[k]) return SND_TIP[k];
    return (k.endsWith('-') ? tip({ b: k.slice(0, -1) + 'a' }, { b: 'a' }) : /ng$/.test(k) ? tip({ b: k.slice(1) }, { b: 'a' }) : /n$/.test(k) ? '끝을 ‘ㄴ’ 받침처럼 혀끝을 붙여요' : tip({ b: k.slice(1) }, { b: 'a' })) || '모범 발음을 천천히 듣고 따라 해 보세요';
  }
  const hasSnd = (zh, k) => syl(zh).some(s => (/^t\d$/.test(k) ? s.t === +k[1] && !'一不二'.includes(s.c) : k.endsWith('-') ? split(s.b)[0] === k.slice(0, -1) : split(s.b)[1] === k.slice(1)));
  function diff(target, said) {
    const A = syl(target), B = syl(said), n = A.length, m = B.length, P = py(normNum(target)), Q = py(normNum(said));
    const cost = (a, b) => { const w = near(a, b); if (w) return 1 - w; const x = split(a.b), y = split(b.b); return x[0] === y[0] || x[1] === y[1] ? 0.9 : 1.6; };
    const D = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => i + j));
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + cost(A[i - 1], B[j - 1]));
    const r = [];
    for (let i = n, j = m; i > 0;) {
      const a = A[i - 1], o = P[a.i];
      if (j > 0 && Math.abs(D[i][j] - D[i - 1][j - 1] - cost(a, B[j - 1])) < 1e-9) {
        const b = B[j - 1], h = Q[b.i], w = near(a, b);
        if (w < 1) r.unshift({ i: a.i, ht: b.t, c: o.c, p: o.p, kind: w ? 'tone' : 'sound', hc: h.c, hp: h.p, tip: w ? TONE_TIP[a.t] : tip(a, b), k: sndKey(a, b, w) });
        i--; j--;
      } else if (j > 0 && Math.abs(D[i][j] - D[i][j - 1] - 1) < 1e-9) j--;
      else { r.unshift({ i: a.i, c: o.c, p: o.p, kind: 'miss', hc: '', hp: '', tip: '' }); i--; }
    }
    return r;
  }
  /* 말로 하는 설명(한국어). 문구는 모두 koAll() 에 있고 voice/ko/tip.mp3 로 미리 만들어 둔다(무음 모드에서도 들리게).
     문구를 고치거나 늘리면 음성도 다시 만든다(scripts/korean-voice.py) */
  const KO = { hear: '조금 다르게 들렸어요.', miss: '안 들렸어요. 또렷하게 말해 보세요.', any: '모범 발음을 잘 듣고 따라 해 보세요.', extra: '거의 다 됐어요. 군더더기 없이 문장만 말해 보세요.', all: '많이 다르게 들렸어요. 천천히 다시 들어 보세요.', again: '이제 다시 말해 보세요.', skip: '어려우면 넘어가도 돼요.',
    here: '이 상황에서는 이렇게 말해 보세요.', better: '이렇게 말하면 더 자연스러워요.', also: '이렇게 대답할 수도 있어요.', zh: '중국어로는 이렇게 말해요.', good: '뜻은 통해요.' };
  const ORD = ['첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두', '열세', '열네', '열다섯', '열여섯', '열일곱', '열여덟', '열아홉', '스무'].map(x => x + ' 번째 글자는');
  const HT = t => (t >= 1 && t <= 4 ? t + '성으로 들렸어요.' : '');
  const koAll = () => [...new Set([...Object.values(KO), ...ORD, ...[1, 2, 3, 4].map(HT), ...TONE_TIP.slice(1), ...'zh ch sh r z c s j q x f l p t k b d g'.split(' ').map(i => tip({ b: i + 'a' }, { b: 'a' })), ...[['ü', 'a'], ['ang', 'a'], ['an', 'ang']].map(([a, h]) => tip({ b: a }, { b: h }))])].filter(Boolean);
  // 틀린 글자(diff) → 말할 순서 [{t: 문구, i: 그동안 짚어 줄 글자}]. 많이 틀렸으면 하나하나 말하지 않는다
  function koSnd(target, bad) {
    const c = py(target), n = c.filter(o => o.p).length; if (!bad.length) return [{ t: KO.extra }];
    if (bad.length > 3 && bad.length > n / 2) return [{ t: KO.all }];
    return bad.slice(0, 2).flatMap(b => { const k = c.slice(0, b.i).filter(o => o.p).length; return [ORD[k], ...(b.kind === 'miss' ? [KO.miss] : [b.kind === 'tone' && HT(b.ht) || KO.hear, b.tip || KO.any])].filter(Boolean).map(t => ({ t, i: b.i })); });
  }
  /* 소리가 나는 동안 글자마다 시작하는 때(ms). 길이를 글자 수로 나누고 문장부호에서 한 글자만큼 쉰다.
     내장 음성 120문장으로 재 보니 90%가 0.15초 안(소리에서 쉬는 곳을 찾는 방법은 파열음 때문에 더 틀렸다) */
  function timing(text, ms) {
    const c = py(text), last = c.reduce((n, o, i) => (o.p ? i : n), 0), at = []; let n = 0;
    c.forEach((o, i) => { at.push(n); if (o.p) n += o.t ? 1 : 0.75; else if (n && i < last && /[，。！？；：、…]/.test(o.c) && c[i - 1].p) n++; });
    return at.map(v => ms * (0.03 + 0.92 * v / (n || 1)));
  }
  // 보기 여러 개 × 인식 후보 여러 개 중 가장 비슷한 짝
  function best(targets, saids) {
    let r = null;
    targets.forEach((t, k) => saids.forEach(s => {
      const c = compare(t, s);
      if (!r || c.score > r.score) r = { k, said: s, ...c };
    }));
    return r;
  }

  // 완벽: 모든 글자가 맞고 군더더기가 거의 없다
  const perfect = r => r.score >= 95 && Object.values(r.marks).every(m => m === 'ok');
  // 틀린 글자들이 든 짧은 토막(앞뒤 한 글자 포함). 문장 대부분이 틀렸으면 문장 전체, 틀린 글자가 없으면 ''
  function weak(target, marks) {
    const c = py(target), bad = Object.keys(marks).filter(i => marks[i] !== 'ok').map(Number);
    if (!bad.length) return '';
    let a = Math.min(...bad), b = Math.max(...bad);
    if (b - a > 5) return target;
    if (c[a - 1] && c[a - 1].p) a--;
    if (c[b + 1] && c[b + 1].p) b++;
    return c.slice(a, b + 1).map(o => o.c).join('');
  }
  // AI 표현 판단: 合适/不合适, 추천 중국어, 뜻, 이유
  function parseVerdict(text) {
    const L = String(text || '').split('\n').map(s => s.replace(/^\s*(第?[一二三四五六七八九1-9][行.):：]|[-*])\s*[:：]?\s*/, '').trim()).filter(Boolean);
    const zh = L.slice(1).find(s => /[\u3400-\u9fff]/.test(s) && !/[가-힣]/.test(s)), ko = L.filter(s => /[가-힣]/.test(s));
    if (!L.length || !/合适/.test(L[0]) || !zh) return null;
    const next = talk(L.slice(L.indexOf(zh) + 1)); // 추천 뒤에 이어지는 상대의 다음 말
    return { good: !/不合适/.test(L[0]), zh, ko: ko[0] || '', why: ko[1] || '', next };
  }
  // '중국어 줄 + 한국어 줄' 짝: 첫 짝은 상대의 다음 말, 나머지는 내가 할 수 있는 대답. 대답이 없으면 null
  function talk(L) {
    const p = [];
    L.forEach((s, i) => { if (/[\u3400-\u9fff]/.test(s) && !/[가-힣]/.test(s) && /[가-힣]/.test(L[i + 1] || '')) p.push({ zh: s, ko: L[i + 1] }); });
    return p.length > 1 ? { zh: p[0].zh, ko: p[0].ko, opts: p.slice(1, 3) } : null;
  }
  const parseNext = text => talk(String(text || '').split('\n').map(s => s.replace(/^\s*(第?[一二三四五六1-6][行.):：]|[-*])\s*[:：]?\s*/, '').trim()).filter(Boolean));

  // '중국어 줄 + 한국어 줄' 짝만 모은다
  function pairs(text) {
    const L = String(text || '').split('\n').map(s => s.replace(/^\s*(\d+[.)、]|[-*])\s*/, '').trim()).filter(Boolean), p = [];
    L.forEach((s, i) => { if (isHan(s) && !/[가-힣]/.test(s) && /[가-힣]/.test(L[i + 1] || '')) p.push({ zh: s, ko: L[i + 1] }); });
    return p;
  }
  // 대화 답: 答(상대 말) 译(뜻) 改(고친 문장｜뜻) 想(잘못 인식된 글자를 바로잡은, 하려던 말) 因(이유·칭찬) 记(기억할 것). 이름표가 없으면 parseReply 로 읽는다
  function parseTalk(text) {
    const o = {}; let k = '';
    for (const line of String(text || '').split('\n')) {
      const m = line.match(/^[\s*\-“"]*(答|译|想|改|因|记)[*”"]*\s*[:：]\s*(.*)$/);
      if (m) { k = m[1]; o[k] = m[2].trim(); } else if (k && line.trim()) o[k] += (isHan(line) ? '' : ' ') + line.trim();
    }
    const v = x => (/^[（(]?\s*(无|没有|不需要|없음|-|—)\s*[）)]?$/.test(o[x] || '') ? '' : (o[x] || '').replace(/\*\*/g, ''));
    if (!isHan(v('答'))) { const r = parseReply(text); return r && { zh: r.zh, ko: r.ko, fix: r.fix, fixKo: '', why: '', memo: '', mean: '' }; }
    const [fix, fixKo = ''] = v('改').split(/[|｜]/).map(s => s.trim()), good = isHan(fix) && !/[가-힣]/.test(fix);
    return { zh: v('答'), ko: v('译'), fix: good ? fix : '', fixKo: good ? fixKo : '', why: v('因'), memo: v('记'), mean: isHan(v('想')) && !/[가-힣]/.test(v('想')) ? v('想') : '' };
  }

  function parseLessons(text) {
    const L = [];
    let cur = null, sec = null;
    for (const line of text.split('\n')) {
      const s = line.trim();
      if (!s) continue;
      const f = s.slice(2).split('|').map(x => x.trim());
      if (s[0] === '@') { L.push(cur = { id: f[0], cat: f[1], title: f[2], scene: f[3], who: f[4], pat: f[5], patDesc: f[6], ex: f[7] || '', words: [], turns: [], a: [], b: [], end: [] }); sec = cur.turns; }
      else if (s[0] === '*') sec = cur[s.slice(1).trim()];
      else if (s[0] === '+') cur.words = s.slice(2).split(', ').map(w => w.split('='));
      else if (s[0] === 'A') sec.push({ zh: f[0], ko: f[1], opts: [] });
      else if (s[0] === 'B') sec[sec.length - 1].opts.push({ zh: f[0], ko: f[1], rzh: f[2] || '', rko: f[3] || '' });
    }
    return L;
  }

  // 소리 길이만 바꾸기(음높이는 그대로, WSOLA). r: 빠르기(0.8 = 느리게)
  function stretch(x, r, sr) {
    const H = Math.round(sr * 0.02), W = 2 * H, R = Math.round(sr * 0.01), n = Math.floor(x.length / r);
    if (Math.abs(r - 1) < 0.02 || x.length < 2 * W) return x;
    const out = new Float32Array(n + W); let prev = 0;
    const win = Float32Array.from({ length: W }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / W));
    for (let k = 0; k * H < n; k++) {
      let at = Math.round(k * H * r);
      if (k) { // 앞 조각에 자연스럽게 이어지는 자리를 찾는다
        const nat = prev + H; let best = -Infinity, pick = at;
        for (let d = -R; d <= R; d += 2) {
          const s = at + d; if (s < 0 || s + H >= x.length) continue;
          let c = 0, e = 1e-6; for (let i = 0; i < H && nat + i < x.length; i += 4) { c += x[s + i] * x[nat + i]; e += x[s + i] * x[s + i]; }
          const v = c / Math.sqrt(e); if (v > best) { best = v; pick = s; }
        }
        at = pick;
      }
      for (let i = 0; i < W && at + i < x.length; i++) out[k * H + i] += x[at + i] * (k || i >= H ? win[i] : 1);
      prev = at;
    }
    return out.subarray(0, n);
  }

  // 상황별 짧은 대화(situations.js): 상대 → 나 → 상대 → 나 → 상대. 장면과 같은 꼴로 만들어 같은 엔진으로 연습한다(갈림길 없음)
  function parseSits(text) {
    const G = [];
    let g = null, l = null, n = 0;
    for (const line of text.split('\n')) {
      const s = line.trim(), f = s.replace(/^[#@] /, '').split('|').map(x => x.trim());
      if (!s) continue;
      if (s[0] === '#') { G.push(g = { id: f[0], ko: f[1], zh: f[2], who: f[3], L: [] }); continue; }
      if (s[0] === '@') { g.L.push(l = { id: `${g.id}-${g.L.length + 1}`, sit: 1, pack: 'x-' + g.id, cat: 'sit:' + g.id, title: f[0], scene: `${g.ko} · ${f[0]}`, who: g.who, words: [], turns: [], a: [], b: [], end: [] }); n = 0; continue; }
      if (n === 4) Object.assign(l.turns[1].opts[0], { rzh: f[0], rko: f[1] });
      else if (n % 2) l.turns[(n - 1) / 2].opts.push({ zh: f[0], ko: f[1], rzh: '', rko: '' });
      else l.turns.push({ zh: f[0], ko: f[1], opts: [] });
      n++;
    }
    return G;
  }

  // 붙여넣은 연습 기록에서 중국어 문장과 뜻만 뽑는다(병음·성조 줄은 버린다).
  function parsePaste(text) {
    const r = [];
    const hangul = /[가-힣]/;
    const clean = s => s.replace(/^[\s\-–—=:：|)\]*_"'“”.·,]+|[\s\-–—=:：|(\[*_"'“”]+$/g, '').replace(/^(뜻|해석|한국어|의미)\s*[:：]\s*/, '');
    for (const line of String(text || '').split('\n')) {
      const m = line.match(/[\u3400-\u9fff][\u3400-\u9fff0-9，。！？、；：,.!?\s…“”]*/);
      if (m) {
        const zh = m[0].replace(/[\s\d.]+$/, '').replace(/\s+/g, '').slice(0, 80);
        const after = line.slice(m.index + m[0].length), before = line.slice(0, m.index);
        const pick = s => { const k = s.search(hangul); return k < 0 ? '' : clean(s.slice(k)); };
        let ko = pick(after);
        if (/^(성조|병음|발음)/.test(ko)) ko = '';
        if (!ko && hangul.test(before) && !/[:：]\s*[*_]*$/.test(before)) ko = pick(before);
        if (zh.length >= 2 && !r.some(x => x.zh === zh)) r.push({ zh, ko: ko.slice(0, 120) });
      } else if (r.length && !r[r.length - 1].ko && hangul.test(line) && !/성조|병음|발음/.test(line)) {
        r[r.length - 1].ko = clean(line.trim()).slice(0, 120);
      }
    }
    return r;
  }

  // AI 답: 1줄 중국어 / 2줄 한국어 / (있으면) 3줄 고친 문장. 형식이 조금 어긋나도 읽는다.
  function parseReply(text) {
    const L = String(text || '').split('\n').map(s => s.replace(/^\s*(第?[一二三123][行.):：]|[-*])\s*[:：]?\s*/, '').trim()).filter(Boolean);
    const zh = [], ko = [];
    for (const s of L) (/[가-힣]/.test(s) ? ko : /[\u3400-\u9fff]/.test(s) ? zh : []).push(s);
    const first = L.findIndex(s => zh.includes(s)), koAt = L.findIndex(s => ko.includes(s));
    const before = koAt < 0 ? zh.slice(0, 1) : zh.filter(s => L.indexOf(s) < koAt);
    const main = before.length ? before : zh.slice(0, 1);
    const fix = zh.filter(s => !main.includes(s))[0] || '';
    return first < 0 ? null : { zh: main.join(''), ko: ko[0] || '', fix: fix.replace(/^(改正|修改|正确)[^：:]*[：:]\s*/, '') };
  }

  const GAP = [0, 1, 3, 7, 14, 30]; // 복습 간격(일)
  const nextBox = (box, ok) => (ok ? Math.min(box + 1, GAP.length - 1) : 0);

  const Core = { sndTip, hasSnd, py, toneLine, compare, diff, best, normNum, num2zh, parseLessons, parseSits, stretch, KO, koAll, koSnd, timing, parsePaste, parseReply, parseVerdict, parseNext, parseTalk, pairs, perfect, weak, GAP, nextBox, isHan };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  root.Core = Core;
})(typeof window !== 'undefined' ? window : globalThis);
