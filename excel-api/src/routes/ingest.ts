// src/routes/ingest.ts
import { Router } from "express";
import multer from "multer";
import * as XLSX from "xlsx"; // (solo lo usamos en /inspect)
import { requireApiKey } from "../middleware/auth";
import { detectarHeaderYTipo } from "../services/excel";
import { upsertMovimientos } from "../services/upsert";
import { upsertCuentas } from "../services/upsertCuentas";

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

router.post("/upload", requireApiKey, upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false, message: "Falta archivo 'file'" });

    const { tipo, headers, dataRows } = detectarHeaderYTipo(req.file.buffer);

    if (tipo === "cuentas") {
      const stats = await upsertCuentas(dataRows);
      return res.json({ ok: true, tipo, ...stats, headers });
    } else {
      const stats = await upsertMovimientos(normalizarMovimientos(dataRows));
      return res.json({ ok: true, tipo, ...stats, headers });
    }
  } catch (e: any) {
    const status = e.status || 500;
    return res.status(status).json({ ok: false, message: e.message });
  }
});

// Opcional: endpoint para inspeccionar headers/primeras filas
router.post("/inspect", requireApiKey, upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ ok: false, message: "Falta archivo 'file'" });
  const wb = XLSX.read(req.file.buffer, { type: "buffer", cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rowsRaw = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: null });
  const headers = (rowsRaw[0] || []).map((h) => String(h ?? "").trim());
  const sample = rowsRaw.slice(0, 6);
  return res.json({ ok: true, headers, sample });
});

// ---- helpers ----
function normalizarMovimientos(rows: any[]) {
  return rows.map((r: any) => ({
    cuenta: String(r["cuenta"] ?? r["Comitente"] ?? r["ID"] ?? "").trim(),
    fecha: new Date(r["fecha"] ?? r["Fecha"] ?? r["Fec"]),
    moneda: String(r["moneda"] ?? r["Moneda"] ?? "").toUpperCase(),
    instrumento: String(r["instrumento"] ?? r["Ticker"] ?? r["Especie"] ?? r["Activo"] ?? "").trim(),
    precio: toNumber(r["precio"] ?? r["Precio"]),
    cantidad: toNumber(r["cantidad"] ?? r["Cantidad"]),
    valor: toNumber(r["valor"] ?? r["Importe"] ?? r["Monto"] ?? r["Total"]),
    actualizado: new Date(),
  }));
}

function toNumber(v: any) {
  if (v == null || v === "") return undefined;
  if (typeof v === "number") return v;
  if (typeof v === "string") return Number(v.replace(/\./g, "").replace(",", "."));
  return undefined;
}

export default router;
