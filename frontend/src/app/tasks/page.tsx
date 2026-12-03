"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { RequireAuth, useAuth } from "@/lib/auth";
import {
  MAX_GROUP_NAME,
  MAX_GROUP_NOTE,
  MAX_GROUPS,
  MAX_TAGS,
  type TagColor,
  type Task,
  type TaskGroup,
  type TaskTag,
} from "@/lib/types";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  CircleCheckBig,
  FolderPlus,
  Pencil,
  Plus,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { plainText } from "@/lib/richText";
import { RichField } from "@/components/ui/RichText";
import { PageHeader, PageShell } from "@/components/ui/Page";
import { Disclosure } from "@/components/ui/Disclosure";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  TAG_STYLES,
  TagChip,
  TagColorSwatches,
  nextTagColor,
  ChosenTags,
  GroupDot,
  GroupMenuButton,
  TagMenuButton,
  TaskQuickAdd,
  TaskRow,
  MAX_TASK_TITLE,
  MAX_TASK_TITLE_STORED,
  titleIsValid,
  useTasks,
} from "@/components/Tasks";

type SortBy = "date" | "tag" | "group";
const SORT_KEY = "tasks-sort";
/** The groups folded away on this browser, by id. */
const FOLDED_KEY = "tasks-groups-folded";

function savedSort(): SortBy {
  const saved = typeof window !== "undefined" ? localStorage.getItem(SORT_KEY) : null;
  // Groups first until a choice is made: that is what they are for.
  return saved === "date" || saved === "tag" ? saved : "group";
}

function savedFolded(): number[] {
  if (typeof window === "undefined") return [];
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id): id is number => typeof id === "number") : [];
  } catch {
    return [];
  }
}

/**
 * Open tasks bunched by tag, in the order the tags were made: a task sits
 * under its first tag, untagged ones last. Within a bunch the server's order
 * (deadlines first) stays.
 */
function groupByTag(tasks: Task[], tags: TaskTag[]): { tag: TaskTag | null; tasks: Task[] }[] {
  const rank = new Map(tags.map((t, i) => [t.id, i]));
  const first = (task: Task) =>
    task.tags.reduce<TaskTag | null>(
      (best, t) => (best === null || rank.get(t.id)! < rank.get(best.id)! ? t : best),
      null,
    );
  const groups = [...tags, null].map((tag) => ({
    tag,
    tasks: tasks.filter((task) => (first(task)?.id ?? null) === (tag?.id ?? null)),
  }));
  return groups.filter((g) => g.tasks.length > 0);
}

