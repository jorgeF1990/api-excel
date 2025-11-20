// index.js — Automatizador de descarga Excel (Vaadin) con soporte iframe + login + cron + ingesta
// Probado con Node 20/22 y Playwright 1.56.x

import { chromium } from "playwright";
import fs from "fs";
import path from "path";
import cron from "node-cron";
import dotenv from "dotenv";
dotenv.config();

// -------- Config --------
const TIMEOUT = parseInt(process.env.TIMEOUT_MS || "90000", 10);
const STORAGE_STATE = "./storageState.json";
const DOWNLOAD_DIR = process.env.DOWNLOAD_DIR || "./downloads";
const DEBUG_DIR = "./debug";

if (!fs.existsSync(DOWNLOAD_DIR)) fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
if (!fs.existsSync(DEBUG_DIR)) fs.mkdirSync(DEBUG_DIR, { recursive: true });

// -------- Utils --------
function nowStamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}
function safeJSON(v, def = []) {
  try {
    if (!v || !String(v).trim()) return def;
    const p = JSON.parse(v);
    if (Array.isArray(p)) return p;
    if (p && typeof p === "object") return [p];
    return def;
  } catch {
    return def;
  }
}

// -------- Login (Vaadin) --------
async function doLogin(page) {
  const USER = process.env.USER;
  const PASS = process.env.PASS;
  if (!USER || !PASS) {
    console.warn("  No hay USER/PASS en .env; omito login automático.");
    return false;
  }

  console.log(" Intentando login automático (Vaadin)…");

  const USER_SEL = (process.env.LOGIN_USER_SELECTOR || "").trim(); // ej: input.v-textfield-username
  const PASS_SEL = (process.env.LOGIN_PASS_SELECTOR || "").trim(); // ej: input.v-textfield-pass
  const BTN_SEL  = (process.env.LOGIN_BUTTON_SELECTOR  || "").trim(); // ej: .v-button:has-text("Ingresar / Log In")

  // Campo contraseña (si no está, asumimos ya logueado)
  let passInput = PASS_SEL
    ? page.locator(PASS_SEL).first()
    : page.locator("input.v-textfield-pass, input[type='password']").first();

  if (!(await passInput.isVisible().catch(() => false))) {
    console.warn("  No encontré campo de contraseña visible. Puede que ya estés logueado.");
    return false;
  }

  // Campo usuario
  let userInput = null;
  if (USER_SEL) {
    const cand = page.locator(USER_SEL).first();
    if (await cand.isVisible().catch(() => false)) userInput = cand;
  }
  if (!userInput) {
    const candidates = [
      "input.v-textfield-username",
      "input[type='text']:not([type='password'])",
      "input[type='email']",
    ];
    for (const sel of candidates) {
      const cand = page.locator(sel).first();
      if (await cand.isVisible().catch(() => false)) { userInput = cand; break; }
    }
  }

  try {
    if (userInput) await userInput.fill(USER, { timeout: TIMEOUT });
    await passInput.fill(PASS, { timeout: TIMEOUT });
  } catch (e) {
    console.warn("  No pude completar usuario/contraseña:", e.message);
    return false;
  }

  // Botón
  let loginBtn = BTN_SEL
    ? page.locator(BTN_SEL).first()
    : page.locator(
        '.v-button:has-text("Ingresar / Log In"), .v-button:has-text("Ingresar"), button:has-text("Ingresar"), button:has-text("Login")'
      ).first();

  try {
    if (await loginBtn.isVisible().catch(() => false)) {
      await Promise.all([
        page.waitForLoadState("domcontentloaded", { timeout: TIMEOUT }).catch(()=>{}),
        loginBtn.click({ timeout: TIMEOUT }),
      ]);
    } else {
      await passInput.press("Enter");
      await page.waitForLoadState("domcontentloaded", { timeout: TIMEOUT }).catch(()=>{});
    }
    console.log(" Login enviado.");
    return true;
  } catch (e) {
    console.warn("  Falló click/enter del login:", e.message);
    return false;
  }
}

// -------- Contexto con sesión --------
async function openWithSession(browser) {
  const context = fs.existsSync(STORAGE_STATE)
    ? await browser.newContext({ storageState: STORAGE_STATE, acceptDownloads: true, ignoreHTTPSErrors: true })
    : await browser.newContext({ acceptDownloads: true, ignoreHTTPSErrors: true });

  const page = await context.newPage();
  await page.goto(process.env.BASE_URL, { waitUntil: "domcontentloaded", timeout: TIMEOUT }).catch(()=>{});

  // Si hay login visible, intentarlo
  const passVisible = await page
    .locator(process.env.LOGIN_PASS_SELECTOR || "input.v-textfield-pass, input[type='password']")
    .first()
    .isVisible()
    .catch(()=>false);

  if (passVisible) {
    const ok = await doLogin(page);
    if (ok) {
      await context.storageState({ path: STORAGE_STATE });
      await page.goto(process.env.BASE_URL, { waitUntil: "domcontentloaded", timeout: TIMEOUT }).catch(()=>{});
    }
  }
  return { context, page };
}

