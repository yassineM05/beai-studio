import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TestProject } from "vitest/node";
import { ffmpeg, textPdf } from "../prisma/demo/media.ts";

// Runs once before all test files:
//  1. applies the migrations to the test database (never the dev one);
//  2. generates small media fixtures with ffmpeg (no binary files in git).

declare module "vitest" {
  export interface ProvidedContext {
    fixturesDir: string;
    databaseUrl: string;
  }
}

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    try {
      process.loadEnvFile(file);
    } catch {
      // absent
    }
  }
}

function testDatabaseUrl(): string {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error("DATABASE_URL_TEST manquant : les tests n'utilisent jamais la base de dev.");
  const name = new URL(url).pathname.slice(1);
  if (!/test/i.test(name) || url === process.env.DATABASE_URL) {
    throw new Error(`DATABASE_URL_TEST doit viser une base dédiée aux tests (reçu : ${name}).`);
  }
  return url;
}

function makeFixtures(dir: string) {
  const run = (...args: string[]) => ffmpeg(dir, ...args);
  const color = (size: string) => ["-f", "lavfi", "-i", `color=c=0x8899aa:s=${size}`, "-frames:v", "1"];

  run(...color("600x800"), "face.png");
  run(...color("600x1000"), "body.jpg");
  run(...color("200x200"), "tiny.png");
  run("-f", "lavfi", "-i", "sine=frequency=220:duration=45", "-ac", "1", "-ar", "16000", "voice.wav");
  run("-f", "lavfi", "-i", "sine=frequency=220:duration=90", "-ac", "1", "-ar", "16000", "voice-90s.wav");
  run("-f", "lavfi", "-i", "sine=frequency=220:duration=10", "-ac", "1", "-ar", "16000", "voice-short.wav");
  run(
    "-f", "lavfi", "-i", "testsrc=size=160x120:rate=2:duration=190",
    "-f", "lavfi", "-i", "sine=frequency=330:duration=190",
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-shortest", "video.mp4",
  );
  run("-f", "lavfi", "-i", "testsrc=size=160x120:rate=2:duration=20", "-c:v", "libx264",
    "-preset", "ultrafast", "-pix_fmt", "yuv420p", "video-short.mp4");

  writeFileSync(path.join(dir, "consent.pdf"), textPdf(["Consentement de test"]));
  writeFileSync(path.join(dir, "course.md"), "# Chapitre 1\n\nLa loi d'Ohm : U = R × I.\n");
  writeFileSync(path.join(dir, "fake.png"), "ceci n'est pas une image");
  writeFileSync(path.join(dir, "binary.md"), Buffer.from([0x23, 0x20, 0x00, 0x01, 0x02]));
}

export default function setup(project: TestProject) {
  loadEnv();
  const databaseUrl = testDatabaseUrl();

  execFileSync(
    process.execPath,
    [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"],
    {
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: ["ignore", "ignore", "inherit"],
      windowsHide: true,
    },
  );

  const fixturesDir = mkdtempSync(path.join(os.tmpdir(), "beai-fixtures-"));
  makeFixtures(fixturesDir);

  project.provide("fixturesDir", fixturesDir);
  project.provide("databaseUrl", databaseUrl);

  return () => rmSync(fixturesDir, { recursive: true, force: true });
}