function TasksPage() {
  const { user } = useAuth();
  const enabled = user?.tasksEnabled ?? false;
  const {
    list,
    error,
    setError,
    add,
    update,
    remove,
    clearDone,
    toggleDone,
    setTags,
    addTag,
    updateTag,
    removeTag,
    setGroup,
    addGroup,
    updateGroup,
    removeGroup,
    reorderGroups,
  } = useTasks(enabled);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [filterId, setFilterId] = useState<number | null>(null);
  const [managing, setManaging] = useState(false);
  // Lazy init reads the saved choice on the first client render (the page
  // only renders once signed in, never on the server).
  const [sortBy, setSortBy] = useState<SortBy>(savedSort);
  const changeSort = (next: SortBy) => {
    setSortBy(next);
    localStorage.setItem(SORT_KEY, next);
  };
  const [folded, setFolded] = useState<number[]>(savedFolded);
  const toggleFolded = (id: number) => {
    const next = folded.includes(id) ? folded.filter((x) => x !== id) : [...folded, id];
    setFolded(next);
    localStorage.setItem(FOLDED_KEY, JSON.stringify(next));
  };
  // The group being edited, "new" for the blank form, null when closed.
  const [editingGroup, setEditingGroup] = useState<TaskGroup | "new" | null>(null);

  if (!enabled) return <TasksOff />;
  if (!list) {
    return error ? (
      <PageShell width="form">
        <ErrorNote message={error} onDismiss={() => setError(null)} />
      </PageShell>
    ) : (
      <TasksSkeleton />
    );
  }

  const overdue = list.open.filter((t) => t.dueDate !== null && t.dueDate < list.today).length;
  // A filter on a tag that has since been deleted simply falls away.
  const filter = list.tags.find((t) => t.id === filterId) ?? null;
  const matches = (task: Task) => filter === null || task.tags.some((t) => t.id === filter.id);
  const open = list.open.filter(matches);
  const done = list.done.filter(matches);
  // A view with nothing to sort by falls back to dates.
  const view: SortBy =
    (sortBy === "tag" && list.tags.length === 0) || (sortBy === "group" && list.groups.length === 0)
      ? "date"
      : sortBy;
  const groups =
    view === "tag" ? groupByTag(open, list.tags) : [{ tag: null, tasks: open }];
  const showHeads = groups.length > 1 || (view === "tag" && groups[0]?.tag != null);
  const groupOf = (task: Task) => list.groups.find((g) => g.id === task.groupId) ?? null;

  /** One open task with its actions; in the group view its group goes without saying. */
  const openRow = (task: Task) =>
    editingId === task.id ? (
      <li key={task.id} className="py-2">
        <TaskEditor
          task={task}
          tags={list.tags}
          onCreateTag={addTag}
          onCancel={() => setEditingId(null)}
          onSave={async (title, dueDate, tagIds) => {
            if (await update(task.id, title, dueDate, tagIds)) setEditingId(null);
          }}
        />
      </li>
    ) : (
      <li key={task.id}>
        <TaskRow
          task={task}
          today={list.today}
          group={view === "group" ? null : groupOf(task)}
          onToggle={() => toggleDone(task)}
        >
          <GroupMenuButton
            groups={list.groups}
            selected={task.groupId}
            onChange={(id) => void setGroup(task, id)}
            onCreate={addGroup}
            label={`Move ${plainText(task.title)} to a group`}
            className="btn-icon"
          />
          <TagMenuButton
            tags={list.tags}
            selected={task.tags.map((t) => t.id)}
            onChange={(ids) => void setTags(task, ids)}
            onCreate={addTag}
            label={`Tag ${plainText(task.title)}`}
            className="btn-icon"
          />
          <button
            onClick={() => setEditingId(task.id)}
            aria-label={`Edit ${plainText(task.title)}`}
            className="btn-icon"
          >
            <Pencil size={15} />
          </button>
          <button
            onClick={() => remove(task.id)}
            aria-label={`Delete ${plainText(task.title)}`}
            className="btn-icon hover:text-red-600"
          >
            <Trash2 size={15} />
          </button>
        </TaskRow>
      </li>
    );

  // The group view: every group (those with nothing matching a tag filter
  // left out), then whatever sits in none.
  const sections = list.groups
    .map((group) => ({ group, tasks: open.filter((t) => t.groupId === group.id) }))
    .filter(({ tasks }) => filter === null || tasks.length > 0);
  const loose = open.filter((t) => !list.groups.some((g) => g.id === t.groupId));

  return (
    <PageShell width="form">
      <PageHeader
        title="Tasks"
        subtitle={
          list.open.length === 0
            ? "Nothing waiting on you."
            : `${list.open.length} to get done${overdue > 0 ? ` · ${overdue} overdue` : ""}`
        }
      />

      {error && <ErrorNote message={error} onDismiss={() => setError(null)} />}

      <div className="card p-3">
        <TaskQuickAdd
          onAdd={add}
          tags={list.tags}
          onCreateTag={addTag}
          groups={list.groups}
          onCreateGroup={addGroup}
          autoFocus
        />
      </div>

      <TagFilter
        tags={list.tags}
        hasGroups={list.groups.length > 0}
        value={filter?.id ?? null}
        onChange={setFilterId}
        sortBy={view}
        onSort={changeSort}
        onManage={() => setManaging(true)}
        onNewGroup={() => setEditingGroup("new")}
      />

      <Modal open={editingGroup !== null} onClose={() => setEditingGroup(null)}>
        {editingGroup !== null && (
          <GroupForm
            key={editingGroup === "new" ? "new" : editingGroup.id}
            group={editingGroup === "new" ? null : editingGroup}
            groups={list.groups}
            openCount={
              editingGroup === "new"
                ? 0
                : list.open.filter((t) => t.groupId === editingGroup.id).length
            }
            onSave={async (name, note, color) => {
              const ok =
                editingGroup === "new"
                  ? (await addGroup(name, color, note)) !== null
                  : await updateGroup(editingGroup.id, name, note, color);
              if (ok) {
                setEditingGroup(null);
                if (editingGroup === "new") changeSort("group");
              }
            }}
            onDelete={async (withTasks) => {
              if (editingGroup !== "new" && (await removeGroup(editingGroup.id, withTasks))) {
                setEditingGroup(null);
              }
            }}
            onClose={() => setEditingGroup(null)}
          />
        )}
      </Modal>

      <Modal open={managing} onClose={() => setManaging(false)}>
        <TagManager
          tags={list.tags}
          onCreate={addTag}
          onUpdate={updateTag}
          onRemove={removeTag}
          onClose={() => setManaging(false)}
        />
      </Modal>

      {view === "group" && (sections.length > 0 || open.length > 0) ? (
        <div className="mt-4 space-y-3">
          {sections.map(({ group, tasks }, i) => (
            <GroupSection
              key={group.id}
              group={group}
              onMove={(by) => {
                // Swap with its neighbour on screen; hidden groups keep their place.
                const order = sections.map((s) => s.group.id);
                [order[i], order[i + by]] = [order[i + by], order[i]];
                void reorderGroups(order);
              }}
              first={i === 0}
              last={i === sections.length - 1}
              count={tasks.length}
              overdue={tasks.filter((t) => t.dueDate !== null && t.dueDate < list.today).length}
              folded={folded.includes(group.id)}
              onFold={() => toggleFolded(group.id)}
              onEdit={() => setEditingGroup(group)}
              quickAdd={
                <TaskQuickAdd
                  onAdd={(title, dueDate, tagIds) => add(title, dueDate, tagIds, group.id)}
                  tags={list.tags}
                  onCreateTag={addTag}
                  placeholder={`Add to ${group.name}…`}
                  autoFocus
                />
              }
            >
              {tasks.map(openRow)}
            </GroupSection>
          ))}
          {loose.length > 0 && (
            <section className="card px-4" aria-label="Not in a group">
              <h2 className="flex items-center gap-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
                Not in a group
                <span className="tabular-nums">{loose.length}</span>
              </h2>
              <ul className="divide-y divide-line">{loose.map(openRow)}</ul>
            </section>
          )}
        </div>
      ) : open.length > 0 ? (
        <ul className="card mt-4 divide-y divide-line px-4">
          {groups.flatMap(({ tag, tasks }) => [
            ...(showHeads
              ? [
                  <li
                    key={`head-${tag?.id ?? "none"}`}
                    className="flex items-center gap-2 pb-1.5 pt-3 text-[11px] font-semibold uppercase tracking-wide text-ink-faint"
                  >
                    {tag ? <TagChip tag={tag} className="normal-case tracking-normal" /> : "No tag"}
                    <span className="tabular-nums">{tasks.length}</span>
                  </li>,
                ]
              : []),
            ...tasks.map(openRow),
          ])}
        </ul>
      ) : filter !== null && list.open.length > 0 ? (
        <div className="card mt-4 p-6 text-center text-sm text-ink-soft">
          Nothing open is tagged <TagChip tag={filter} className="align-middle" />.
        </div>
      ) : (
        <div className="card mt-4 p-6 text-center text-sm text-ink-soft">
          <CircleCheckBig size={28} className="mx-auto mb-2 text-emerald-500" />
          All clear. Add something above when it comes to mind.
        </div>
      )}

      {done.length > 0 && (
        <div className="mt-4">
          <Disclosure
            title="Finished"
            count={done.length}
            storageKey="tasks-finished"
            tone="card"
          >
            <ul className="divide-y divide-line">
              {done.map((task) => (
                <li key={task.id}>
                  <TaskRow
                    task={task}
                    today={list.today}
                    group={groupOf(task)}
                    onToggle={() => toggleDone(task)}
                  >
                    <button
                      onClick={() => remove(task.id)}
                      aria-label={`Delete ${plainText(task.title)}`}
                      className="btn-icon hover:text-red-600"
                    >
                      <Trash2 size={15} />
                    </button>
                  </TaskRow>
                </li>
              ))}
            </ul>
            <button onClick={clearDone} className="btn btn-ghost mt-2 w-full text-xs">
              Clear finished tasks
            </button>
          </Disclosure>
        </div>
      )}
    </PageShell>
  );
}

