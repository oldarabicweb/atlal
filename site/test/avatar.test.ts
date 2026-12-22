import { describe, expect, it } from "vitest";
import { checkAvatar, MAX_AVATAR, avatarKeyOwner } from "../src/lib/images";

const webp = (size: number) => {
  const b = new Uint8Array(size);
  b.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  return b;
};
const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const gif = () => new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0]);

describe("checkAvatar", () => {
  it("accepts small webp and png pictures", () => {
    expect(checkAvatar(webp(20_000))).toEqual({ type: "image/webp" });
    expect(checkAvatar(png())).toEqual({ type: "image/png" });
  });

  it("refuses pictures over the avatar size limit", () => {
    expect(checkAvatar(webp(MAX_AVATAR + 1))).toEqual({ error: "size" });
  });

  it("refuses animated gifs and anything that is not an image", () => {
    expect(checkAvatar(gif())).toEqual({ error: "type" });
    expect(checkAvatar(new TextEncoder().encode("<svg onload=alert(1)>"))).toEqual({ error: "type" });
  });
});

describe("avatarKeyOwner", () => {
  it("reads the user id from an avatar key", () => {
    expect(avatarKeyOwner("avatars/12/0f8e1c2a-1111-4222-8333-944455556666.webp")).toBe(12);
  });

  it("refuses keys that are not avatar keys", () => {
    expect(avatarKeyOwner("shots/12/x.webp")).toBeNull();
    expect(avatarKeyOwner("avatars/../shots/1.webp")).toBeNull();
    expect(avatarKeyOwner("avatars/abc/x.webp")).toBeNull();
  });
});
