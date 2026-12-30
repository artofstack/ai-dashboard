# AI Dashboard

Claude·Codex CLI, 데스크톱 앱, 플러그인(pstack, taste-skill, stageshow, hallmark, frontend-design, Claude 와 Codex 각각)의 버전과 최신 여부, 토큰 사용량을 보여주는 데스크톱 앱입니다.

## 내려받기

[Releases](https://github.com/artofstack/ai-dashboard/releases) 에서 `AI-Dashboard-Setup-<버전>.exe` 를 받아 실행합니다. Windows 64비트용이고 관리자 권한은 필요 없습니다. 화면은 한국어와 영어를 지원하고 상단의 **환경설정**에서 바꿉니다(Korean and English UI). 처음에는 Windows 언어를 따라서 한국어 Windows 에서는 한국어로, 그 밖에는 영어로 보입니다.

코드 서명이 없어서 처음 실행할 때 "Windows의 PC 보호" 창이 뜰 수 있습니다. Releases 에 적힌 SHA-256 값이 받은 파일과 같은지 확인한 다음 **추가 정보 → 실행**을 누르세요.

```powershell
Get-FileHash .\AI-Dashboard-Setup-*.exe -Algorithm SHA256
```

## 소스로 실행

```bash
npm install
node node_modules/electron/install.js
npm start
```

`npm install` 이 Electron 실행 파일을 받지 않는 환경이 있어서 두 번째 명령으로 직접 받습니다. 이미 받았다면 건너뛰어도 됩니다.

바탕화면에 바로가기를 만들려면 다음을 실행합니다.

```bash
npm run shortcut
```

## 회사 설정 (선택)

설정 없이 실행하면 인터넷 전용으로 동작합니다. 인터넷이 막힌 업무망에서 사내 Nexus 를 거쳐 쓰려면 `config.example.json` 을 `config.json` 으로 복사하고 회사 값으로 바꿉니다.

```powershell
Copy-Item config.example.json config.json
```

| 항목 | 뜻 | 없으면 |
|---|---|---|
| `nexus.url` | 사내 Nexus 주소. 이 주소가 답하면 업무망으로 판단합니다 | 업무망을 찾지 않고 인터넷만 씁니다 |
| `nexus.npmRepository` | npm 저장소 이름 | `npm-group` |
| `nexus.claudeDownloadsRepository` | `https://downloads.claude.ai/` 를 프록시하는 raw 저장소 이름 | `claude-downloads` |
| `claudeInstaller` | 업무망에서 Claude 앱을 새로 설치할 때 여는 사내 설치 프로그램. 앱 폴더 기준 상대 경로나 절대 경로를 적습니다 | 다른 앱처럼 MSIX 로 설치합니다 |
| `appId` | Windows 가 앱을 구분하는 id | `ai-dashboard` |

- 사내 설치 프로그램은 `installer/` 폴더에 둡니다. 이 폴더는 설치 파일에 함께 들어갑니다.
- `config.json` 과 `installer/` 는 `.gitignore` 에 있어서 git 에 올라가지 않습니다. 회사 주소는 코드나 README 가 아니라 여기에만 적습니다.
- 두 가지 모두 설치 파일에 암호화 없이 들어갑니다. 토큰이나 비밀번호는 적지 마세요.
- `appId` 는 배포를 시작한 뒤에 바꾸지 마세요. 바꾸면 기존 설치본 위에 덮어 설치되지 않고 앱이 두 개가 됩니다.
- 설치한 앱에서는 `<설치 폴더>\resources\app\config.json` 을 읽습니다. 값을 바꾼 뒤에는 앱을 다시 켭니다.

## Claude 구독 잔여량

개인 인터넷망 PC에서 공식 Claude Code를 설치한 뒤, 상단 **구독 잔여량 → 계정 연결**에서 계정마다 구분하기 쉬운 별칭을 등록합니다.

- **로그인**. 기본 연결 방식입니다. 별칭을 정하고 **로그인하고 연결**을 누르면 브라우저에서 Claude 공식 로그인 화면이 열립니다. 로그인이 끝나면 자동으로 연결됩니다. 다른 계정을 추가할 때는 브라우저에서 그 계정으로 먼저 바꾸세요. 로그인에는 만료일이 있습니다. **인증 필요**가 나오면 **연결 수정 → 다시 로그인**을 누르세요.
- **프로필 폴더**. 계정별로 `CLAUDE_CONFIG_DIR`을 지정해 공식 Claude Code에서 로그인해 둔 경우, 계정 연결 창에서 해당 프로필 폴더를 선택합니다.

**전체 새로고침**을 한 번 누르면 공식 Claude Code가 백그라운드에서 계정별로 짧은 요청을 보냅니다. 요청마다 구독 사용량을 조금 소비합니다. 표에 각 계정의 **5시간·주간 잔여율**, 초기화 시각(KST), 조회 상태가 순차적으로 표시됩니다. 한 계정만 조회하거나 실패한 계정만 다시 시도할 수도 있습니다. 표의 행을 누른 채 위아래로 끌면 계정 순서가 바뀝니다(키보드는 계정 이름에서 Alt + ↑↓). 위젯에서 순서를 따로 정한 적이 없으면 위젯도 이 순서를 따릅니다.

Windows용 공식 Claude Code 2.1.335에서 두 기간의 응답을 확인했습니다. 연결한 계정에서 인증 상태나 구독 사용률을 읽을 수 없다는 안내가 나오면 먼저 기존 대시보드에서 Claude Code 버전을 확인하세요.

앱을 열거나 화면을 전환하면 이 PC에 저장한 마지막 결과를 표시합니다. 기존 대시보드의 10분 자동 갱신은 구독 조회를 실행하지 않습니다. 업무망이거나 망을 확인할 수 없으면 저장한 결과를 볼 수 있습니다. CLI 응답에 한쪽 기간이 빠지거나 인증이 실패하면 이전 측정값과 확인 시각을 구분해 표시합니다. 처음부터 확인할 수 없었던 값은 미확인으로 표시합니다.

### 미니 위젯

구독 잔여량 화면의 **미니 위젯** 버튼이나 트레이 메뉴의 **구독 잔여량 미니 위젯**으로 작은 창을 엽니다. 처음에는 항상 위에 떠 있고, 위젯 상단의 핀 버튼으로 끄고 켤 수 있습니다. 끄면 다른 창 뒤로 갈 수 있어서 작업표시줄에 위젯이 나타납니다. 닫기 버튼 왼쪽의 **최소화** 버튼을 누르면 위젯이 작업표시줄로 내려갑니다. 작업표시줄의 위젯, 대시보드의 **미니 위젯** 버튼, 트레이 메뉴 중 어느 것을 눌러도 같은 자리에 다시 뜹니다. 최소화한 채 앱을 끝내면 다음 실행에는 위젯이 떠 있는 상태로 시작합니다. 계정마다 주간 잔여율을 파란 링으로 그리고 가운데에 숫자로 표시합니다. 20% 이하는 노란색, 5% 이하는 빨간색입니다. 30분이 지난 값도 같은 색으로 그리고, 상세에 '이전'으로 표시합니다. 링을 누르면 아래에 주간·5시간 잔여율, 초기화 시각, 조회 상태가 펼쳐지고, **대시보드에서 보기**를 누르면 대시보드에서 그 계정을 엽니다. 위젯 상단의 계정 선택 버튼에서 볼 계정만 체크할 수 있습니다(계정이 8개 이상이면 검색창이 나옵니다). 잔여 적은 순으로 정렬할 수도 있습니다. 링 카드를 누른 채 끌어 놓으면 순서를 바꿀 수 있고(키보드는 카드에서 Alt + 방향키), 바꾼 순서는 위젯에만 저장됩니다. 직접 순서를 바꾸면 잔여 적은 순 정렬은 꺼집니다. 제목을 누르면 한 줄로 접힙니다. 접힌 위젯에는 대시보드 구독 잔여량 화면에서 계정 이름 오른쪽의 **위젯 대표** 버튼으로 지정한 **위젯 대표 계정**(최대 3개)이 작은 링으로 보이고, 누르면 펼쳐져 그 계정의 상세가 열립니다. 대표 계정을 지정하지 않으면 최저 잔여 계정과 주의 계정 수를 보여 줍니다. 위젯을 화면 가장자리 가까이(60px 안쪽) 놓으면 가장자리에서 12px 띄운 자리에 붙고, 옆 모니터에 걸쳐 놓으면 한 모니터 안으로 들어옵니다. 위젯 아래의 **전체 새로고침**은 대시보드의 같은 버튼처럼 연결한 모든 계정을 조회하며, 요청마다 구독 사용량을 조금 씁니다. 계정 연결·수정은 대시보드에서만 할 수 있습니다. 새로고침 버튼 왼쪽의 시계 버튼에서 **30분 주기 자동 새로고침**을 켤 수 있습니다. 기본값은 꺼짐이고, 켜면 정한 요일과 시간(기본 평일 09:00–19:00, 한국시간)에만 마지막 전체 조회 30분 뒤에 전체 새로고침을 합니다. 시간 밖에서 조회하면 쓰지 않는 계정의 5시간 한도가 그때부터 시작되기 때문입니다. 자동 새로고침은 위젯을 닫아도 앱이 트레이에 있으면 계속 동작하고, 업무망에서는 조회하지 않습니다. 켜져 있으면 구독 잔여량 화면 아래쪽에 설정이 표시됩니다. 위치, 열림 상태, 항상 위 여부는 다음 실행에도 유지됩니다.

로그인 정보는 공식 Claude Code가 `%APPDATA%\ai-dashboard\claude-accounts\` 아래 계정별 폴더에 저장하고 갱신합니다. 대시보드는 로그인 정보를 읽지 않고, 조회할 때 그 폴더를 지정해 Claude Code를 실행합니다. 같은 계정을 두 번 연결하지 않도록 이메일과 조직 ID로 만든 해시만 계정 목록 파일에 저장합니다. **연결 해제**는 그 폴더와 해당 계정의 대시보드 기록을 삭제합니다. **프로필 폴더**로 연결한 폴더는 지우지 않습니다. [Claude Code의 인증 정보 저장 위치](https://code.claude.com/docs/en/authentication#credential-management)

Anthropic은 별도 앱이 Claude.ai 인증 정보를 수집·저장·중개하는 것을 제한합니다. 그래서 대시보드에는 토큰을 입력하는 칸이 없고, 로그인은 공식 Claude Code의 절차로만 합니다. [Anthropic 인증 정보 사용 조건](https://code.claude.com/docs/en/legal-and-compliance#authentication-and-credential-use)

`%APPDATA%\ai-dashboard\quota-connections.mjs` 파일을 직접 만들어 두면 그 PC에서만 연결 방식을 추가할 수 있습니다. 형식은 `lib/quota-connections.js`에 적혀 있습니다. 대시보드와 같은 권한으로 실행되는 코드이므로 직접 만든 파일만 두세요.

### 구독 플랜

**계정 연결** 또는 **연결 수정**에서 플랜을 직접 선택할 수 있습니다. 선택한 이름은 계정 목록과 상세 화면에 표시됩니다. 기존 계정은 미선택으로 시작합니다. 플랜만 수정할 때는 다시 로그인할 필요가 없으며, 저장해 둔 잔여량과 확인 시각도 유지됩니다.

- **개인**에는 Free, Pro, Max, Ultra가 있습니다. 과거 Max 20x 가입자는 Ultra로 자동 전환됐습니다. [한국어 공식 가격표](https://claude.com/ko/pricing) · [Ultra 전환 안내](https://support.claude.com/en/articles/17728952-what-is-the-ultra-plan)
- **조직**에는 팀 (스탠다드), 팀 (프리미엄), Enterprise, Education이 있습니다. 팀 계정은 본인에게 배정된 좌석을 선택합니다. 목록에 해당하는 이름이 없으면 **기타**를 선택하거나 비워 둘 수 있습니다. [팀 좌석 안내](https://support.claude.com/en/articles/12004354-purchase-and-manage-seats-on-team-plans) · [교육기관 플랜](https://support.claude.com/en/articles/11139144-use-claude-for-education-at-your-university)

플랜 명칭 확인일은 2026년 12월 3일입니다. 5시간·주간 잔여율과 초기화 시각은 플랜 선택과 독립적으로 해당 계정의 실제 조회 응답을 사용합니다.

## 업무망(사내 Nexus)

이 절은 `config.json` 에 `nexus.url` 을 적었을 때의 동작입니다. 적지 않으면 아래 표의 인터넷 칸대로 동작합니다.

앱이 켜질 때 사내 Nexus 의 npm 저장소에서 작은 패키지(`is-number`) 정보를 받아 보고, 진짜 패키지 정보가 오면 업무망으로 판단합니다. Nexus 가 0.5초 안에 답하지 않으면 공개 npm 저장소(`registry.npmjs.org`)에 같은 패키지를 물어, 답이 오면 인터넷으로 진행합니다. Nexus 가 0.5초 안에 오류로 답해도 같은 방법으로 인터넷을 확인합니다. 인터넷도 안 되면 Nexus 응답을 5초까지 기다리고, 그래도 안 되면 "망 확인 실패"로 표시합니다. 이때는 업무망처럼 외부에 접속하지 않고, "새로고침"을 누르면 다시 판단합니다. 인터넷으로 진행한 뒤에 Nexus 가 답하면 그때부터 업무망으로 바꿉니다. 다른 회사 프록시의 차단 페이지처럼 진짜 패키지 정보가 아닌 응답은 답이 없는 것으로 봅니다. 업무망에서는 Codex 앱을 받는 OpenAI 주소(`persistent.oaistatic.com`) 말고는 외부에 접속하지 않고, 나머지 확인과 설치는 Nexus 로 합니다. 판단 결과는 화면 위쪽 "마지막 확인" 옆에 나옵니다.

인터넷에서는 10분마다 자동으로 다시 확인합니다. 업무망에서는 켤 때 한 번만 확인하고, 그 뒤로는 "새로고침" 버튼을 누르거나 업데이트 버튼으로 설치를 마쳤을 때만 다시 확인합니다. 이때 "마지막 확인" 옆에 "자동 확인 꺼짐" 이 붙습니다.

| 항목 | 인터넷 | 업무망 |
|---|---|---|
| Claude CLI | npm 설치면 npm, 공식 설치 프로그램(`~/.local/bin/claude.exe`)이면 `claude-code-releases/latest` 와 비교 · `claude update` 또는 npm | 설치 방식과 상관없이 Nexus `npm-group` 의 `@anthropic-ai/claude-code` 와 비교 · npm 설치일 때만 Nexus 를 거쳐 `npm install -g` |
| Codex CLI | npmjs.org · `npm install -g` | Nexus `npm-group` · Nexus 를 거쳐 `npm install -g` |
| Claude 앱 | downloads.claude.ai · 거기서 MSIX 를 받아 `Add-AppxPackage` (winget 저장소는 새 버전 반영이 늦어 쓰지 않음) | Nexus `claude-downloads` · 업데이트는 Nexus 에서 MSIX 를 받아 `Add-AppxPackage`. 새 설치도 같고, `claudeInstaller` 를 적었으면 그 설치 프로그램 창을 엽니다 |
| Codex 앱 | OpenAI 직접 배포 정보(`windows-release.json`) · 그 MSIX 를 받아 `Add-AppxPackage`. 스토어로 설치한 앱도 그대로 덮어 설치 | 인터넷과 같음 (OpenAI 주소에 직접 접속) |
| Claude 플러그인 (pstack, taste-skill, stageshow, hallmark, frontend-design) | pstack 은 GitHub 버전과 비교 · GitHub 마켓플레이스로 설치·`claude plugin update`. frontend-design 은 GitHub 버전과 비교 · 플러그인 폴더만 받아 폴더 마켓플레이스로 만들어 설치. taste-skill, stageshow, hallmark 은 GitHub 브랜치의 최신 커밋(`git ls-remote`)과 비교 · 받아서 폴더 마켓플레이스로 만들어 설치 | 설치 파일에 넣어 온 버전(pstack, frontend-design) 또는 커밋(나머지)과 비교 · 넣어 온 폴더로 설치 또는 업데이트 |

`claudeInstaller` 를 적어 두면, 업무망에서 Claude 앱이 설치돼 있지 않을 때 "설치" 버튼이 그 설치 프로그램을 새 창으로 엽니다. 사내 게이트웨이 설정처럼 앱 설치와 함께 넣어야 하는 것이 있을 때 씁니다. 토큰이나 키는 그 창에서 입력하고 대시보드를 거치지 않습니다. 창을 마친 뒤 새로고침하면 설치 상태가 보입니다.

MSIX 로 설치하는 두 앱은 앱이 켜져 있으면 받지 않고 "트레이까지 완전히 종료한 뒤 다시 누르세요" 라고 알립니다. 두 앱 모두 앱을 꺼도 늘 도는 패키지 서비스(Claude 의 `CoworkVMService`, Codex 의 `CodexSandboxService`)가 있어서, 사용 중이면 미루는 설치(`-DeferRegistrationWhenPackagesAreInUse`)는 새 버전이 끝내 적용되지 않습니다. 그래서 앱이 꺼진 것을 확인한 뒤 `-ForceApplicationShutdown` 으로 서비스만 멈추고 바로 등록하고, 등록된 버전이 실제로 올랐는지 확인합니다.

이 서비스들은 `localSystem` 권한으로 돌아서, 앱을 처음 설치할 때는 관리자 권한이 필요합니다. 권한이 없으면 Windows 가 `0x80073D28` 로 거부합니다. 그래서 MSIX 로 새로 설치할 때는 다운로드가 끝난 뒤 관리자 승인 창(UAC)이 뜹니다. 본인 계정으로 승인해야 하고, 다른 관리자 계정으로 승인하면 그 계정에 설치됩니다. 관리자 권한이 없는 계정이면 받기 전에 PC 관리자에게 요청하라고 알립니다. 이미 설치된 앱의 업데이트에는 승인 창이 뜨지 않습니다.

Codex CLI 는 npm 설치가 끝나면 `codex --version` 을 실행해 봅니다. npm 의 `@openai/codex` 는 껍데기이고 실제 `codex.exe` 는 선택 의존성 `@openai/codex-win32-x64` 에 들어 있는데, npm 은 선택 의존성을 못 받아도 성공으로 끝내기 때문입니다. 업무망에서 Nexus 캐시에 그 Windows 빌드가 아직 없거나 받다가 끊기면 이렇게 되고, 그때는 "완료" 대신 "Windows 실행 파일이 빠졌습니다" 로 실패를 알립니다. Nexus 관리자에게 npm 프록시 저장소의 캐시 무효화(Invalidate cache)를 요청한 뒤 다시 누르면 됩니다.

설치돼 있지 않은 항목에도 "설치" 버튼이 뜹니다. Claude CLI 와 Codex CLI 는 npm 으로 설치하므로 Node.js 가 있어야 하고, 플러그인은 Claude CLI 가 있어야 합니다. 없으면 버튼 대신 무엇을 먼저 설치해야 하는지 나옵니다. Codex 앱은 어느 망에서든, Claude 앱은 인터넷에서 MSIX 를 받아 새로 설치하며 관리자 승인이 필요합니다.

플러그인 설치 여부는 Claude 의 기록 파일 `~/.claude/plugins/installed_plugins.json` 과 `known_marketplaces.json` 을 읽어서 알아냅니다. `claude plugin list --json` 은 켤 때마다 1초 넘게 걸려서, 파일이 없거나 형식이 바뀌어 믿을 수 없을 때만 씁니다. `pstack@pstack-claude` 처럼 정해 둔 이름이 아니라 다른 마켓플레이스 이름으로 설치된 플러그인도 찾아서 버전을 보여 주지만, 이 대시보드가 설치한 것이 아니므로 업데이트 버튼은 달지 않습니다.

### 업데이트 변경사항

Claude CLI, Codex CLI, Claude 앱, Codex 앱, pstack 플러그인의 버전이 오르면 가운데 영역 맨 위에 "업데이트됨 · 변경사항" 카드가 뜹니다. 업데이트 버튼, 자동 업데이트, 스토어 중 어느 쪽으로 올랐든 같습니다. 마지막으로 본 버전은 `%APPDATA%\<앱 데이터 폴더>\whats-new.json` 에 적어 두므로, 처음 실행할 때는 기준만 적고 카드는 뜨지 않습니다. "확인"을 누를 때까지 카드는 앱을 다시 켜도 남습니다.

| 항목 | 변경사항 출처 |
| --- | --- |
| Claude CLI | GitHub `anthropics/claude-code` 의 CHANGELOG.md 에서 이전 버전 뒤부터 지금 버전까지 |
| Codex CLI | GitHub `openai/codex` 의 정식 릴리스 본문(최대 10개, 문서·잡일·PR 목록 제외) |
| Codex 앱 | developers.openai.com Codex changelog RSS 의 "Codex app" 글 중 이전 버전의 빌드 날짜 뒤에 올라온 것. 앱 글에는 버전이 없어서 날짜로 고릅니다 |
| Claude 앱 | 버전별 변경사항이 공개되지 않아 버전 변화만 보이고, "전체 보기"로 Claude 릴리스 노트를 엽니다 |
| pstack | GitHub `michael-denyer/pstack-claude` 의 CHANGES.md. 업무망에서는 설치 파일에 넣어 온 CHANGES.md |

업무망에서는 외부 주소에 접속하지 않으므로 버전 변화만 보입니다. 다만 pstack 은 설치 파일에 CHANGES.md 를 넣어 오므로 업무망에서도 변경사항이 보입니다. 이 기능을 넣기 전에 만든 설치 파일에는 CHANGES.md 가 없어서, 설치 파일을 새로 만들어야 보입니다.

플러그인 목록에서 pstack 행의 ⋯ 메뉴에 있는 "릴리스 기록"을 누르면 가운데 영역에 최근 릴리스 30개가 나옵니다. 지금 설치된 버전에는 "설치됨", 그보다 새 버전에는 "새 버전" 표시가 붙고, 날짜는 GitHub 릴리스 API 에서 받아 오므로 인터넷에서만 보입니다. 각 줄의 "변경사항"을 누르면 그 버전의 변경사항을 펼칩니다. GitHub API 한도(시간당 60회)를 아끼려고 CHANGES.md 와 날짜는 10분 동안 다시 받지 않습니다.

"확인"을 누른 뒤에도 화면 왼쪽 위 "업데이트 기록" 버튼으로 다시 볼 수 있습니다. 버전이 오를 때마다 언제 어느 버전에서 어느 버전으로 올랐는지를 같은 `whats-new.json` 의 `history` 에 최근 200건까지 남기고, 최근 것부터 보여 줍니다. 항목의 "변경사항"을 누르면 그 버전 범위의 변경사항을 위 표의 출처에서 받아 옵니다. 이 기능을 넣기 전에 오른 버전은 기록에 없습니다.

Nexus 에는 원격 주소 `https://downloads.claude.ai/` 인 raw proxy 저장소 `claude-downloads` 가 있어야 하고, 버전 파일이 오래 캐시되지 않도록 Maximum metadata age 를 짧게(예: 60분) 잡습니다. 설치 파일도 받으므로 경로를 제한하면 안 됩니다.

Nexus 주소와 저장소 이름은 [회사 설정](#회사-설정-선택)에서 바꿉니다.

## 설치 파일 만들기

인터넷이 되는 PC 에서 다음을 실행하면 `dist\AI-Dashboard-Setup-<버전>.exe` 가 나옵니다. Electron 은 `node_modules\electron\dist` 에 있는 것을 그대로 넣고, 플러그인은 빌드할 때 GitHub 에서 최신판을 받아 넣으므로(`scripts/bundle-plugins.mjs`) 설치 파일 하나만 업무망 PC 로 옮기면 됩니다. 업무망 플러그인을 새 버전으로 올리려면 설치 파일을 다시 만들어 배포합니다.

`config.json` 과 `installer/` 가 있으면 설치 파일에 함께 들어갑니다.

```bash
npm run dist
```

회사 밖에 공개할 설치 파일은 다음 명령으로 만듭니다. 회사 설정과 플러그인 사본을 빼고 인터넷 전용으로 `dist-public\` 에 만듭니다. 내려받는 용량을 줄이려고 Electron 언어 파일은 한국어와 영어만 넣고 최대로 압축하므로 1~2분 걸립니다.

```bash
npm run dist:public
```

### 플러그인이 바뀌었을 때 만들기

프로젝트 폴더의 `설치파일 만들기.cmd` 를 더블클릭하거나 `npm run release` 를 실행합니다. GitHub 의 pstack·frontend-design 버전과 taste-skill·stageshow·hallmark 의 최신 커밋을 확인해서, 마지막으로 만든 설치 파일에 넣은 것과 하나라도 다를 때만 설치 파일을 만듭니다. 만들 때마다 `package.json` 의 버전 끝자리를 하나 올리고, 결과를 `release\AI-Dashboard-Setup-<버전>.exe` 로 두고, 탐색기에서 그 파일을 보여 줍니다. 대시보드 코드를 고쳐서 플러그인과 상관없이 새로 만들려면 `npm run release -- --force` 를 씁니다.

`release` 폴더에는 다음 파일도 생깁니다.

- `release.json`: 마지막 설치 파일의 버전과 거기에 넣은 플러그인별 버전 또는 커밋(`bundled`)입니다. 다음 실행은 이 기록과 비교합니다.
- `release.log`: 실행할 때마다 한 줄씩 남는 결과입니다.
- `build.log`: 마지막 빌드의 전체 출력입니다. 실패하면 여기를 봅니다.

플러그인 버튼을 누르면 업무망에서는 넣어 온 폴더를 `%APPDATA%\AI Dashboard\<마켓플레이스 이름>`(`pstack-claude`, `taste-skill`, `benjitaylor-skills`, `hallmark`, `anthropic-frontend-design`)로 복사하고, 그 폴더를 같은 이름의 마켓플레이스로 등록해 설치·업데이트합니다. 같은 이름의 마켓플레이스가 GitHub 로 등록돼 있었다면 이 폴더로 바뀝니다. Claude 는 이 폴더에서 바로 플러그인을 읽으므로 지우면 안 됩니다.

taste-skill 과 stageshow 는 버전을 올리지 않고 계속 커밋만 하므로 Claude 의 GitHub 마켓플레이스로는 업데이트되지 않습니다. 그래서 인터넷 PC 에서도 같은 폴더에 최신 커밋을 받아 만들고, 화면에는 버전 옆에 받은 커밋을 보여 줍니다. stageshow 는 플러그인이 아니라 스킬 폴더만 있는 저장소라서 대시보드가 플러그인으로 감싸 줍니다.

hallmark(`nutlope/hallmark`)도 2.0.0 에서 버전을 멈추고 커밋만 쌓으므로 taste-skill 처럼 커밋으로 비교합니다. 저장소는 233MB 지만 마켓플레이스 정의(`.claude-plugin`)와 플러그인인 `skills` 폴더(7MB)만 받습니다. 이 플러그인은 `strict: false` 라서 플러그인 폴더에 `plugin.json` 이 없고, 버전은 `marketplace.json` 에서 읽습니다.

frontend-design 은 Anthropic 공식 마켓플레이스(`anthropics/claude-plugins-official`)의 플러그인입니다. 그 마켓플레이스 이름 `claude-plugins-official` 은 Claude 에 기본 등록돼 있어서, 같은 이름으로 폴더를 등록하면 공식 마켓플레이스 등록을 덮어씁니다. 그래서 `plugins/frontend-design` 폴더만 받아(`git sparse-checkout`) 스킬을 `anthropic-frontend-design` 이라는 다른 이름의 마켓플레이스로 감싸고(`layout.kind: 'skill'`), 인터넷 PC 에서도 이 폴더로 설치합니다(`viaFolder`). 저장소는 다른 플러그인 때문에 매일 커밋되므로 커밋이 아니라 `plugins/frontend-design/.claude-plugin/plugin.json` 의 버전으로 비교합니다(`layout.pluginPath`). 공식 마켓플레이스로 이미 설치한 PC 는 다른 마켓플레이스 설치로 보여 업데이트 버튼이 달리지 않습니다. 스킬은 문서 하나라 실행 중에 외부 접속이 없지만, 외부 글꼴 링크를 넣기 쉬우므로 업무망에서는 로컬 글꼴만 쓰라고 요청에 붙이는 것이 좋습니다(팁에 적어 둠).

### Codex 에 플러그인 넣기

플러그인 한 줄에 Claude 칸과 Codex 칸이 나란히 있고, 설치·업데이트 버튼은 그 칸에 있습니다. 삭제는 줄 끝의 ⋯ 메뉴에 있습니다. 줄을 누르면 사용 팁이 열리고, 이름에 포커스가 있을 때 ↑↓ 로 옆 플러그인의 팁으로 넘어갑니다. Codex 에 넣는 것은 고르는 것이라 안 넣었어도 화면 위 요약의 "설치 안 됨"에 세지 않습니다.

| 플러그인 | Codex 에 넣는 방법 | 버전 비교 |
|---|---|---|
| pstack | 저장소의 Codex 플러그인 정의(`.agents/plugins/marketplace.json`)로 `%APPDATA%\AI Dashboard\codex\<마켓플레이스 이름>` 폴더 마켓플레이스를 만들어 `codex plugin marketplace add` 후 `codex plugin add`. Codex CLI 가 있어야 합니다 | `~/.codex/config.toml` 의 `[plugins."이름@마켓플레이스"]` 와 `~/.codex/plugins/cache` 의 버전 폴더 |
| taste-skill, stageshow, hallmark, frontend-design | Codex 플러그인 정의가 없는 스킬 저장소라 스킬 폴더를 Codex 사용자 스킬 폴더 `~/.agents/skills` 에 복사합니다(`npx skills add --agent codex` 와 같은 자리). 복사한 폴더마다 `.dashboard-source.json` 을 남깁니다 | 그 파일의 커밋(frontend-design 은 버전) |

Codex 용 폴더는 Claude 용 폴더와 나눠 둡니다. 업무망에서는 설치 파일에 넣어 온 폴더를 씁니다(빌드할 때 `.agents` 도 함께 넣습니다). `~/.agents/skills` 에 같은 이름의 스킬이 다른 방법으로 이미 들어 있으면 덮어쓰지 않고 멈춥니다. 같은 이름의 Codex 마켓플레이스가 다른 곳에서 등록돼 있으면 지우고 대시보드 폴더로 다시 등록합니다. 넣은 뒤에는 Codex 를 다시 시작해야 적용됩니다.

설치는 사용자 계정 단위라 관리자 권한이 필요 없고, 기본 위치는 `%LOCALAPPDATA%\Programs\AI Dashboard` 입니다. 바탕화면과 시작 메뉴에 바로가기가 생기고, 지우기는 Windows 설정의 앱 목록에서 합니다. 코드 서명이 없어서 처음 실행할 때 SmartScreen 경고가 뜰 수 있습니다.

## 트레이와 시작 프로그램

앱은 작업 표시줄 알림 영역(트레이)에 아이콘을 띄웁니다. 창의 X 를 누르면 끝나지 않고 트레이로 숨습니다. 트레이 아이콘을 클릭하면 창이 다시 열리고, 오른쪽 클릭 메뉴에서 다음을 고릅니다.

- 대시보드 열기
- Windows 시작 시 실행: 켜면 로그인할 때 창 없이 트레이로 시작합니다. `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 의 `AI Dashboard` 값으로 등록되고, 끄면 지워집니다. 등록된 경로는 지금 폴더의 `electron.exe` 라서 폴더를 옮기면 다시 켜야 합니다.
- 종료

아이콘은 `assets/icon.ico` 이고 `npm run icon` 으로 다시 만듭니다.

## 로그와 오류 리포트

앱은 `%APPDATA%\ai-dashboard\logs\dashboard.log` 에 시작, 망 판별 결과, 실패한 명령과 그 출력, 실패한 다운로드 주소, 업데이트 단계(MSIX 설치 전후에 등록된 버전 포함)를 남깁니다. 1MB 가 넘으면 `dashboard.old.log` 로 넘기고 새로 씁니다.

화면 오른쪽 위 "오류 리포트" 버튼을 누르면 바탕화면에 `AI-Dashboard-리포트-<시각>.txt` 를 만들고 탐색기에서 보여 줍니다. 대시보드 버전, Windows 버전, 망, 화면에 보이는 각 항목의 값, Claude·Codex 앱 패키지 상태, 실행 중인 Claude·Codex 프로세스, winget·npm 버전, 최근 로그 400줄이 들어갑니다. 다른 PC 에서 문제가 생기면 이 파일을 받아 보면 됩니다. 사용자 폴더 경로와 `config.json` 의 Nexus 주소가 들어 있을 수 있으니 공개된 곳에 올리지 마세요.

## 패널 추가

파일 두 개만 추가하면 앱을 다시 켰을 때 화면에 나타납니다.

1. `panels/<id>.js`: 데이터를 모읍니다. 앱의 메인 프로세스(Node)에서 실행됩니다.

   ```js
   export default {
     id: 'my-panel',
     title: '패널 제목',
     slot: 'left', // left | center | right
     order: 40,
     async collect({ get }) {
       return { value: 42 }; // get('다른-패널-id') 로 다른 패널 결과 재사용 가능
     },
   };
   ```

2. `public/panels/<id>.js`: 화면을 그립니다.

   ```js
   export function render(body, data) {
     body.textContent = data.value;
   }
   ```

## 라이선스

[MIT](LICENSE) © 2026 artofstack

Anthropic, OpenAI 와 관계없는 개인 프로젝트입니다. 앱에 넣은 Pretendard 글꼴은 [SIL Open Font License 1.1](public/fonts/Pretendard-LICENSE.txt)을 따릅니다.
