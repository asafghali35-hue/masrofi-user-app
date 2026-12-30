export function analyzeBanknotes(rawText: string, serials: string[]) {
  const up = String(rawText || "").toUpperCase();
  const cleanText = up.replace(/[|]/g, "I");

  // تحديد العملة بدقة
  let curr = "USD";
  if (/BANQUE\s+DU\s+LIBAN|LIVRES?\s+LIBANAISES?|LBP|ليرة|لبنان/i.test(cleanText)) {
    curr = "LBP";
  } else if (/EURO|EUR|€/.test(cleanText)) {
    curr = "EUR";
  }

  // تنظيف وإزالة تكرار الأرقام التسلسلية مع الحفاظ على كل الأوراق المختلفة
  const seenDigits = new Set<string>();
  const dedup: string[] = [];
  for (const s of serials || []) {
    const norm = String(s || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
    const digits = norm.replace(/\D/g, "");
    if (digits.length >= 7 && !seenDigits.has(digits)) {
      seenDigits.add(digits);
      dedup.push(norm);
    }
  }

  let singleDenom = 0;
  let estTotal = 0;

  if (curr === "USD") {
    // البحث عن كل الفئات المذكورة نصياً أو رقمياً في الصورة (لدعم ورقة واحدة أو عدة أوراق معاً)
    const foundDenoms: number[] = [];

    const wordMap: Array<[RegExp, number]> = [
      [/\bONE\s+HUNDRED\s+DOLLARS\b|\b100\s+DOLLARS\b/g, 100],
      [/\bFIFTY\s+DOLLARS\b|\b50\s+DOLLARS\b/g, 50],
      [/\bTWENTY\s+DOLLARS\b|\b20\s+DOLLARS\b/g, 20],
      [/\bTEN\s+DOLLARS\b|\b10\s+DOLLARS\b/g, 10],
      [/\bFIVE\s+DOLLARS\b|\b5\s+DOLLARS\b/g, 5],
      [/\bONE\s+DOLLAR\b|\b1\s+DOLLAR\b/g, 1],
    ];

    for (const [rx, val] of wordMap) {
      const m = cleanText.match(rx);
      if (m && m.length > 0) {
        for (let i = 0; i < m.length; i++) foundDenoms.push(val);
      }
    }

    // إذا كان عدد الأوراق المرصودة بالتسلسلي أكبر من الفئات النصية، نكمل من أرقام الزوايا الواضحة
    const validUsd = new Array(100, 50, 20, 10, 5, 1);
    if (foundDenoms.length < Math.max(1, dedup.length)) {
      // إزالة الأرقام التسلسلية من النص حتى لا تتداخل أرقامها مع فئة الورقة
      let textNoSerials = cleanText;
      for (const sn of dedup) {
        textNoSerials = textNoSerials.split(sn).join(" ");
      }
      // إزالة التواريخ وسنوات السلسلة مثل 2017 أو 2021
      textNoSerials = textNoSerials.replace(/\b(19|20)\d{2}\b/g, " ");

      const cornerMatches = textNoSerials.match(/(?:^|[\s$])(100|50|20|10|5|1)(?=$|[\s$])/g) || [];
      const counts: Record<number, number> = {};
      for (const cm of cornerMatches) {
        const n = Number(cm.replace(/[^0-9]/g, ""));
        if (validUsd.includes(n)) counts[n] = (counts[n] || 0) + 1;
      }

      // ترتيب الفئات المرصودة حسب التكرار (رقم الزاوية يتكرر عادة 2-4 مرات على الورقة)
      const ranked = Object.entries(counts)
        .map(([k, c]) => ({ val: Number(k), count: c }))
        .sort((a, b) => b.count - a.count || b.val - a.val);

      if (dedup.length <= 1) {
        if (foundDenoms.length === 0 && ranked.length > 0) {
          foundDenoms.push(ranked[0].val);
        }
      } else {
        // عدة أوراق في نفس الصورة: نأخذ أفضل الفئات المرصودة بعدد الأوراق
        for (const item of ranked) {
          if (foundDenoms.length >= dedup.length) break;
          if (!foundDenoms.includes(item.val) || item.count >= 3) {
            foundDenoms.push(item.val);
          }
        }
      }
    }

    if (foundDenoms.length > 0) {
      // إذا كان هناك ورقة واحدة نأخذ قيمتها، وإذا تعددت الأوراق نجمع قيمها بدقة
      const sliceCount = dedup.length > 0 ? Math.min(foundDenoms.length, dedup.length) : 1;
      const activeDenoms = foundDenoms.slice(0, sliceCount);
      estTotal = activeDenoms.reduce((acc, v) => acc + v, 0);
      singleDenom = activeDenoms.length === 1 ? activeDenoms[0] : estTotal;
    }
  } else if (curr === "LBP") {
    const lbpDenoms = new Array(100000, 50000, 20000, 10000, 5000, 1000);
    for (const d of lbpDenoms) {
      if (cleanText.includes(String(d)) || cleanText.includes(d.toLocaleString())) {
        singleDenom = d;
        estTotal = d * Math.max(1, dedup.length);
        break;
      }
    }
  }

  return { curr, dedup, singleDenom, estTotal };
}
