// 업무망에서 플러그인을 설치·업데이트할 수 있도록 GitHub 의 최신 플러그인들을
// 폴더 마켓플레이스로 만들어 bundle/<마켓플레이스 이름> 에 받아 둔다. 설치 파일에는 bundle 폴더가 그대로 들어간다.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGINS, cloneRepo, materialize, readSource } from '../lib/plugin-sources.js';

const BUNDLE = fileURLToPath(new URL('../bundle', import.meta.url));

for (const entry of PLUGINS) {
  const clone = await mkdtemp(join(tmpdir(), `${entry.marketplace}-`));
  try {
    const target = join(BUNDLE, entry.marketplace);
    await materialize(entry, clone, target, await cloneRepo(entry, clone));
    const { version, commit } = await readSource(target);
    console.log(`bundled ${entry.id} ${version} ${commit.slice(0, 7)} -> ${target}`);
  } finally {
    await rm(clone, { recursive: true, force: true });
  }
}
