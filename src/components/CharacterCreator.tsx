import { useState } from "react";
import {
  ACCESSORIES,
  BOTTOM_STYLES,
  EYE_STYLES,
  HAIR_STYLES,
  SHOE_STYLES,
  SKIN_TONES,
  TOP_STYLES,
  type AvatarConfig,
} from "../shared/avatar";
import { PRESETS } from "../avatar/presets";
import { PART_LABELS, SWATCHES } from "../assets/manifest";
import { AvatarPreview } from "./AvatarPreview";
import { STUDIO_PARTS, testCharacterOf } from "../game/testArt/characters";
import type { GuestProfile } from "../storage";

const isTestArt = typeof location !== "undefined" && location.pathname.startsWith("/test");

function Options<T extends string>({ label, list, labels, value, onChange }: { label: string; list: readonly T[]; labels: Record<T, string>; value: T; onChange: (v: T) => void }) {
  return (
    <div className="opt-row" role="radiogroup" aria-label={label}>
      <span className="opt-label">{label}</span>
      <div className="chips">
        {list.map((v) => (
          <button key={v} type="button" role="radio" aria-checked={v === value} className={v === value ? "chip on" : "chip"} onClick={() => onChange(v)}>
            {labels[v]}
          </button>
        ))}
      </div>
    </div>
  );
}

