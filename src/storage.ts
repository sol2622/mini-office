import { parseAvatar, validateName, type AvatarConfig } from "./shared/avatar";

// 게스트 프로필은 이 브라우저의 localStorage에만 저장돼요(서버 DB 없음).
const KEY = "mini-office:guest:v1";

export interface GuestProfile {
  name: string;
  avatar: AvatarConfig;
}

export function loadProfile(): GuestProfile | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!raw) return null;
    const n = validateName(raw.name);
    const a = parseAvatar(raw.avatar);
    // 저장된 이름도 지금 규칙(보이지 않는 문자 제거 등)으로 다시 정리해요.
  return n.ok && a ? { name: n.name, avatar: a } : null;
  } catch {
    return null;
  }
}

export function saveProfile(p: GuestProfile) {
  localStorage.setItem(KEY, JSON.stringify(p));
}

export function clearProfile() {
  localStorage.removeItem(KEY);
}
