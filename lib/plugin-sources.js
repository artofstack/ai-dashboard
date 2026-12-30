// 플러그인이 어디서 오고, 그 저장소를 어떻게 Claude 폴더 마켓플레이스로 바꾸는지 아는 곳.
// electron 을 import 하지 않는다. 빌드 스크립트(scripts/*.mjs)도 이 파일을 쓴다.
import { execFile } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { t } from '../public/i18n.js';

const execFileAsync = promisify(execFile);
const GIT_TIMEOUT_MS = 5 * 60_000;
const SOURCE_FILE = '.dashboard-source.json';

// track: 'version' = 플러그인이 버전을 올린다. 인터넷 PC 는 Claude 의 GitHub 마켓플레이스가 업데이트한다.
//        'commit'  = 버전을 안 올린다. 대시보드가 갱신하는 폴더에서 항상 제공하고 커밋으로 비교한다.
// codex: Codex 에 넣는 방법. 없으면 Codex 용 설치 버튼이 없다.
//        { kind: 'plugin' }               = 저장소의 .agents/plugins/marketplace.json 으로 Codex 플러그인 설치
//        { kind: 'skills', path: '...' }  = 만든 마켓플레이스 폴더의 path 아래 스킬 폴더들을 ~/.agents/skills 에 복사
// layout: { kind: 'marketplace', pluginPath } = 저장소의 마켓플레이스 정의를 그대로 쓴다.
//         { kind: 'skill', skillPath, pluginPath?, version? } = 스킬 폴더를 대시보드가 플러그인으로 감싼다.
//         버전은 SKILL.md 의 metadata.version, pluginPath 의 .claude-plugin/plugin.json, version 순서로 찾는다.
//         pluginPath 를 주면 그 폴더만 받으므로 skillPath 는 그 안에 있어야 한다.
// changelog: 저장소 맨 위에 있는 릴리스 변경 기록 파일 경로. 있으면 플러그인 행에 릴리스 기록이 붙는다.
//         형식은 lib/changelog.js 가 읽는다. 설치 파일에도 같이 넣어서 업무망에서도 본다.
export const PLUGINS = [
  {
    id: 'pstack',
    name: 'pstack',
    plugin: 'pstack',
    marketplace: 'pstack-claude',
    repo: 'https://github.com/michael-denyer/pstack-claude.git',
    ref: 'main',
    track: 'version',
    changelog: 'CHANGES.md',
    layout: { kind: 'marketplace', pluginPath: 'plugins/pstack' },
    codex: { kind: 'plugin' },
    upstream: {
      label: '원본 cursor/plugins {version}',
      url: 'https://raw.githubusercontent.com/cursor/plugins/main/pstack/.cursor-plugin/plugin.json',
    },
  },
  {
    id: 'taste-skill',
    name: 'taste-skill',
    plugin: 'taste-skill',
    marketplace: 'taste-skill',
    repo: 'https://github.com/Leonxlnx/taste-skill.git',
    ref: 'taste-skill-v2',
    track: 'commit',
    layout: { kind: 'marketplace', pluginPath: '.' },
    codex: { kind: 'skills', path: 'skills' },
  },
  {
    id: 'stageshow',
    name: 'stageshow',
    plugin: 'stageshow',
    marketplace: 'benjitaylor-skills',
    repo: 'https://github.com/benjitaylor/skills.git',
    ref: 'main',
    track: 'commit',
    layout: { kind: 'skill', skillPath: 'stageshow' },
    codex: { kind: 'skills', path: 'plugin/skills' },
  },
  {
    id: 'hallmark',
    name: 'hallmark',
    plugin: 'hallmark',
    marketplace: 'hallmark',
    repo: 'https://github.com/nutlope/hallmark.git',
    ref: 'main',
    // 2.0.0 에서 버전을 멈추고 커밋만 쌓는다. 저장소는 233MB 지만 플러그인인 skills 폴더만 받는다.
    track: 'commit',
    layout: { kind: 'marketplace', pluginPath: 'skills' },
    codex: { kind: 'skills', path: 'skills' },
  },
  {
    id: 'frontend-design',
    name: 'frontend-design',
    plugin: 'frontend-design',
    // 저장소의 마켓플레이스 이름(claude-plugins-official)은 Claude 에 기본 등록된 공식 마켓플레이스라
    // 같은 이름으로 폴더를 등록하면 그 등록을 덮어쓴다. 그래서 다른 이름으로 감싼다.
    marketplace: 'anthropic-frontend-design',
    repo: 'https://github.com/anthropics/claude-plugins-official.git',
    ref: 'main',
    // 저장소는 다른 플러그인 때문에 매일 커밋되므로 커밋이 아니라 plugin.json 버전으로 비교한다.
    track: 'version',
    // 위 이유로 GitHub 마켓플레이스 대신 받은 폴더로 설치한다.
    viaFolder: true,
    layout: {
      kind: 'skill',
      skillPath: 'plugins/frontend-design/skills/frontend-design',
      pluginPath: 'plugins/frontend-design',
    },
    codex: { kind: 'skills', path: 'plugin/skills' },
  },
];

