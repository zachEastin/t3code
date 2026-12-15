import { createCanvas, readImageColorSpace } from "../../lib/imageCanvas";
import { encodeCanvas } from "../../lib/imageCompression";
import {
  badgeCenter,
  commentedFileName,
  markedComments,
  IMAGE_COMMENT_COLOR,
  IMAGE_COMMENT_FILL,
  IMAGE_COMMENT_OUTLINE,
  type ImageComment,
  type ImageSize,
  markerRadius,
} from "./imageComments.logic";

type Context2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function drawBadge(
  context: Context2D,
  center: { x: number; y: number },
  label: string,
  radius: number,
) {
  context.beginPath();
  context.arc(center.x, center.y, radius, 0, Math.PI * 2);
  context.fillStyle = IMAGE_COMMENT_COLOR;
  context.fill();
  context.lineWidth = Math.max(2, radius * 0.18);
  context.strokeStyle = IMAGE_COMMENT_OUTLINE;
  context.stroke();
  context.fillStyle = IMAGE_COMMENT_OUTLINE;
  context.font = `700 ${Math.round(radius * (label.length > 1 ? 0.95 : 1.15))}px system-ui, -apple-system, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.direction = "ltr";
  context.fillText(label, center.x, center.y + radius * 0.06);
}

/** Draws a box's outline; its badge is drawn afterwards so every number stays on top. */
function drawBox(context: Context2D, comment: ImageComment, radius: number) {
  const { x, y, width, height } = comment.rect;
  context.fillStyle = IMAGE_COMMENT_FILL;
  context.fillRect(x, y, width, height);
  const line = Math.max(2, radius * 0.22);
  context.lineJoin = "round";
  context.lineWidth = line + Math.max(2, line * 0.6);
  context.strokeStyle = IMAGE_COMMENT_OUTLINE;
  context.strokeRect(x, y, width, height);
  context.lineWidth = line;
  context.strokeStyle = IMAGE_COMMENT_COLOR;
  context.strokeRect(x, y, width, height);
}

/** A copy of the image with each comment's numbered marker burned in, at the image's own size. */
export async function renderCommentedImage(
  file: File,
  comments: ReadonlyArray<ImageComment>,
  viewSize: ImageSize,
): Promise<{ file: File; size: ImageSize } | null> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(
    () => null,
  );
  if (!bitmap) return null;
  try {
    const colorSpace = await readImageColorSpace(file);
    const surface = createCanvas(bitmap.width, bitmap.height, colorSpace);
    if (!surface) return null;
    const { context } = surface;
    context.drawImage(bitmap, 0, 0);
    // Comments are placed in the size the viewer reported, which can differ from the decoded size.
    context.scale(bitmap.width / viewSize.width, bitmap.height / viewSize.height);
    const radius = markerRadius(viewSize);
    for (const comment of comments) if (comment.kind === "box") drawBox(context, comment, radius);
    markedComments(comments).forEach((comment, index) =>
      drawBadge(context, badgeCenter(comment), String(index + 1), radius),
    );
    const mimeType =
      file.type === "image/jpeg" || file.type === "image/webp" ? file.type : "image/png";
    const blob = await encodeCanvas(surface.canvas, colorSpace, 0.92, mimeType);
    if (!blob) return null;
    return {
      file: new File([blob], commentedFileName(file.name, mimeType), {
        type: mimeType,
        lastModified: Date.now(),
      }),
      size: { width: bitmap.width, height: bitmap.height },
    };
  } finally {
    bitmap.close();
  }
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () =>
      reject(reader.error ?? new Error("Could not read image")),
    );
    reader.readAsDataURL(file);
  });
}