// -------- Escaneo por frame --------
async function scanFrameCandidates(frame) {
  return await frame.evaluate(() => {
    function playableSelector(el) {
      if (el.matches("vaadin-button")) {
        const cap = el.innerText?.trim();
        return cap ? `vaadin-button:has-text("${cap}")` : "vaadin-button";
      }
      if (el.matches("button")) {
        const cap = el.innerText?.trim();
        return cap ? `button:has-text("${cap}")` : "button";
      }
      if (el.matches("a")) {
        const cap = el.innerText?.trim();
        return cap ? `a:has-text("${cap}")` : "a";
      }
      if (el.matches(".v-button")) {
        const cap = el.innerText?.trim();
        return cap ? `.v-button:has-text("${cap}")` : ".v-button";
      }
      if (el.matches("img")) {
        const src = el.getAttribute("src") || "";
        const tail = src.split("/").pop() || "icon.png";
        return `img[src*="${tail}"]`;
      }
      const cls = (el.getAttribute("class") || "").split(/\s+/).filter(Boolean)[0];
      return cls ? `.${cls}` : el.tagName.toLowerCase();
    }

    const all = Array.from(document.querySelectorAll("vaadin-button, .v-button, button, a, div, span, img"));
    const hits = [];
    for (const el of all) {
      const text = (el.innerText || el.getAttribute("title") || "").toLowerCase();
      const src = (el.getAttribute("src") || "").toLowerCase();
      const role = (el.getAttribute("role") || "").toLowerCase();
      const clickable = el.tagName === "A" || el.tagName === "BUTTON" || role === "button" || el.classList.contains("v-button");

      const looksExport =
        /export|xlsx|excel|descarg/.test(text) ||
        /xlsx|excel|doc_excel/.test(src);

      if (looksExport) {
        hits.push({
          tag: el.tagName.toLowerCase(),
          text: (el.innerText || "").trim().slice(0, 120),
          title: el.getAttribute("title") || "",
          src: el.getAttribute("src") || "",
          role: el.getAttribute("role") || "",
          classes: el.className || "",
          clickable,
          selector: playableSelector(el),
        });
      }
    }
    return hits;
  });
}

function fallbackSelectors() {
  const label = (process.env.EXPORT_TEXT || "Exportar").trim();
  const imgPart = (process.env.EXPORT_IMG_CONTAINS || "doc_excel_table").trim();
  return [
    `vaadin-button:has-text("${label}")`,
    `.v-button:has-text("${label}")`,
    `button:has-text("${label}")`,
    `a:has-text("${label}")`,
    `img.v-icon[src*="${imgPart}"]`,
    `img[src*="${imgPart}"]`,
  ];
}

async function trySelectorsInFrame(frame, selectors, page) {
  for (const sel of selectors) {
    const loc = frame.locator(sel).first();
    const visible = await loc.isVisible({ timeout: 1500 }).catch(() => false);
    if (!visible) continue;
    try {
      const [download] = await Promise.all([
        frame.waitForEvent("download", { timeout: TIMEOUT }).catch(() => null),
        loc.click({ timeout: 6000 }),
      ]);
      if (download) return download;

      // algunos Vaadin disparan el download en "page" principal
      const pageDownload = await page.waitForEvent("download", { timeout: 5000 }).catch(() => null);
      if (pageDownload) return pageDownload;
    } catch {
      // seguir probando…
    }
  }
  return null;
}

