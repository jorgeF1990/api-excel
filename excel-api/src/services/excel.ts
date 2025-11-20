import * as XLSX from "xlsx";

export type TipoPlanilla = "cuentas" | "movimientos";

export function detectarHeaderYTipo(buffer: Buffer): {
  tipo: TipoPlanilla;
  headers: string[];
  dataRows: any[];
} {
  const wb = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) throw Object.assign(new Error("No se encontró ninguna hoja"), { status: 400 });

  const matrix = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: null });
  if (!matrix.length) throw Object.assign(new Error("El Excel está vacío"), { status: 400 });

  // buscar primera fila con al menos 3 celdas no vacías como encabezado
  let headerRow = 0;
  for (let i = 0; i < matrix.length; i++) {
    const filled = (matrix[i] || []).filter((x) => x !== null && String(x).trim() !== "").length;
    if (filled >= 3) { headerRow = i; break; }
  }
  const headers = (matrix[headerRow] || []).map((h) => String(h ?? "").trim());

  // datos desde la fila siguiente
  const dataRows = XLSX.utils.sheet_to_json<any>(ws, {
    defval: null, raw: true, range: headerRow + 1, header: headers
  });

  // auto-detección de tipo
  const hLower = headers.map((h) => h.toLowerCase());
  const esCuentas =
    hLower.includes("id") &&
    (hLower.includes("tipo de cuenta") || hLower.includes("tipo de cuenta")) &&
    (hLower.includes("denominación") || hLower.includes("denominacion")) &&
    hLower.includes("cuit");

  const esMovimientos =
    hLower.includes("cuenta") &&
    hLower.some((h) => h.startsWith("fecha")) &&
    hLower.includes("moneda") &&
    (hLower.includes("instrumento") || hLower.includes("ticker") || hLower.includes("especie"));

  if (esCuentas) return { tipo: "cuentas", headers, dataRows };
  if (esMovimientos) return { tipo: "movimientos", headers, dataRows };

  const detalle = headers.join(" | ");
  throw Object.assign(new Error(`No se pudo identificar el tipo de planilla. Encabezados: ${detalle}`), { status: 422 });
}
