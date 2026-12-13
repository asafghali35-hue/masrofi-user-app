import fs from "node:fs";
import type { Express, Request, Response } from "express";
import PDFDocument from "pdfkit";

const fontCandidates = [
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed.ttf",
];
const arabicFont = fontCandidates.find((file) => fs.existsSync(file));

type ExportAccount = { id?: string; name?: string; balance?: number };
type ExportTransaction = { date?: string; timestamp?: string; type?: string; title?: string; details?: string; category?: string; categoryParent?: string; currency?: string; amount?: number; accountId?: string; toAccountId?: string; location?: string; attachments?: unknown[] };

export function registerReportExportRoutes(app: Express) {
  app.post("/api/reports/pdf", (req: Request, res: Response) => {
    const transactions = Array.isArray(req.body?.transactions) ? req.body.transactions as ExportTransaction[] : [];
    const accounts = Array.isArray(req.body?.accounts) ? req.body.accounts as ExportAccount[] : [];
    const displayCurrency = String(req.body?.currency || "USD").toUpperCase();
    const formatter = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const money = (value: number) => `${formatter.format(value)} ${displayCurrency}`;
    // PDFKit reverses Arabic word order; reverse words only, never letters.
    const rtlWords = (value: string) => /[\u0600-\u06FF]/.test(value) ? value.trim().split(/\s+/).reverse().join(" ") : value;
    // Keep Arabic labels and Latin/numeric values in separate PDF text runs.
    // This gives a stable visual RTL layout: [label] [:] [value].
    const accountName = (id?: string) => accounts.find((account) => account.id === id)?.name || "غير محدد";
    const incomes = transactions.filter((item) => item.type === "income").reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const expenses = transactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const transfers = transactions.filter((item) => item.type === "transfer").reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "attachment; filename=masrofi-detailed-report.pdf");
    const doc = new PDFDocument({ size: "A4", margin: 38, bufferPages: true });
    doc.pipe(res);
    if (arabicFont) doc.font(arabicFont);

    const colors = { ink: "#173D32", text: "#25352E", muted: "#68766E", green: "#287B5B", pale: "#E4F4EA", red: "#C95F52", redPale: "#FCE9E5", blue: "#4D6FAE", bluePale: "#E9F0FC", purple: "#7D65A8", purplePale: "#F0EBFA", line: "#DCE6DE" };
    const pageWidth = 519;
    let pageHasContent = true;
    const drawFooter = () => { doc.fontSize(8).fillColor(colors.muted).text(`حساباتي | powersol  ·  تقرير مفصل  ·  ${new Date().toLocaleDateString("ar-EG")}`, 38, 785, { width: pageWidth, align: "center", lineBreak: false }); };
    const newPageIfNeeded = (height: number) => { if (pageHasContent && doc.y + height > 775) { drawFooter(); doc.addPage(); pageHasContent = false; if (arabicFont) doc.font(arabicFont); } };
    const sectionTitle = (title: string) => {
      newPageIfNeeded(52);
      const top = doc.y + 4;
      doc.roundedRect(38, top, pageWidth, 32, 10).fill("#F1F7F2").lineWidth(1).stroke("#D7A85B");
      doc.roundedRect(38, top, 6, 32, 3).fill("#D7A85B");
      doc.fillColor(colors.ink).fontSize(14).text(rtlWords(title), 56, top + 9, { width: pageWidth - 74, align: "right", lineBreak: false });
      doc.y = top + 42;
      pageHasContent = true;
    };
    const drawField = (label: string, value: unknown, x: number, y: number, width: number, color = colors.muted, size = 8) => {
      const labelText = rtlWords(label);
      const valueText = rtlWords(String(value ?? "-"));
      doc.fontSize(size);
      const labelWidth = Math.min(100, doc.widthOfString(labelText));
      const availableValueWidth = Math.max(30, width - labelWidth - 8);
      const valueWidth = Math.min(availableValueWidth, Math.max(30, doc.widthOfString(valueText)));
      const labelX = x + width - labelWidth;
      const colonX = labelX - 8;
      const valueX = colonX - valueWidth;
      // Draw only the measured widths: label (right) -> colon -> value (left).
      doc.fillColor(color).fontSize(size).text(valueText, valueX, y, { width: valueWidth, align: "right", lineBreak: false });
      doc.fillColor(color).fontSize(size).text(":", colonX, y, { width: 8, align: "center", lineBreak: false });
      doc.fillColor(color).fontSize(size).text(labelText, labelX, y, { width: labelWidth, align: "right", lineBreak: false });
    };

    doc.roundedRect(38, 38, pageWidth, 82, 16).fill(colors.ink);
    doc.roundedRect(38, 38, 8, 82, 4).fill("#D7A85B");
    doc.fillColor("#FFFFFF").fontSize(24).text("حساباتي | powersol", 56, 54, { width: pageWidth - 36, align: "right" });
    doc.fillColor("#BBD6C7").fontSize(10).text(rtlWords("كشف مالي مفصل وشامل"), 56, 84, { width: pageWidth - 36, align: "right" });
    doc.y = 132;
    drawField("عدد الحركات", transactions.length, 38, doc.y, 160, colors.muted, 8);
    drawField("العملة المعروضة", displayCurrency, 205, doc.y, 160, colors.muted, 8);
    drawField("تاريخ الإصدار", new Date().toLocaleString("ar-EG"), 372, doc.y, 185, colors.muted, 8);
    doc.y += 16;

    sectionTitle("الملخص المالي");
    const summaryTop = doc.y;
    const summary = [
      { label: "المقبوضات", value: incomes, color: colors.green, bg: colors.pale },
      { label: "المدفوعات", value: expenses, color: colors.red, bg: colors.redPale },
      { label: "التحويلات", value: transfers, color: colors.purple, bg: colors.purplePale },
      { label: "الصافي", value: incomes - expenses, color: colors.blue, bg: colors.bluePale },
    ];
    summary.forEach((item, index) => {
      const x = 38 + (index % 2) * 260;
      const y = summaryTop + Math.floor(index / 2) * 54;
      doc.roundedRect(x, y, 249, 44, 9).fill(item.bg);
      doc.circle(x + 19, y + 22, 4).fill(item.color);
      doc.fillColor(item.color).fontSize(9).text(rtlWords(item.label), x + 12, y + 8, { width: 225, align: "right" });
      doc.fillColor(colors.text).fontSize(13).text(rtlWords(money(item.value)), x + 12, y + 23, { width: 225, align: "right" });
    });
    doc.y = summaryTop + 108;

    if (accounts.length > 0) {
      sectionTitle("أرصدة الصناديق والحسابات الحالية");
      const accountsTop = doc.y;
      accounts.forEach((account, index) => {
        const x = 38 + (index % 2) * 260;
        const y = accountsTop + Math.floor(index / 2) * 51;
        doc.roundedRect(x, y, 249, 44, 8).fill("#F8FBF9").lineWidth(1).stroke(colors.line);
        doc.roundedRect(x, y, 5, 44, 2).fill(colors.green);
        doc.fillColor(colors.text).fontSize(9).text(rtlWords(String(account.name || "حساب")), x + 10, y + 8, { width: 140, align: "right" });
        doc.fillColor(colors.green).fontSize(10).text(rtlWords(money(Number(account.balance) || 0)), x + 150, y + 8, { width: 88, align: "right" });
        drawField("العملة", displayCurrency, x + 10, y + 26, 140, colors.muted, 7);
      });
      doc.y = accountsTop + Math.ceil(accounts.length / 2) * 51 + 12;
    }

    sectionTitle("تفاصيل الحركات");
    if (transactions.length === 0) {
      doc.fillColor(colors.muted).fontSize(11).text(rtlWords("لا توجد حركات مطابقة للفلاتر الحالية."), { align: "right" });
    }
    transactions.forEach((item, index) => {
      newPageIfNeeded(150);
      const tone = item.type === "income" ? { color: colors.green, bg: colors.pale, label: "مقبوضات" } : item.type === "expense" ? { color: colors.red, bg: colors.redPale, label: "مدفوعات" } : { color: colors.purple, bg: colors.purplePale, label: "تحويل" };
      const top = doc.y;
      doc.roundedRect(38, top, pageWidth, 132, 10).fill("#FFFFFF").lineWidth(1).stroke(colors.line);
      doc.roundedRect(38, top, 5, 132, 2).fill(tone.color);
      doc.roundedRect(48, top + 12, 72, 25, 7).fill(tone.bg);
      doc.fillColor(tone.color).fontSize(9).text(rtlWords(tone.label), 53, top + 20, { width: 62, align: "center" });
      doc.fillColor(colors.text).fontSize(12).text(rtlWords(String(item.title || "عملية مالية")), 130, top + 12, { width: 390, align: "right" });
      drawField("المبلغ", money(Number(item.amount) || 0), 130, top + 33, 390, tone.color, 11);
      drawField("التاريخ", item.date || "-", 50, top + 55, 235);
      drawField("الحساب", accountName(item.accountId), 300, top + 55, 245);
      drawField("التصنيف", item.categoryParent ? `${item.categoryParent} · ${item.category || "عام"}` : item.category || "عام", 50, top + 72, 235);
      drawField("العملة", displayCurrency, 300, top + 72, 245);
      drawField("التفاصيل", item.details || "بدون تفاصيل", 50, top + 89, 235);
      if (item.toAccountId) drawField("إلى", accountName(item.toAccountId), 300, top + 89, 245);
      if (item.location) drawField("الموقع", item.location, 50, top + 106, 235);
      if (item.timestamp) drawField("الوقت", new Date(item.timestamp).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" }), 300, top + 106, 245);
      if (item.attachments?.length) drawField("المرفقات", item.attachments.length, 50, top + 123, 235);
      doc.y = top + 150;
      pageHasContent = true;
    });
    drawFooter();
    doc.end();
  });
}
