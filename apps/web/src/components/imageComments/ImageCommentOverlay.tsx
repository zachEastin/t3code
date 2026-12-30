import { part, plural, useGT } from "gt-react";
import { MessageSquarePlusIcon, Trash2Icon } from "lucide-react";
import { type PointerEvent, use, useEffect, useRef, useState } from "react";

import { ZoomableImageNaturalSize } from "../chat/ZoomableImage";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import {
  badgeCenter,
  IMAGE_COMMENT_COLOR,
  IMAGE_COMMENT_FILL,
  IMAGE_COMMENT_OUTLINE,
  type ImageComment,
  type ImageSize,
  markedComments,
  markerRadius,
  minimumBoxSize,
  rectBetween,
  WHOLE_IMAGE_COMMENT_ID,
  wholeImageComment,
} from "./imageComments.logic";

interface Draft {
  readonly id: string;
  /** A new comment is dropped if it is left empty. */
  readonly isNew: boolean;
  readonly text: string;
}

/** Whether a key press would type into a focused field. */
function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest("input, textarea, select") !== null)
  );
}

/**
 * Click to drop a numbered pin, or drag to draw a box; each gets its own comment. Typing anywhere
 * else writes a comment on the whole image. Covers the image at its fitted size, in the image's
 * natural pixel space.
 */
