import { Movimiento } from "../models/Movimiento";

export async function upsertMovimientos(rows: any[]) {
  if (!rows.length) return { upserted: 0, modified: 0 };

  const ops = rows.map((r) => ({
    updateOne: {
      filter: { cuenta: r.cuenta, fecha: r.fecha, moneda: r.moneda, instrumento: r.instrumento },
      update: {
        $set: {
          ...r,
          anio: r.fecha ? new Date(r.fecha).getFullYear() : null,
          mes: r.fecha ? (new Date(r.fecha).getMonth() + 1) : null,
        },
      },
      upsert: true,
    },
  }));

  const res = await Movimiento.bulkWrite(ops, { ordered: false });
  return { upserted: res.upsertedCount || 0, modified: res.modifiedCount || 0 };
}
