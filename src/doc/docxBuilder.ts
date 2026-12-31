import { writeFile } from "node:fs/promises";
import {
  AlignmentType,
  BorderStyle,
  CommentRangeEnd,
  CommentRangeStart,
  CommentReference,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ICommentOptions,
  type ParagraphChild,
} from "docx";
import { enforceScreenshotCap, MAX_SCREENSHOT_PLACEHOLDERS, type ManualDraft } from "./schema.js";

interface Labels {
  system: string;
  scope: string;
  role: string;
  language: string;
  updated: string;
  purposeHeading: string;
  prerequisitesHeading: string;
  stepsHeading: string;
  stepPrefix: string;
  screenshotPrefix: string;
  screenshotHint: string;
  expectedResultHeading: string;
}

function getLabels(language: string): Labels {
  const lower = language.trim().toLowerCase();
  if (lower === "ms" || lower === "bm" || lower === "malay" || lower === "bahasa melayu") {
    return {
      system: "Sistem",
      scope: "Modul / Aliran",
      role: "Peranan Pengguna",
      language: "Bahasa",
      updated: "Tarikh Kemas Kini",
      purposeHeading: "Tujuan",
      prerequisitesHeading: "Prasyarat",
      stepsHeading: "Langkah-langkah",
      stepPrefix: "Langkah",
      screenshotPrefix: "Tangkap Layar",
      screenshotHint: "Tampal tangkap layar sebenar di sini (padam kotak ini selepas selesai).",
      expectedResultHeading: "Hasil Dijangka",
    };
  }
  return {
    system: "System",
    scope: "Module / Flow",
    role: "User Role",
    language: "Language",
    updated: "Updated",
    purposeHeading: "Purpose",
    prerequisitesHeading: "Prerequisites",
    stepsHeading: "Steps",
    stepPrefix: "Step",
    screenshotPrefix: "Screenshot",
    screenshotHint: "Paste the actual screenshot here (delete this box once inserted).",
    expectedResultHeading: "Expected Result",
  };
}

function buildMetaRow(label: string, value: string): TableRow {
  return new TableRow({
    children: [
      new TableCell({
        width: { size: 28, type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: "F2F4F7" },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 4, color: "D0D5DD" },
          bottom: { style: BorderStyle.SINGLE, size: 4, color: "D0D5DD" },
          left: { style: BorderStyle.SINGLE, size: 4, color: "D0D5DD" },
          right: { style: BorderStyle.SINGLE, size: 4, color: "D0D5DD" },
        },
        children: [
          new Paragraph({
            spacing: { before: 60, after: 60 },
            children: [new TextRun({ text: label, bold: true, size: 20, color: "344054" })],
          }),
        ],
      }),
      new TableCell({
        width: { size: 72, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 4, color: "D0D5DD" },
          bottom: { style: BorderStyle.SINGLE, size: 4, color: "D0D5DD" },
          left: { style: BorderStyle.SINGLE, size: 4, color: "D0D5DD" },
          right: { style: BorderStyle.SINGLE, size: 4, color: "D0D5DD" },
        },
        children: [
          new Paragraph({
            spacing: { before: 60, after: 60 },
            children: [new TextRun({ text: value, size: 20, color: "101828" })],
          }),
        ],
      }),
    ],
  });
}