/** Title, deadline and tags, edited in place. */
function TaskEditor({
  task,
  tags,
  onCreateTag,
  onSave,
  onCancel,
}: {
  task: Task;
  tags: TaskTag[];
  onCreateTag: (name: string, color: TagColor) => Promise<TaskTag | null>;
  onSave: (title: string, dueDate: string | null, tagIds: number[]) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [dueDate, setDueDate] = useState(task.dueDate ?? "");
  const [tagIds, setTagIds] = useState(() => task.tags.map((t) => t.id));
  const valid = titleIsValid(title);
  const save = () =>
    valid &&
    onSave(
      title.trim(),
      dueDate || null,
      tagIds.filter((id) => tags.some((t) => t.id === id)),
    );

  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2">
        <RichField
          value={title}
          maxLength={MAX_TASK_TITLE}
          storedMax={MAX_TASK_TITLE_STORED}
          autoFocus
          onChange={setTitle}
          onEnter={save}
          onEscape={onCancel}
          ariaLabel="Task"
        />
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          aria-label="Due by (optional)"
          className="field w-auto shrink-0 tabular-nums"
        />
        <TagMenuButton
          tags={tags}
          selected={tagIds}
          onChange={setTagIds}
          onCreate={onCreateTag}
          label="Tag it"
        />
      </div>
      <ChosenTags tags={tags} selected={tagIds} onChange={setTagIds} />
      <div className="flex gap-2">
        <button onClick={save} disabled={!valid} className="btn btn-primary flex-1">
          Save
        </button>
        <button onClick={onCancel} className="btn btn-ghost">
          Cancel
        </button>
      </div>
    </div>
  );
}

