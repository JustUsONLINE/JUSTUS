export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        value += character;
      }
    } else if (character === '"' && value.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(value.trim());
      value = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(value.trim());
      if (row.some((cell) => cell.length)) rows.push(row);
      row = [];
      value = "";
    } else {
      value += character;
    }
  }

  if (quoted) throw new Error("The CSV file contains an unclosed quoted field.");
  row.push(value.trim());
  if (row.some((cell) => cell.length)) rows.push(row);
  if (rows.length < 2) throw new Error("Add a header row and at least one pickup line.");

  const headers = rows.shift().map((header) => header.toLocaleLowerCase("en"));
  if (headers[0] !== "text" || headers[1] !== "style" || headers.length > 3
    || new Set(headers).size !== headers.length
    || headers.some((header) => !["text", "style", "tags"].includes(header))) {
    throw new Error("CSV headers must be text,style, with an optional tags column.");
  }
  const textIndex = headers.indexOf("text");
  const styleIndex = headers.indexOf("style");
  const tagsIndex = headers.indexOf("tags");
  return rows.map((cells, index) => {
    if (cells.length !== headers.length) throw new Error(`CSV row ${index + 2} has the wrong number of columns.`);
    return {
      text: cells[textIndex],
      style: cells[styleIndex],
      tags: tagsIndex < 0 ? [] : cells[tagsIndex].split("|").map((tag) => tag.trim()).filter(Boolean),
    };
  });
}
