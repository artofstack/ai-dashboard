import { randomUUID } from 'node:crypto';
import { mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { t } from '../public/i18n.js';

// 계정을 연결하는 방식. 저장소(quota-store.js)와 화면(quota-view.js)은 방식마다 따로 코드를 두지 않고 이 모양만 쓴다.
//   kind, label             저장 파일에 적는 이름, 화면에 보이는 이름
//   form                    연결 창에 그릴 내용. 화면으로 그대로 보내므로 비밀 값을 넣지 않는다
//   duplicate               같은 인증을 또 연결했을 때의 안내 (없으면 기본 문구)
//   bind(input, previous)   입력을 확인하고 저장할 { ref, own } 을 돌려준다. previous 는 이미 이 방식으로 연결한 같은 계정.
//                           own 은 이 방식만 쓰는 값으로, 파일에는 남기고 화면에는 보내지 않는다
//   key(account)            같은 인증인지 비교할 값 (없으면 ref)
//   open(account)           조회에 쓸 { configDir } 또는 { env, authMethod }. 쓸 수 없으면 안내 문구로 throw
//   dispose(account)        연결을 끊을 때 이 PC 에 남긴 것을 지운다 (없으면 지울 것이 없다)

const removal = { recursive: true, force: true, maxRetries: 10, retryDelay: 200 };

export const profileConnection = {
  kind: 'profile',
  label: '프로필 폴더',
  form: {
    input: { label: 'Claude Code 설정 폴더', placeholder: '폴더 선택을 눌러 프로필 폴더 선택', picker: true },
    help: '이 계정으로 로그인한 Claude Code의 설정 폴더를 선택하세요.',
    setup: '이 PC에 공식 Claude Code CLI를 설치하세요. 계정별 폴더를 준비하고 해당 폴더를 CLAUDE_CONFIG_DIR로 지정한 터미널에서 Claude Code에 로그인하세요. 이 화면에서 그 폴더를 선택하세요.',
    onRemove: '원래 Claude Code 인증은 유지됩니다.',
  },
  async bind({ value }, previous) {
    const input = typeof value === 'string' ? value.trim() : '';
    const absolute = process.platform === 'win32' ? /^[A-Z]:[\\/]/i.test(input) : path.isAbsolute(input);
    if (!absolute || /[\x00-\x1f\x7f]/.test(input)) throw new Error(t('이 PC에 있는 Claude Code 프로필 폴더를 선택하세요.'));
    const ref = path.resolve(input);
    if (ref !== previous?.ref && !(await stat(ref).catch(() => null))?.isDirectory()) {
      throw new Error(t('Claude Code 프로필 폴더를 찾을 수 없습니다.'));
    }
    return { ref };
  },
  open: ({ ref }) => ({ configDir: ref }),
};

// 계정마다 root 아래에 폴더를 하나 만들고, 공식 Claude Code 가 거기에 로그인 정보를 저장하고 갱신한다.
export function loginConnection(root) {
  const owned = (folder) => typeof folder === 'string' && path.dirname(folder) === path.resolve(root);
  return {
    kind: 'login',
    label: '로그인',
    duplicate: '이미 연결한 Claude 계정입니다. 브라우저에서 다른 계정으로 바꾼 뒤 다시 로그인하세요.',
    form: {
      login: true,
      help: '브라우저에서 Claude 공식 로그인 화면이 열립니다. 로그인 정보는 Claude Code가 이 PC에 저장하고 대시보드는 읽지 않습니다.',
      setup: '이 PC에 공식 Claude Code CLI를 설치하세요. 브라우저가 이미 다른 Claude 계정으로 로그인돼 있으면 연결할 계정으로 먼저 바꾸세요. 로그인에는 만료일이 있어 가끔 다시 로그인해야 합니다.',
      onRemove: '이 PC에 저장된 이 계정의 로그인 정보도 함께 지웁니다.',
    },
    bind({ signedIn }, previous) {
      if (signedIn && owned(signedIn.folder)) return { ref: signedIn.folder, own: { identity: signedIn.identity } };
      if (previous) return { ref: previous.ref, own: previous.own };
      throw new Error(t('Claude에 로그인한 뒤 연결하세요.'));
    },
    key: ({ ref, own }) => own.identity || ref,
    open: ({ ref }) => ({ configDir: ref }),
    async dispose({ ref }) {
      // 저장 파일이 잘못돼 다른 폴더를 가리켜도 이 앱이 만든 폴더만 지운다.
      if (!owned(ref)) return;
      try { await rm(ref, removal); }
      catch { throw new Error(t('이 PC에 저장된 로그인 정보를 지우지 못했습니다. 다시 시도하세요.')); }
    },
  };
}

// 로그인할 때마다 새 폴더를 쓴다. 다시 로그인하다 그만둬도 쓰던 로그인이 그대로 남는다.
export function createSignIn({ root, store, signIn }) {
  let running = null;
  return {
    async start(input) {
      if (running) throw new Error(t('이미 로그인을 기다리고 있습니다.'));
      running = new AbortController();
      const folder = path.join(path.resolve(root), randomUUID());
      try {
        if ((await store.state()).network !== 'internet') throw new Error(t('인터넷망에서 로그인할 수 있습니다.'));
        await mkdir(folder, { recursive: true, mode: 0o700 });
        const identity = await signIn(folder, running.signal);
        // 로그인하는 사이 자동 새로고침이 시작됐으면 끝나기를 기다렸다가 저장한다.
        while ((await store.state()).batch) await delay(300);
        return await store.save({ ...input, kind: 'login', signedIn: { folder, identity } });
      } catch (error) {
        await rm(folder, removal).catch(() => {});
        throw error;
      } finally {
        running = null;
      }
    },
    cancel() { running?.abort(); },
  };
}