/** One tag at a time narrows both lists; "All" lifts it. */
function TagFilter({
  tags,
  hasGroups,
  value,
  onChange,
  sortBy,
  onSort,
  onManage,
  onNewGroup,
}: {
  tags: TaskTag[];
  hasGroups: boolean;
  value: number | null;
  onChange: (id: number | null) => void;
  sortBy: SortBy;
  onSort: (sortBy: SortBy) => void;
  onManage: () => void;
  onNewGroup: () => void;
}) {
  const views: { value: SortBy; label: ReactNode; title: string }[] = [
    ...(hasGroups
      ? [
          {
            value: "group" as const,
            label: <span className="whitespace-nowrap">By group</span>,
            title: "Each group on its own",
          },
        ]
      : []),
    {
      value: "date",
      label: <span className="whitespace-nowrap">By date</span>,
      title: "Deadlines first",
    },
    ...(tags.length > 0
      ? [
          {
            value: "tag" as const,
            label: <span className="whitespace-nowrap">By tag</span>,
            title: "Grouped under their tags",
          },
        ]
      : []),
  ];
  const chip = (active: boolean) =>
    `inline-flex max-w-40 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
      active ? "bg-ink text-surface" : "bg-surface-sunken text-ink-soft hover:text-ink"
    }`;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-1.5" aria-label="Filter by tag">
      {tags.length > 0 && (
        <button
          type="button"
          aria-pressed={value === null}
          onClick={() => onChange(null)}
          className={chip(value === null)}
        >
          All
        </button>
      )}
      {tags.map((tag) => (
        <button
          key={tag.id}
          type="button"
          aria-pressed={value === tag.id}
          onClick={() => onChange(value === tag.id ? null : tag.id)}
          className={chip(value === tag.id)}
        >
          <span className={`h-2 w-2 shrink-0 rounded-full ${TAG_STYLES[tag.color].dot}`} />
          <span className="truncate">{tag.name}</span>
        </button>
      ))}
      <div className="ml-auto flex items-center gap-1">
        {views.length > 1 && (
          <Segmented
            size="sm"
            ariaLabel="Sort tasks"
            value={sortBy}
            onChange={onSort}
            options={views}
          />
        )}
        <button
          type="button"
          onClick={onNewGroup}
          aria-label="New group"
          title="New group: tasks about the same problem, kept together"
          className={hasGroups ? "btn-icon h-7 w-7 min-h-0" : "btn btn-ghost h-7 min-h-0 px-2 text-xs"}
        >
          <FolderPlus size={14} />
          {!hasGroups && "New group"}
        </button>
        {tags.length > 0 && (
          <button
            type="button"
            onClick={onManage}
            aria-label="Edit tags"
            title="Edit tags"
            className="btn-icon h-7 w-7 min-h-0"
          >
            <Settings2 size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

/** Rename, recolour, delete or add tags; each change is saved as it is made. */
function TagManager({
  tags,
  onCreate,
  onUpdate,
  onRemove,
  onClose,
}: {
  tags: TaskTag[];
  onCreate: (name: string, color: TagColor) => Promise<TaskTag | null>;
  onUpdate: (id: number, name: string, color: TagColor) => Promise<boolean>;
  onRemove: (id: number) => Promise<boolean>;
  onClose: () => void;
}) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">Tags</h2>
        <button onClick={onClose} aria-label="Close" className="btn-icon h-8 w-8 min-h-0">
          <X size={16} />
        </button>
      </div>
      {tags.length === 0 ? (
        <p className="text-sm text-ink-soft">No tags yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {tags.map((tag) => (
            <li key={tag.id} className="py-3">
              <TagEditorRow tag={tag} onUpdate={onUpdate} onRemove={onRemove} />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 border-t border-line pt-3">
        <NewTagForm tags={tags} onCreate={onCreate} />
      </div>
      <p className="mt-3 text-xs text-ink-faint">
        Renaming or recolouring a tag changes it on every task; deleting it takes it off them.
      </p>
    </div>
  );
}

/** Name and colour for a new tag, made from the tags dialog. */
function NewTagForm({
  tags,
  onCreate,
}: {
  tags: TaskTag[];
  onCreate: (name: string, color: TagColor) => Promise<TaskTag | null>;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<TagColor>(() => nextTagColor(tags));
  const [busy, setBusy] = useState(false);
  const full = tags.length >= MAX_TAGS;

  async function create() {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    const tag = await onCreate(trimmed, color);
    setBusy(false);
    if (!tag) return;
    setName("");
    setColor(nextTagColor([...tags, tag]));
  }

  if (full) return <p className="text-xs text-ink-faint">{MAX_TAGS} tags at most.</p>;
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          value={name}
          maxLength={24}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void create();
          }}
          placeholder="New tag"
          aria-label="New tag name"
          className="field min-w-0 flex-1"
        />
        <button
          onClick={() => void create()}
          disabled={busy || !name.trim()}
          className="btn btn-primary shrink-0 px-3"
        >
          Add
        </button>
      </div>
      <TagColorSwatches value={color} onChange={setColor} />
    </div>
  );
}

function TagEditorRow({
  tag,
  onUpdate,
  onRemove,
}: {
  tag: TaskTag;
  onUpdate: (id: number, name: string, color: TagColor) => Promise<boolean>;
  onRemove: (id: number) => Promise<boolean>;
}) {
  const [name, setName] = useState(tag.name);
  const saveName = () => {
    const trimmed = name.trim();
    if (!trimmed) setName(tag.name);
    else if (trimmed !== tag.name) void onUpdate(tag.id, trimmed, tag.color);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className={`h-3 w-3 shrink-0 rounded-full ${TAG_STYLES[tag.color].dot}`} />
        <input
          value={name}
          maxLength={24}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          aria-label={`Name of the ${tag.name} tag`}
          className="field min-w-0 flex-1"
        />
        <button
          onClick={() => {
            if (confirm(`Delete the "${tag.name}" tag? Tasks keep everything else.`)) {
              void onRemove(tag.id);
            }
          }}
          aria-label={`Delete the ${tag.name} tag`}
          className="btn-icon hover:text-red-600"
        >
          <Trash2 size={15} />
        </button>
      </div>
      <TagColorSwatches
        value={tag.color}
        onChange={(color) => {
          if (color !== tag.color) void onUpdate(tag.id, name.trim() || tag.name, color);
        }}
      />
    </div>
  );
}

/**
 * One group as a card: its name, note and count up top, its open tasks
 * below. It folds away to just the header, and adds tasks straight into
 * itself.
 */
function GroupSection({
  group,
  onMove,
  first,
  last,
  count,
  overdue,
  folded,
  onFold,
  onEdit,
  quickAdd,
  children,
}: {
  group: TaskGroup;
  /** -1 moves it up a place, 1 down. */
  onMove: (by: -1 | 1) => void;
  first: boolean;
  last: boolean;
  count: number;
  overdue: number;
  folded: boolean;
  onFold: () => void;
  onEdit: () => void;
  quickAdd: ReactNode;
  children: ReactNode;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <section className="card overflow-hidden" aria-label={group.name}>
      <div className="flex items-center gap-1 pr-2">
        <button
          type="button"
          onClick={onFold}
          aria-expanded={!folded}
          className="flex min-w-0 flex-1 items-center gap-2 px-4 py-3 text-left transition-colors hover:bg-surface-sunken"
        >
          <ChevronDown
            size={16}
            className={`shrink-0 text-ink-faint transition-transform duration-200 ${
              folded ? "-rotate-90" : ""
            }`}
          />
          <GroupDot group={group} size={16} />
          <span className="min-w-0 truncate font-semibold">{group.name}</span>
          <span className="shrink-0 rounded-full bg-surface-sunken px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-ink-soft">
            {count}
          </span>
          {overdue > 0 && (
            <span className="shrink-0 text-[11px] font-medium text-red-600 dark:text-red-400">
              {overdue} overdue
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            setAdding((v) => !v);
            if (folded) onFold();
          }}
          aria-pressed={adding}
          aria-label={`Add a task to ${group.name}`}
          title={`Add a task to ${group.name}`}
          className="btn-icon"
        >
          <Plus size={15} />
        </button>
        {!(first && last) && (
          <>
            <button
              type="button"
              onClick={() => onMove(-1)}
              disabled={first}
              aria-label={`Move ${group.name} up`}
              title="Move up"
              className="btn-icon disabled:opacity-30"
            >
              <ArrowUp size={15} />
            </button>
            <button
              type="button"
              onClick={() => onMove(1)}
              disabled={last}
              aria-label={`Move ${group.name} down`}
              title="Move down"
              className="btn-icon disabled:opacity-30"
            >
              <ArrowDown size={15} />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit the ${group.name} group`}
          title="Edit the group"
          className="btn-icon"
        >
          <Pencil size={15} />
        </button>
      </div>
      {!folded && (
        <div className="border-t border-line px-4">
          {group.note && (
            <p className="whitespace-pre-line pt-2 text-xs text-ink-soft">{group.note}</p>
          )}
          {adding && <div className="pt-3">{quickAdd}</div>}
          {count > 0 ? (
            <ul className="divide-y divide-line">{children}</ul>
          ) : (
            !adding && (
              <p className="py-3 text-sm text-ink-faint">
                Nothing left to do here.{" "}
                <button onClick={() => setAdding(true)} className="font-medium text-ink-soft hover:text-ink">
                  Add a task
                </button>
              </p>
            )
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Name, note and colour of a group, new or saved. Deleting asks what to do
 * with its open tasks: keep them on the list, or let them go with it.
 */
function GroupForm({
  group,
  groups,
  openCount,
  onSave,
  onDelete,
  onClose,
}: {
  group: TaskGroup | null;
  groups: TaskGroup[];
  openCount: number;
  onSave: (name: string, note: string | null, color: TagColor) => Promise<void>;
  onDelete: (withTasks: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(group?.name ?? "");
  const [note, setNote] = useState(group?.note ?? "");
  const [color, setColor] = useState<TagColor>(() => group?.color ?? nextTagColor(groups));
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const full = group === null && groups.length >= MAX_GROUPS;
  const valid = name.trim().length > 0 && !full;

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    await action();
    setBusy(false);
  }
  const save = () => valid && void run(() => onSave(name.trim(), note.trim() || null, color));

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">{group ? "Edit group" : "New group"}</h2>
        <button onClick={onClose} aria-label="Close" className="btn-icon h-8 w-8 min-h-0">
          <X size={16} />
        </button>
      </div>
      {group === null && (
        <p className="mb-3 text-xs text-ink-soft">
          Gather the tasks that belong to the same problem, so that when you take it on
          everything it needs is in one place. A task sits in one group at most.
        </p>
      )}
      <div className="space-y-3">
        <input
          value={name}
          maxLength={MAX_GROUP_NAME}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
          }}
          placeholder="Name, e.g. Move flat"
          aria-label="Group name"
          className="field"
        />
        <textarea
          value={note}
          maxLength={MAX_GROUP_NOTE}
          rows={3}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What it is about (optional)"
          aria-label="Note"
          className="field h-auto py-2"
        />
        <TagColorSwatches value={color} onChange={setColor} />
      </div>
      {full && <p className="mt-3 text-xs text-ink-faint">{MAX_GROUPS} groups at most.</p>}
      <div className="mt-4 flex gap-2">
        <button onClick={save} disabled={!valid || busy} className="btn btn-primary flex-1">
          {group ? "Save" : "Create group"}
        </button>
        {group && !deleting && (
          <button
            onClick={() => setDeleting(true)}
            className="btn btn-ghost text-red-600 dark:text-red-400"
          >
            <Trash2 size={15} />
            Delete
          </button>
        )}
      </div>
      {group && deleting && (
        <div className="mt-3 rounded-lg border border-line p-3">
          <p className="text-sm">
            Delete <span className="font-medium">{group.name}</span>?
            {openCount > 0 &&
              ` It still holds ${openCount} open task${openCount === 1 ? "" : "s"}.`}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              onClick={() => void run(() => onDelete(false))}
              disabled={busy}
              className="btn btn-ghost text-xs"
            >
              {openCount > 0 ? "Delete, keep its tasks" : "Delete"}
            </button>
            {openCount > 0 && (
              <button
                onClick={() => void run(() => onDelete(true))}
                disabled={busy}
                className="btn btn-ghost text-xs text-red-600 dark:text-red-400"
              >
                Delete with its tasks
              </button>
            )}
            <button onClick={() => setDeleting(false)} className="btn btn-ghost text-xs">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ErrorNote({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <p className="mb-4 flex items-center justify-between gap-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
      {message}
      <button onClick={onDismiss} aria-label="Dismiss">
        <X size={14} />
      </button>
    </p>
  );
}

function TasksSkeleton() {
  return (
    <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-4 sm:px-6" role="status" aria-label="Loading">
      <Skeleton className="h-7 w-32" />
      <Skeleton className="mt-2 h-4 w-48" />
      <Skeleton className="mt-5 h-12 w-full" />
      <div className="mt-4 space-y-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}

/** Reached with the setting off — explain, then point at the switch. */
function TasksOff() {
  return (
    <div className="mx-auto w-full max-w-md flex-1 p-4">
      <div className="card mt-8 p-6 text-center">
        <CircleCheckBig size={32} className="mx-auto text-amber-600" />
        <h1 className="mt-3 font-semibold">Tasks are off</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Turn them on to keep a list of one-off things to get done, and pull them
          straight into your daily plan.
        </p>
        <Link href="/settings" className="btn btn-primary mt-4">
          Open settings
        </Link>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <RequireAuth>
      <TasksPage />
    </RequireAuth>
  );
}
