const { execSync } = require("child_process");
const fs = require("fs");

const orig = execSync('git show cf56565:"./app/(tabs)/index.tsx"', { encoding: "utf8" });
const vIdx = orig.indexOf("vaultLedgerOpen");
if (vIdx === -1) {
  console.error("❌ لم يتم العثور على vaultLedgerOpen في cf56565");
  process.exit(1);
}

// نأخذ كامل البلوك من بداية سطر vaultLedgerOpen وحتى نهاية كل الـ useState المرتبطة به
const startChunk = orig.lastIndexOf("\n", orig.lastIndexOf("const [", vIdx)) + 1;
const endChunk = orig.indexOf("useEffect(() => {\n    const timer = setInterval(async () => {", vIdx);

if (startChunk <= 0 || endChunk === -1) {
  console.error("❌ فشل تحديد حدود البلوك:", startChunk, endChunk);
  process.exit(1);
}

const vaultChunk = orig.slice(startChunk, endChunk);
console.log("--- الكود المستخرج من cf56565 ---\n" + vaultChunk + "\n----------------------------------");

let cur = fs.readFileSync("./app/(tabs)/index.tsx", "utf8");
if (cur.includes("const [vaultLedgerOpen")) {
  console.log("ℹ️ التعريف موجود مسبقاً");
  process.exit(0);
}

const insertPos = cur.indexOf("useEffect(() => {\n    const timer = setInterval(async () => {");
if (insertPos === -1) {
  console.error("❌ لم يتم العثور على نقطة الإدراج في الملف الحالي");
  process.exit(1);
}

cur = cur.slice(0, insertPos) + vaultChunk + cur.slice(insertPos);
fs.writeFileSync("./app/(tabs)/index.tsx", cur, "utf8");
console.log("✅ تمت استعادة تعريف vaultLedgerOpen بالكامل!");
