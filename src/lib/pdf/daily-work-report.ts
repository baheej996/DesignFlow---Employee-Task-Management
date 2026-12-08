import type { RowInput } from "jspdf-autotable";
import {
  TASK_PRIORITIES,
  getItemCount,
  type TaskItem,
  type TaskPriority,
} from "@/lib/types";

export function formatReportDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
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

export interface DailyReportDesignerGroup {
  designerName: string;
  tasks: TaskItem[];
}

export interface DailyReportData {
  selectedDate: string;
  formattedDate: string;
  completedTasks: TaskItem[];
  pendingExcludedCount: number;
  designerGroups: DailyReportDesignerGroup[];
  countsByPriority: Array<{ priority: TaskPriority; count: number }>;
  /** Sum of item counts across completed tasks (e.g. total posters delivered). */
  totalItems: number;
}

/** Task description with its item count appended when more than one, e.g. "Poster design (x5)". */
export function formatTaskDescriptionWithCount(task: TaskItem): string {
  const count = getItemCount(task);
  return count > 1 ? `${task.description} (x${count})` : task.description;
}

export function prepareDailyWorkReportData(
  selectedDate: string,
  tasks: TaskItem[]
): DailyReportData {
  const tasksOnDate = tasks.filter((t) => t.assigned_date === selectedDate);
  const completedTasks = tasksOnDate
    .filter((t) => t.is_completed)
    .sort((a, b) => {
      const nameA = (a.designer?.name ?? "Unknown Designer").toLowerCase();
      const nameB = (b.designer?.name ?? "Unknown Designer").toLowerCase();
      if (nameA !== nameB) return nameA.localeCompare(nameB);
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    });

  const designerGroups: DailyReportDesignerGroup[] = [];
  const groupMap = new Map<string, DailyReportDesignerGroup>();

  for (const task of completedTasks) {
    const designerName = task.designer?.name ?? "Unknown Designer";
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

  return {
    selectedDate,
    formattedDate: formatReportDate(selectedDate),
    completedTasks,
    pendingExcludedCount: tasksOnDate.length - completedTasks.length,
    designerGroups,
    countsByPriority,
    totalItems: completedTasks.reduce((sum, t) => sum + getItemCount(t), 0),
  };
}

async function buildDailyWorkReportPdf(params: {
  selectedDate: string;
  tasks: TaskItem[];
}) {
  const { selectedDate, tasks } = params;
  const data = prepareDailyWorkReportData(selectedDate, tasks);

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

  // Top centered title: "DAILY WORK REPORT"
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text("DAILY WORK REPORT", pageWidth / 2, 52, { align: "center" });

  // Selected date centered directly below the title
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text(data.formattedDate, pageWidth / 2, 72, {
    align: "center",
  });

  // Subtle divider line
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(1);
  doc.line(marginX, 86, pageWidth - marginX, 86);

  // Summary counts
  const priorityCountsLine = data.countsByPriority
    .map(({ priority, count }) => `${priority}: ${count}`)
    .join("   |   ");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Completed Tasks: ${data.completedTasks.length}     •     Items Delivered: ${data.totalItems}     •     Designers: ${data.designerGroups.length}`,
    marginX,
    106
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(priorityCountsLine, marginX, 122);

  const tableBody: RowInput[] = [];

  if (data.designerGroups.length === 0) {
    tableBody.push(["—", "—", "No completed tasks recorded for this date.", "—"]);
  } else {
    data.designerGroups.forEach((group, groupIndex) => {
      const span = group.tasks.length;
      const groupBg: [number, number, number] =
        groupIndex % 2 === 0 ? [255, 255, 255] : [248, 250, 252];

      group.tasks.forEach((task, taskIdx) => {
        const badge = PRIORITY_BADGE_COLORS[task.priority];
        const taskCell = {
          content: formatTaskDescriptionWithCount(task),
          styles: { fillColor: groupBg },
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
            taskCell,
            categoryCell,
          ]);
        } else {
          tableBody.push([taskCell, categoryCell]);
        }
      });
    });
  }

  autoTable(doc, {
    startY: 138,
    margin: { left: marginX, right: marginX, bottom: 52 },
    rowPageBreak: "avoid",
    head: [["#", "Designer", "Completed Task", "Category"]],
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
    columnStyles: {
      0: { cellWidth: 28, halign: "center" },
      1: { cellWidth: 120, fontStyle: "bold" },
      2: { cellWidth: "auto" },
      3: { cellWidth: 78, halign: "center", fontStyle: "bold" },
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
    filename: `daily-work-report-${selectedDate}.pdf`,
  };
}

export async function generateDailyWorkReportPdf(params: {
  selectedDate: string;
  tasks: TaskItem[];
}): Promise<{ exportedCount: number; filename: string }> {
  const { doc, exportedCount, filename } = await buildDailyWorkReportPdf(params);
  doc.save(filename);
  return { exportedCount, filename };
}

export async function createDailyWorkReportPdfBlobUrl(params: {
  selectedDate: string;
  tasks: TaskItem[];
}): Promise<{ blobUrl: string; exportedCount: number; filename: string }> {
  const { doc, exportedCount, filename } = await buildDailyWorkReportPdf(params);
  const blob = doc.output("blob");
  const blobUrl = URL.createObjectURL(blob);
  return { blobUrl, exportedCount, filename };
}
