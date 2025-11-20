// src/routes/cuentas.ts
import { Router } from "express";
import { Cuenta } from "../models/Cuenta";
import { normalizarCuit } from "../services/cuit";

const router = Router();

/**
 * GET /cuentas/:id
 * Devuelve la cuenta completa (normalizados + raw)
 */
router.get("/:id", async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    if (!id) {
      return res.status(400).json({ ok: false, message: "Falta id" });
    }

    const doc = await Cuenta.findOne({ id }).lean();
    if (!doc) {
      return res.status(404).json({ ok: false, message: "No encontrado" });
    }

    return res.json({ ok: true, data: doc });
  } catch (e: any) {
    console.error("GET /cuentas/:id error:", e);
    return res.status(500).json({ ok: false, message: e.message });
  }
});

/**
 * POST /cuentas/search
 * Body:
 *   q?: string
 *   cuit?: string   // con o sin guiones
 *   esPersonaFisica?: boolean
 *   estado?: string
 *   limit?: number
 */
router.post("/search", async (req, res) => {
  try {
    const { q, cuit, esPersonaFisica, estado } = req.body || {};
    const limit = Math.min(Number(req.body?.limit) || 20, 200);

    const and: any[] = [];

    // 1) Filtro por CUIT normalizado (solo números)
    if (cuit) {
      const original = String(cuit).trim();
      const normalizado = normalizarCuit(original); // "20248035855"

      const or: any[] = [];

      // si tenemos 11 dígitos -> buscar en campo normalizado
      if (normalizado && normalizado.length === 11) {
        or.push({ cuit: normalizado });
      }

      // fallback: buscar el texto tal cual (por si se guardó con guiones en algún lado de raw)
      const esc = original.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      or.push({ "raw.CUIT": { $regex: esc, $options: "i" } });

      // si normalizado existe, buscar también por esos dígitos en raw (por si la columna se llama distinto)
      if (normalizado) {
        or.push({ "raw.CUIT": { $regex: normalizado, $options: "i" } });
      }

      and.push({ $or: or });
    }

    // 2) Filtro por persona física
    if (typeof esPersonaFisica === "boolean") {
      and.push({ esPersonaFisica });
    }

    // 3) Filtro por estado
    if (estado) {
      and.push({ estado });
    }

    // 4) Texto por denominación / titular
    if (q) {
      and.push({
        $or: [
          { denominacion: { $regex: q, $options: "i" } },
          { titular: { $regex: q, $options: "i" } },
        ],
      });
    }

    const query = and.length ? { $and: and } : {};

    console.log("POST /cuentas/search body:", req.body);
    console.log("POST /cuentas/search query:", JSON.stringify(query, null, 2));

    let docs = await Cuenta.find(query).limit(limit).lean();

    // Fallback extra: si buscamos por CUIT y no encontramos nada, probamos una búsqueda muy amplia
    if ((!docs || docs.length === 0) && cuit) {
      const original = String(cuit).trim();
      const normalizado = normalizarCuit(original);
      const regex = normalizado || original;

      console.log("Fallback fuzzy search por CUIT en raw completo:", regex);

      docs = await Cuenta.find({
        $or: [
          { cuit: normalizado || "__no_cuit__" },
          { "raw.CUIT": { $regex: regex, $options: "i" } },
        ],
      })
        .limit(limit)
        .lean();
    }

    return res.json({
      ok: true,
      count: docs.length,
      data: docs,
    });
  } catch (e: any) {
    console.error("POST /cuentas/search error:", e);
    return res.status(500).json({ ok: false, message: e.message });
  }
});

export default router;
