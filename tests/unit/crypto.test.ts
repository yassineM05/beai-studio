import { randomBytes } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { storageRoot } from "../../src/server/storage/blob-store.ts";
import { signFileLink, unwrapKey, verifyFileLink, wrapKey } from "../../src/server/storage/crypto.ts";
import { decryptToFile, deleteEncrypted, encryptToStore } from "../../src/server/storage/encrypted-files.ts";
import { blobStore } from "../../src/server/storage/blob-store.ts";
import { fixture } from "../helpers.ts";

const out = () => path.join(os.tmpdir(), `beai-dec-${randomBytes(6).toString("hex")}`);

describe("chiffrement des fichiers", () => {
  it("emballe et déballe une clé de données avec la clé maître", () => {
    const key = randomBytes(32);
    const wrapped = wrapKey(key);
    expect(wrapped).not.toContain(key.toString("base64"));
    expect(unwrapKey(wrapped).equals(key)).toBe(true);
  });

  it("refuse de déballer avec une autre clé maître", () => {
    const wrapped = wrapKey(randomBytes(32));
    expect(() => unwrapKey(wrapped, randomBytes(32))).toThrow();
  });

  it("chiffre un fichier : le stockage ne contient que du chiffré, le déchiffrement redonne l'original", async () => {
    const plain = await readFile(fixture("face.png"));
    const enc = await encryptToStore(fixture("face.png"));

    expect(enc.storageKey).toMatch(/^[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{32}\.enc$/);
    const stored = await readFile(path.join(storageRoot(), "objects", enc.storageKey));
    expect(stored.length).toBe(plain.length);
    expect(stored.equals(plain)).toBe(false);
    expect(stored.includes(plain.subarray(0, 8))).toBe(false); // PNG signature absent

    const dest = out();
    await decryptToFile(enc, dest);
    expect((await readFile(dest)).equals(plain)).toBe(true);

    // No plaintext left in the storage folder.
    const all = await readdir(path.join(storageRoot(), "objects"), { recursive: true });
    expect(all.filter((f) => f.endsWith(".partial"))).toEqual([]);

    await deleteEncrypted(enc.storageKey);
    expect(await blobStore().exists(enc.storageKey)).toBe(false);
  });

  it("détecte un fichier chiffré altéré (GCM)", async () => {
    const enc = await encryptToStore(fixture("course.md"));
    const objectPath = path.join(storageRoot(), "objects", enc.storageKey);
    const bytes = await readFile(objectPath);
    bytes[5] ^= 0xff;
    await writeFile(objectPath, bytes);

    const dest = out();
    await expect(decryptToFile(enc, dest)).rejects.toThrow();
    await expect(readFile(dest)).rejects.toThrow(); // partial output removed
  });

  it("refuse une clé de stockage qui sortirait du dossier", async () => {
    await expect(blobStore().delete("../../etc/passwd.enc")).rejects.toThrow();
    expect(() => blobStore().reader("aa/../../x.enc")).toThrow();
  });
});

describe("liens de fichiers signés", () => {
  it("acceptent le bon fichier et le bon utilisateur", () => {
    const link = signFileLink("file1", "user1", 60);
    expect(link.url).toBe(`/api/files/file1?exp=${link.expiresAt}&sig=${link.sig}`);
    expect(verifyFileLink("file1", "user1", String(link.expiresAt), link.sig)).toBe("ok");
  });

  it("refusent un autre utilisateur, un autre fichier ou une signature modifiée", () => {
    const link = signFileLink("file1", "user1", 60);
    const exp = String(link.expiresAt);
    expect(verifyFileLink("file1", "user2", exp, link.sig)).toBe("invalid");
    expect(verifyFileLink("file2", "user1", exp, link.sig)).toBe("invalid");
    expect(verifyFileLink("file1", "user1", String(link.expiresAt + 3600), link.sig)).toBe("invalid");
    expect(verifyFileLink("file1", "user1", exp, `${link.sig.slice(0, -2)}AA`)).toBe("invalid");
    expect(verifyFileLink("file1", "user1", null, link.sig)).toBe("invalid");
    expect(verifyFileLink("file1", "user1", "12abc", link.sig)).toBe("invalid");
  });

  it("expirent", () => {
    vi.useFakeTimers();
    try {
      const link = signFileLink("file1", "user1", 60);
      vi.advanceTimersByTime(61_000);
      expect(verifyFileLink("file1", "user1", String(link.expiresAt), link.sig)).toBe("expired");
    } finally {
      vi.useRealTimers();
    }
  });
});
