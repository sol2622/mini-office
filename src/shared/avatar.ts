import { stripInvisible } from "./text";
// 미니미 설정. 클라이언트와 서버(Durable Object)가 같이 쓰는 타입과 검증 로직이에요.

export const SKIN_TONES = ["#ffe0c7", "#f6caa0", "#e0a979", "#b97f52", "#8a5a3a"] as const;
export const HAIR_STYLES = ["short", "bob", "long", "spiky", "bun"] as const;
export const EYE_STYLES = ["dot", "smile", "sparkle", "sleepy"] as const;
export const TOP_STYLES = ["tshirt", "hoodie", "suit", "dress"] as const;
export const BOTTOM_STYLES = ["pants", "shorts", "skirt"] as const;
export const SHOE_STYLES = ["sneakers", "boots"] as const;
export const ACCESSORIES = ["none", "glasses", "hat", "headphones"] as const;

export type HairStyle = (typeof HAIR_STYLES)[number];
export type EyeStyle = (typeof EYE_STYLES)[number];
export type TopStyle = (typeof TOP_STYLES)[number];
export type BottomStyle = (typeof BOTTOM_STYLES)[number];
export type ShoeStyle = (typeof SHOE_STYLES)[number];
export type Accessory = (typeof ACCESSORIES)[number];

export interface AvatarConfig {
  /** 모여작업실 에셋 조합 ID. 없으면 기존 미니미 설정을 유지합니다. */
  studioId?: string;
  /** /test에서 사용하는 원본 일러스트 캐릭터. 운영 미니미에는 영향을 주지 않아요. */
  testCharacter?: "brown" | "rose" | "phones";
  skin: number; // SKIN_TONES 인덱스
  hair: HairStyle;
  hairColor: string;
  eyes: EyeStyle;
  top: TopStyle;
  topColor: string;
  bottom: BottomStyle;
  bottomColor: string;
  shoes: ShoeStyle;
  shoeColor: string;
  accessory: Accessory;
}

const HEX = /^#[0-9a-f]{6}$/i;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

/** 신뢰할 수 없는 입력을 검사해서 안전한 AvatarConfig로 돌려줘요. 잘못되면 null. */
export function parseAvatar(input: unknown): AvatarConfig | null {
  if (!input || typeof input !== "object") return null;
  const a = input as Record<string, unknown>;
  if (typeof a.skin !== "number" || !Number.isInteger(a.skin) || a.skin < 0 || a.skin >= SKIN_TONES.length) return null;
  if (a.studioId !== undefined && (typeof a.studioId !== "string" || !/^[mf]-h[0-3]-c[0-3]-s[0-2]$/.test(a.studioId))) return null;
  for (const k of ["hairColor", "topColor", "bottomColor", "shoeColor"]) {
    if (typeof a[k] !== "string" || !HEX.test(a[k] as string)) return null;
  }
  if (!oneOf(HAIR_STYLES, a.hair) || !oneOf(EYE_STYLES, a.eyes) || !oneOf(TOP_STYLES, a.top)) return null;
  if (!oneOf(BOTTOM_STYLES, a.bottom) || !oneOf(SHOE_STYLES, a.shoes) || !oneOf(ACCESSORIES, a.accessory)) return null;
  return {
    ...(typeof a.studioId === "string" && /^[mf]-h[0-3]-c[0-3]-s[0-2]$/.test(a.studioId) ? { studioId: a.studioId } : {}),
    ...(a.testCharacter === "brown" || a.testCharacter === "rose" || a.testCharacter === "phones" ? { testCharacter: a.testCharacter } : {}),
    skin: a.skin,
    hair: a.hair,
    hairColor: (a.hairColor as string).toLowerCase(),
    eyes: a.eyes,
    top: a.top,
    topColor: (a.topColor as string).toLowerCase(),
    bottom: a.bottom,
    bottomColor: (a.bottomColor as string).toLowerCase(),
    shoes: a.shoes,
    shoeColor: (a.shoeColor as string).toLowerCase(),
    accessory: a.accessory,
  };
}

export const NAME_MIN = 2;
export const NAME_MAX = 12;

/**
 * 이름 검사: 보이지 않는 문자(U+200B–200F 등)와 제어문자 제거 → NFC 정규화 → 공백 정리·앞뒤 공백 제거,
 * 그 다음에 2~12자인지 봐요. 제거 후 비면 거부해요. 저장·표시되는 이름은 정리된 값이에요.
 */
export function validateName(raw: unknown): { ok: true; name: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: "이름을 입력해 주세요." };
  const name = stripInvisible(raw)
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
  const len = [...name].length;
  if (len < NAME_MIN) return { ok: false, error: `이름은 ${NAME_MIN}자 이상이어야 해요.` };
  if (len > NAME_MAX) return { ok: false, error: `이름은 ${NAME_MAX}자까지 쓸 수 있어요.` };
  return { ok: true, name };
}
