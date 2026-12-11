// `npm run dev`: wrangler dev(:8787)와 vite(:5173)를 같이 띄워요. 브라우저는 http://localhost:5173
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

mkdirSync("dist", { recursive: true }); // wrangler가 정적 에셋 폴더를 요구해요
const procs = [
  spawn("npx", ["wrangler", "dev", "--port", "8787", "--ip", "127.0.0.1"], { stdio: "inherit" }),
  spawn("npx", ["vite", "--host", "127.0.0.1"], { stdio: "inherit" }),
];
const stop = () => procs.forEach((p) => p.kill("SIGTERM"));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
procs.forEach((p) => p.on("exit", (code) => { stop(); process.exitCode = code ?? 0; }));
