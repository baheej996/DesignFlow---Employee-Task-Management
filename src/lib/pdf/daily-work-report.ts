import type { RowInput, Styles } from "jspdf-autotable";
import {
  TASK_PRIORITIES,
  getCompletedDate,
  getItemCount,
  getTaskText,
  type TaskItem,
  type TaskPriority,
} from "@/lib/types";

function parseDateString(dateStr: string): Date | null {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function formatReportDate(dateStr: string): string {
  const date = parseDateString(dateStr);
  if (!date) return dateStr;
  return date.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** "Monday, December 1, 2026" for one day, "Dec 1, 2026 – Dec 10, 2026" for a range. */
export function formatReportRange(startDate: string, endDate: string): string {
  if (startDate === endDate) return formatReportDate(startDate);
  const fmt = (s: string) =>
    parseDateString(s)?.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }) ?? s;
  return `${fmt(startDate)} – ${fmt(endDate)}`;
}

/** Short date for table cells, e.g. "Dec 3"; includes the year when the range crosses years. */
function formatShortDate(dateStr: string, includeYear: boolean): string {
  const date = parseDateString(dateStr);
  if (!date) return dateStr;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(includeYear ? { year: "numeric" } : {}),
  });
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  Major: 0,
  Complex: 1,
  Standard: 2,
  Routine: 3,
};

const PRIORITY_BADGE_COLORS: Record<
  TaskPriority,
  { fill: [number, number, number]; text: [number, number, number] }
> = {
  Major: { fill: [255, 228, 230], text: [190, 18, 60] },
  Complex: { fill: [254, 243, 199], text: [180, 83, 9] },
  Standard: { fill: [224, 242, 254], text: [3, 105, 161] },
  Routine: { fill: [241, 245, 249], text: [71, 85, 105] },
};

export interface WorkReportOptions {
  /** Inclusive start date, YYYY-MM-DD. */
  startDate: string;
  /** Inclusive end date, YYYY-MM-DD. Equal to startDate for a single-day report. */
  endDate: string;
  /** Restrict the report to one designer; null for all designers. */
  designerId: string | null;
  /** Display name of the selected designer (used in the title and filename). */
  designerName?: string | null;
}

export interface DailyReportDesignerGroup {
  designerName: string;
  tasks: TaskItem[];
}

export interface DailyReportData {
  startDate: string;
  endDate: string;
  isRange: boolean;
  /** Includes the year in per-row dates when the range spans more than one year. */
  showYearInRows: boolean;
  designerId: string | null;
  designerName: string | null;
  title: string;
  formattedDate: string;
  completedTasks: TaskItem[];
  pendingExcludedCount: number;
  designerGroups: DailyReportDesignerGroup[];
  countsByPriority: Array<{ priority: TaskPriority; count: number }>;
  /** Sum of item counts across completed tasks (e.g. total posters delivered). */
  totalItems: number;
}

/**
 * A task for the report: its work title (with the item count when more than
 * one, e.g. "Diwali poster (x5)") and its description, either of which may be
 * empty. Tasks without a title show their description in the title's place.
 */
export interface ReportTaskText {
  heading: string;
  detail: string;
  /** "Assigned Dec 15" for work assigned before the day it was completed; else "". */
  note: string;
}

export function formatReportTask(task: TaskItem): ReportTaskText {
  const count = getItemCount(task);
  const title = task.title?.trim() ?? "";
  const description = task.description.trim();
  const heading = title || getTaskText(task);
  const completedDate = getCompletedDate(task);
  return {
    heading: count > 1 ? `${heading} (x${count})` : heading,
    detail: title ? description : "",
    note:
      task.assigned_date < completedDate
        ? `Assigned ${formatShortDate(
            task.assigned_date,
            task.assigned_date.slice(0, 4) !== completedDate.slice(0, 4)
          )}`
        : "",
  };
}

/** The grey lines under the task's heading: its description, then the note. */
function reportDetailText(task: ReportTaskText): string {
  return [task.detail, task.note].filter(Boolean).join("\n");
}

