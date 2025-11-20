import { Schema, model } from "mongoose";

const cuentaSchema = new Schema(
  {
    id: { type: String, required: true, unique: true }, // "ID" del Excel

    // Campos normalizados para búsquedas
    tipoCuenta: { type: String },
    estado: { type: String },
    denominacion: { type: String, index: true },
    cuentaEspecial: { type: Boolean },
    alias: { type: String },
    titular: { type: String },
    tipoTitular: { type: String },
    cartera: { type: String },
    categoria: { type: String },
    administrador: { type: String },
    operador: { type: String },
    sucursal: { type: String },
    claseCuenta: { type: String },

    // CUIT y tipo de persona
    cuit: { type: String, index: true },           // normalizado (solo números)
    cuitValido: { type: Boolean },
    esPersonaFisica: { type: Boolean, index: true }, // true = física, false = no física

    ganancias: { type: String },
    iva: { type: String },

    // Fila completa del Excel
    raw: { type: Schema.Types.Mixed, required: true },   // { "ID": "...", "Tipo de cuenta": "...", ... }
    rawHeaders: [{ type: String }],                      // orden de las columnas

    actualizado: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

// Índices
cuentaSchema.index({ id: 1 }, { unique: true });
cuentaSchema.index(
  { denominacion: "text", titular: "text" },
  { weights: { denominacion: 2, titular: 1 } }
);

export const Cuenta = model("Cuenta", cuentaSchema);
