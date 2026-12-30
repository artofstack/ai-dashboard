// 버전 비교와 고르기. Electron 없이 테스트할 수 있게 latest.js 에서 떼어 놓았다.
import { t } from '../public/i18n.js';

// 4.4212.0 과 4.4212.0.0 처럼 자릿수가 달라도 같은 버전으로 본다.
export function compareVersions(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff) return Math.sign(diff);
  }
  return 0;
}

// npm 의 @openai/codex 는 껍데기 패키지가 먼저 올라오고, 플랫폼별 실행 파일(0.174.0-win32-x64 같은 버전)은
// 몇 분에서 몇 시간 뒤에 올라온다. 그 사이에 latest 를 설치하면 npm 은 성공으로 끝나지만 codex 는 실행되지 않고,
// 잘 돌던 이전 버전은 이미 지워진 뒤다. 그래서 이 PC 용 실행 파일이 저장소에 있는 가장 높은 정식 버전을 고른다.
// doc 은 npm 패키지 문서, arch 는 process.arch.
export function installableCodexVersion(doc, arch) {
  const latest = doc['dist-tags']?.latest;
  if (!latest) throw new Error(t('latest 태그 없음'));
  const versions = doc.versions ?? {};
  const ready = (version) => {
    const alias = versions[version]?.optionalDependencies?.[`@openai/codex-win32-${arch}`];
    // 플랫폼 패키지를 같은 이름의 다른 버전으로 두지 않는 버전은 여기서 확인할 수 없으니 그대로 믿는다.
    const target = /^npm:@openai\/codex@(.+)$/.exec(alias ?? '')?.[1];
    return !target || target in versions;
  };
  if (ready(latest)) return latest;
  const fallback = Object.keys(versions)
    .filter((version) => /^\d+(\.\d+)+$/.test(version) && compareVersions(version, latest) < 0 && ready(version))
    .sort(compareVersions)
    .at(-1);
  if (!fallback) throw new Error(t('{version} 의 Windows 실행 파일이 아직 없음', { version: latest }));
  return fallback;
}
