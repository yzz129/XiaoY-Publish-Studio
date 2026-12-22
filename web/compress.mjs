import { readdir, readFile, writeFile } from 'node:fs/promises'
import { brotliCompressSync } from 'node:zlib'
for (const file of await readdir('dist', { recursive: true })) {
  if (!/\.(css|js|svg)$/.test(file)) continue
  const input = await readFile('dist/' + file)
  if (input.length < 600) continue
  await writeFile('dist/' + file + '.br', brotliCompressSync(input))
}
