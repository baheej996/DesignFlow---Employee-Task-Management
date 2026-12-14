import { getTaskText, type TaskItem } from "@/lib/types";

/**
 * A task's work title in bold with its description below it. Tasks with only
 * one of the two show just that one, as plain text.
 */
export function TaskText({
  task,
  clampDescription = false,
}: {
  task: Pick<TaskItem, "title" | "description">;
  /** Shorten a long description to two lines (compact panels). */
  clampDescription?: boolean;
}) {
  const title = task.title?.trim();
  const description = task.description.trim();
  if (!title || !description) return <>{getTaskText(task)}</>;
  return (
    <>
      <span className="block font-semibold text-slate-900">{title}</span>
      <span
        className={`block mt-0.5 font-normal text-slate-600 ${
          clampDescription ? "line-clamp-2" : ""
        }`}
      >
        {description}
      </span>
    </>
  );
}
