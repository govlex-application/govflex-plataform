import { parentPort, workerData } from "node:worker_threads";
import { extrairLocal } from "./documentos.mjs";
try {
  parentPort.postMessage({ result: await extrairLocal(workerData) });
} catch (e) {
  parentPort.postMessage({ error: e.message, status: e.status });
}
