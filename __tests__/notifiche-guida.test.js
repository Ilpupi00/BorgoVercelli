process.env.DATABASE_URL = "postgres://u:p@localhost:5432/db";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { endpointValido } = require("../src/shared/utils/push-endpoint");

describe("indirizzi a cui il server può scrivere", () => {
  it("accetta i servizi di Google, Mozilla, Apple e Microsoft", () => {
    for (const u of ["https://fcm.googleapis.com/fcm/send/a:b", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/QA", "https://wns2-par02p.notify.windows.com/w/?token=x"])
      expect(endpointValido(u)).toBe(true);
  });
  it("rifiuta reti interne, imitazioni, http e porte insolite", () => {
    for (const u of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/latest", "https://fcm.googleapis.com.evil.it/x", "https://evilpush.apple.com/x",
      "https://fcm.googleapis.com@evil.it/x", "https://fcm.googleapis.com:8443/x", "postgres.railway.internal", "", null, {}, `https://web.push.apple.com/${"a".repeat(3000)}`])
      expect(endpointValido(u)).toBe(false);
  });
});

/** Esegue statoNotifiche come se fosse nel browser descritto */
const stato = async ({ ua, touch = 0, installata = false, push = true, permesso = "default", iscritto = false }) => {
  const w = {};
  const navigator = { userAgent: ua, maxTouchPoints: touch, standalone: installata };
  if (push) navigator.serviceWorker = { getRegistration: async () => ({ pushManager: { getSubscription: async () => (iscritto ? {} : null) } }) };
  if (push) Object.assign(w, { PushManager: class {}, Notification: { permission: permesso } });
  const contesto = vm.createContext(Object.assign(w, { navigator, console: { log() {}, warn() {}, error() {} }, matchMedia: () => ({ matches: installata }) }));
  contesto.window = contesto;
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/public/assets/scripts/push-notifications.js"), "utf8"), contesto);
  const r = await contesto.statoNotifiche();
  return `${r.dispositivo}:${r.stato}`;
};
const IPHONE = (v) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 Version/${v.replace("_", ".")} Mobile/15E148 Safari/604.1`;
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36";

describe("statoNotifiche", () => {
  it.each([
    ["iPhone in Safari", { ua: IPHONE("18_5"), push: false }, "iphone:installa"],
    ["iPhone aggiunto alla Home", { ua: IPHONE("18_5"), installata: true }, "iphone:spente"],
    ["iPhone con iOS vecchio", { ua: IPHONE("16_3"), push: false }, "iphone:aggiorna"],
    ["iPad che si presenta come Mac", { ua: MAC, touch: 5, push: false }, "iphone:installa"],
    ["Mac", { ua: MAC }, "mac:spente"],
    ["dentro Instagram", { ua: `${IPHONE("18_5")} Instagram 300.0`, push: false }, "iphone:browser"],
    ["Android iscritto", { ua: ANDROID, permesso: "granted", iscritto: true }, "android:attive"],
    ["Android bloccato", { ua: ANDROID, permesso: "denied" }, "android:bloccate"],
    ["browser senza notifiche", { ua: "Mozilla/5.0 (Windows NT 10.0) Vecchio/1.0", push: false }, "computer:assenti"],
  ])("%s", async (_nome, dati, atteso) => expect(await stato(dati)).toBe(atteso));
});

/** Un browser finto già iscritto con una chiave; la chiave del server può essere un'altra */
const browser = ({ usata, server, rete = true, rinnovo = null, fallisce = false }) => {
  const byte = (testo) => Uint8Array.from(Buffer.from(testo, "base64url"));
  const memoria = rinnovo ? { pushRinnovo: rinnovo } : {};
  const fatti = { disiscritto: 0, iscritto: 0, inviate: [], memoria };
  const nuovaSub = (chiave, endpoint) => ({ endpoint, options: { applicationServerKey: chiave.slice().buffer }, unsubscribe: async () => { fatti.disiscritto++; sub = null; return true; } });
  let sub = usata ? nuovaSub(byte(usata), "vecchia") : null;
  const pushManager = {
    getSubscription: async () => sub,
    subscribe: async ({ applicationServerKey }) => {
      if (fallisce) throw new Error("rete assente");
      fatti.iscritto++;
      return (sub = nuovaSub(applicationServerKey, "nuova"));
    },
  };
  const c = vm.createContext({
    navigator: { userAgent: ANDROID, serviceWorker: { getRegistration: async () => ({ pushManager }) } },
    PushManager: class {}, Notification: { permission: "granted" }, AbortSignal, Uint8Array,
    atob: (s) => Buffer.from(s, "base64").toString("latin1"),
    localStorage: { getItem: (k) => memoria[k] ?? null, setItem: (k, v) => { memoria[k] = v; }, removeItem: (k) => { delete memoria[k]; } },
    console: { log() {}, warn() {}, error() {} },
    fetch: async (via, o) => {
      if (via === "/push/vapidPublicKey") { if (!rete) throw new Error("rete"); return { json: async () => ({ publicKey: server }) }; }
      fatti.inviate.push(JSON.parse(o.body).endpoint);
      return { ok: true };
    },
  });
  c.window = c;
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/public/assets/scripts/push-notifications.js"), "utf8"), c);
  return { c, fatti };
};

describe("cambio della chiave delle notifiche", () => {
  const A = Buffer.alloc(65, 1).toString("base64url");
  const B = Buffer.alloc(65, 2).toString("base64url");

  it("con la chiave nuova rifà l'iscrizione da solo e la registra", async () => {
    const { c, fatti } = browser({ usata: A, server: B });
    expect(await c.syncPushSubscription()).toBe(true);
    expect(fatti).toEqual({ disiscritto: 1, iscritto: 1, inviate: ["nuova"], memoria: {} });
  });
  it("con la stessa chiave non tocca nulla", async () => {
    const { c, fatti } = browser({ usata: A, server: A });
    await c.syncPushSubscription();
    expect(fatti).toMatchObject({ disiscritto: 0, iscritto: 0, inviate: ["vecchia"] });
  });
  it("se la chiave non si legge o è vuota tiene l'iscrizione", async () => {
    for (const dati of [{ usata: A, server: B, rete: false }, { usata: A, server: "" }]) {
      const { c, fatti } = browser(dati);
      await c.syncPushSubscription();
      expect(fatti).toMatchObject({ disiscritto: 0, iscritto: 0, inviate: ["vecchia"] });
    }
  });
  it("un rinnovo interrotto si riprende alla visita dopo", async () => {
    const a = browser({ usata: A, server: B, fallisce: true });
    expect(await a.c.syncPushSubscription()).toBe(false);
    expect(a.fatti.memoria).toEqual({ pushRinnovo: "1" });
    const b = browser({ server: B, rinnovo: "1" });
    expect(await b.c.syncPushSubscription()).toBe(true);
    expect(b.fatti).toMatchObject({ iscritto: 1, inviate: ["nuova"], memoria: {} });
  });
  it("chi le ha spente resta senza, e due controlli insieme rinnovano una volta sola", async () => {
    const spente = browser({ server: B });
    expect(await spente.c.syncPushSubscription()).toBe(false);
    expect(spente.fatti.iscritto).toBe(0);
    const { c, fatti } = browser({ usata: A, server: B });
    await Promise.all([c.syncPushSubscription(), c.syncPushSubscription()]);
    expect(fatti).toMatchObject({ disiscritto: 1, iscritto: 1 });
  });
  it("chi le spegne non se le ritrova accese dopo un rinnovo interrotto", async () => {
    const { c, fatti } = browser({ usata: A, server: A, rinnovo: "1" });
    c.navigator.serviceWorker.ready = c.navigator.serviceWorker.getRegistration();
    await vm.runInContext("new PushNotificationManager().unsubscribe()", c);
    await c.syncPushSubscription();
    expect(fatti).toMatchObject({ disiscritto: 1, iscritto: 0, memoria: {} });
  });
  it("al login non aspetta il rinnovo", async () => {
    const { c, fatti } = browser({ usata: A, server: B });
    await c.syncPushSubscription(false);
    expect(fatti).toMatchObject({ disiscritto: 0, inviate: ["vecchia"] });
  });
});
