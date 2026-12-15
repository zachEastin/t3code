import { threadGroups } from "@t3tools/client-runtime/state/thread-groups";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import { T, useGT } from "gt-react";
import { ListFilterIcon, PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { useProjects, useQuietThreadShells } from "../../state/entities";
import {
  newThreadDockRuleId,
  useThreadDockStore,
  type ThreadDockRule,
  type ThreadDockTab,
} from "../../threadDockStore";
import { ProjectFavicon } from "../ProjectFavicon";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import {
  compileTitlePattern,
  isEmptyRule,
  threadDockKey,
  threadMatchesRule,
} from "./threadDockRules";

const ANY = "any";

function emptyRule(): ThreadDockRule {
  return {
    id: newThreadDockRuleId(),
    projectKey: null,
    groupId: null,
    groupName: null,
    titlePattern: "",
  };
}

/** Edits a tab's auto-sort rules. */
export function ThreadDockRulesDialog(props: {
  readonly tab: ThreadDockTab;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const setTabRules = useThreadDockStore((state) => state.setTabRules);
  const sidebarThreadKeys = useThreadDockStore((state) => state.sidebarThreadKeys);
  const releaseSidebarThreads = useThreadDockStore((state) => state.releaseSidebarThreads);
  const projects = useProjects();
  const shells = useQuietThreadShells();
  const visible = filterVisibleThreadListThreads(shells);
  const groups = [...threadGroups(visible).values()].map((members) => members[0]!.group!);
  // Most used first: the projects with the most threads, then by name.
  const threadCountByProject = new Map<string, number>();
  for (const thread of visible) {
    const key = `${thread.environmentId}:${thread.projectId}`;
    threadCountByProject.set(key, (threadCountByProject.get(key) ?? 0) + 1);
  }
  const sortedProjects = projects.toSorted(
    (a, b) =>
      (threadCountByProject.get(`${b.environmentId}:${b.id}`) ?? 0) -
        (threadCountByProject.get(`${a.environmentId}:${a.id}`) ?? 0) ||
      a.title.localeCompare(b.title),
  );
  const [rules, setRules] = useState<ReadonlyArray<ThreadDockRule>>(() =>
    props.tab.rules && props.tab.rules.length > 0 ? props.tab.rules : [emptyRule()],
  );

  const update = (id: string, patch: Partial<ThreadDockRule>) =>
    setRules((current) => current.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)));

  const matching = visible.filter((thread) =>
    rules.some((rule) => threadMatchesRule(thread, rule)),
  );
  const movedOut = matching
    .map((thread) => threadDockKey(thread))
    .filter((key) => sidebarThreadKeys[key]);
  const invalid = rules.some(
    (rule) => rule.titlePattern.trim() !== "" && !compileTitlePattern(rule.titlePattern.trim()),
  );

  const save = () => {
    if (invalid) return;
    setTabRules(
      props.tab.id,
      rules.filter((rule) => !isEmptyRule(rule)),
    );
    props.onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogPopup className="sm:max-w-xl">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <span className="flex items-center gap-2">
                <ListFilterIcon className="size-4" />
                {gt`Auto-sort into ${{ name: props.tab.name }}`}
              </span>
            </DialogTitle>
            <DialogDescription>
              <T>
                Threads matching any rule land in this tab. Within a rule, every field you set must
                match. Threads you drag in or out by hand stay where you put them.
              </T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-2">
              {rules.map((rule) => {
                const pattern = rule.titlePattern.trim();
                const badPattern = pattern !== "" && !compileTitlePattern(pattern);
                const knownGroup = groups.some((group) => group.id === rule.groupId);
                return (
                  <div key={rule.id} className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <Select
                        value={rule.projectKey ?? ANY}
                        onValueChange={(value) =>
                          update(rule.id, {
                            projectKey: value === null || value === ANY ? null : value,
                          })
                        }
                      >
                        <SelectTrigger aria-label={gt`Project`} className="w-40 shrink-0" size="sm">
                          <SelectValue>
                            {(value: string) => {
                              if (value === ANY) return gt`Any project`;
                              const project = projects.find(
                                (candidate) =>
                                  `${candidate.environmentId}:${candidate.id}` === value,
                              );
                              return project ? (
                                <span className="flex min-w-0 items-center gap-1.5">
                                  <ProjectFavicon project={project} className="size-3.5 shrink-0" />
                                  <span className="truncate">{project.title}</span>
                                </span>
                              ) : (
                                gt`Missing project`
                              );
                            }}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectPopup>
                          <SelectItem value={ANY}>
                            <T>Any project</T>
                          </SelectItem>
                          {sortedProjects.map((project) => (
                            <SelectItem
                              key={`${project.environmentId}:${project.id}`}
                              value={`${project.environmentId}:${project.id}`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <ProjectFavicon
                                  project={project}
                                  className="size-4 shrink-0"
                                  defer
                                />
                                <span className="truncate">{project.title}</span>
                              </span>
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                      {groups.length > 0 || rule.groupId !== null ? (
                        <Select
                          value={rule.groupId ?? ANY}
                          onValueChange={(value) => {
                            const group = groups.find((candidate) => candidate.id === value);
                            update(rule.id, {
                              groupId: group?.id ?? null,
                              groupName: group?.name ?? null,
                            });
                          }}
                        >
                          <SelectTrigger aria-label={gt`Group`} className="w-36 shrink-0" size="sm">
                            <SelectValue>
                              {(value: string) =>
                                value === ANY
                                  ? gt`Any group`
                                  : (groups.find((group) => group.id === value)?.name ??
                                    rule.groupName ??
                                    gt`Missing group`)
                              }
                            </SelectValue>
                          </SelectTrigger>
                          <SelectPopup>
                            <SelectItem value={ANY}>
                              <T>Any group</T>
                            </SelectItem>
                            {rule.groupId !== null && !knownGroup ? (
                              <SelectItem value={rule.groupId}>
                                {rule.groupName ?? gt`Missing group`}
                              </SelectItem>
                            ) : null}
                            {groups.map((group) => (
                              <SelectItem key={group.id} value={group.id}>
                                {group.name}
                              </SelectItem>
                            ))}
                          </SelectPopup>
                        </Select>
                      ) : null}
                      <Input
                        aria-label={gt`Title pattern`}
                        aria-invalid={badPattern || undefined}
                        placeholder={gt`Title matches (regex)`}
                        value={rule.titlePattern}
                        size="sm"
                        className="min-w-0 flex-1"
                        onChange={(event) => update(rule.id, { titlePattern: event.target.value })}
                      />
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost-muted"
                        aria-label={gt`Remove rule`}
                        onClick={() =>
                          setRules((current) => current.filter((other) => other.id !== rule.id))
                        }
                      >
                        <XIcon />
                      </Button>
                    </div>
                    {badPattern ? (
                      <p className="text-xs text-destructive-foreground">
                        <T>That isn't a valid regular expression.</T>
                      </p>
                    ) : null}
                  </div>
                );
              })}
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost-muted"
                  onClick={() => setRules((current) => [...current, emptyRule()])}
                >
                  <PlusIcon />
                  <T>Add rule</T>
                </Button>
                <span className="ml-auto text-xs text-muted-foreground">
                  {gt`${{ count: matching.length }} matching threads`}
                </span>
              </div>
              {movedOut.length > 0 ? (
                <div className="flex items-center gap-2 rounded-md bg-muted/50 px-2 py-1.5 text-xs text-muted-foreground">
                  <span className="min-w-0 flex-1">
                    {gt`${{ count: movedOut.length }} matching threads stay in the sidebar because you moved them there.`}
                  </span>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => releaseSidebarThreads(movedOut)}
                  >
                    <T>Sort them too</T>
                  </Button>
                </div>
              ) : null}
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={props.onClose}>
              <T>Cancel</T>
            </Button>
            <Button type="submit" disabled={invalid}>
              <T>Save</T>
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
