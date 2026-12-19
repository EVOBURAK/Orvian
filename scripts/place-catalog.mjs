// Keep the row format and order used by the native spatial index. Metro evaluates
// the short list of strings on import, not thousands of nested array literals.
export function packCatalog({ rows, ...header }) {
  const blocks = [];
  for (let i = 0; i < rows.length; i += 192) blocks.push(JSON.stringify(rows.slice(i, i + 192)));
  return { ...header, count: rows.length, blocks };
}

export function readCatalog(json) {
  const { blocks, count, ...catalog } = JSON.parse(json);
  if (!blocks) return catalog;
  const rows = blocks.flatMap((block) => JSON.parse(block));
  if (rows.length !== count) throw new Error('Eksik yer verisi');
  return { ...catalog, rows };
}