function buildScreenshotPlaceholderBox(label: string, labels: Labels): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: "auto", fill: "F9FAFB" },
            borders: {
              top: { style: BorderStyle.DASHED, size: 6, color: "98A2B3" },
              bottom: { style: BorderStyle.DASHED, size: 6, color: "98A2B3" },
              left: { style: BorderStyle.DASHED, size: 6, color: "98A2B3" },
              right: { style: BorderStyle.DASHED, size: 6, color: "98A2B3" },
            },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 220, after: 60 },
                children: [
                  new TextRun({
                    text: `[${labels.screenshotPrefix}: ${label}]`,
                    bold: true,
                    size: 20,
                    color: "475467",
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 220 },
                children: [
                  new TextRun({
                    text: labels.screenshotHint,
                    italics: true,
                    size: 18,
                    color: "667085",
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function makeComment(id: number, notes: string[], now: Date): ICommentOptions {
  return {
    id,
    author: "Developer Note",
    initials: "DEV",
    date: now,
    children: notes.map(
      (note) =>
        new Paragraph({
          children: [new TextRun({ text: note, size: 18 })],
        }),
    ),
  };
}

export async function buildManualDocxBuffer(
  rawDraft: ManualDraft,
): Promise<{ buffer: Buffer; droppedScreenshots: number; commentCount: number }> {
  const { draft, droppedCount } = enforceScreenshotCap(rawDraft, MAX_SCREENSHOT_PLACEHOLDERS);
  const labels = getLabels(draft.language);
  const now = new Date();
  const dateLabel = now.toISOString().slice(0, 10);

  const comments: ICommentOptions[] = [];
  let nextCommentId = 1;

  const titleChildren: ParagraphChild[] = [];
  const hasGeneralNotes = draft.generalDeveloperNotes.length > 0;
  if (hasGeneralNotes) {
    const id = nextCommentId++;
    comments.push(makeComment(id, draft.generalDeveloperNotes, now));
    titleChildren.push(new CommentRangeStart(id));
    titleChildren.push(new TextRun({ text: draft.title, bold: true, size: 34, color: "101828" }));
    titleChildren.push(new CommentRangeEnd(id));
    titleChildren.push(new CommentReference(id));
  } else {
    titleChildren.push(new TextRun({ text: draft.title, bold: true, size: 34, color: "101828" }));
  }

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { after: 180 },
      children: titleChildren,
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        buildMetaRow(labels.system, draft.systemName),
        buildMetaRow(labels.scope, draft.scopeName),
        buildMetaRow(labels.role, draft.targetRole),
        buildMetaRow(labels.language, draft.language),
        buildMetaRow(labels.updated, dateLabel),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 260, after: 80 },
      children: [new TextRun({ text: labels.purposeHeading, bold: true, size: 24, color: "1D2939" })],
    }),
    new Paragraph({
      spacing: { after: 120 },
      children: [new TextRun({ text: draft.purpose, size: 21, color: "101828" })],
    }),
  ];

  if (draft.prerequisites.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 180, after: 80 },
        children: [new TextRun({ text: labels.prerequisitesHeading, bold: true, size: 24, color: "1D2939" })],
      }),
    );
    for (const item of draft.prerequisites) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 60 },
          children: [new TextRun({ text: item, size: 21, color: "101828" })],
        }),
      );
    }
  }

  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 200, after: 100 },
      children: [new TextRun({ text: labels.stepsHeading, bold: true, size: 24, color: "1D2939" })],
    }),
  );

  draft.steps.forEach((step, idx) => {
    const number = step.stepNumber || idx + 1;
    const stepChildren: ParagraphChild[] = [
      new TextRun({ text: `${labels.stepPrefix} ${number}: `, bold: true, size: 21, color: "101828" }),
    ];

    if (step.developerNotes.length > 0) {
      const id = nextCommentId++;
      comments.push(makeComment(id, step.developerNotes, now));
      stepChildren.push(new CommentRangeStart(id));
      stepChildren.push(new TextRun({ text: step.action, size: 21, color: "101828" }));
      stepChildren.push(new CommentRangeEnd(id));
      stepChildren.push(new CommentReference(id));
    } else {
      stepChildren.push(new TextRun({ text: step.action, size: 21, color: "101828" }));
    }

    children.push(
      new Paragraph({
        spacing: { before: 120, after: step.screenshotPlaceholder ? 80 : 100 },
        children: stepChildren,
      }),
    );

    if (step.screenshotPlaceholder) {
      children.push(buildScreenshotPlaceholderBox(step.screenshotPlaceholder, labels));
      children.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
    }
  });

  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 200, after: 80 },
      children: [new TextRun({ text: labels.expectedResultHeading, bold: true, size: 24, color: "1D2939" })],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: { type: ShadingType.CLEAR, color: "auto", fill: "ECFDF3" },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 6, color: "ABEFC6" },
                bottom: { style: BorderStyle.SINGLE, size: 6, color: "ABEFC6" },
                left: { style: BorderStyle.SINGLE, size: 18, color: "12B76A" },
                right: { style: BorderStyle.SINGLE, size: 6, color: "ABEFC6" },
              },
              children: [
                new Paragraph({
                  spacing: { before: 80, after: 80 },
                  children: [new TextRun({ text: draft.expectedResult, size: 21, color: "065F46" })],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  );

  const doc = new Document({
    title: draft.title,
    description: `${draft.systemName} - ${draft.scopeName} (${draft.targetRole})`,
    comments: comments.length > 0 ? { children: comments } : undefined,
    styles: {
      default: {
        document: {
          run: { font: "Calibri", size: 21, color: "101828" },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 960, bottom: 960, left: 1080, right: 1080 },
          },
        },
        children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  return {
    buffer,
    droppedScreenshots: droppedCount,
    commentCount: comments.length,
  };
}

export async function writeManualDocxFile(
  draft: ManualDraft,
  outputPath: string,
): Promise<{ outputPath: string; droppedScreenshots: number; commentCount: number }> {
  const { buffer, droppedScreenshots, commentCount } = await buildManualDocxBuffer(draft);
  await writeFile(outputPath, buffer);
  return { outputPath, droppedScreenshots, commentCount };
}