/** The report task as one block of text: title line, then the description. */
export function formatTaskDescriptionWithCount(task: TaskItem): string {
  const reportTask = formatReportTask(task);
  const detail = reportDetailText(reportTask);
  return detail ? `${reportTask.heading}\n${detail}` : reportTask.heading;
}

/** The row's date in a range report: the day the task was completed. */
export function formatTaskRowDate(task: TaskItem, data: DailyReportData): string {
  return formatShortDate(getCompletedDate(task), data.showYearInRows);
}

export function prepareDailyWorkReportData(
  options: WorkReportOptions,
  tasks: TaskItem[]
): DailyReportData {
  // Tolerate a reversed range by swapping the ends.
  const [startDate, endDate] =
    options.startDate <= options.endDate
      ? [options.startDate, options.endDate]
      : [options.endDate, options.startDate];
  const { designerId } = options;
  const isRange = startDate !== endDate;

  // Completed work counts on the day it was completed, whenever it was assigned.
  const tasksForMember = tasks.filter(
    (t) => !designerId || t.designer_id === designerId
  );
  const completedTasks = tasksForMember
    .filter((t) => {
      if (!t.is_completed) return false;
      const completedDate = getCompletedDate(t);
      return completedDate >= startDate && completedDate <= endDate;
    })
    .sort((a, b) => {
      const nameA = (a.designer?.name ?? "Unknown Member").toLowerCase();
      const nameB = (b.designer?.name ?? "Unknown Member").toLowerCase();
      if (nameA !== nameB) return nameA.localeCompare(nameB);
      const dateA = getCompletedDate(a);
      const dateB = getCompletedDate(b);
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    });
  // Unfinished work assigned in the period, mentioned as left out.
  const pendingTasks = tasksForMember.filter(
    (t) => !t.is_completed && t.assigned_date >= startDate && t.assigned_date <= endDate
  );

  const designerGroups: DailyReportDesignerGroup[] = [];
  const groupMap = new Map<string, DailyReportDesignerGroup>();

  for (const task of completedTasks) {
    const designerName =
      task.designer?.name ?? (task.designer_id ? "Unknown Member" : "Unassigned");
    const key = task.designer_id || designerName.toLowerCase();
    let group = groupMap.get(key);
    if (!group) {
      group = { designerName, tasks: [] };
      groupMap.set(key, group);
      designerGroups.push(group);
    }
    group.tasks.push(task);
  }

  const countsByPriority = TASK_PRIORITIES.map((priority) => ({
    priority,
    count: completedTasks.filter((t) => t.priority === priority).length,
  }));

  const designerName = designerId
    ? options.designerName ??
      tasksForMember.find((t) => t.designer?.name)?.designer?.name ??
      "Unknown Member"
    : null;

  return {
    startDate,
    endDate,
    isRange,
    showYearInRows: startDate.slice(0, 4) !== endDate.slice(0, 4),
    designerId,
    designerName,
    title: isRange ? "WORK REPORT" : "DAILY WORK REPORT",
    formattedDate: formatReportRange(startDate, endDate),
    completedTasks,
    pendingExcludedCount: pendingTasks.length,
    designerGroups,
    countsByPriority,
    totalItems: completedTasks.reduce((sum, t) => sum + getItemCount(t), 0),
  };
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function buildFilename(data: DailyReportData): string {
  const parts = [data.isRange ? "work-report" : "daily-work-report"];
  if (data.designerName) {
    const slug = slugify(data.designerName);
    if (slug) parts.push(slug);
  }
  parts.push(
    data.isRange ? `${data.startDate}_to_${data.endDate}` : data.startDate
  );
  return `${parts.join("-")}.pdf`;
}

async function buildDailyWorkReportPdf(params: {
  options: WorkReportOptions;
  tasks: TaskItem[];
}) {
  const data = prepareDailyWorkReportData(params.options, params.tasks);

  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 40;

  // Top centered title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(data.title, pageWidth / 2, 52, { align: "center" });

  // Date (or date range) centered directly below the title
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text(data.formattedDate, pageWidth / 2, 72, {
    align: "center",
  });

  let y = 72;
  if (data.designerName) {
    y += 16;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`Team Member: ${data.designerName}`, pageWidth / 2, y, {
      align: "center",
    });
  }

  // Subtle divider line
  y += 14;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(1);
  doc.line(marginX, y, pageWidth - marginX, y);

  // Summary counts
  const priorityCountsLine = data.countsByPriority
    .map(({ priority, count }) => `${priority}: ${count}`)
    .join("   |   ");

  const summaryParts = [
    `Completed Tasks: ${data.completedTasks.length}`,
    `Items Delivered: ${data.totalItems}`,
  ];
  if (!data.designerName) {
    summaryParts.push(`Team Members: ${data.designerGroups.length}`);
  }

  y += 20;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(summaryParts.join("     •     "), marginX, y);

  y += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(priorityCountsLine, marginX, y);

  const showDate = data.isRange;
  const emptyMessage = data.isRange
    ? "No completed tasks recorded for this period."
    : "No completed tasks recorded for this date.";
  const tableBody: RowInput[] = [];
  const styledTaskCells = new Map<
    object,
    { headingLines: string[]; detailLines: string[] }
  >();

  if (data.designerGroups.length === 0) {
    tableBody.push(
      showDate
        ? ["—", "—", "—", emptyMessage, "—"]
        : ["—", "—", emptyMessage, "—"]
    );
  } else {
    data.designerGroups.forEach((group, groupIndex) => {
      const span = group.tasks.length;
      const groupBg: [number, number, number] =
        groupIndex % 2 === 0 ? [255, 255, 255] : [248, 250, 252];

      group.tasks.forEach((task, taskIdx) => {
        const badge = PRIORITY_BADGE_COLORS[task.priority];
        const dateCell = {
          content: formatTaskRowDate(task, data),
          styles: { fillColor: groupBg, halign: "center" as const },
        };
        const taskCell = {
          content: formatTaskDescriptionWithCount(task),
          styles: { fillColor: groupBg },
          // Read by the draw hooks below to print the title in bold.
          reportTask: formatReportTask(task),
        };
        const categoryCell = {
          content: task.priority,
          styles: {
            fillColor: badge.fill,
            textColor: badge.text,
            fontStyle: "bold" as const,
            halign: "center" as const,
          },
        };
        const rowCells = showDate
          ? [dateCell, taskCell, categoryCell]
          : [taskCell, categoryCell];

        if (taskIdx === 0) {
          tableBody.push([
            {
              content: String(groupIndex + 1),
              rowSpan: span,
              styles: {
                valign: "middle",
                halign: "center",
                fillColor: groupBg,
              },
            },
            {
              content: group.designerName,
              rowSpan: span,
              styles: {
                valign: "middle",
                fontStyle: "bold",
                fillColor: groupBg,
              },
            },
            ...rowCells,
          ]);
        } else {
          tableBody.push(rowCells);
        }
      });
    });
  }

  const head = showDate
    ? [["#", "Team Member", "Date", "Completed Task", "Category"]]
    : [["#", "Team Member", "Completed Task", "Category"]];
  const columnStyles: Record<string, Partial<Styles>> = showDate
    ? {
        0: { cellWidth: 28, halign: "center" as const },
        1: { cellWidth: 105, fontStyle: "bold" as const },
        2: {
          cellWidth: data.showYearInRows ? 78 : 56,
          halign: "center" as const,
        },
        3: { cellWidth: "auto" as const },
        4: { cellWidth: 72, halign: "center" as const, fontStyle: "bold" as const },
      }
    : {
        0: { cellWidth: 28, halign: "center" as const },
        1: { cellWidth: 120, fontStyle: "bold" as const },
        2: { cellWidth: "auto" as const },
        3: { cellWidth: 78, halign: "center" as const, fontStyle: "bold" as const },
      };

  autoTable(doc, {
    startY: y + 16,
    margin: { left: marginX, right: marginX, bottom: 52 },
    rowPageBreak: "avoid",
    head,
    body: tableBody,
    theme: "grid",
    headStyles: {
      fillColor: [79, 70, 229],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 9.5,
      cellPadding: { top: 8, right: 8, bottom: 8, left: 8 },
    },
    bodyStyles: {
      fontSize: 9.5,
      textColor: [30, 41, 59],
      cellPadding: { top: 7, right: 8, bottom: 7, left: 8 },
      valign: "middle",
    },
    styles: {
      lineColor: [226, 232, 240],
      lineWidth: 0.75,
      overflow: "linebreak",
    },
    columnStyles,
    // Tasks with a title and a description: bold title, then the description
    // in grey. The cell's size comes from the plain text, so this only takes
    // over when the styled lines fit in the same number of lines.
    willDrawCell: (hook) => {
      const meta = (hook.cell.raw as { reportTask?: ReportTaskText } | null)?.reportTask;
      const detail = meta ? reportDetailText(meta) : "";
      if (hook.section !== "body" || !meta || !detail) return;
      const width =
        hook.cell.width - hook.cell.padding("left") - hook.cell.padding("right");
      doc.setFont("helvetica", "bold");
      const headingLines = doc.splitTextToSize(meta.heading, width) as string[];
      doc.setFont("helvetica", "normal");
      const detailLines = doc.splitTextToSize(detail, width) as string[];
      if (headingLines.length + detailLines.length > hook.cell.text.length) return;
      styledTaskCells.set(hook.cell, { headingLines, detailLines });
      hook.cell.text = [""];
    },
    didDrawCell: (hook) => {
      const lines = styledTaskCells.get(hook.cell);
      if (!lines) return;
      const fontSize = hook.cell.styles.fontSize;
      const lineHeight = fontSize * doc.getLineHeightFactor();
      const total = lines.headingLines.length + lines.detailLines.length;
      const pos = hook.cell.getTextPos();
      // Same placement autotable uses for vertically centred text.
      let lineY = pos.y + fontSize * (2 - 1.15) - (total / 2) * lineHeight;
      doc.setFontSize(fontSize);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      for (const line of lines.headingLines) {
        doc.text(line, pos.x, lineY);
        lineY += lineHeight;
      }
      doc.setFont("helvetica", "normal");
      doc.setTextColor(71, 85, 105);
      for (const line of lines.detailLines) {
        doc.text(line, pos.x, lineY);
        lineY += lineHeight;
      }
    },
  });

  // Add page numbers & footer on every page
  const totalPages = doc.getNumberOfPages();
  const generatedLabel = `Generated ${new Date().toLocaleString()}`;

  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(generatedLabel, marginX, pageHeight - 24);
    doc.text(
      `Page ${i} of ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 24,
      { align: "right" }
    );
  }

  return {
    doc,
    exportedCount: data.completedTasks.length,
    filename: buildFilename(data),
  };
}

export async function generateDailyWorkReportPdf(params: {
  options: WorkReportOptions;
  tasks: TaskItem[];
}): Promise<{ exportedCount: number; filename: string }> {
  const { doc, exportedCount, filename } = await buildDailyWorkReportPdf(params);
  doc.save(filename);
  return { exportedCount, filename };
}

export async function createDailyWorkReportPdfBlobUrl(params: {
  options: WorkReportOptions;
  tasks: TaskItem[];
}): Promise<{ blobUrl: string; exportedCount: number; filename: string }> {
  const { doc, exportedCount, filename } = await buildDailyWorkReportPdf(params);
  const blob = doc.output("blob");
  const blobUrl = URL.createObjectURL(blob);
  return { blobUrl, exportedCount, filename };
}

/** The same PDF as base64 text, for sending to another site. */
export async function createDailyWorkReportPdfBase64(params: {
  options: WorkReportOptions;
  tasks: TaskItem[];
}): Promise<string> {
  const { doc } = await buildDailyWorkReportPdf(params);
  const dataUri = doc.output("datauristring");
  return dataUri.slice(dataUri.indexOf("base64,") + "base64,".length);
}
