import type { PreviewAnnotationPayload, PreviewAnnotationRect } from "@t3tools/contracts/ipc";

/**
 * A comment on the image, placed in the image's natural pixels. A pin has zero width and height;
 * a whole-image comment covers the image and gets no marker.
 */
export interface ImageComment {
  readonly id: string;
  readonly kind: "pin" | "box" | "image";
  readonly rect: PreviewAnnotationRect;
  readonly text: string;
}

/** The single whole-image comment, typed without placing a marker. */
export const WHOLE_IMAGE_COMMENT_ID = "whole-image";

export function wholeImageComment(text: string, size: ImageSize): ImageComment {
  return {
    id: WHOLE_IMAGE_COMMENT_ID,
    kind: "image",
    rect: { x: 0, y: 0, width: size.width, height: size.height },
    text,
  };
}

/** Comments drawn on the image, numbered in this order. */
export function markedComments(comments: ReadonlyArray<ImageComment>): ReadonlyArray<ImageComment> {
  return comments.filter((comment) => comment.kind !== "image");
}

export interface ImageSize {
  readonly width: number;
  readonly height: number;
}

/** Burned-in marker color: readable on light and dark images, with a white outline. */
export const IMAGE_COMMENT_COLOR = "#ff2d55";
export const IMAGE_COMMENT_FILL = "rgba(255, 45, 85, 0.14)";
export const IMAGE_COMMENT_OUTLINE = "#ffffff";

/** Marker radius in natural pixels, so markers look the same size on screen and in the sent copy. */
export function markerRadius(size: ImageSize): number {
  return Math.min(48, Math.max(10, Math.min(size.width, size.height) * 0.022));
}

/** A drag shorter than this, in natural pixels, drops a pin instead of a box. */
export function minimumBoxSize(size: ImageSize): number {
  return Math.max(6, markerRadius(size) * 0.8);
}

/** Normalizes a drag between two points into a box, clamped to the image. */
export function rectBetween(
  a: { x: number; y: number },
  b: { x: number; y: number },
  size: ImageSize,
): PreviewAnnotationRect {
  const clampX = (value: number) => Math.min(size.width, Math.max(0, value));
  const clampY = (value: number) => Math.min(size.height, Math.max(0, value));
  const x1 = clampX(Math.min(a.x, b.x));
  const y1 = clampY(Math.min(a.y, b.y));
  const x2 = clampX(Math.max(a.x, b.x));
  const y2 = clampY(Math.max(a.y, b.y));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

/** Where a comment's number badge sits: on the pin, or on the box's top-left corner. */
export function badgeCenter(comment: ImageComment): { x: number; y: number } {
  return { x: comment.rect.x, y: comment.rect.y };
}

const percent = (value: number, total: number) => `${Math.round((value / total) * 100)}%`;

/** Plain-language position, so the agent can find the spot without reading the image's pixels. */
export function describeImageCommentPosition(comment: ImageComment, size: ImageSize): string {
  const { x, y, width, height } = comment.rect;
  if (comment.kind === "image") return "whole image";
  if (comment.kind === "pin") {
    return `pin at ${percent(x, size.width)} across, ${percent(y, size.height)} down`;
  }
  return `box from ${percent(x, size.width)} to ${percent(x + width, size.width)} across, ${percent(y, size.height)} to ${percent(y + height, size.height)} down`;
}

const oneLine = (text: string) => text.trim().replace(/\s*\n\s*/g, " ");

/** The whole-image comment first, then the rest numbered like the markers drawn on the sent copy. */
export function formatImageComments(
  comments: ReadonlyArray<ImageComment>,
  size: ImageSize,
): string {
  const wholeImage = comments
    .filter((comment) => comment.kind === "image")
    .map((comment) => `Whole image: ${oneLine(comment.text)}`);
  const marked = markedComments(comments).map(
    (comment, index) =>
      `${index + 1}. ${oneLine(comment.text)} (${describeImageCommentPosition(comment, size)})`,
  );
  return [...wholeImage, ...marked].join("\n");
}

/**
 * The bundle sent with the message. It rides on the preview annotation context, which the server
 * already forwards to agents with its screenshot.
 */
export function imageCommentsAnnotation(input: {
  readonly id: string;
  readonly imageName: string;
  /** Tells the agent what the comments are about; shown as the bundle's page title. */
  readonly title: string;
  readonly imageUrl: string | null;
  readonly comments: ReadonlyArray<ImageComment>;
  readonly size: ImageSize;
  readonly screenshotDataUrl: string;
  readonly createdAt: string;
}): PreviewAnnotationPayload {
  return {
    id: input.id,
    pageUrl: input.imageUrl ?? `image:${input.imageName}`,
    pageTitle: input.title,
    comment: formatImageComments(input.comments, input.size),
    elements: [],
    regions: markedComments(input.comments).map((comment) => ({
      id: comment.id,
      rect: comment.rect,
    })),
    strokes: [],
    styleChanges: [],
    screenshot: {
      dataUrl: input.screenshotDataUrl,
      width: input.size.width,
      height: input.size.height,
      cropRect: { x: 0, y: 0, width: input.size.width, height: input.size.height },
    },
    createdAt: input.createdAt,
  };
}

export function commentedFileName(name: string, mimeType: string): string {
  const base = name.replace(/\.[^./\\]+$/, "") || "image";
  const extension = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/webp" ? "webp" : "png";
  return `${base}-comments.${extension}`;
}

/** Puts a commented image's bundle into the thread's composer. */
export type AddImageComments = (bundle: {
  readonly annotation: PreviewAnnotationPayload;
  readonly file: File;
}) => Promise<void>;