export const key = (entry) => `${entry.plugin}@${entry.marketplace}`;

const repoSlug = (entry) => entry.repo.match(/github\.com\/([^/]+\/[^/.]+)/)[1];

// 'Leonxlnx/taste-skill' 처럼 화면에 보일 짧은 저장소 이름.
export const repoLabel = repoSlug;

export function manifestUrl(entry) {
  const dir = entry.layout.pluginPath === '.' ? '' : `${entry.layout.pluginPath}/`;
  return `https://raw.githubusercontent.com/${repoSlug(entry)}/${entry.ref}/${dir}.claude-plugin/plugin.json`;
}

// 변경 기록 원문 주소와 사람이 읽는 GitHub 화면 주소.
export const changelogUrl = (entry) => `https://raw.githubusercontent.com/${repoSlug(entry)}/${entry.ref}/${entry.changelog}`;
export const changelogPage = (entry) => `https://github.com/${repoSlug(entry)}/blob/${entry.ref}/${entry.changelog}`;

const git = async (args) => (await execFileAsync('git', args, { timeout: GIT_TIMEOUT_MS, windowsHide: true })).stdout.trim();

// materialize 가 쓰는 폴더. 저장소 전체를 쓰면 null 이다.
// Codex 플러그인 정의(.agents)도 함께 받는다.
const CODEX_MARKETPLACE = '.agents';

function neededPaths({ layout, codex }) {
  if (layout.kind === 'skill') {
    if (layout.pluginPath) return [layout.pluginPath];
    return layout.skillPath === '.' ? null : [layout.skillPath];
  }
  if (layout.pluginPath === '.') return null;
  return ['.claude-plugin', layout.pluginPath, ...(codex?.kind === 'plugin' ? [CODEX_MARKETPLACE] : [])];
}

// 일부 폴더만 쓰는 저장소는 그 폴더(와 맨 위의 파일들)만 받는다. hallmark 는 전체가 233MB 다.
export async function cloneRepo(entry, dir) {
  const paths = neededPaths(entry);
  const partial = paths ? ['--filter=blob:none', '--sparse'] : [];
  await git(['clone', '--depth', '1', '--branch', entry.ref, '--quiet', ...partial, entry.repo, dir]);
  if (paths) await git(['-C', dir, 'sparse-checkout', 'set', ...paths]);
  return git(['-C', dir, 'rev-parse', 'HEAD']);
}

export async function latestCommit(entry) {
  const out = await git(['ls-remote', entry.repo, `refs/heads/${entry.ref}`]);
  const sha = out.split(/\s/)[0];
  if (!sha) throw new Error(t('{ref} 브랜치 없음', { ref: entry.ref }));
  return sha;
}

