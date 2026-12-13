/// <reference types="vite/client" />

// WebP 이미지 모듈 선언
declare module "*.webp" {
  const src: string;
  export default src;
}

// PNG 이미지 모듈 선언
declare module "*.png" {
  const src: string;
  export default src;
}

// JPG 이미지 모듈 선언
declare module "*.jpg" {
  const src: string;
  export default src;
}
