// 소스에서 한국어 문구를 찾는다. i18n.test.js 가 번역이 빠진 문구를 잡는 데 쓴다.
const HANGUL = /[가-힣]/;
const BEFORE_VALUE = /^(?:[-+*%=<>!&|^~?:,;([{}]|return|typeof|case|in|of|=>)$/;

// 문자열 하나마다 { text, line, joined, calls } 를 준다. joined 는 ${} 가 끼어 있는 템플릿, calls 는 감싸고 있는 함수 이름들이다.
function literals(source) {
  const found = [];
  const calls = [];
  let at = 0;
  let previous = ';';
  const lineOf = (index) => source.slice(0, index).split('\n').length;

  function quoted(start) {
    const quote = source[at++];
    while (source[at] !== quote) at += source[at] === '\\' ? 2 : 1;
    at++;
    found.push({ text: new Function(`return ${source.slice(start, at)}`)(), line: lineOf(start), joined: false, calls: [...calls] });
  }

  function template(start) {
    let text = '';
    let joined = false;
    at++;
    while (source[at] !== '`') {
      if (source[at] === '\\') {
        text += source.slice(at, at + 2);
        at += 2;
      } else if (source.startsWith('${', at)) {
        joined = true;
        text += '${}';
        at += 2;
        code('}');
      } else text += source[at++];
    }
    at++;
    found.push({ text, line: lineOf(start), joined, calls: [...calls] });
  }

  function regex() {
    let inSet = false;
    for (at++; inSet || source[at] !== '/'; at++) {
      if (source[at] === '\\') at++;
      else if (source[at] === '[') inSet = true;
      else if (source[at] === ']') inSet = false;
    }
    at++;
  }

  function code(end) {
    let depth = 0;
    previous = ';';
    while (at < source.length) {
      const char = source[at];
      if (/\s/.test(char)) at++;
      else if (source.startsWith('//', at)) at = (source.indexOf('\n', at) + 1 || source.length + 1) - 1;
      else if (source.startsWith('/*', at)) at = source.indexOf('*/', at) + 2;
      else if (char === "'" || char === '"') {
        quoted(at);
        previous = 'value';
      } else if (char === '`') {
        template(at);
        previous = 'value';
      } else if (char === '/' && BEFORE_VALUE.test(previous)) {
        regex();
        previous = 'value';
      } else if (/[\w$]/.test(char)) {
        previous = /^[\w$]+/.exec(source.slice(at, at + 200))[0];
        at += previous.length;
      } else {
        if (char === end && depth === 0) {
          at++;
          return;
        }
        if (char === '(') calls.push(previous);
        else if (char === ')') calls.pop();
        else if (char === '{') depth++;
        else if (char === '}') depth--;
        previous = char;
        at++;
      }
    }
  }

  code(null);
  return found;
}

// HTML 조각에서 화면에 보이는 글자와 속성만 뽑는다. public/i18n.js 의 localize 가 바꾸는 것과 같은 범위다.
export function htmlTexts(html) {
  const clean = html.replace(/<!--[\s\S]*?-->/g, '');
  const attributes = [...clean.matchAll(/\b(?:title|aria-label|placeholder)="([^"]*)"/g)].map((match) => match[1]);
  const texts = `>${clean}<`.match(/>[^<>]*(?=<)/g).map((text) => text.slice(1));
  return [...attributes, ...texts].map((text) => text.trim()).filter((text) => HANGUL.test(text));
}

export function koreanLiterals(source) {
  return literals(source)
    .filter(({ text }) => HANGUL.test(text))
    .flatMap((literal) =>
      !literal.joined && /<\/?[a-z]/.test(literal.text) ? htmlTexts(literal.text).map((text) => ({ ...literal, text })) : [literal],
    );
}
