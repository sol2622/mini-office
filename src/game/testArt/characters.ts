import type { AvatarConfig } from "../../shared/avatar";

export const TEST_CHARACTERS = [
  { id: "brown", label: "갈색 머리" },
  { id: "rose", label: "분홍 머리" },
  { id: "phones", label: "헤드폰" },
] as const;

export type TestCharacter = (typeof TEST_CHARACTERS)[number]["id"];

export function testCharacterOf(avatar: AvatarConfig): TestCharacter {
  return avatar.testCharacter ?? (avatar.accessory === "headphones" ? "phones" : avatar.hair === "bob" ? "rose" : "brown");
}

export function testCharacterUrl(avatar: AvatarConfig): string {
  return `/test/characters/${testCharacterOf(avatar)}.png`;
}
