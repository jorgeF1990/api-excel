import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import { Cuenta } from "../models/Cuenta";
import { normalizarCuit, validarCuit, resolverEsPersonaFisica } from "../services/cuit";

async function main() {
  // Tomamos MONGO_URI o MONGO_URL o un default local
  const uri =
    process.env.MONGO_URI ||
    process.env.MONGO_URL ||
    "mongodb://127.0.0.1:27017/api-pisa";

  console.log("Conectando a Mongo en:", uri);

  await mongoose.connect(uri);
  console.log(" Conectado a Mongo");

  const cursor = Cuenta.find({}).cursor();
  let n = 0;

  for (let doc = await cursor.next(); doc != null; doc = await cursor.next()) {
    const anyDoc = doc as any;

    const cuit = normalizarCuit(anyDoc.cuit || anyDoc.raw?.CUIT);
    const cuitValido = validarCuit(cuit);
    const esPersonaFisica = resolverEsPersonaFisica(cuit, anyDoc.tipoTitular);

    await Cuenta.updateOne(
      { _id: anyDoc._id },
      { $set: { cuit, cuitValido, esPersonaFisica } }
    );

    n++;
  }

  console.log(" Documentos actualizados:", n);
  await mongoose.disconnect();
  console.log(" Desconectado de Mongo");
  process.exit(0);
}

main().catch((e) => {
  console.error(" Error en clasificar-existentes:", e);
  process.exit(1);
});
