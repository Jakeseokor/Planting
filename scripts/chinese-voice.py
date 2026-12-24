"""중국어 말동무 내장 음성 만들기: 문장 목록 → <폴더>/<상대>-<문장 sha1 앞 12자>.mp3
  node scripts/build-chinese-voice.mjs list lines.json
  python3 scripts/chinese-voice.py <kokoro-multi-lang-v1_1 폴더> lines.json <폴더>     (이미 있는 파일은 건너뛴다)
  node scripts/build-chinese-voice.mjs pack <폴더>
준비: pip install onnxruntime numpy jieba, ffmpeg. 모델(Apache-2.0)은 sherpa-onnx 릴리스 tts-models 의 kokoro-multi-lang-v1_1.tar.bz2
모델에 글자를 그대로 넣으면 다음자(教·弹·长…)와 경성을 자주 틀리게 읽는다. 그래서 앱 화면의 병음(Core.py)을 음소로 바꿔 넣는다: 화면 병음 = 소리.
만든 뒤에는 받아쓰기(음성인식)로 병음이 맞는지 확인하는 것이 좋다."""
import collections, hashlib, json, logging, os, re, subprocess, sys, unicodedata
import jieba, numpy as np, onnxruntime as ort

K, LIST, OUT = sys.argv[1:4]
VOICE = {'yu': (39, 1), 'chen': (89, 1), 'li': (34, 1), 'zhang': (84, 1), 'wang': (57, .9), 'liu': (71, .9), 'me': (18, .95)}  # 목소리 번호, 빠르기
jieba.setLogLevel(logging.ERROR); jieba.set_dictionary(K + '/dict/jieba.dict.utf8')
LEX, TOK = {}, {}
for l in open(K + '/lexicon-zh.txt', encoding='utf8'):
    a = l.split(); LEX.setdefault(a[0], a[1:])
for l in open(K + '/tokens.txt', encoding='utf8'):
    a = l.rstrip('\n').rsplit(' ', 1); TOK[a[0]] = int(a[1])
PUN = {'，': ',', '。': '.', '！': '!', '？': '?', '、': ',', '；': ';', '：': ':', '“': '“', '”': '”', '…': '…'}

def bare(p):  # 성조 부호를 뗀 병음
    return ''.join(c for c in unicodedata.normalize('NFD', p) if c not in '\u0304\u0301\u030c\u0300').replace('u\u0308', 'ü')

def syls(w):  # 모델 사전의 낱말 → 음절마다 음소
    if w in LEX:
        r, c = [], []
        for t in LEX[w]:
            c.append(t)
            if t in '12345': r.append(''.join(c[:-1])); c = []
        if len(r) == len(w): return r
        if len(w) == 1: return r or ['?']
    return [y for ch in w for y in syls(ch)] if len(w) > 1 else ['?']

def table(lines):  # 병음 → 음소: 모델 사전에서 가장 많이 나온 짝
    m = collections.defaultdict(collections.Counter)
    for x in lines:
        cs = [c for c in x['py'] if c[1]]
        r = [s for w in jieba.cut(x['t'], HMM=False) if re.fullmatch('[\u3400-\u9fff]+', w) for s in syls(w)]
        if len(cs) == len(r):
            for a, b in zip(cs, r):
                if a[2] != 'r' and 'R' not in b and '?' not in b: m[bare(a[1])][b] += 1
    return {**{k: v.most_common(1)[0][0] for k, v in m.items()}, 'tan': 'ㄊㄢ', 'ng': 'ㄣ', 'n': 'ㄣ', 'o': 'ㄛ'}

def phones(t, cells, base):
    word = [k for k, w in enumerate(jieba.cut(t, HMM=False)) for _ in w]; out = []
    for i, (c, p, tone) in enumerate(cells):
        if p is None: out.append([PUN.get(c, ''), None, -1])
        elif tone == 'r':  # 儿化는 앞 음절에 붙인다
            x = LEX.get(cells[i - 1][0] + '儿')
            out[-1][0] = ''.join(x[:-1]) if x and x[-1] in '12345' and x.count(x[-1]) == 1 else out[-1][0] + 'R'
        else: out.append([base[bare(p)], tone or 5, word[i]])
    i = 0
    while i < len(out):  # 3성이 이어지면 앞을 2성으로
        if out[i][1] != 3: i += 1; continue
        j = i
        while j + 1 < len(out) and out[j + 1][1] == 3: j += 1
        for k in range(i, j):
            if j - i < 3 or out[k][2] == out[k + 1][2] or (k - i) % 2 == 0: out[k][1] = 2
        i = j + 1
    return ''.join(o[0] + (str(o[1]) if o[1] else '') for o in out)

lines = json.load(open(LIST, encoding='utf8')); base = table(lines); seen = set(); SR = 24000
os.makedirs(OUT, exist_ok=True)
net = ort.InferenceSession(K + '/model.onnx'); style = np.fromfile(K + '/voices.bin', dtype=np.float32).reshape(-1, 510, 256)
for x in lines:
    f = f"{OUT}/{x['who']}-{hashlib.sha1(x['t'].encode()).hexdigest()[:12]}.mp3"
    if f in seen or os.path.exists(f): continue
    seen.add(f); sid, speed = VOICE[x['who']]
    ids = [0] + [TOK[c] for c in phones(x['t'], x['py'], base) if c in TOK] + [0]
    w = net.run(None, {'tokens': np.array([ids]), 'style': style[sid][len(ids) - 2][None], 'speed': np.array([speed], dtype=np.float32)})[0].reshape(-1)
    loud = np.where(np.abs(w) > .01)[0]; w = w[max(0, loud[0] - int(.05 * SR)):loud[-1] + int(.12 * SR)]
    v = w[np.abs(w) > .01]; w = np.clip(w * min(.12 / np.sqrt((v ** 2).mean()), .95 / np.abs(w).max()), -1, 1)  # 음량 맞추기
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '24k', '-write_xing', '0', '-id3v2_version', '0', '-map_metadata', '-1', '-f', 'mp3', f + '.tmp'], input=w.astype('<f4').tobytes(), check=True)
    os.rename(f + '.tmp', f)
print(len(seen), '개를 만들었습니다')
