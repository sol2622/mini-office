// 그래픽 품질(하/중) 설정과 기본값 판정.
// 하 = 기존 그래픽 그대로(성능 기준선). 중은 그림자, 조명, 질감을 더해요.
// 상은 메뉴에서 빼 두었어요. 예전에 상으로 저장한 값은 중으로 읽어요.

export type Quality = "low" | "mid" | "high";
/** 메뉴에 보이는 품질. 상은 선택지에 없어요. */
export const QUALITIES: Quality[] = ["low", "mid"];
export const QUALITY_LABEL: Record<Quality, string> = { low: "하", mid: "중", high: "상" };
export const QUALITY_DESC: Record<Quality, string> = {
  low: "기본 그래픽 (가장 가벼움)",
  mid: "하와 같은 가구·배치 + 그림자·조명·질감 다듬기",
  high: "중과 같은 비율 + GTA급 실사 가구·아바타·창문 빛·블룸·반사",
};

/** 품질별 렌더 설정. 숫자 detail은 art.ts의 그림 단계(0 기본 / 1 중 / 2 상)예요. */
export interface QualityConfig {
  /** 렌더 해상도 상한(최소 1). 기존 상한 2는 그대로 넘지 않아요. */
  maxResolution: number;
  /** 그림(바닥·벽·가구) 디테일 단계 */
  detail: 0 | 1 | 2;
  /** 캐릭터 그림자(부드러운 타원) + 가구 그림자(배경에 구움) */
  shadows: boolean;
  /** 창가 빛줄기, 벽 램프 글로우, 모니터 빛, 비네팅·색감 */
  lighting: boolean;
  /** 숨쉬기(서 있을 때)·걸을 때 흔들림 */
  charAnim: boolean;
  /** 환경 애니메이션: 먼지 입자, 식물 흔들림, 모니터 깜빡임, 램프 깜빡임 */
  envAnim: boolean;
  /** 상 전용: 블룸(빛 번짐) + 색상 그레이딩 LUT + 필름 그레인 */
  postFx: boolean;
  /** 상 전용: 바닥 반사(거울처럼 비침) */
  floorReflect: boolean;
  /** 상 전용: 볼류메트릭 광선(창가에서 뻗어 나오는 입체 빛) */
  volumetric: boolean;
  /** 상 전용: 동적 조명(실시간으로 바뀌는 광원) */
  dynamicLight: boolean;
  /** 상 전용: AO 효과(모서리·틈 어둡게) */
  ambientOcclusion: boolean;
  /** 상 전용: 고해상도 절차적 텍스처(나무결, 천, 식물) */
  proceduralTex: boolean;
  /** 상 전용: 피사계 심도(초점 외 흐림) */
  depthOfField: boolean;
}

export const QUALITY_CONFIG: Record<Quality, QualityConfig> = {
  low: {
    maxResolution: 1, detail: 0, shadows: false, lighting: false, charAnim: false, envAnim: false,
    postFx: false, floorReflect: false, volumetric: false, dynamicLight: false, ambientOcclusion: false, proceduralTex: false, depthOfField: false,
  },
  mid: {
    maxResolution: 1.5, detail: 1, shadows: true, lighting: true, charAnim: true, envAnim: false,
    postFx: false, floorReflect: false, volumetric: false, dynamicLight: false, ambientOcclusion: false, proceduralTex: false, depthOfField: false,
  },
  high: {
    maxResolution: 2, detail: 2, shadows: true, lighting: true, charAnim: true, envAnim: true,
    postFx: true, floorReflect: true, volumetric: true, dynamicLight: true, ambientOcclusion: true, proceduralTex: true, depthOfField: true,
  },
};

const KEY = "mini-office:quality:v1";

export function parseQuality(v: unknown): Quality | null {
  // 상은 더 이상 고를 수 없어요. 저장돼 있던 상은 중으로 봐요.
  if (v === "high") return "mid";
  return v === "low" || v === "mid" ? v : null;
}

export function loadSavedQuality(): Quality | null {
  try {
    const raw = localStorage.getItem(KEY);
    const q = parseQuality(raw);
    if (raw === "high" && q) saveQuality(q);
    return q;
  } catch {
    return null;
  }
}
export function saveQuality(q: Quality) {
  try {
    localStorage.setItem(KEY, q);
  } catch {
    /* 저장 못 해도 이번 접속에는 적용돼요 */
  }
}
export function clearSavedQuality() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* 무시 */
  }
}

/** 기본값을 정할 때 보는 기기 정보 */
export interface DeviceSignals {
  cores?: number; // navigator.hardwareConcurrency
  memoryGb?: number; // navigator.deviceMemory (최대 8로 보고됨)
  touch: boolean; // 터치 기기
  smallScreen: boolean; // 화면의 짧은 변이 600 CSS px 미만
  reducedMotion: boolean; // prefers-reduced-motion
  gpu?: string; // WebGL 렌더러 이름(알 수 있을 때)
}

/**
 * 저장된 설정이 없을 때의 기본 품질. 항상 '중'을 기본값으로 써요.
 * '하'는 사용자가 직접 선택할 때만 적용돼요.
 * 이유(reasons)는 화질 메뉴에 보여 줘요.
 */
export function decideDefaultQuality(_s: DeviceSignals): { quality: Quality; reasons: string[] } {
  return { quality: "mid", reasons: ["기본값 보통(중)"] };
}

/** WebGL 렌더러 이름(예: "ANGLE (Apple, Apple M2, ...)"). 알 수 없으면 undefined. */
export function readGpuName(): string | undefined {
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl") ?? c.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return undefined;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext(); // 판정용 컨텍스트는 바로 반납해요
    return name;
  } catch {
    return undefined;
  }
}

export function readDeviceSignals(): DeviceSignals {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const touch = navigator.maxTouchPoints > 0 || window.matchMedia?.("(any-pointer: coarse)").matches === true;
  return {
    cores: nav.hardwareConcurrency || undefined,
    memoryGb: nav.deviceMemory || undefined,
    touch,
    smallScreen: Math.min(window.screen?.width || innerWidth, window.screen?.height || innerHeight) < 600,
    reducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true,
    gpu: readGpuName(),
  };
}

export interface InitialQuality {
  quality: Quality;
  source: "saved" | "auto";
  reasons: string[];
}

export function initialQuality(): InitialQuality {
  const saved = loadSavedQuality();
  if (saved) return { quality: saved, source: "saved", reasons: ["직접 고른 설정"] };
  const d = decideDefaultQuality(readDeviceSignals());
  return { quality: d.quality, source: "auto", reasons: d.reasons };
}
