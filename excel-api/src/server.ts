import "dotenv/config";
import express from "express";
import cors from "cors";
import pino from "pino";
import pinoHttp from "pino-http";
import { connectMongo } from "./services/mongo";
import health from "./routes/health";
import ingest from "./routes/ingest";
import data from "./routes/data";
import { errorHandler } from "./middleware/errors";
import  cuentas from "./routes/cuentas";

const app = express();
const log = pino({ level: process.env.LOG_LEVEL || "info" });

app.use(cors());
app.use(express.json({ limit: "20mb" }));
app.use(pinoHttp({ logger: log }));

app.use("/health", health);
app.use("/ingesta", ingest);
app.use("/datos", data);
app.use("/cuentas", cuentas);

app.use(errorHandler);

const port = process.env.PORT || 4000;

connectMongo()
  .then(() => app.listen(port, () => log.info(`excel-api escuchando en :${port}`)))
  .catch((e) => {
    log.error(e, "No se pudo conectar a Mongo");
    process.exit(1);
  });
