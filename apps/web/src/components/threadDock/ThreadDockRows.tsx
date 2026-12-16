import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useNavigate, useParams } from "@tanstack/react-router";
import {
  AlarmClockIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDotDashedIcon,
  LoaderCircleIcon,
  MessageCircleQuestionIcon,
  ShieldQuestionIcon,
  UnplugIcon,
  UserRoundIcon,
  XIcon,
} from "lucide-react";
import { useGT } from "gt-react";

import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";

import { useNowMinute } from "../../hooks/useNowMinute";
import { useProject } from "../../state/entities";
import { ProjectFavicon } from "../ProjectFavicon";
import { useThreadDockStore } from "../../threadDockStore";
import { buildThreadRouteParams } from "../../threadRoutes";
import { formatRelativeTimeLabel } from "../../timestampFormat";
import { startDockThreadDrag } from "./threadDockDrag";
import type { ThreadDockTabModel, ThreadDockThread } from "./threadDockModel";
import { ThreadDockWorkingSection } from "./ThreadDockWorking";

/** Needs-you count, then unread-done count; nothing when both are zero. */
export function ThreadDockBadges(props: {
  readonly needsYouCount: number;
  readonly unreadCount: number;
  readonly className?: string;
}) {
  const gt = useGT();
  if (props.needsYouCount === 0 && props.unreadCount === 0) return null;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1", props.className)}>
      {props.needsYouCount > 0 ? (
        <span
          aria-label={gt`${{ count: props.needsYouCount }} waiting on you`}
          className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-3xs font-semibold leading-none text-primary-foreground tabular-nums"
        >
          {props.needsYouCount}
        </span>
      ) : null}
      {props.unreadCount > 0 ? (
        <span
          aria-label={gt`${{ count: props.unreadCount }} unread`}
          className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-success/12 px-1 text-3xs font-semibold leading-none text-success-foreground tabular-nums dark:bg-success/20"
        >
          {props.unreadCount}
        </span>
      ) : null}
    </span>
  );
}

function StatusIcon({ entry }: { entry: ThreadDockThread }) {
  const status = entry.status;
  const [Icon, className] =
    status === "approval"
      ? [ShieldQuestionIcon, "text-warning-foreground"]
      : status === "input"
        ? [MessageCircleQuestionIcon, "text-info-foreground"]
        : status === "request"
          ? [UserRoundIcon, "text-guest-foreground"]
          : status === "failed" || status === "limited"
            ? [
                CircleAlertIcon,
                status === "failed" ? "text-error-foreground" : "text-warning-foreground",
              ]
            : status === "connecting" || status === "reconnecting" || status === "offline"
              ? [UnplugIcon, "text-muted-foreground"]
              : status === "working" || status === "preparing"
                ? [LoaderCircleIcon, "animate-spin text-muted-foreground"]
                : status === "waiting"
                  ? [CircleDotDashedIcon, "text-muted-foreground"]
                  : entry.unread
                    ? [CircleCheckIcon, "text-success-foreground"]
                    : entry.thread.snoozedAt != null
                      ? [AlarmClockIcon, "text-muted-foreground/70"]
                      : [CircleCheckIcon, "text-muted-foreground/50"];
  return <Icon aria-hidden className={cn("size-3.5 shrink-0", className)} />;
}

function ThreadDockRow(props: { readonly entry: ThreadDockThread; readonly onOpen?: () => void }) {
  const { entry } = props;
  const gt = useGT();
  const navigate = useNavigate();
  const params = useParams({ strict: false }) as { environmentId?: string; threadId?: string };
  const nowMinute = useNowMinute();
  const unassign = useThreadDockStore((state) => state.unassignThreads);
  const project = useProject(scopeProjectRef(entry.thread.environmentId, entry.thread.projectId));
  const ref = scopeThreadRef(entry.thread.environmentId, entry.thread.id);
  const isRoute =
    params.environmentId === entry.thread.environmentId && params.threadId === entry.thread.id;
  const title = entry.thread.title.trim() || gt`Untitled thread`;
  const time = formatRelativeTimeLabel(entry.activityAt, Date.parse(nowMinute));
  const quiet = !entry.needsYou && !entry.unread && !isRoute;

  return (
    <div
      role="button"
      tabIndex={0}
      data-thread-dock-row=""
      data-thread-dock-key={entry.key}
      aria-current={isRoute ? "page" : undefined}
      className={cn(
        "group/dock-row relative flex h-8 w-full min-w-0 cursor-pointer select-none items-center gap-2 rounded-md px-2 text-left text-sm outline-none transition-colors",
        "hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        isRoute ? "bg-accent text-foreground" : "text-foreground",
      )}
      onPointerDown={(event) => {
        if ((event.target as HTMLElement).closest("[data-dock-row-action]")) return;
        startDockThreadDrag(event.nativeEvent, ref, title);
      }}
      onClick={() => {
        props.onOpen?.();
        void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        props.onOpen?.();
        void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
      }}
    >
      <StatusIcon entry={entry} />
      <span
        className={cn("min-w-0 flex-1 truncate", quiet ? "text-muted-foreground" : "font-medium")}
        dir={textDirection(title)}
      >
        {title}
      </span>
      {project ? (
        <span className="flex max-w-[40%] min-w-0 shrink-0 items-center gap-1 text-xs text-muted-foreground/70">
          <ProjectFavicon project={project} className="size-3.5 shrink-0" defer />
          <span className="min-w-0 truncate">{project.title}</span>
        </span>
      ) : null}
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground/70 group-hover/dock-row:hidden">
        {time}
      </span>
      <button
        type="button"
        data-dock-row-action=""
        aria-label={gt`Return to thread list`}
        className="hidden size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground group-hover/dock-row:inline-flex"
        onClick={(event) => {
          event.stopPropagation();
          unassign([entry.key]);
        }}
      >
        <XIcon className="size-3" />
      </button>
    </div>
  );
}

export function ThreadDockThreadList(props: {
  readonly model: ThreadDockTabModel;
  readonly onOpen?: () => void;
  readonly className?: string;
}) {
  const gt = useGT();
  const working = (
    <ThreadDockWorkingSection
      count={props.model.working.length}
      renderRows={() =>
        props.model.working.map((entry) => (
          <ThreadDockRow
            key={entry.key}
            entry={entry}
            {...(props.onOpen ? { onOpen: props.onOpen } : {})}
          />
        ))
      }
    />
  );
  if (props.model.threads.length === 0 && props.model.working.length === 0) {
    return (
      <div
        className={cn(
          "flex h-full min-h-16 flex-col items-center justify-center gap-1 px-4 text-center text-xs text-muted-foreground/70",
          props.className,
        )}
      >
        <span>{gt`Nothing needs you here.`}</span>
        <span className="text-muted-foreground/50">
          {gt`Drag threads from the sidebar onto a tab. Snoozed and settled ones wait in the sidebar.`}
        </span>
      </div>
    );
  }
  return (
    <div className={cn("flex min-h-full flex-col gap-px", props.className)}>
      {props.model.threads.map((entry) => (
        <ThreadDockRow
          key={entry.key}
          entry={entry}
          {...(props.onOpen ? { onOpen: props.onOpen } : {})}
        />
      ))}
      {working}
    </div>
  );
}
