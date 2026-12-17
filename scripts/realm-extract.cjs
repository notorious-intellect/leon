/**
 * Extract my app idea's realm file into plain JSON tables so the pure mapper
 * (leon-core/src/realm.ts) can run under bun, where the realm native
 * binding does not resolve. Node runs this script against realm@10.
 */
const mod = require(
  require("node:path").join(__dirname, "..", "packages", "leon-core", "node_modules", "realm"),
);

const path = process.argv[2];
if (!path) {
  console.error("usage: realm-extract.mjs <realm-file>");
  process.exit(2);
}

const conv = (v) => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  const t = typeof v;
  if (t === "string" || t === "number" || t === "boolean") return v;
  if (Array.isArray(v)) return v.map(conv);
  if (typeof v === "object" && typeof v.length === "number") {
    const n = v.length;
    const out = [];
    for (let i = 0; i < n; i += 1) out.push(conv(typeof v.get === "function" ? v.get(i) : v[i]));
    return out;
  }
  return String(v);
};

const rowOf = (row, names) => {
  const out = {};
  for (const k of names) out[k] = conv(row[k]);
  return out;
};

Promise.resolve(mod.open(path)).then((r) => {
  const tables = [
    {
      name: "DocumentDataModel",
      rows: r.objects("DocumentDataModel").map((row) =>
        rowOf(row, ["id", "rootBlockId", "offSchemaProperties"]),
      ),
    },
    {
      name: "BlockDataModel",
      rows: r.objects("BlockDataModel").map((row) =>
        rowOf(row, ["id", "documentId", "type", "content", "style", "tags", "blocks"]),
      ),
    },
    {
      name: "FolderDataModel",
      rows: r.objects("FolderDataModel").map((row) =>
        rowOf(row, ["id", "name", "parentFolderId", "documentIds"]),
      ),
    },
  ];
  process.stdout.write(JSON.stringify(tables));
}).catch((e) => {
  console.error("extract failed:", String(e).slice(0, 300));
  process.exit(1);
});