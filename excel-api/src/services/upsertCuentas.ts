// src/services/upsertCuentas.ts
import { Cuenta } from "../models/Cuenta";
import { normalizarCuit, validarCuit, resolverEsPersonaFisica } from "../services/cuit";

export async function upsertCuentas(rows: any[]) {
  if (!rows.length) return { upserted: 0, modified: 0 };

  const ops = rows.map((r) => {
    const rawId = r["ID"] ?? r["Id"] ?? r["id"];
    const id = rawId != null ? String(rawId) : "";

    // 🔍 Detectar la columna de CUIT aunque tenga espacios / puntos / mayúsculas raras
    const cuitEntrada = (() => {
      if (r["CUIT"] != null) return r["CUIT"];
      // buscar por nombre de columna "parecido" a CUIT
      const entry = Object.entries(r).find(([k]) => {
        const limpio = k
          .toUpperCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "") // tildes
          .replace(/\s|\./g, "");         // espacios y puntos
        return limpio === "CUIT";
      });
      return entry ? entry[1] : undefined;
    })();

    const cuit = normalizarCuit(cuitEntrada);
    const cuitValido = validarCuit(cuit);
    const tipoTitular = r["Tipo Titular"] ?? r["Tipo titular"];
    const esPersonaFisica = resolverEsPersonaFisica(cuit, tipoTitular);

    const normalizados = {
      tipoCuenta: r["Tipo de cuenta"] ?? r["tipo de cuenta"],
      estado: r["Estado"] ?? r["estado"],
      denominacion: r["Denominación"] ?? r["Denominacion"],
      cuentaEspecial: parseBool(r["Cuenta Especial (CNV RG5528/2024)"]),
      alias: r["Alias"],
      titular: r["Titular"],
      tipoTitular,
      cartera: r["Cartera"],
      categoria: r["Categoría"] ?? r["Categoria"],
      administrador: r["Administrador"],
      operador: r["Operador"],
      sucursal: r["Sucursal"],
      claseCuenta: r["Clase de cuenta"] ?? r["Clase, de cuenta"],
      cuit,
      cuitValido,
      esPersonaFisica,
      ganancias: r["Ganancias"],
      iva: r["IVA"] ?? r["IVA ."],
    };

    return {
      updateOne: {
        filter: { id },
        update: {
          $set: {
            id,
            ...normalizados,
            raw: r,                      // fila original
            rawHeaders: Object.keys(r),  // encabezados originales
            actualizado: new Date(),
          },
        },
        upsert: true,
      },
    };
  });

  const res = await Cuenta.bulkWrite(ops, { ordered: false });
  return { upserted: res.upsertedCount || 0, modified: res.modifiedCount || 0 };
}

function parseBool(v: any): boolean | undefined {
  if (v === true || v === false) return v;
  if (v == null) return undefined;
  const s = String(v).trim().toLowerCase();
  if (["true", "si", "sí", "1", "x"].includes(s)) return true;
  if (["false", "no", "0", ""].includes(s)) return false;
  return undefined;
}
