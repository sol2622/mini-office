// 이름·채팅 정리에 같이 쓰는 보이지 않는 문자 처리. 서버와 클라이언트가 같은 함수를 써요.

/**
 * 보이지 않는 서식 문자(폭 없는 공백·방향 제어·결합 문자 등):
 * U+200B–200F, U+202A–202E, U+2060–2069, U+FEFF
 */
const INVISIBLE_RE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

export function stripInvisible(s: string): string {
  return s.replace(INVISIBLE_RE, "");
}

/** 이름 비교용 키: NFC 정규화 + 소문자(대소문자 구분 없이 같은 이름으로 봐요). */
export function nameKey(name: string): string {
  return name.normalize("NFC").toLowerCase();
}
