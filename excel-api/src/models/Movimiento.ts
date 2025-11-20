import { Schema, model } from "mongoose";

const movimientoSchema = new Schema({
  cuenta: { type: String, required: true },
  fecha: { type: Date, required: true },
  moneda: { type: String, enum: ["ARS", "USD"], required: true },
  instrumento: { type: String, required: true },
  precio: Number,
  cantidad: Number,
  valor: Number,
  actualizado: { type: Date, default: Date.now },
  anio: Number,
  mes: Number,
}, { timestamps: true });

movimientoSchema.index({ cuenta: 1, fecha: 1, moneda: 1, instrumento: 1 }, { unique: true });
movimientoSchema.index({ cuenta: 1, fecha: 1 });

export const Movimiento = model("Movimiento", movimientoSchema);
