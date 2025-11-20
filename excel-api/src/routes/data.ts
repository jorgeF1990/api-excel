import { Router } from "express";
import { Movimiento } from "../models/Movimiento";

const router = Router();

router.post("/", async (req, res, next) => {
  try {
    const { cuenta, fechaDesde, fechaHasta, includeARS, includeUSD } = req.body || {};
    if (!cuenta || !fechaDesde || !fechaHasta)
      return res.status(400).json({ ok: false, message: "cuenta, fechaDesde, fechaHasta son requeridos" });

    const monedas = [];
    if (includeARS) monedas.push("ARS");
    if (includeUSD) monedas.push("USD");

    const q: any = {
      cuenta: String(cuenta),
      fecha: {
        $gte: new Date(`${fechaDesde}T00:00:00Z`),
        $lte: new Date(`${fechaHasta}T23:59:59Z`),
      },
    };
    if (monedas.length) q.moneda = { $in: monedas };

    const data = await Movimiento.find(q, { _id: 0 }).sort({ fecha: 1, instrumento: 1 }).lean();
    res.json({ ok: true, data });
  } catch (e) { next(e); }
});

export default router;
