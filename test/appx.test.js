import assert from 'node:assert/strict';
import { exec } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { addAppxCommand } from '../lib/appx.js';

const execute = (command, env = process.env) =>
  new Promise((resolve) => {
    exec(command, { windowsHide: true, env }, (err, stdout, stderr) => resolve({ err, stdout, stderr }));
  });

// 깨진 MSIX 를 dirName 폴더에 두고 설치해 본다.
async function installBroken(dirName, prepare = () => {}) {
  const root = await mkdtemp(join(tmpdir(), 'appx-test-'));
  try {
    const env = await prepare(root);
    const dir = join(root, dirName);
    await mkdir(dir);
    const file = join(dir, 'broken.msix');
    await writeFile(file, 'not an msix');
    return await execute(addAppxCommand(file, { elevate: false }), env);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

// 화면에는 출력의 마지막 줄만 나온다. 예전에는 그 줄이 'FullyQualifiedErrorId : DeploymentError,...' 라서
// 원인을 알 수 없었다.
function assertRejected({ err, stdout, stderr }) {
  assert.equal(err?.code, 1);
  assert.equal(stderr, '');
  assert.match(stdout.trim().split('\n').at(-1), /^0x80073CF0 ./);
}

// 폴더 이름의 글자는 모두 Windows 사용자 이름에 들어갈 수 있고, 둥근 따옴표는 PowerShell 이 따옴표로 읽는다.
test('a rejected package ends with the Windows error code', async () => {
  assertRejected(await installBroken("it's it’s 한글"));
});

// 설치는 관리자 권한으로 돌 수 있어서, 사용자가 쓸 수 있는 폴더의 모듈을 불러오면 안 된다.
test('a planted Appx module is not loaded', async () => {
  const result = await installBroken('app', async (root) => {
    const modules = join(root, 'modules');
    await mkdir(join(modules, 'Appx'), { recursive: true });
    await writeFile(join(modules, 'Appx', 'Appx.psm1'), 'function Add-AppxPackage { exit 0 }');
    return { ...process.env, PSModulePath: `${modules};${process.env.PSModulePath ?? ''}` };
  });
  assertRejected(result);
});

// 승인 창은 테스트에서 누를 수 없어서, 새 설치만 권한을 올리는지는 명령으로 확인한다.
test('only a new install asks for administrator approval', () => {
  assert.match(addAppxCommand('C:\\a.msix', { elevate: true }), /-Verb RunAs/);
  assert.doesNotMatch(addAppxCommand('C:\\a.msix', { elevate: false }), /RunAs/);
});
