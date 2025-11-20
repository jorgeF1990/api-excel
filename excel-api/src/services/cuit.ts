// src/services/cuit.ts
export function normalizarCuit(str?: string | null): string | undefined {
  if (!str) return undefined;
  const s = String(str).replace(/[^\d]/g, "");
  return s.length === 11 ? s : undefined;
}

export function validarCuit(cuit?: string | null): boolean {
  const n = normalizarCuit(cuit);
  if (!n) return false;
  // Algoritmo dígito verificador CUIT
  const nums = n.split("").map(Number);
  const base = [5,4,3,2,7,6,5,4,3,2];
  const dv = nums[10];
  const sum = base.reduce((acc, b, i) => acc + b * nums[i], 0);
  let mod = 11 - (sum % 11);
  if (mod === 11) mod = 0;
  if (mod === 10) mod = 9;
  return dv === mod;
}

/**
 * Regla práctica:
 * 20,23,24,27 => Persona Física
 * 30,33,34    => No física (jurídica/otras)
 * Si no se puede inferir, usa "tipoTitular" si vino en el Excel.
 */
export function esPersonaFisicaPorCuit(cuit?: string | null): boolean | undefined {
  const n = normalizarCuit(cuit);
  if (!n) return undefined;
  const pref = n.slice(0,2);
  if (["20","23","24","27"].includes(pref)) return true;
  if (["30","33","34"].includes(pref)) return false;
  return undefined;
}

/** Decide si es persona física combinando CUIT + tipoTitular del Excel */
export function resolverEsPersonaFisica(cuit?: string | null, tipoTitular?: string | null): boolean | undefined {
  const porCuit = esPersonaFisicaPorCuit(cuit);
  if (typeof porCuit === "boolean") return porCuit;
  if (tipoTitular) {
    const t = tipoTitular.toLowerCase();
    if (t.includes("físico") || t.includes("fisico") || t === "fisico") return true;
    if (t.includes("ideal") || t.includes("juríd") || t.includes("jurid") || t.includes("sociedad")) return false;
  }
  return undefined;
}
