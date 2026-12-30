// plugin-tips.js 의 영어 문구.
export const tips = {
  // pstack
  '설계, 버그, 검토를 절차대로 진행하는 스킬 모음': 'Step-by-step design, bugs and reviews',
  '계획부터 검증까지 맡기기': 'Hand over a task from plan to verification',
  '이 코드가 어떻게 동작하는지': 'How this code works',
  '버그·보안과 코드 품질 검토': 'Review bugs, security and code quality',
  'Claude Code 가 일하는 방식을 잡아 주는 스킬 모음입니다. 여러 파일을 고치거나 설계가 필요한 일, 원인을 모르는 버그는 세션이 시작될 때 켜지는 훅이 알아서 poteto-mode 로 보냅니다.':
    'A set of skills that shapes how Claude Code works. A hook that starts with each session sends multi-file changes, design work and bugs with no known cause to poteto-mode on its own.',

  '일을 맡길 때': 'Handing over work',
  '작업 종류(기능, 버그, 리팩터링, 성능)에 맞는 절차를 골라 계획, 구현, 검증까지 진행합니다.':
    'Picks the process that fits the task (feature, bug, refactoring, performance) and carries it through planning, implementation and verification.',
  '코드를 쓰기 전에 타입과 함수 시그니처, 모듈 구조부터 잡습니다.': 'Settles types, function signatures and module structure before any code is written.',
  '실패하는 테스트를 먼저 쓰고 고칩니다. 테스트 위치가 분명할 때만 씁니다.':
    'Writes a failing test first, then the fix. Use it only when it is clear where the test belongs.',
  '여러 모델이 같은 작업을 따로 해 보고 가장 나은 안에 좋은 부분을 합칩니다.':
    'Several models try the same task separately, then the best parts are merged into the strongest version.',
  '큰 이전 작업, 여러 단계에 걸친 변경처럼 맞는 절차가 없는 일을 가설을 세워 검증하며 진행하고 결정을 기록합니다.':
    'For work with no ready-made process, such as a large migration or a multi-stage change. Tests hypotheses as it goes and records each decision.',
  '작업자 여러 개를 동시에 돌려 넓게 훑고 결과를 보고서 하나로 모읍니다.':
    'Runs several workers at once to cover a lot of ground and gathers the results in one report.',

  '요청 다듬기': 'Refining a request',
  '일을 키우지 않고 깊게 만들도록 요청 문장을 다시 써 줍니다.': 'Rewrites your request so the work goes deeper, not wider.',
  '만들려는 것을 부르는 전문 용어와 비슷한 문제를 푼 다른 분야의 말을 알려 주고, 그 말로 요청을 다시 씁니다.':
    'Teaches you the expert terms for what you are building, plus words from other fields that solved a similar problem, then rewrites the request with them.',
  'Claude 가 내 목표와 문제를 어떻게 이해했는지 자기 말로 다시 말합니다. 시작 전에 오해를 잡기 좋습니다.':
    'Claude restates your goal and problem in its own words. Good for catching a misunderstanding before work starts.',

  '이해하고 싶을 때': 'Understanding code',
  '이 코드가 어떻게 동작하는지, 어디에 두는 게 맞는지 설명합니다.': 'Explains how this code works and where new code belongs.',
  '왜 이렇게 만들었는지, 언제부터 이렇게 됐는지 근거를 찾아 답합니다.': 'Finds evidence for why it was built this way and since when.',
  'how 와 why 를 함께 돌려 처음 보는 사람도 이해하게 풀어 줍니다.': 'Runs how and why together and explains the result so a newcomer can follow it.',
  '바로 앞 답변을 전문 용어 없이 쉬운 말로 다시 말해 줍니다.': 'Repeats the last answer in plain words, without jargon.',

  '검토할 때': 'Reviewing',
  '여러 모델이 변경이나 설계를 깨 보려고 덤빕니다. 실제로 재현된 문제만 보고합니다.':
    'Several models try to break a change or a design. Only problems that were reproduced are reported.',
  '버그·보안 검토와 코드 품질 검토를 동시에 돌려 한 번에 정리합니다.':
    'Runs a bug and security review alongside a code quality review and sums them up together.',
  'AI 가 만든 군더더기 코드와 어색한 스타일을 걷어 냅니다.': 'Removes AI-written filler code and awkward style.',
  '변경이 diff 밖에서 무엇을 깨뜨릴 수 있는지 찾고, 안전하다는 근거를 실제 코드를 돌려 확인합니다.':
    'Finds what a change could break outside the diff, and runs real code to confirm the reason it is safe.',
  '쓸데없는 주석과 땜질 코드를 골라내 지웁니다.': 'Picks out needless comments and patched-over code and deletes them.',

  'PR 다룰 때': 'Working with PRs',
  '열린 PR 을 지켜보며 실패한 CI 와 간단한 리뷰 댓글을 처리해 머지 가능한 상태로 만듭니다.':
    'Watches an open PR, fixes failing CI and simple review comments, and gets it ready to merge.',
  '실패한 PR 검사의 로그를 읽고 필요한 만큼만 고칩니다.': 'Reads the logs of failing PR checks and fixes only what is needed.',
  '머지 충돌을 풀고 빌드와 테스트로 확인합니다.': 'Resolves merge conflicts and checks the result with a build and tests.',
  '지금 PR 의 리뷰 댓글을 모아 요약합니다.': 'Collects and summarizes the review comments on the current PR.',
  '동작은 그대로 두고 커밋 정리, PR 설명, 리뷰 안내를 다듬습니다.':
    'Tidies the commits, PR description and reviewer notes without changing behavior.',
  'GitHub 저장소와 gh CLI 로그인이 있어야 합니다.': 'Needs a GitHub repository and a signed-in gh CLI.',

  '검증 장치 만들기': 'Building verification',
  '앱을 사용자처럼 직접 띄워 확인하는 프로젝트 전용 검증 스킬을 만듭니다.':
    'Creates a verification skill for the project that opens the app and checks it the way a user would.',
  '코드가 바뀐 뒤 검증 스킬이 아직 맞는지 점검하고 고칩니다.': 'Checks that the verification skill still fits after the code changes, and repairs it.',
  '동시성, 재시도, 상태 머신처럼 테스트로 잡기 어려운 곳을 형식 검증하는 스킬을 만듭니다.':
    'Creates a formal verification skill for what tests rarely catch, such as concurrency, retries and state machines.',
  '상태가 바뀌는 흐름을 TLA+ 로 검사하고 Mermaid 상태도로 그립니다. 규칙을 깨는 가장 짧은 경로를 보여 줍니다.':
    'Checks state changes with TLA+ and draws them as a Mermaid state diagram. Shows the shortest path that breaks a rule.',
  'Claude 가 이 저장소에서 반복하는 실수를 찾아 타입, 린트, 테스트로 다시 못 하게 막습니다.':
    'Finds mistakes Claude keeps making in this repository and blocks them with types, lint rules and tests.',

  '글 쓸 때': 'Writing',
  '글에서 AI 티 나는 표현을 걷어 냅니다.': 'Removes phrasing that sounds AI-written.',
  '문서, README, PR 설명, 커밋 메시지를 기술 문서 작성 기준에 맞춰 쓰거나 검토합니다.':
    'Writes or reviews docs, READMEs, PR descriptions and commit messages against a technical writing standard.',

  '정리하고 이어 갈 때': 'Catching up and carrying on',
  '마지막 메시지 이후 바뀐 것과 내가 결정할 것을 정리해 줍니다.': 'Sums up what changed since your last message and what is waiting for your decision.',
  'ketchup 내용을 자막 달린 짧은 슬라이드 영상으로 보여 줍니다.': 'Shows the ketchup summary as a short slide video with subtitles.',
  '예전 대화와 기록에서 하던 일을 되살려 지금 상태를 요약합니다.': 'Recovers what you were working on from past chats and records, and sums up where it stands.',
  '정한 기간 동안 내가 커밋한 내용을 업무 보고용으로 요약합니다.': 'Summarizes your commits over a chosen period for a status report.',
  '오래 걸리거나 자리를 비운 사이 하는 작업의 결정을 한 줄씩 기록으로 남깁니다.':
    'Keeps a one-line record of each decision during long work or work done while you are away.',

  '설정': 'Setup',
  '역할별 모델과 세션 시작 훅을 설정합니다. 다시 돌리면 덮어씁니다.': 'Sets the model for each role and the session start hook. Running it again overwrites them.',
  '어떤 스킬을 쓸지 모를 때 물어봅니다.': 'Ask it when you are not sure which skill to use.',
  '내 작업 방식을 나만의 -mode 스킬로 만들거나 고칩니다.': 'Turns the way you work into your own -mode skill, or updates it.',
  '이번 대화에서 배운 점을 찾아 기존 스킬을 고치는 안으로 정리합니다.': 'Finds what was learned in this conversation and proposes edits to existing skills.',
  '팀 공용 설정은 프로젝트 시트(.claude/pstack-models.md)로 만들어 커밋합니다. 키나 개인정보는 넣지 않습니다.':
    'For settings shared by a team, create a project sheet (.claude/pstack-models.md) and commit it. Leave out keys and personal data.',
  '저장소 전용 절차는 .agents/playbooks/ 에 마크다운 파일로 추가합니다. 기본 절차를 이어받아 단계만 바꿀 수 있습니다.':
    'Add processes for one repository as Markdown files in .agents/playbooks/. They can extend a built-in process and change only some steps.',

  '모델 시트 꿀팁': 'Model sheet tips',
  '"bug-fix: opus @xhigh" 처럼 모델 뒤에 생각 수준을 붙일 수 있습니다.': 'You can add a reasoning level after the model, as in "bug-fix: opus @xhigh".',
  '"default effort" 줄로 수준을 안 붙인 역할의 기본값을 정합니다. session 이면 지금 세션 설정을 따릅니다.':
    'The "default effort" line sets the level for roles without one. With session, they follow the current session.',
  'arena runners, interrogate reviewers 는 목록 길이만큼 모델이 돕니다. 줄이면 빠르고 싸집니다.':
    'arena runners and interrogate reviewers run one model per list entry. A shorter list is faster and cheaper.',
  'fable 은 "fable 로 해 줘" 라고 하거나 두 번 실패했을 때만 씁니다.': 'fable is used only when you ask for it by name or after two failed attempts.',
  '모델은 opus, sonnet 같은 이름만 씁니다. inherit-parent 나 auto 를 쓰면 지금 세션 모델로 돕니다. 줄을 지우면 기본값으로 돌아갑니다.':
    'Use only short model names such as opus or sonnet. inherit-parent or auto runs on the current session model. Delete a line to go back to the default.',

  '세션 시작 훅': 'Session start hook',
  '자동으로 poteto-mode 로 보내는 게 번거로우면 시트에 "session hook: off" 를 적습니다. 스킬은 계속 직접 부를 수 있습니다.':
    'If being sent to poteto-mode automatically gets in the way, put "session hook: off" in the sheet. You can still call the skills yourself.',
  '환경 변수 PSTACK_SESSION_HOOK=off 가 시트보다 우선합니다. 클라우드 세션에서 끌 때도 이걸 씁니다.':
    'The environment variable PSTACK_SESSION_HOOK=off takes priority over the sheet. Use it to turn the hook off in cloud sessions too.',

  // taste-skill
  'AI 티 안 나는 랜딩·소개 페이지 디자인': 'Landing pages without the AI look',
  '새 페이지 디자인': 'Design a new page',
  '지금 화면 진단하고 고치기': 'Diagnose and fix the current page',
  '코드 없이 이미지 시안부터': 'Start with image mockups, no code',
  '웹 화면을 "AI 가 만든 티" 나지 않게 디자인하는 스킬 모음입니다. 랜딩 페이지, 포트폴리오, 제품 소개 페이지처럼 밖에 보여 주는 화면에 맞습니다. 대시보드나 업무용 앱 화면에는 맞지 않습니다.':
    'A set of skills for web design that does not look AI-made. It suits public pages such as landing pages, portfolios and product pages. It does not suit dashboards or business app screens.',

  '먼저 이것부터': 'Start here',
  '기본 스킬(v2)입니다. 참고 사이트 247곳을 분석한 방향 중 세 가지를 뽑아 고르게 하고, 실제 브라우저로 화면을 검사해 고칩니다.':
    'The default skill (v2). It offers three directions drawn from a study of 247 reference sites, then checks the page in a real browser and fixes it.',
  'v2 는 검사 스크립트를 돌리므로 Node 22 이상과 Chrome(또는 Edge) 이 있어야 합니다.': 'v2 runs check scripts, so it needs Node 22 or later and Chrome (or Edge).',

  '분위기가 정해져 있을 때': 'When you know the mood',
  'Notion, Linear 같은 차분한 편집형 화면입니다.': 'Calm, editorial pages in the style of Notion or Linear.',
  '여백 넉넉하고 부드러운 고급스러운 화면입니다.': 'Soft, high-end pages with plenty of space.',
  '스위스 타이포그래피와 강한 대비의 기계적인 화면입니다.': 'Mechanical pages with Swiss typography and strong contrast.',
  '레이아웃 변화와 GSAP 스크롤 모션을 더 세게 요구하는 엄격한 버전입니다.': 'A stricter version that pushes harder for layout variety and GSAP scroll motion.',

  '이미 있는 화면을 고칠 때': 'Fixing an existing page',
  '지금 화면을 먼저 진단한 뒤 기능은 그대로 두고 레이아웃, 간격, 위계를 고칩니다.':
    'Diagnoses the current page first, then fixes layout, spacing and hierarchy without touching how it works.',
  '코드를 중간에 자르거나 "나머지는 생략" 하고 끝낼 때 함께 켜 둡니다.': 'Turn it on as well when code gets cut short or ends with "rest omitted".',

  '이미지로 먼저 볼 때': 'Starting with images',
  '웹 페이지 시안을 섹션마다 한 장씩 이미지로 만듭니다. 코드는 쓰지 않습니다.': 'Creates web page mockups as one image per section. It writes no code.',
  '모바일 앱 화면 시안을 휴대폰 목업에 담아 만듭니다.': 'Creates mobile app mockups shown in phone frames.',
  '로고, 색, 글꼴을 담은 브랜드 가이드 보드를 만듭니다.': 'Creates a brand guide board with logo, colors and typefaces.',
  '시안 이미지를 만들고 분석한 뒤 그대로 코드로 옮깁니다. 요청에 "이미지 생성, 분석, 코드 순서로" 라고 적어 주면 잘 따릅니다.':
    'Creates a mockup image, studies it and turns it into matching code. It follows best when the request says "generate the image, analyze it, then code".',

  '알아 두기': 'Good to know',
  '명령 대신 "랜딩 페이지를 미니멀하게 만들어 줘" 처럼 말로 요청해도 Claude 가 맞는 스킬을 골라 씁니다.':
    'You can also just ask, as in "make a minimal landing page", and Claude picks the right skill.',
  'taste-skill-v1, taste-skill-v2-experimental 은 예전 동작이 꼭 필요할 때만 씁니다.':
    'Use taste-skill-v1 and taste-skill-v2-experimental only when you need the old behavior.',

  // stageshow
  '제품처럼 보이는 가짜 UI와 커서 데모': 'Realistic mock UI and cursor demos',
  '가짜 UI·데모 애니메이션 만들기': 'Create mock UI and demo animations',
  '실제 제품처럼 보이는 가짜 UI 를 React 와 CSS 로 만듭니다. 기능 소개 카드, 히어로 이미지, 커서가 움직이며 기능을 보여 주는 짧은 데모 애니메이션에 씁니다.':
    'Builds mock UI that looks like a real product, in React and CSS. Use it for feature cards, hero images and short demo animations where a cursor shows a feature.',

  '부르는 법': 'How to call it',
  '직접 부릅니다.': 'Calls it directly.',
  '"우리 대시보드 기능 소개용 데모 애니메이션 만들어 줘" 처럼 말로 요청해도 알아서 씁니다.':
    'It also starts on its own when you ask, as in "make a demo animation that introduces our dashboard".',

  '잘 부탁하는 법': 'Asking well',
  '정지 이미지인지 애니메이션인지, 어디에 놓을지(히어로, 카드, 문서), 크기를 먼저 알려 주세요.':
    'Say up front whether you want a still or an animation, where it goes (hero, card, docs) and how large it is.',
  '보여 줄 이야기 하나와 마지막에 보여 줄 결과를 정해 주면 좋습니다. 커서 동작은 3~5단계, 10~16초가 기본입니다.':
    'It helps to choose one story and the result to end on. The default is 3 to 5 cursor steps over 10 to 16 seconds.',
  '실제 제품 코드나 사이트가 있으면 같이 알려 주세요. 색과 아이콘을 그대로 가져다 씁니다.':
    'If you have the real product code or site, share it too. Its colors and icons are used as they are.',

  '미리 보기와 촬영': 'Preview and capture',
  '대시보드로 설치했다면 스킬 폴더는 %APPDATA%\\AI Dashboard\\benjitaylor-skills\\plugin\\skills\\stageshow 입니다.':
    'If you installed it from the dashboard, the skill folder is %APPDATA%\\AI Dashboard\\benjitaylor-skills\\plugin\\skills\\stageshow.',
  '예제 미리 보기와 결과 촬영 도구를 쓰려면 Node 20.19 이상이 필요하고, 스킬 폴더에서 한 번 npm install 을 해야 합니다.':
    'The example preview and capture tools need Node 20.19 or later, and one npm install in the skill folder.',
  '스킬 폴더에서 실행하면 예제 모음 화면이 열립니다(Windows 는 보통 http://127.0.0.1:5173).':
    'Run it in the skill folder to open the example gallery (usually http://127.0.0.1:5173 on Windows).',
  '촬영 도구는 이 PC 에 설치된 Chrome 을 씁니다.': 'The capture tool uses the Chrome installed on this PC.',

  // hallmark
  '테마 50개 중 골라 새 웹 페이지 디자인': 'Design a new web page from 50 themes',
  '/hallmark:hallmark <만들 것>': '/hallmark:hallmark <what to make>',
  '/hallmark:hallmark audit <경로>': '/hallmark:hallmark audit <path>',
  '/hallmark:hallmark redesign <경로>': '/hallmark:hallmark redesign <path>',
  '새 페이지 만들기': 'Make a new page',
  '고치지 않고 문제만 보기': 'List problems without fixing them',
  '새 웹 페이지를 "AI 가 만든 티" 나지 않게 디자인하는 스킬입니다. 50개 테마 중 요청에 맞는 세 가지를 골라 주고, 만든 화면을 실제 브라우저에서 여러 폭으로 검사한 뒤 새 시선의 검토자에게 한 번 더 보입니다.':
    'A skill for new web pages that do not look AI-made. It suggests three of its 50 themes to fit your request, checks the page at several widths in a real browser, then has a fresh reviewer look at it once more.',
  '새 페이지를 만듭니다. 테마 세 가지를 보여 주고 고르게 합니다.': 'Makes a new page. It shows three themes for you to choose from.',
  '"hallmark 로 예약 페이지 만들어 줘" 처럼 이름을 넣어 말해도 됩니다. 새로 만드는 요청이면 이름이 없어도 알아서 쓸 때가 있습니다.':
    'You can also name it in a sentence, as in "make a booking page with hallmark". For new pages it sometimes starts even without the name.',
  '요청에 custom 이라고 적으면 테마 없이 요청 내용만으로 디자인합니다.': 'Put custom in the request to design from your brief alone, without a theme.',

  '이미 있는 화면': 'Existing pages',
  '내용과 링크, 입력란, 동작은 그대로 두고 디자인과 배치를 새로 만듭니다. 배치를 두려면 "keep the layout", 티 나는 부분만 고치려면 "polish" 를 붙입니다.':
    'Redoes the design and layout but keeps the content, links, inputs and behavior. Add "keep the layout" to leave the layout alone, or "polish" to fix only what looks AI-made.',
  '고치지 않고 문제만 보고합니다.': 'Reports problems without fixing them.',
  '이름을 대지 않으면 이미 있는 디자인에는 손대지 않습니다.': 'It leaves existing designs alone unless you call it by name.',

  '사진, 화면 캡처, 실제 숫자를 처음에 한 번 물어봅니다. 없는 사실은 지어내지 않습니다.':
    'It asks once at the start for photos, screenshots and real numbers. It does not make up facts.',
  '결과는 HTML 과 CSS 만으로 된 페이지입니다. 대시보드나 업무용 앱 화면보다는 밖에 보여 주는 페이지에 맞습니다.':
    'The result is a page in plain HTML and CSS. It suits public pages more than dashboards or business app screens.',
  '브라우저 검사와 캡처에 필요합니다. Node 18 이상과 Chrome 도 있어야 합니다. 없으면 정적 검사만 합니다.':
    'Needed for browser checks and captures, along with Node 18 or later and Chrome. Without them, only static checks run.',

  // frontend-design
  '앱 화면까지 다루는 Anthropic 화면 디자인': 'Anthropic design for app screens too',
  '/frontend-design:frontend-design <만들 것>': '/frontend-design:frontend-design <what to make>',
  '화면 만들기': 'Make a screen',
  'Anthropic 이 만든 화면 디자인 스킬입니다. 뻔한 템플릿처럼 보이지 않도록 색, 서체, 배치를 이 화면의 주제에 맞춰 정하고, 계획을 먼저 세워 스스로 검토한 뒤 코드를 씁니다.':
    'An interface design skill made by Anthropic. It chooses color, type and layout to fit the subject so the screen does not look like a stock template, and it reviews its own plan before writing code.',
  '이름을 대고 부릅니다.': 'Calls it by name.',
  '"정산 현황 대시보드 만들어 줘" 처럼 화면을 만들거나 고치는 요청이면 이름이 없어도 알아서 씁니다.':
    'It also starts without the name when you ask for a screen to be made or changed, as in "make a billing status dashboard".',
  '원하는 분위기나 색이 있으면 요청에 적습니다. 요청에 적힌 방향이 스킬의 기본 판단보다 먼저입니다.':
    'If you want a certain mood or color, put it in the request. What you write comes before the skill’s own defaults.',
  '잘 맞는 일': 'What it suits',
  '랜딩 페이지뿐 아니라 대시보드, 설정 화면 같은 앱 화면도 다룹니다.': 'It handles app screens such as dashboards and settings as well as landing pages.',
  '화면 문구도 함께 다듬습니다. 버튼은 하는 일을 그대로 말하고, 에러는 무엇이 잘못됐고 어떻게 고치는지 알려 줍니다.':
    'It refines the wording too. Buttons say what they do, and errors say what went wrong and how to fix it.',
  '업무망에서 쓸 때': 'On a work network',
  '서체를 적극적으로 고르는 스킬이라 Google Fonts 같은 외부 글꼴 링크를 넣기 쉽습니다. 업무망에서는 로드되지 않으니 "글꼴은 로컬 파일이나 시스템 글꼴만 써 줘" 라고 요청에 붙이거나 프로젝트 CLAUDE.md 에 적어 둡니다.':
    'This skill likes to pick typefaces, so it often adds links to outside fonts such as Google Fonts. Those do not load on a work network, so add "use only local font files or system fonts" to the request or to the project’s CLAUDE.md.',
  '만든 화면을 스크린샷으로 검토하라는 지침이 있습니다. 브라우저 도구가 없으면 이 단계만 건너뜁니다.':
    'It is told to review the result from screenshots. Without a browser tool, only that step is skipped.',
};
