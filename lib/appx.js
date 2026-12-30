// MSIX 를 설치하는 PowerShell 명령. Electron 없이 테스트할 수 있게 updates.js 에서 떼어 놓았다.
import { t } from '../public/i18n.js';

// PowerShell 은 둥근 따옴표(‘ ’ ‚ ‛)도 작은따옴표로 읽는다.
const psQuote = (text) => `'${text.replace(/['\u2018-\u201b]/g, '$&$&')}'`;

// Add-AppxPackage 는 오류 코드를 여러 줄짜리 글 중간에 적고 마지막 줄에는 DeploymentError 라고만 쓴다.
// 게다가 관리자 권한으로 띄운 프로세스의 출력은 받아 올 수 없다. 그래서 설치는 따로 띄운 PowerShell 이 하고,
// 오류 코드(HRESULT)를 종료 코드로 돌려준다. 실패하면 출력의 마지막 줄이 화면에 보일 원인이다.
// PSModulePath 를 Windows 폴더로 좁히지 않으면, 사용자 폴더에 심어 둔 가짜 Appx 모듈이 관리자 권한으로 실행된다.
export function addAppxCommand(file, { elevate }) {
  const install =
    "$env:PSModulePath = $PSHOME + '\\Modules'; " +
    `try { Add-AppxPackage -Path ${psQuote(file)} -ForceApplicationShutdown -ErrorAction Stop } ` +
    'catch { exit $_.Exception.GetBaseException().HResult }';
  return (
    'powershell -NoProfile -NonInteractive -Command "' +
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8; ' +
    `try { $p = Start-Process ($PSHOME + '\\powershell.exe') ${elevate ? '-Verb RunAs ' : ''}` +
    `-ArgumentList ${psQuote(`-NoProfile -NonInteractive -Command ${install}`)} ` +
    '-WindowStyle Hidden -Wait -PassThru -ErrorAction Stop } ' +
    `catch { $_.Exception.Message; ${psQuote(t(elevate ? '관리자 승인을 받지 못했습니다. 다시 눌러 승인 창에서 [예]를 누르세요' : '설치를 시작하지 못했습니다'))}; exit 1 } ` +
    "if ($p.ExitCode) { '0x{0:X8} {1}' -f $p.ExitCode, ([ComponentModel.Win32Exception]$p.ExitCode).Message; exit 1 }\""
  );
}