// -------- Descarga (con iframes) --------
async function downloadExcel(page) {
  console.log("⬇  Buscando botón de export (incluyendo iframes)…");

  // 1) PRE_STEPS
  const preSteps = safeJSON(process.env.PRE_STEPS, []);
  for (const s of preSteps) {
    if (s.click) {
      console.log("→ click", s.click);
      await page.locator(String(s.click)).first().click({ timeout: 8000 }).catch(() => {});
    }
    if (typeof s.wait === "number") await page.waitForTimeout(s.wait);
  }

  // 2) frames a revisar
  const allFrames = page.frames();
  const hint = (process.env.IFRAME_URL_CONTAINS || "").trim();
  let targetFrames = hint ? allFrames.filter(f => (f.url() || "").includes(hint)) : allFrames;
  if (!targetFrames.length) targetFrames = allFrames;

  // principal primero
  targetFrames = [page.mainFrame(), ...targetFrames.filter(f => f !== page.mainFrame())];

  // 3) lista de selectores a probar
  const selectorsToTry = [];
  if (process.env.EXPORT_SELECTOR && process.env.EXPORT_SELECTOR.trim()) {
    selectorsToTry.push(process.env.EXPORT_SELECTOR.trim());
  }

  // 4) escanear candidatos por frame
  for (const f of targetFrames) {
    const url = f.url();
    const cands = await scanFrameCandidates(f).catch(() => []);
    if (cands.length) {
      console.log(` Candidatos en frame: ${url}`);
      console.table(cands);
      for (const c of cands) if (c.selector) selectorsToTry.push(c.selector);
    }
  }

  // 5) fallbacks
  if (!selectorsToTry.length) selectorsToTry.push(...fallbackSelectors());

  // 6) intentar en cada frame hasta descargar
  for (const f of targetFrames) {
    const dl = await trySelectorsInFrame(f, selectorsToTry, page);
    if (dl) {
      const suggested = await dl.suggestedFilename();
      const finalName = suggested && /\.\w+$/.test(suggested) ? suggested : `export_${nowStamp()}.xlsx`;
      const outPath = path.join(DOWNLOAD_DIR, finalName);
      await dl.saveAs(outPath);
      console.log(` Excel guardado en: ${outPath}`);
      return outPath;
    }
  }

  // 7) snapshot y error claro
  const ts = nowStamp();
  const html = path.join(DEBUG_DIR, `page_${ts}.html`);
  const png  = path.join(DEBUG_DIR, `page_${ts}.png`);
  await fs.promises.writeFile(html, await page.content(), "utf8");
  await page.screenshot({ path: png, fullPage: true });
  console.log(" No se encontró el botón de export en ningún frame.");
  console.log(`Snapshot: ${html}  ${png}`);
  throw new Error(' No encontré el botón/icono de “Exportar”. Completá IFRAME_URL_CONTAINS y/o EXPORT_SELECTOR en .env');
}

// -------- Una corrida manual --------
async function runOnce() {
  console.log("▶ Ejecutando descarga manual…");
  const headless = String(process.env.HEADLESS || "false").toLowerCase() !== "false";
  const browser = await chromium.launch({ headless });

  const { context, page } = await openWithSession(browser);
  try {
    const filePath = await downloadExcel(page);

    // Ingesta opcional a tu microservicio
    if (process.env.INGEST_URL && process.env.API_KEY) {
      console.log(" Ingestando en API…");
      // Node 20/22: usar Blob/FormData nativas para multipart
      const buf = await fs.promises.readFile(filePath);
      const fd = new FormData();
      fd.append(
        "file",
        new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
        path.basename(filePath)
      );
      const resp = await fetch(process.env.INGEST_URL, {
        method: "POST",
        headers: { "x-api-key": process.env.API_KEY },
        body: fd,
      });
      const text = await resp.text().catch(()=> "");
      console.log("Respuesta API:", resp.status, text.slice(0, 400));
    }
  } catch (e) {
    console.error(" Error en runOnce:", e.message || e);
    const ts = nowStamp();
    const html = path.join(DEBUG_DIR, `page_${ts}.html`);
    const png  = path.join(DEBUG_DIR, `page_${ts}.png`);
    await fs.promises.writeFile(html, await page.content(), "utf8").catch(()=>{});
    await page.screenshot({ path: png, fullPage: true }).catch(()=>{});
    console.error(`Guardé snapshot:\n  HTML: ${html}\n  PNG : ${png}`);
  } finally {
    await browser.close();
  }
}

// -------- Scheduler (3 veces/día) --------
function schedule() {
  const tz = process.env.TZ || "America/Argentina/Buenos_Aires";
  const times = (process.env.RUN_TIMES || "09:00,13:00,17:30").split(",").map(s => s.trim()).filter(Boolean);
  console.log(` Programando descargas (${tz}) → ${times.join(", ")}`);
  for (const t of times) {
    const [h, m] = t.split(":");
    cron.schedule(`${m} ${h} * * *`, () => runOnce(), { timezone: tz });
  }
}

// -------- CLI --------
const arg = process.argv[2];
if (arg === "--once") {
  runOnce();
} else if (arg === "--login") {
  (async () => {
    console.log(" Intentando login manual...");
    const browser = await chromium.launch({ headless: false });
    const context = await browser.newContext({ acceptDownloads: true, ignoreHTTPSErrors: true });
    const page = await context.newPage();
    await page.goto(process.env.BASE_URL, { waitUntil: "domcontentloaded", timeout: TIMEOUT }).catch(()=>{});
    await doLogin(page);
    await context.storageState({ path: STORAGE_STATE });
    console.log(" Sesión guardada en", STORAGE_STATE);
    await browser.close();
  })();
} else {
  schedule();
}
