import { claudeInstallKind } from '../lib/claude-cli.js';
import { claudeNativeLatest, codexCliLatest, npmLatest, withUpdateStatus } from '../lib/latest.js';
import { sources } from '../lib/network.js';
import { commandExists, parseVersion, run } from '../lib/run.js';

const TOOLS = [
  { id: 'claude-cli', name: 'Claude CLI', command: 'claude --version', npmPackage: '@anthropic-ai/claude-code' },
  // 업데이트 버튼이 설치하는 버전과 같게, 이 PC 용 실행 파일까지 올라온 버전과 비교한다.
  { id: 'codex-cli', name: 'Codex CLI', command: 'codex --version', latest: codexCliLatest },
];

async function readTool({ id, name, command }) {
  const base = { id, name, source: command };
  try {
    const version = parseVersion(await run(command));
    return version ? { ...base, version } : { ...base, version: null, problem: '버전 형식 인식 실패' };
  } catch {
    // 설치 버튼은 npm 으로 깔기 때문에, npm 이 없으면 그것부터 알려 준다.
    const problem = (await commandExists('npm')) ? '설치 안 됨' : '설치 안 됨 · Node.js(npm) 먼저 설치 필요';
    return { ...base, version: null, problem };
  }
}

export default {
  id: 'cli-versions',
  title: 'CLI',
  slot: 'left',
  order: 10,
  async collect() {
    // 공식 설치 프로그램으로 깐 claude 는 인터넷에서는 설치 프로그램의 버전과 비교한다.
    // 업무망에서는 Nexus npm 저장소의 같은 번호 버전과 비교한다. raw 프록시(claude-downloads)보다 확실히 열려 있다.
    const { name: network } = await sources();
    const claudeNative = (await claudeInstallKind()) === 'native' && network === 'internet';
    const items = await Promise.all(
      TOOLS.map(async (tool) => {
        const native = tool.id === 'claude-cli' && claudeNative;
        const latest = native ? claudeNativeLatest : tool.latest ?? (() => npmLatest(tool.npmPackage));
        return withUpdateStatus(await readTool(tool), latest);
      }),
    );
    return { items };
  },
};
