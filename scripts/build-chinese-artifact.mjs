// 중국어 말동무를 claude.ai 아티팩트용으로 만든다: public/chinese → dist-artifact/chinese
// 아티팩트는 자체 보안 정책을 쓰므로 CSP 태그를 빼고, 서비스 워커는 넣지 않는다. 앱은 window.claude 가 있으면 API 키 없이 동작한다.
import { existsSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const from = 'public/chinese', to = 'dist-artifact/chinese'
mkdirSync(to + '/vendor', { recursive: true })
for (const f of ['core.js', 'lessons.js', 'situations.js', 'vendor/pinyin-pro.js', 'icon.png', 'me.jpg', 'start.jpg']) cpSync(`${from}/${f}`, `${to}/${f}`)
if (existsSync(from + '/voice')) cpSync(from + '/voice', to + '/voice', { recursive: true })
const html = readFileSync(from + '/index.html', 'utf8')
const out = html
  .replace(/<meta http-equiv="Content-Security-Policy"[^\n]*\n/, '')
  .replace('</title>', '</title>\n<meta name="claude:search" content="A Mandarin conversation partner for Korean speakers. Claude plays one of six characters who opens the talk and leads it, by voice or text, with pinyin and tone marks, gentle corrections, role plays, sentence drills and review cards. Daily goal, three-step lessons (repeat, recall, real talk) and tone listening drills with several voices.">')
if (out.includes('Content-Security-Policy') || !out.includes('claude:search')) throw new Error('index.html 형식이 바뀌어 변환하지 못했습니다')
writeFileSync(to + '/index.html', out)
console.log(to)
