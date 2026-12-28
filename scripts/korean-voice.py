"""중국어 말동무: 말로 하는 설명(한국어) 음성 만들기. 문구 목록 → <폴더>/ko-<문구 sha1 앞 12자>.mp3
  node scripts/build-chinese-voice.mjs list lines.json   (who 가 'ko' 인 줄만 쓴다)
  python3 scripts/korean-voice.py <모델 폴더> lines.json <폴더>
  node scripts/build-chinese-voice.mjs pack <폴더>
준비: pip install sherpa-onnx numpy, ffmpeg. 모델은 sherpa-onnx 릴리스 tts-models 의 sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2
모델 라이선스는 OpenRAIL-M(기계가 만든 음성임을 밝혀야 한다 → 설정 화면에 적어 둔다)."""
import hashlib, json, os, re, subprocess, sys
import numpy as np, sherpa_onnx as so

M, LIST, OUT = sys.argv[1:4]; SID = int(os.environ.get('SID', 0)); M += '/'
SAY = {'zh는': '즈 소리는', 'ch는': '츠 소리는', 'sh는': '스 소리는', 'r는': '르 소리는', 'z는': '쯔 소리는', 'c는': '츠 소리는', 's는': '쓰 소리는', 'j는': '지 소리는', 'q는': '치 소리는', 'x는': '시 소리는', 'f는': '에프 소리는', 'l은': '엘 소리는',
       'p는': '포 소리는', 't는': '트 소리는', 'k는': '크 소리는', 'b는': '뽀 소리는', 'd는': '뜨 소리는', 'g는': '끄 소리는', '1성': '일성', '2성': '이성', '3성': '삼성', '4성': '사성', '‘ㅇ’': '이응', '‘ㄴ’': '니은', '‘이’': '이'}
def spoken(t):  # 글자를 그대로 넣으면 로마자·숫자를 다르게 읽으므로 읽는 말로 바꾼다
    for k in sorted(SAY, key=len, reverse=True): t = t.replace(k, SAY[k]) if not re.match('[a-z]', k) else re.sub('^' + k, SAY[k], t)
    return t if t[-1] in '.!?' or t.endswith('는') else t + '.'
def load():
    return so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(supertonic=so.OfflineTtsSupertonicModelConfig(M + 'duration_predictor.int8.onnx', M + 'text_encoder.int8.onnx', M + 'vector_estimator.int8.onnx', M + 'vocoder.int8.onnx', M + 'tts.json', M + 'unicode_indexer.bin', M + 'voice.bin'), num_threads=2)))
def make(tts, t, sid=SID):
    g = so.GenerationConfig(); g.sid = sid; g.speed = 1.05; g.num_steps = 16; g.extra = {'lang': 'ko'}
    a = tts.generate(spoken(t), g); x = np.array(a.samples, dtype=np.float32); on = np.where(abs(x) > 0.02 * abs(x).max())[0]; k = int(a.sample_rate * .05)
    x = x[max(0, on[0] - k):on[-1] + 2 * k]; return x * (0.9 / abs(x).max()), a.sample_rate
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); tts = load()
    for l in json.load(open(LIST, encoding='utf8')):
        if l['who'] != 'ko': continue
        f = f"{OUT}/ko-{hashlib.sha1(l['t'].encode()).hexdigest()[:12]}.mp3"
        if os.path.exists(f): continue
        x, sr = make(tts, l['t'])
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-ar', '24000', '-b:a', '24k', '-write_xing', '0', '-id3v2_version', '0', f], input=x.tobytes(), check=True)
