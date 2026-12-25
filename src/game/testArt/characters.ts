import type { AvatarConfig } from "../../shared/avatar";
import catalog from "../../shared/studioCharacters.json";

export type TestCharacter = string;

export const STUDIO_PARTS = catalog.parts;

/** Old /test profiles still resolve to the same three bundled characters. */
const aliases = { brown: "m-h0-c0-s0", rose: "f-h2-c2-s2", phones: "f-h3-c3-s1" };

export function testCharacterOf(avatar: AvatarConfig): TestCharacter {
  return avatar.studioId ?? aliases[avatar.testCharacter ?? (avatar.accessory === "headphones" ? "phones" : avatar.hair === "bob" ? "rose" : "brown")];
}

export function testCharacterUrl(avatar: AvatarConfig): string {
  return `/test/characters/${testCharacterOf(avatar)}.png`;
}
