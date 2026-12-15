import { describe, expect, it } from "vite-plus/test";

import {
  commentedFileName,
  formatImageComments,
  imageCommentsAnnotation,
  markerRadius,
  rectBetween,
  wholeImageComment,
  type ImageComment,
} from "./imageComments.logic";

const size = { width: 1000, height: 500 };

const pin: ImageComment = {
  id: "a",
  kind: "pin",
  rect: { x: 250, y: 100, width: 0, height: 0 },
  text: "Button is cut off",
};

const box: ImageComment = {
  id: "b",
  kind: "box",
  rect: { x: 500, y: 250, width: 250, height: 125 },
  text: "Spacing too tight\nhere",
};

describe("rectBetween", () => {
  it("normalizes a drag in any direction and clamps it to the image", () => {
    expect(rectBetween({ x: 900, y: 600 }, { x: -20, y: 100 }, size)).toEqual({
      x: 0,
      y: 100,
      width: 900,
      height: 400,
    });
  });
});

describe("markerRadius", () => {
  it("stays readable on small and large images", () => {
    expect(markerRadius({ width: 100, height: 100 })).toBe(10);
    expect(markerRadius({ width: 10000, height: 10000 })).toBe(48);
  });
});

describe("formatImageComments", () => {
  it("numbers comments like the markers and describes where they are", () => {
    expect(formatImageComments([pin, box], size)).toBe(
      [
        "1. Button is cut off (pin at 25% across, 20% down)",
        "2. Spacing too tight here (box from 50% to 75% across, 50% to 75% down)",
      ].join("\n"),
    );
  });
});

describe("whole-image comments", () => {
  it("come first, unnumbered, and leave the marker numbers alone", () => {
    expect(formatImageComments([pin, wholeImageComment("Too dark overall", size), box], size)).toBe(
      [
        "Whole image: Too dark overall",
        "1. Button is cut off (pin at 25% across, 20% down)",
        "2. Spacing too tight here (box from 50% to 75% across, 50% to 75% down)",
      ].join("\n"),
    );
  });
});

describe("imageCommentsAnnotation", () => {
  it("bundles the comments with a full-size screenshot", () => {
    const annotation = imageCommentsAnnotation({
      id: "annotation",
      imageName: "shot.png",
      title: "Comments on image shot.png",
      imageUrl: null,
      comments: [wholeImageComment("Too dark overall", size), pin, box],
      size,
      screenshotDataUrl: "data:image/png;base64,AAAA",
      createdAt: "2026-12-15T00:00:00.000Z",
    });
    expect(annotation.pageUrl).toBe("image:shot.png");
    expect(annotation.regions.map((region) => region.id)).toEqual(["a", "b"]);
    expect(annotation.screenshot?.cropRect).toEqual({ x: 0, y: 0, width: 1000, height: 500 });
  });
});

describe("commentedFileName", () => {
  it("keeps the base name and matches the encoded type", () => {
    expect(commentedFileName("photo.final.jpeg", "image/jpeg")).toBe("photo.final-comments.jpg");
    expect(commentedFileName("diagram.gif", "image/png")).toBe("diagram-comments.png");
  });
});
