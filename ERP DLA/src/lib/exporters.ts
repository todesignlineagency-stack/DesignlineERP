"use client";

import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { fmtDate, money } from "@/lib/format";

export type Sheet = { name: string; rows: Array<Record<string, string | number>> };

export function exportExcel(sheets: Sheet[], filename: string) {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws = XLSX.utils.json_to_sheet(sheet.rows.length ? sheet.rows : [{ Notice: "No records for this selection" }]);
    const cols = Object.keys(sheet.rows[0] ?? { Notice: "" });
    ws["!cols"] = cols.map((c) => ({ wch: Math.min(38, Math.max(12, c.length + 4)) }));
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 30));
  }
  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

export type PdfOptions = {
  filename: string;
  title: string;
  subtitle?: string;
  company: { name?: string; companyName?: string; address: string; phone: string; email: string; taxNumber: string };
  head: string[];
  body: Array<Array<string | number>>;
  summary?: Array<[string, string]>;
  landscape?: boolean;
  note?: string;
};

/** The built-in PDF fonts only draw WinAnsi characters, so swap the few typographic symbols they cannot render. */
function pdfSafe(text: string) {
  return text
    .replace(/\u2212/g, "-")
    .replace(/\u2192/g, "to")
    .replace(/\u2013/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"');
}

function sanitizePdf(o: PdfOptions): PdfOptions {
  return {
    ...o,
    title: pdfSafe(o.title),
    subtitle: o.subtitle ? pdfSafe(o.subtitle) : o.subtitle,
    note: o.note ? pdfSafe(o.note) : o.note,
    head: o.head.map((h) => pdfSafe(h)),
    body: o.body.map((row) => row.map((cell) => pdfSafe(typeof cell === "number" ? money(cell) : String(cell)))),
    summary: o.summary?.map(([k, v]) => [pdfSafe(k), pdfSafe(v)] as [string, string]),
  };
}

export function exportPdf(input: PdfOptions) {
  const opts = sanitizePdf(input);
  const doc = new jsPDF({ orientation: opts.landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();

  doc.setFillColor(10, 30, 38);
  doc.rect(0, 0, W, 74, "F");
  doc.setFillColor(15, 168, 160);
  doc.rect(0, 74, W, 4, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(opts.company.name ?? opts.company.companyName ?? "Design Line Agency", 40, 32);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(180, 210, 214);
  doc.text(`${opts.company.address}`, 40, 46, { maxWidth: W - 300 });
  doc.text(`${opts.company.phone}  ·  ${opts.company.email}  ·  ${opts.company.taxNumber}`, 40, 58);

  doc.setTextColor(242, 169, 59);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(opts.title.toUpperCase(), W - 40, 34, { align: "right" });
  doc.setTextColor(200, 222, 226);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(opts.subtitle ?? `Generated ${fmtDate(new Date())}`, W - 40, 48, { align: "right" });

  autoTable(doc, {
    startY: 96,
    head: [opts.head],
    body: opts.body.map((r) => r.map((c) => (typeof c === "number" ? money(c) : String(c)))),
    theme: "grid",
    styles: { font: "helvetica", fontSize: 8.4, cellPadding: 5, textColor: [26, 40, 48], lineColor: [226, 221, 210] },
    headStyles: { fillColor: [18, 48, 60], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.2 },
    alternateRowStyles: { fillColor: [246, 244, 238] },
    margin: { left: 40, right: 40 },
  });

  const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY: number } };
  let y = (docWithTable.lastAutoTable?.finalY ?? 120) + 22;

  if (opts.summary?.length) {
    if (y > doc.internal.pageSize.getHeight() - 120) { doc.addPage(); y = 60; }
    doc.setDrawColor(226, 221, 210);
    doc.setFillColor(246, 244, 238);
    const boxH = 18 + opts.summary.length * 16;
    doc.roundedRect(W - 280, y, 240, boxH, 4, 4, "FD");
    doc.setFontSize(9);
    opts.summary.forEach(([k, v], i) => {
      doc.setTextColor(90, 105, 112);
      doc.setFont("helvetica", "normal");
      doc.text(k, W - 268, y + 20 + i * 16);
      doc.setTextColor(16, 34, 43);
      doc.setFont("helvetica", "bold");
      doc.text(v, W - 52, y + 20 + i * 16, { align: "right" });
    });
    y += boxH + 16;
  }

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    const H = doc.internal.pageSize.getHeight();
    doc.setDrawColor(226, 221, 210);
    doc.line(40, H - 42, W - 40, H - 42);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.6);
    doc.setTextColor(130, 145, 152);
    doc.text(opts.note ?? "Design Line Agency ERP · computer generated document", 40, H - 28);
    doc.text(`Page ${p} of ${pages}`, W - 40, H - 28, { align: "right" });
  }

  doc.save(opts.filename.endsWith(".pdf") ? opts.filename : `${opts.filename}.pdf`);
}

/** Parse an uploaded .xlsx / .xls / .csv file into plain row objects. */
export async function parseSpreadsheet(file: File): Promise<Array<Record<string, string>>> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "", raw: false });
  return json.map((row) => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) {
      out[String(k).trim().toLowerCase().replace(/[^a-z0-9]/g, "")] = String(v ?? "").trim();
    }
    return out;
  });
}

export function downloadTemplate(entity: string) {
  const templates: Record<string, Array<Record<string, string>>> = {
    customers: [{ name: "Acme Traders", contact: "Ali Raza", phone: "+92 300 1234567", email: "ali@acme.pk", city: "Lahore", address: "12 Hall Road", tax: "NTN 1234567-8", opening: "25000" }],
    vendors: [{ name: "Prime Papers", contact: "Nadeem", phone: "+92 321 7654321", email: "sales@primepapers.pk", city: "Lahore", address: "Urdu Bazar", tax: "", opening: "40000" }],
    products: [{ code: "", name: "Visiting Cards Premium", type: "product", category: "Offset Printing", unit: "box", sale: "3500", purchase: "1600", stock: "120", lowstock: "20", description: "400gsm with matte lamination" }],
    orders: [{ docno: "", date: new Date().toISOString().slice(0, 10), customer: "Acme Traders", item: "Visiting Cards Premium", qty: "4", rate: "3500", discount: "5", reference: "PO-9001", status: "confirmed" }],
  };
  exportExcel([{ name: entity, rows: templates[entity] ?? [] }], `dla-${entity}-template.xlsx`);
}