// SKILL.md 맨 위 --- 블록에서 description 과 metadata.version 만 읽는다.
function skillFrontmatter(text) {
  const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  const unquote = (s) => s.trim().replace(/^(["'])(.*)\1$/, '$2');
  return {
    description: unquote(block.match(/^description:[ \t]*(.+)$/m)?.[1] ?? ''),
    version: unquote(block.match(/^[ \t]+version:[ \t]*(.+)$/m)?.[1] ?? ''),
  };
}

const writeJson = async (path, value) => {
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
};

const notGit = (src) => basename(src) !== '.git';

async function materializeMarketplace({ plugin, layout, codex, changelog }, cloneDir, targetDir) {
  if (layout.pluginPath === '.') {
    await cp(cloneDir, targetDir, { recursive: true, filter: notGit });
  } else {
    // 마켓플레이스 정의와 플러그인 본체, 라이선스 고지만 넣는다. 테스트와 개발 도구는 뺀다.
    const licenses = (await readdir(cloneDir)).filter((name) => /^(LICENSE|NOTICE)/.test(name));
    const codexMarketplace = codex?.kind === 'plugin' ? [CODEX_MARKETPLACE] : [];
    // 변경 기록은 저장소 맨 위 파일이라 sparse 체크아웃에도 들어 있다.
    const changelogs = changelog ? [changelog] : [];
    for (const path of ['.claude-plugin', layout.pluginPath, ...codexMarketplace, ...licenses, ...changelogs]) {
      await cp(join(cloneDir, path), join(targetDir, path), { recursive: true });
    }
  }
  return marketplacePluginVersion(plugin, targetDir, layout.pluginPath);
}

// 플러그인 폴더의 plugin.json 이 버전을 갖는다. 없으면(strict: false 인 hallmark 처럼)
// 마켓플레이스 정의에 적힌 그 플러그인의 버전을 쓴다.
async function marketplacePluginVersion(plugin, targetDir, pluginPath) {
  const readJson = async (...path) => JSON.parse(await readFile(join(targetDir, ...path), 'utf8'));
  try {
    return (await readJson(pluginPath, '.claude-plugin', 'plugin.json')).version;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const { plugins } = await readJson('.claude-plugin', 'marketplace.json');
  const version = plugins.find((p) => p.name === plugin)?.version;
  if (!version) throw new Error(t('{plugin}: plugin.json 과 marketplace.json 에 version 없음', { plugin }));
  return version;
}

async function pluginJsonVersion(cloneDir, pluginPath) {
  if (!pluginPath) return null;
  return JSON.parse(await readFile(join(cloneDir, pluginPath, '.claude-plugin', 'plugin.json'), 'utf8')).version;
}

// 스킬 폴더만 있는 저장소를 Claude 플러그인으로 감싼다.
async function materializeSkill(entry, cloneDir, targetDir) {
  const { plugin, marketplace, repo, layout } = entry;
  const skillDir = join(cloneDir, layout.skillPath);
  const frontmatter = skillFrontmatter(await readFile(join(skillDir, 'SKILL.md'), 'utf8'));
  const { description } = frontmatter;
  const version = frontmatter.version || (await pluginJsonVersion(cloneDir, layout.pluginPath)) || layout.version;
  if (!version) throw new Error(t('{plugin}: SKILL.md 에 metadata.version 없음', { plugin }));
  await writeJson(join(targetDir, '.claude-plugin', 'marketplace.json'), {
    name: marketplace,
    owner: { name: repoSlug(entry).split('/')[0] },
    plugins: [{ name: plugin, source: './plugin' }],
  });
  await writeJson(join(targetDir, 'plugin', '.claude-plugin', 'plugin.json'), {
    name: plugin,
    version,
    description,
    repository: repo.replace(/\.git$/, ''),
  });
  await cp(skillDir, join(targetDir, 'plugin', 'skills', plugin), { recursive: true, filter: notGit });
  return version;
}

export async function materialize(entry, cloneDir, targetDir, commit) {
  await rm(targetDir, { recursive: true, force: true });
  const version =
    entry.layout.kind === 'skill'
      ? await materializeSkill(entry, cloneDir, targetDir)
      : await materializeMarketplace(entry, cloneDir, targetDir);
  await writeJson(join(targetDir, SOURCE_FILE), { repo: entry.repo, ref: entry.ref, commit, version });
}

export async function readSource(dir) {
  try {
    return JSON.parse(await readFile(join(dir, SOURCE_FILE), 'utf8'));
  } catch {
    return null;
  }
}