export function ImageCommentOverlay({
  imageName,
  comments,
  onCommentsChange,
  onSubmit,
  onCancel,
  submitting,
  failed,
  added,
  canMoveOn,
}: {
  readonly imageName: string;
  readonly comments: ReadonlyArray<ImageComment>;
  readonly onCommentsChange: (comments: ReadonlyArray<ImageComment>) => void;
  /** Gets the comments with text, in marker order. */
  readonly onSubmit: (comments: ReadonlyArray<ImageComment>, size: ImageSize) => void;
  readonly onCancel: () => void;
  readonly submitting: boolean;
  readonly failed: boolean;
  /** The last comments went to the composer; nothing new has been placed since. */
  readonly added: boolean;
  /** There are other images to go on to. */
  readonly canMoveOn: boolean;
}) {
  const gt = useGT();
  const size = use(ZoomableImageNaturalSize);
  const dragRef = useRef<{ pointerId: number; start: { x: number; y: number } } | null>(null);
  const nextIdRef = useRef(0);
  const [dragRect, setDragRect] = useState<ImageComment["rect"] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const radius = markerRadius(size);
  const note = comments.find((comment) => comment.kind === "image")?.text ?? "";

  const setNote = (text: string) => {
    const others = comments.filter((comment) => comment.id !== WHOLE_IMAGE_COMMENT_ID);
    onCommentsChange(text ? [wholeImageComment(text, size), ...others] : others);
  };

  // Typing with no comment open starts the whole-image comment; focusing during keydown lets the
  // key land in the field.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- document keydown listener held while comment mode is mounted
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (draft || submitting || event.defaultPrevented || event.isComposing) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1) return;
      if (isTypingTarget(event.target)) return;
      noteRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [draft, submitting]);

  const toImagePoint = (event: PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) / bounds.width) * size.width,
      y: ((event.clientY - bounds.top) / bounds.height) * size.height,
    };
  };

  /** Saves the open comment, or drops it when a new one was left empty. */
  const commitDraft = (current = draft) => {
    if (!current) return comments;
    const text = current.text.trim();
    const next = text
      ? comments.map((comment) => (comment.id === current.id ? { ...comment, text } : comment))
      : current.isNew
        ? comments.filter((comment) => comment.id !== current.id)
        : comments;
    onCommentsChange(next);
    setDraft(null);
    return next;
  };

  const cancelDraft = () => {
    if (draft?.isNew) onCommentsChange(comments.filter((comment) => comment.id !== draft.id));
    setDraft(null);
  };

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || submitting) return;
    // A click on an existing marker opens its comment instead of starting a new one.
    const markerId = (event.target as Element)
      .closest("[data-comment-id]")
      ?.getAttribute("data-comment-id");
    const base = draft ? commitDraft() : comments;
    if (markerId) {
      const comment = base.find((entry) => entry.id === markerId);
      if (comment) setDraft({ id: comment.id, isNew: false, text: comment.text });
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, start: toImagePoint(event) };
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const rect = rectBetween(drag.start, toImagePoint(event), size);
    const min = minimumBoxSize(size);
    setDragRect(rect.width >= min || rect.height >= min ? rect : null);
  };

  const finishDrag = (event: PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (event.type === "pointercancel") {
      setDragRect(null);
      return;
    }
    const point = toImagePoint(event);
    const id = `comment-${++nextIdRef.current}`;
    const comment: ImageComment = dragRect
      ? { id, kind: "box", rect: dragRect, text: "" }
      : { id, kind: "pin", rect: rectBetween(point, point, size), text: "" };
    setDragRect(null);
    onCommentsChange([...comments, comment]);
    setDraft({ id, isNew: true, text: "" });
  };

  const draftComment = draft ? comments.find((comment) => comment.id === draft.id) : undefined;
  const markers = markedComments(comments);
  const draftIndex = draftComment ? markers.indexOf(draftComment) : -1;
  const saved = markers.filter((comment) => comment.text.trim() || comment.id === draft?.id);
  const commentCount = comments.filter((comment) => comment.text.trim()).length;

  return (
    <>
      <svg
        viewBox={`0 0 ${size.width} ${size.height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={gt`Comment on ${{ name: imageName }}`}
        className="absolute inset-0 size-full cursor-crosshair touch-none rounded-lg"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        {saved.map((comment) =>
          comment.kind === "box" ? (
            <rect
              key={`box:${comment.id}`}
              x={comment.rect.x}
              y={comment.rect.y}
              width={comment.rect.width}
              height={comment.rect.height}
              fill={IMAGE_COMMENT_FILL}
              stroke={IMAGE_COMMENT_COLOR}
              strokeWidth={Math.max(2, radius * 0.22)}
              vectorEffect="non-scaling-stroke"
            />
          ) : null,
        )}
        {dragRect ? (
          <rect
            {...dragRect}
            fill={IMAGE_COMMENT_FILL}
            stroke={IMAGE_COMMENT_COLOR}
            strokeDasharray="6 4"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        {saved.map((comment) => {
          const center = badgeCenter(comment);
          const number = markers.indexOf(comment) + 1;
          return (
            <g
              key={`badge:${comment.id}`}
              data-comment-id={comment.id}
              className="cursor-pointer"
              aria-label={gt`Comment ${number}: ${comment.text}`}
            >
              <circle
                cx={center.x}
                cy={center.y}
                r={radius}
                fill={IMAGE_COMMENT_COLOR}
                stroke={IMAGE_COMMENT_OUTLINE}
                strokeWidth={Math.max(2, radius * 0.18)}
              />
              <text
                x={center.x}
                y={center.y + radius * 0.06}
                fill={IMAGE_COMMENT_OUTLINE}
                fontSize={radius * (number > 9 ? 0.95 : 1.15)}
                fontWeight={700}
                textAnchor="middle"
                dominantBaseline="middle"
                className="pointer-events-none select-none"
              >
                {number}
              </text>
            </g>
          );
        })}
      </svg>

      {draft && draftComment ? (
        <div
          className="absolute z-10 flex w-64 flex-col gap-1.5 rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
          style={{
            left: `clamp(0px, calc(${(badgeCenter(draftComment).x / size.width) * 100}% - 1rem), calc(100% - 16rem))`,
            ...(badgeCenter(draftComment).y > size.height * 0.6
              ? {
                  bottom: `calc(${(1 - badgeCenter(draftComment).y / size.height) * 100}% + 1.5rem)`,
                }
              : {
                  top: `calc(${(badgeCenter(draftComment).y / size.height) * 100}% + 1.5rem)`,
                }),
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <Textarea
            ref={(element) => element?.focus({ preventScroll: true })}
            size="sm"
            aria-label={gt`Comment ${draftIndex + 1}`}
            placeholder={gt`Comment ${draftIndex + 1}…`}
            value={draft.text}
            onChange={(event) => setDraft({ ...draft, text: event.target.value })}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === "Escape") {
                event.preventDefault();
                cancelDraft();
              } else if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                commitDraft();
              }
            }}
          />
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="xs"
              aria-label={gt`Delete comment ${draftIndex + 1}`}
              onClick={() => {
                onCommentsChange(comments.filter((comment) => comment.id !== draft.id));
                setDraft(null);
              }}
            >
              <Trash2Icon />
            </Button>
            <span className="me-auto text-2xs text-muted-foreground">{gt`Enter to save`}</span>
            <Button size="xs" onClick={() => commitDraft()}>
              {gt`Save`}
            </Button>
          </div>
        </div>
      ) : null}

      {/* Floats above the image and takes no layout space, like the drawing toolbar. */}
      <div className="absolute bottom-full left-1/2 z-10 mb-2 flex w-[min(32rem,calc(100vw-7rem))] -translate-x-1/2 flex-col gap-1 rounded-lg border border-border bg-popover/95 p-1 text-popover-foreground shadow-lg backdrop-blur-xl">
        <Textarea
          ref={noteRef}
          size="sm"
          rows={1}
          aria-label={gt`Comment on the whole image`}
          placeholder={gt`Type to comment on the whole image…`}
          value={note}
          disabled={submitting}
          onChange={(event) => setNote(event.target.value)}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Escape" || (event.key === "Enter" && !event.shiftKey)) {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
        />
        <div className="flex flex-wrap items-center justify-end gap-1">
          <span
            className="me-auto px-2 text-xs text-muted-foreground"
            aria-live="polite"
            aria-atomic="true"
          >
            {added && commentCount === 0
              ? canMoveOn
                ? gt`Added to your message. Use the arrows to go to the next image.`
                : gt`Added to your message.`
              : commentCount === 0
                ? gt`Click to pin, drag to box an area, or just type`
                : gt`${plural(
                    { count: commentCount },
                    {
                      one: part`${{ count: commentCount }} comment`,
                      other: part`${{ count: commentCount }} comments`,
                    },
                  )}`}
          </span>
          <Button
            // Moving to the next image replaces this toolbar once that image loads, and focus falls
            // back to the dialog itself; take it, like adding does, so every image behaves alike.
            ref={(element) => {
              const active = element?.ownerDocument.activeElement;
              if (
                element &&
                (active == null ||
                  active === element.ownerDocument.body ||
                  active.getAttribute("role") === "dialog")
              ) {
                element.focus({ preventScroll: true });
              }
            }}
            data-image-comment-exit=""
            variant="ghost"
            size="sm"
            onClick={onCancel}
            disabled={submitting}
          >
            {added && commentCount === 0 ? gt`Done` : gt`Cancel`}
          </Button>
          <Button
            size="sm"
            disabled={submitting || commentCount === 0}
            onClick={() => {
              const next = commitDraft().filter((comment) => comment.text.trim());
              if (next.length > 0) onSubmit(next, size);
            }}
          >
            <MessageSquarePlusIcon />
            {gt`Add to message`}
          </Button>
        </div>
        {failed ? (
          <p role="alert" className="px-2 pb-1 text-center text-xs text-destructive">
            {gt`The comments could not be added. Try again or cancel.`}
          </p>
        ) : null}
      </div>
    </>
  );
}
