// 내장 음성 묶기: 문장별 mp3 폴더 → public/chinese/voice/<상대>/<장면>.mp3 + index.js
//   node scripts/build-chinese-voice.mjs list lines.json   ← 만들어야 할 문장 목록 [{who, pack, t, py: 화면 병음}]
//   node scripts/build-chinese-voice.mjs pack <폴더>        ← <폴더>/<상대>-<문장 sha1 앞 12자>.mp3 (mp3 24kHz 모노 24kbps, Xing·ID3 없음)
// 문장별 mp3 는 scripts/chinese-voice.py 로 만든다(목소리 번호·모델·방법은 그 파일 맨 위).
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import vm from 'node:vm'

const P = 'public/chinese/', [mode, arg] = process.argv.slice(2)
const ctx = {}; ctx.window = ctx; vm.createContext(ctx)
for (const f of ['vendor/pinyin-pro.js', 'core.js', 'lessons.js', 'situations.js']) vm.runInContext(readFileSync(P + f, 'utf8'), ctx)
const { Core, LESSONS_TEXT, SITS_TEXT, TONE_WORDS } = ctx.window, src = readFileSync(P + 'index.html', 'utf8')
const arr = n => vm.runInNewContext(src.match(new RegExp(`const ${n} = (\\[[\\s\\S]*?\\]);\\n`))[1]).map(x => x[0])
const people = ['yu', 'chen', 'li', 'zhang', 'wang', 'liu'], out = new Map()
const add = (who, pack, t) => { const k = `${who}/${pack}`; if (!out.has(k)) out.set(k, new Set()); out.get(k).add(t) }
for (const l of Core.parseLessons(LESSONS_TEXT)) for (const w of l.words) add('me', l.id, w[0]) // 핵심 단어
for (const [w] of TONE_WORDS) for (const p of [...people, 'me']) add(p, 'tone', w) // 성조 듣기 훈련
for (const l of Core.parseLessons(LESSONS_TEXT)) for (const t of [...l.turns, ...l.a, ...l.b, ...l.end]) {
  for (const p of people) add(p, l.id, t.zh)
  for (const o of t.opts) { add('me', l.id, o.zh); if (o.rzh) for (const p of people) add(p, l.id, o.rzh) }
}
for (const g of Core.parseSits(SITS_TEXT)) for (const l of g.L) for (const t of l.turns) { add(g.who, l.pack, t.zh); for (const o of t.opts) { add('me', l.pack, o.zh); if (o.rzh) add(g.who, l.pack, o.rzh) } } // 상황 대화: 정해진 상대 1명 + 모범 발음
for (const p of [...people, 'me']) for (const t of [...arr('OPENERS'), ...arr('REACT'), ...arr('BRIDGE'), '很好！', '你好！有空儿一起聊聊天吧。']) add(p, 'etc', t)

for (const t of Core.koAll()) add('ko', 'tip', t) // 말로 하는 설명(한국어, scripts/korean-voice.py)

if (mode === 'list') writeFileSync(arg, JSON.stringify([...out].flatMap(([k, s]) => [...s].map(t => ({ who: k.split('/')[0], pack: k.split('/')[1], t, py: Core.py(t).map(o => [o.c, o.p, o.t]) })))))
else if (mode === 'pack') {
  const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h.toString(36) } // index.html 의 vHash 와 같다
  const p = {}, all = createHash('sha1'); let missing = 0, bytes = 0
  for (const [k, set] of out) {
    const who = k.split('/')[0], parts = [], idx = []
    for (const t of set) {
      const f = `${arg}/${who}-${createHash('sha1').update(t).digest('hex').slice(0, 12)}.mp3`
      if (!existsSync(f)) { missing++; continue }
      const b = readFileSync(f); parts.push(b); idx.push(`${hash(t)}:${b.length}`)
    }
    if (!parts.length) continue
    if (new Set(idx.map(x => x.split(':')[0])).size !== idx.length) throw new Error('해시가 겹칩니다: ' + k)
    const b = Buffer.concat(parts); mkdirSync(`${P}voice/${who}`, { recursive: true }); writeFileSync(`${P}voice/${k}.mp3`, b); all.update(b); bytes += b.length; p[k] = idx.join(',')
  }
  writeFileSync(P + 'voice/index.js', `// scripts/build-chinese-voice.mjs 가 만든다. 손으로 고치지 않는다.\nwindow.VOICE = ${JSON.stringify({ v: all.digest('hex').slice(0, 8), p })};\n`)
  console.log(`묶음 ${Object.keys(p).length}개, ${(bytes / 1e6).toFixed(1)}MB, 없는 문장 ${missing}개`)
} else { console.error('list <파일> 또는 pack <폴더>'); process.exit(1) }
