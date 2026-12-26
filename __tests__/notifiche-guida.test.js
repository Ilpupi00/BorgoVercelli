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
