import subset from 'subset-font'
import { readFile, writeFile, readdir } from 'node:fs/promises'
let text =
  Array.from({ length: 95 }, (_, i) => String.fromCharCode(i + 32)).join('') +
  '，。～“”《》、（）：·【】年月日时分点全部…—小红书快手哔哩哔哩抖音新建视频助手'
for (const dir of ['src', 'server', 'shared'])
  for (const f of await readdir(dir))
    if (/\.(vue|ts|mjs|js)$/.test(f)) text += await readFile(dir + '/' + f, 'utf8')
text = [...new Set(text)].join('')
for (const [prefix, name] of [
  ['gongfansuannaibudingti-full', 'doodle'],
  ['hanyituantuanyuanyuan-full', 'round'],
]) {
  const font = await readFile('assets/' + prefix + '.woff2')
  await writeFile('src/' + name + '.woff2', await subset(font, text, { targetFormat: 'woff2' }))
}