function Colors({ label, colors, value, onChange }: { label: string; colors: string[]; value: string; onChange: (c: string) => void }) {
  return (
    <div className="opt-row" role="radiogroup" aria-label={label}>
      <span className="opt-label">{label}</span>
      <div className="swatches">
        {colors.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={c === value} aria-label={c} className={c === value ? "swatch on" : "swatch"} style={{ background: c }} onClick={() => onChange(c)} />
        ))}
        <label className="swatch custom" title="직접 고르기">
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${label} 직접 고르기`} />
        </label>
      </div>
    </div>
  );
}

export function CharacterCreator({
  name,
  initial,
  editing,
  onSave,
  onBack,
}: {
  name: string;
  initial?: AvatarConfig;
  editing: boolean;
  onSave: (p: GuestProfile) => void;
  onBack: () => void;
}) {
  const [avatar, setAvatar] = useState<AvatarConfig>(initial ?? PRESETS[0].avatar);
  const [presetId, setPresetId] = useState<string | null>(initial ? null : PRESETS[0].id);
  const set = <K extends keyof AvatarConfig>(k: K, v: AvatarConfig[K]) => {
    setAvatar((a) => ({ ...a, [k]: v }));
    setPresetId(null);
  };

  if (isTestArt) {
    const selected = testCharacterOf(avatar);
    const match = /^([mf])-h([0-3])-c([0-3])-s([0-2])$/.exec(selected)!;
    const sex = match[1] as "m" | "f";
    const changeStudio = (part: "sex" | "hair" | "outfit" | "shoes", n: string) => {
      const next = { sex, hair: match[2], outfit: match[3], shoes: match[4], [part]: n };
      set("studioId", `${next.sex}-h${next.hair}-c${next.outfit}-s${next.shoes}`);
    };
    const choices = (label: string, part: "hair" | "outfit" | "shoes", value: string) => (
      <div className="opt-row" role="radiogroup" aria-label={label}>
        <span className="opt-label">{label}</span>
        <div className="chips">
          {STUDIO_PARTS[sex][part].map(option => (
            <button key={option.id} type="button" role="radio" aria-checked={value === String(option.id)}
              className={value === String(option.id) ? "chip on" : "chip"} onClick={() => changeStudio(part, String(option.id))}>
              {option.name}
            </button>
          ))}
        </div>
      </div>
    );
    return (
      <main className="creator">
        <header className="creator-head">
          <button className="btn btn-ghost" onClick={onBack}>← 뒤로</button>
          <h1>{editing ? "캐릭터 바꾸기" : "캐릭터 선택"}</h1>
          <span className="who">{name}</span>
        </header>
        <div className="creator-body">
          <section className="card preview-card" aria-label="미리보기">
            <div className="stage"><AvatarPreview avatar={avatar} scale={6} /></div>
            <div className="preview-name">{name}</div>
            <button className="btn btn-primary" data-testid="save-avatar" onClick={() => onSave({ name, avatar })}>
              {editing ? "저장하고 돌아가기" : "저장하고 입장하기"}
            </button>
          </section>
          <section className="card custom-card" aria-label="캐릭터 꾸미기">
            <h2>캐릭터 꾸미기</h2>
            <div className="opt-row" role="radiogroup" aria-label="캐릭터 기본형">
              <span className="opt-label">기본형</span>
              <div className="chips">
                {(["m", "f"] as const).map(value => <button key={value} type="button" role="radio" aria-checked={sex === value}
                  className={sex === value ? "chip on" : "chip"} onClick={() => changeStudio("sex", value)}>{value === "m" ? "남자" : "여자"}</button>)}
              </div>
            </div>
            {choices("헤어", "hair", match[2])}
            {choices("의상", "outfit", match[3])}
            {choices("신발", "shoes", match[4])}
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="creator">
      <header className="creator-head">
        <button className="btn btn-ghost" onClick={onBack}>
          ← 뒤로
        </button>
        <h1>{editing ? "미니미 다시 꾸미기" : "미니미 만들기"}</h1>
        <span className="who">{name}</span>
      </header>

      <section className="presets" aria-label="기본 미니미">
        <h2>기본 미니미 고르기</h2>
        <div className="preset-grid">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              className={presetId === p.id ? "preset on" : "preset"}
              onClick={() => {
                setAvatar(p.avatar);
                setPresetId(p.id);
              }}
              aria-pressed={presetId === p.id}
            >
              <AvatarPreview avatar={p.avatar} scale={2} walk={false} />
              <span>{p.label}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="creator-body">
        <section className="card preview-card" aria-label="미리보기">
          <div className="stage">
            <AvatarPreview avatar={avatar} scale={6} />
          </div>
          <div className="preview-name">{name}</div>
          <button className="btn btn-primary" data-testid="save-avatar" onClick={() => onSave({ name, avatar })}>
            {editing ? "저장하고 돌아가기" : "저장하고 입장하기"}
          </button>
        </section>

        <section className="card custom-card" aria-label="세부 꾸미기">
          <h2>세부 꾸미기</h2>
          <div className="opt-row" role="radiogroup" aria-label="피부색">
            <span className="opt-label">피부색</span>
            <div className="swatches">
              {SKIN_TONES.map((c, i) => (
                <button key={c} role="radio" aria-checked={avatar.skin === i} aria-label={`피부색 ${i + 1}`} className={avatar.skin === i ? "swatch on" : "swatch"} style={{ background: c }} onClick={() => set("skin", i)} />
              ))}
            </div>
          </div>
          <Options label="헤어" list={HAIR_STYLES} labels={PART_LABELS.hair} value={avatar.hair} onChange={(v) => set("hair", v)} />
          <Colors label="머리색" colors={SWATCHES.hair} value={avatar.hairColor} onChange={(v) => set("hairColor", v)} />
          <Options label="눈" list={EYE_STYLES} labels={PART_LABELS.eyes} value={avatar.eyes} onChange={(v) => set("eyes", v)} />
          <Options label="상의" list={TOP_STYLES} labels={PART_LABELS.top} value={avatar.top} onChange={(v) => set("top", v)} />
          <Colors label="상의 색" colors={SWATCHES.cloth} value={avatar.topColor} onChange={(v) => set("topColor", v)} />
          <Options label="하의" list={BOTTOM_STYLES} labels={PART_LABELS.bottom} value={avatar.bottom} onChange={(v) => set("bottom", v)} />
          <Colors label="하의 색" colors={SWATCHES.cloth} value={avatar.bottomColor} onChange={(v) => set("bottomColor", v)} />
          <Options label="신발" list={SHOE_STYLES} labels={PART_LABELS.shoes} value={avatar.shoes} onChange={(v) => set("shoes", v)} />
          <Colors label="신발 색" colors={SWATCHES.cloth} value={avatar.shoeColor} onChange={(v) => set("shoeColor", v)} />
          <Options label="액세서리" list={ACCESSORIES} labels={PART_LABELS.accessory} value={avatar.accessory} onChange={(v) => set("accessory", v)} />
          {avatar.top === "dress" && <p className="help">원피스는 하의 대신 치마가 붙어요.</p>}
        </section>
      </div>
    </main>
  );
}
