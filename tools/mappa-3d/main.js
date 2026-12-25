/**
 * Plastico 3D del centro sportivo (pagina /centro-sportivo).
 * Compilazione: `npm run build:mappa`. Il risultato va in src/public/assets/scripts/components/Mappa3D.js.
 *
 * Coordinate: x verso est, z verso sud, y in altezza. Un'unità vale 10 pixel della foto dall'alto (circa 2,6 m);
 * le altezze sono un po' esagerate e gli interni sono indicativi.
 * L'elenco dei luoghi è nell'HTML: qui ogni luogo ha solo la sua inquadratura e la copertura da sollevare.
 */
import {
  AdditiveBlending, BoxGeometry, CanvasTexture, CapsuleGeometry, CircleGeometry, Color, CylinderGeometry,
  DirectionalLight, ExtrudeGeometry, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Raycaster, Scene,
  Shape, ShapeGeometry, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/* ---------- Colori: [giorno, sera] ---------- */
const COLORI = {
  prato: ["#86a86c", "#1f3320"], bordo: ["#8c7355", "#2b2530"], terra: ["#b8a07e", "#3a3229"],
  ghiaia: ["#d5ccbc", "#4a4756"], asfalto: ["#8f929c", "#2c2d3b"], acqua: ["#7ba3b0", "#264656"],
  bianco: ["#fbfaf6", "#a5a3b8"], muro: ["#eee6d8", "#6f6b80"],
  cemento: ["#c3c4c9", "#55566a"], metallo: ["#757b8a", "#6d7087"], telo: ["#f7f2e7", "#aaa5b8"],
  costola: ["#d5ccba", "#857f97"], rosso: ["#b04a45", "#74333a"], cotto: ["#c98458", "#6b4433"],
  grigio: ["#aeb2bb", "#474a5c"], vetro: ["#8fb6cc", "#ffd98a"], legno: ["#b98a58", "#8a6643"],
  pavimento: ["#dfd2bb", "#b39f78"], piastrella: ["#a9d3dc", "#7fa9b5"], indaco: ["#2a27a0", "#3b37c4"],
  limone: ["#dfe63a", "#dfe63a"], tronco: ["#7c6045", "#33291f"], chioma: ["#4c7f45", "#1d3a22"],
  chioma2: ["#5f9450", "#264a2a"], auto: ["#c4463c", "#7c3234"], auto2: ["#3e6fa3", "#2a4668"],
};
// Di sera finestre e interni fanno luce
const ACCESI = { vetro: 0.75, pavimento: 0.4, piastrella: 0.2, legno: 0.14 };
const materiali = new Map();
const mat = (nome, coperchio = "") => {
  const chiave = nome + coperchio;
  if (!materiali.has(chiave)) {
    const m = new MeshLambertMaterial({ color: COLORI[nome][0] });
    m.userData = { nome, coperchio };
    materiali.set(chiave, m);
  }
  return materiali.get(chiave);
};

/* ---------- Geometrie, unite per materiale ---------- */
class Lotto {
  constructor(coperchio = "") {
    this.coperchio = coperchio;
    this.pezzi = new Map();
  }
  metti(nome, geo, x = 0, y = 0, z = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.translate(x, y, z);
    if (!this.pezzi.has(nome)) this.pezzi.set(nome, []);
    this.pezzi.get(nome).push(g);
    return this;
  }
  box(nome, x1, z1, x2, z2, y1, y2) {
    return this.metti(nome, new BoxGeometry(x2 - x1, y2 - y1, z2 - z1), (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
  }
  palo(nome, x, z, y1, y2, r = 0.08) {
    return this.metti(nome, new CylinderGeometry(r, r, y2 - y1, 6), x, (y1 + y2) / 2, z);
  }
  /** Tetto a due falde con il colmo lungo x oppure lungo z */
  tetto(nome, x1, z1, x2, z2, y, h, asse) {
    const largo = asse === "x" ? z2 - z1 : x2 - x1;
    const forma = new Shape([[0, 0], [largo, 0], [largo, 0.12], [largo / 2, h], [0, 0.12]].map((q) => new Vector2(...q)));
    const g = new ExtrudeGeometry(forma, { depth: asse === "x" ? x2 - x1 : z2 - z1, bevelEnabled: false });
    if (asse === "x") g.rotateY(Math.PI / 2);
    return this.metti(nome, g, x1, y, asse === "x" ? z2 : z1);
  }
  /** Macchia piatta sul terreno; `liv` evita che due macchie sovrapposte sfarfallino */
  macchia(nome, punti, liv) {
    const g = new ShapeGeometry(new Shape(punti.map(([x, z]) => new Vector2(x, -z))));
    return this.metti(nome, g.rotateX(-Math.PI / 2), 0, liv * 0.03, 0);
  }
  unisci(ombra = true) {
    const gruppo = new Group();
    for (const [nome, geo] of this.pezzi) {
      const mesh = new Mesh(mergeGeometries(geo), mat(nome, this.coperchio));
      mesh.castShadow = ombra;
      mesh.receiveShadow = true;
      gruppo.add(mesh);
    }
    return gruppo;
  }
}

/* ---------- Campi ---------- */
const CAMPI = {
  c11: { x: 4.8, z: 29.3, w: 40.4, h: 27.7, erba: ["#3a9450", "#329047"], fasce: 12 },
  c9: { x: 10.8, z: 4.2, w: 29, h: 15.3, erba: ["#4b8f76", "#438570"], fasce: 10 },
  c5: { x: 48.6, z: 24.4, w: 6.5, h: 13.7, erba: ["#2f8797", "#2f8797"], fasce: 1 },
};
const terreno = ({ x, z, w, h, erba, fasce }) => {
  // Si disegna sempre con il lato lungo in orizzontale
  const lungo = Math.max(w, h), corto = Math.min(w, h), s = 1536 / lungo;
  const c = document.createElement("canvas");
  c.width = 1536;
  c.height = Math.round(corto * s);
  const g = c.getContext("2d"), W = c.width, H = c.height, m = W * 0.018;
  for (let i = 0; i < fasce; i++) {
    g.fillStyle = erba[i % 2];
    g.fillRect((W / fasce) * i, 0, W / fasce + 1, H);
  }
  g.strokeStyle = "#fff";
  g.lineWidth = Math.max(4, s * 0.1);
  g.strokeRect(m, m, W - 2 * m, H - 2 * m);
  g.beginPath();
  g.moveTo(W / 2, m);
  g.lineTo(W / 2, H - m);
  g.moveTo(W / 2 + H * 0.15, H / 2);
  g.arc(W / 2, H / 2, H * 0.15, 0, Math.PI * 2);
  g.stroke();
  for (const [ap, bp] of [[0.15, 0.56], [0.055, 0.27]]) {
    g.strokeRect(m, (H * (1 - bp)) / 2, W * ap, H * bp);
    g.strokeRect(W - m - W * ap, (H * (1 - bp)) / 2, W * ap, H * bp);
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  const geo = new PlaneGeometry(lungo, corto).rotateX(-Math.PI / 2);
  if (h > w) geo.rotateY(Math.PI / 2);
  // Di sera il campo si accende da solo: costa meno di otto fari veri
  const m3 = new MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: "#fff", emissiveIntensity: 0 });
  const mesh = new Mesh(geo, m3);
  mesh.position.set(x + w / 2, 0.14, z + h / 2);
  mesh.receiveShadow = true;
  return mesh;
};
const porta = (lotto, x, z, larga, verso, asse = "x") => {
  // verso: da che parte sta la rete. asse: direzione in cui si tira
  const alta = 0.95, fondo = verso * 0.7, r = 0.055;
  const p = (a, b) => (asse === "x" ? [x + a, z + b] : [x + b, z + a]);
  const sbarra = (a1, b1, a2, b2, y) => {
    const [x1, z1] = p(a1, b1), [x2, z2] = p(a2, b2);
    lotto.box("bianco", Math.min(x1, x2) - r, Math.min(z1, z2) - r, Math.max(x1, x2) + r, Math.max(z1, z2) + r, y - r, y + r);
  };
  for (const b of [-larga / 2, larga / 2]) {
    lotto.palo("bianco", ...p(0, b), 0, alta, r * 1.3);
    lotto.palo("bianco", ...p(fondo, b), 0, alta * 0.55, r * 0.7);
    sbarra(0, b, fondo, b, 0.16);
  }
  sbarra(0, -larga / 2, 0, larga / 2, alta);
  sbarra(fondo, -larga / 2, fondo, larga / 2, alta * 0.55);
  sbarra(fondo, -larga / 2, fondo, larga / 2, 0.16);
};
const recinto = (lotto, x1, z1, x2, z2, aperture = []) => {
  const lati = [[x1, z1, x2, z1], [x1, z2, x2, z2], [x1, z1, x1, z2], [x2, z1, x2, z2]];
  for (const [a, b, c, d] of lati) {
    const lungo = Math.hypot(c - a, d - b), n = Math.round(lungo / 1.9);
    for (let i = 0; i < n; i++) {
      const q = (t) => [a + ((c - a) * t) / n, b + ((d - b) * t) / n];
      const [px, pz] = q(i), [sx, sz] = q(i + 1);
      if (aperture.some(([ax1, az1, ax2, az2]) => px >= ax1 && px <= ax2 && pz >= az1 && pz <= az2)) continue;
      lotto.palo("metallo", px, pz, 0, 0.75, 0.04);
      lotto.box("metallo", Math.min(px, sx) - 0.02, Math.min(pz, sz) - 0.02, Math.max(px, sx) + 0.02, Math.max(pz, sz) + 0.02, 0.68, 0.74);
    }
  }
};

/* ---------- Luoghi: inquadratura (centro, giro, inclinazione, distanza) ed etichetta ---------- */
const TUTTO = { x: 32.5, y: 0, z: 31, giro: 0.36, alto: 0.84, r: 104 };
const LUOGHI = {
  c11: { x: 25, y: 0, z: 43, giro: 0.35, alto: 0.95, r: 46, etichetta: [25, 2.4, 44], zona: [4.8, 29.3, 45.2, 57, 1] },
  c9: { x: 25.3, y: 0, z: 12, giro: -0.3, alto: 0.88, r: 36, etichetta: [34, 1.6, 7], zona: [10.8, 4.2, 39.8, 19.5, 1] },
  c5: { x: 51.8, y: 0.5, z: 31.4, giro: 0.95, alto: 0.72, r: 23, etichetta: [51.8, 5.6, 30], zona: [48, 23.8, 55.7, 38.7, 4.4] },
  tribuna: { x: 25.7, y: 1, z: 28, giro: 0.22, alto: 0.72, r: 21, etichetta: [21.6, 7.4, 28], zona: [18.4, 25, 33.2, 31, 6.4] },
  spogliatoi: { x: 50.4, y: 0.6, z: 44.6, giro: -0.55, alto: 0.66, r: 20, etichetta: [50.2, 4.6, 45], zona: [45.4, 40.6, 55.8, 49.8, 3.4] },
};

/* ---------- Costruzione ---------- */
function costruisci(scena) {
  const L = new Lotto();
  const P = new Lotto(); // macchie piatte e oggetti che non fanno ombra

  // Base del plastico e terreno
  L.box("bordo", -2.4, -1.4, 68.4, 62.4, -2.2, -0.35).box("prato", -2, -1, 68, 62, -0.6, 0);
  P.macchia("terra", [[-2, 6], [7, 6], [10.2, 20], [-2, 21.4]], 1)
    .macchia("terra", [[-2, 26.2], [4.2, 26.2], [4.2, 60], [-2, 60]], 1)
    .macchia("terra", [[50, 52], [62, 47], [68, 50], [68, 62], [44, 62]], 1)
    .macchia("ghiaia", [[33, 21.4], [60.6, 20.6], [60.6, 39.8], [57.6, 47], [55, 51], [45.6, 51], [45.6, 28.8], [33, 28.8]], 2)
    .macchia("ghiaia", [[-2, 20.4], [10, 19.9], [68, 17.9], [68, 19.5], [33, 21.6], [10, 21.7], [-2, 22.4]], 3)
    .macchia("ghiaia", [[40.2, 3], [57, 3], [57, 17.4], [40.2, 17.4]], 2)
    .macchia("asfalto", [[8.6, -1], [12.4, -1], [-2, 21.2], [-2, 15]], 4)
    .macchia("asfalto", [[60.6, 21], [68, 21], [68, 43], [62.4, 38.6], [60.6, 39.8]], 3)
    .macchia("acqua", [[-2, 24], [17, 23.1], [17, 23.9], [-2, 24.9]], 3)
    .macchia("bianco", [[10.4, -0.9], [10.7, -0.9], [-1.9, 18.4], [-1.9, 17.9]], 5);
  for (let i = 0; i < 7; i++) P.macchia("bianco", [[60.9, 23 + i * 1.9], [64.2, 23 + i * 1.9], [64.2, 23.12 + i * 1.9], [60.9, 23.12 + i * 1.9]], 4);

  // Bordi dei campi, porte, recinti, panchine
  for (const { x, z, w, h } of Object.values(CAMPI)) L.box("chioma2", x - 0.35, z - 0.35, x + w + 0.35, z + h + 0.35, 0, 0.1);
  porta(L, 5.6, 43.15, 3.6, -1);
  porta(L, 44.4, 43.15, 3.6, 1);
  porta(L, 11.4, 11.85, 2.8, -1);
  porta(L, 39.2, 11.85, 2.8, 1);
  porta(L, 51.85, 24.9, 1.7, -0.7, "z");
  porta(L, 51.85, 37.6, 1.7, 0.7, "z");
  recinto(L, 3.9, 28.4, 46.1, 57.9, [[16, 28, 34, 29]]);
  recinto(L, 9.9, 3.4, 40.7, 20.3);
  for (const x of [19.4, 25.8]) {
    L.box("bianco", x, 58.3, x + 2.8, 58.45, 0, 1.1).box("vetro", x, 58.4, x + 2.8, 59.1, 1.05, 1.15).box("indaco", x + 0.1, 58.45, x + 2.7, 58.75, 0.25, 0.4);
  }

  // Edifici attorno
  L.box("muro", 21.5, 0, 64, 2.2, 0, 1.6).tetto("cotto", 21.2, -0.2, 64.3, 2.5, 1.6, 0.8, "x");
  L.box("muro", 41, 4.6, 43.4, 17, 0, 1.7).box("bianco", 40.8, 4.4, 43.5, 17.2, 1.7, 1.9);
  L.box("muro", 43.8, 4.6, 46.4, 16.4, 0, 1.3).box("grigio", 43.7, 4.5, 46.5, 16.5, 1.3, 1.5);
  for (const z of [4.6, 10.4]) {
    L.box("muro", 48.2, z, 52.2, z + 4.6, 0, 1.6).box("grigio", 48, z - 0.2, 52.4, z + 4.8, 1.6, 1.8);
    for (const dz of [1.2, 3.2]) L.box("bianco", 49.4, z + dz - 0.4, 50.2, z + dz + 0.4, 1.8, 2.1);
  }
  L.box("muro", 60, 43, 65.6, 48.2, 0, 2).tetto("cotto", 59.6, 42.6, 66, 48.6, 2, 1.6, "x");
  L.box("muro", 19, 60.2, 38, 61.6, 0, 1.2).tetto("cotto", 18.8, 60, 38.2, 61.8, 1.2, 0.7, "x");
  for (const [i, nome] of ["auto", "bianco", "auto2"].entries()) {
    const z = 23.5 + [0, 2, 5][i] * 1.9;
    L.box(nome, 61.3, z, 63.9, z + 1.05, 0.2, 0.62).box("vetro", 61.9, z + 0.1, 63.3, z + 0.95, 0.62, 0.95);
  }

  /* Tribuna: sotto i gradoni bar (ovest) e segreteria (est) */
  const [tx1, tx2, tz1, tz2] = [18.6, 32.8, 25.4, 30.6], tm = 26.6;
  L.box("pavimento", tx1, tz1, tx2, tz2, 0, 0.12);
  for (const z of [tz1, tz2 - 0.15]) {
    // muri lunghi, con una porta per ambiente
    for (const [a, b] of [[tx1, 21.8], [23, 29], [30.2, tx2]]) L.box("muro", a, z, b, z + 0.15, 0, 1.7);
    for (const [a, b] of [[19.6, 21.2], [23.7, 25.9], [27.3, 28.5], [30.8, 32.1]]) L.box("vetro", a, z - 0.03, b, z + 0.18, 0.7, 1.35);
  }
  for (const x of [tx1, tm, tx2 - 0.15]) L.box("muro", x, tz1, x + 0.15, tz2, 0, 1.7);
  // Bar: bancone, scaffale, sgabelli, tavolini
  L.box("legno", 19.5, 26.6, 24.6, 27.1, 0.12, 0.85).box("bianco", 19.4, 26.5, 24.7, 27.2, 0.85, 0.93);
  L.box("legno", 19.2, 25.56, 25.6, 25.8, 0.12, 1.5);
  for (let i = 0; i < 14; i++) L.box(["limone", "indaco", "rosso", "vetro"][i % 4], 19.4 + i * 0.44, 25.8, 19.56 + i * 0.44, 25.92, i % 2 ? 0.6 : 1.05, i % 2 ? 0.9 : 1.35);
  L.box("metallo", 23.4, 26.6, 24.2, 27, 0.93, 1.3);
  for (let i = 0; i < 5; i++) L.palo("indaco", 20 + i, 27.6, 0.12, 0.55, 0.16);
  for (const x of [19.9, 22.4, 24.9]) {
    L.palo("metallo", x, 29.2, 0.12, 0.6, 0.06).metti("bianco", new CylinderGeometry(0.42, 0.42, 0.06, 16), x, 0.62, 29.2);
    for (const [dx, dz] of [[0.65, 0], [-0.65, 0], [0, -0.65]]) L.box("limone", x + dx - 0.15, 29.2 + dz - 0.15, x + dx + 0.15, 29.2 + dz + 0.15, 0.3, 0.38);
  }
  // Segreteria: scrivania, computer, sedie, armadi, bacheca con le coppe
  L.box("legno", 28.2, 27, 30.8, 27.8, 0.62, 0.7).box("legno", 28.3, 27.1, 28.5, 27.7, 0.12, 0.62).box("legno", 30.5, 27.1, 30.7, 27.7, 0.12, 0.62);
  L.box("metallo", 29.2, 27.25, 29.9, 27.32, 0.78, 1.2).box("bianco", 30.2, 27.2, 30.55, 27.6, 0.7, 0.76);
  L.box("indaco", 29.3, 26.35, 29.8, 26.8, 0.3, 0.42).box("indaco", 29.3, 26.3, 29.8, 26.4, 0.42, 0.95);
  for (const x of [28.6, 30]) L.box("limone", x, 28.4, x + 0.45, 28.85, 0.3, 0.42).box("limone", x, 28.8, x + 0.45, 28.88, 0.42, 0.85);
  L.box("legno", 31.9, 25.9, 32.5, 29.4, 0.12, 1.3);
  for (let i = 0; i < 4; i++) L.metti("limone", new CylinderGeometry(0.16, 0.06, 0.3, 8), 32.2, 1.45, 26.4 + i * 0.8);
  L.box("grigio", 27, 25.6, 28.6, 26, 0.12, 1.35);

  const T = new Lotto("tribuna");
  const gradoni = [[0, 1.7]];
  for (let i = 0; i < 5; i++) gradoni.push([i * 0.86, 2.05 + i * 0.44], [(i + 1) * 0.86, 2.05 + i * 0.44]);
  gradoni.push([4.3, 4.6], [5.2, 4.6], [5.2, 1.7]);
  T.metti("cemento", new ExtrudeGeometry(new Shape(gradoni.map((q) => new Vector2(...q))), { depth: tx2 - tx1, bevelEnabled: false }).rotateY(Math.PI / 2), tx1, 0, tz2);
  for (let r = 0; r < 5; r++) for (let i = 0; i < 27; i++) {
    if (i === 8 || i === 18) continue; // corridoi
    const x = tx1 + 0.35 + i * 0.5, z = tz2 - r * 0.86 - 0.62, y = 2.05 + r * 0.44;
    T.box((i + r) % 9 === 0 ? "limone" : "indaco", x, z, x + 0.38, z + 0.32, y, y + 0.16).box((i + r) % 9 === 0 ? "limone" : "indaco", x, z - 0.06, x + 0.38, z, y, y + 0.38);
  }
  for (let i = 0; i <= 6; i++) {
    const x = tx1 + 0.1 + (i * (tx2 - tx1 - 0.2)) / 6;
    T.palo("metallo", x, tz1 + 0.3, 4.6, 6.1, 0.07).palo("metallo", x, tz2 - 0.06, 2, 2.55, 0.035);
    T.metti("metallo", new BoxGeometry(0.1, 0.1, 6).rotateX(-0.09), x, 6.22, 28.2);
  }
  T.box("metallo", tx1, tz2 - 0.09, tx2, tz2 - 0.03, 2.5, 2.56);
  T.metti("bianco", new BoxGeometry(tx2 - tx1 + 0.7, 0.14, 6.3).rotateX(-0.09), (tx1 + tx2) / 2, 6.36, 28.2);
  for (let i = 0; i < 5; i++) L.box("cemento", tx1 - 1.1, 26 + i * 0.6, tx1 - 0.02, 26.6 + i * 0.6, 0, 2.05 - i * 0.4);

  /* Spogliatoi: due stanze con panche e maglie, docce al centro */
  const muri = (x1, z1, x2, z2) => L.box("pavimento", x1, z1, x2, z2, 0, 0.12)
    .box("muro", x1, z1, x2, z1 + 0.15, 0, 1.6).box("muro", x1, z2 - 0.15, x2, z2, 0, 1.6)
    .box("muro", x1, z1, x1 + 0.15, z2, 0, 1.6).box("muro", x2 - 0.15, z1, x2, z2, 0, 1.6);
  muri(45.8, 40.9, 49.8, 49.6);
  muri(49.8, 40.9, 55.6, 44.2);
  L.box("muro", 45.8, 45.8, 49.8, 45.95, 0, 1.6).box("muro", 52.9, 40.9, 53.05, 44.2, 0, 1.6);
  L.box("piastrella", 53.05, 41.05, 55.45, 44.05, 0.12, 0.16).box("piastrella", 45.95, 41.05, 49.65, 42.6, 0.12, 0.16);
  for (const x of [53.6, 54.5]) L.palo("metallo", x, 41.2, 0.16, 1.35, 0.04).metti("metallo", new CylinderGeometry(0.16, 0.16, 0.05, 10), x, 1.35, 41.35);
  for (const x of [46.6, 47.7, 48.8]) L.palo("metallo", x, 41.2, 0.16, 1.35, 0.04).metti("metallo", new CylinderGeometry(0.16, 0.16, 0.05, 10), x, 1.35, 41.35);
  const panca = (x1, z1, x2, z2) => L.box("legno", x1, z1, x2, z2, 0.42, 0.52).box("metallo", x1 + 0.05, z1 + 0.05, x2 - 0.05, z2 - 0.05, 0.12, 0.42);
  panca(46, 46.4, 46.4, 49.2); panca(49.2, 46.4, 49.6, 49.2); panca(47.5, 47, 47.9, 48.8);
  panca(46, 43, 46.4, 45.6); panca(50.2, 43.6, 52.6, 44); panca(50.2, 41.1, 52.6, 41.5);
  for (let i = 0; i < 5; i++) {
    L.box("limone", 45.97, 46.5 + i * 0.55, 46.05, 46.85 + i * 0.55, 0.85, 1.3).box("limone", 49.55, 46.5 + i * 0.55, 49.63, 46.85 + i * 0.55, 0.85, 1.3);
    if (i < 4) L.box("indaco", 45.97, 43.1 + i * 0.6, 46.05, 43.45 + i * 0.6, 0.85, 1.3).box("indaco", 50.4 + i * 0.55, 41.07, 50.75 + i * 0.55, 41.15, 0.85, 1.3);
  }
  for (const z of [43.4, 47.4]) L.box("legno", 45.76, z, 45.82, z + 0.8, 0.12, 1.25);
  L.box("legno", 50.6, 44.18, 51.4, 44.24, 0.12, 1.25).box("vetro", 53.6, 44.18, 54.8, 44.24, 0.85, 1.25).box("vetro", 47, 49.58, 48.6, 49.64, 0.8, 1.25);
  const S = new Lotto("spogliatoi");
  S.tetto("rosso", 45.4, 40.5, 50.2, 50, 1.6, 1.35, "z").tetto("rosso", 48, 40.5, 56, 44.6, 1.6, 1.2, "x");

  /* Tendone del campo a 5 */
  const C = new Lotto("c5");
  const arco = (raggio, alto) => {
    const q = [];
    for (let i = 0; i <= 18; i++) q.push(new Vector2(-Math.cos((Math.PI * i) / 18) * raggio, Math.sin((Math.PI * i) / 18) * alto));
    return new Shape(q);
  };
  C.metti("telo", new ExtrudeGeometry(arco(3.75, 4.3), { depth: 14.6, bevelEnabled: false }), 51.85, 0.05, 23.95);
  for (let i = 0; i <= 6; i++) C.metti("costola", new ExtrudeGeometry(arco(3.82, 4.38), { depth: 0.14, bevelEnabled: false }), 51.85, 0.05, 23.88 + i * 2.43);
  C.box("metallo", 51.2, 38.6, 52.5, 38.72, 0.05, 1.5);

  scena.add(L.unisci(), P.unisci(false));
  const coperchi = {};
  for (const [id, lotto] of Object.entries({ tribuna: T, spogliatoi: S, c5: C })) {
    coperchi[id] = { gruppo: lotto.unisci(), aperto: 0 };
    scena.add(coperchi[id].gruppo);
  }

  /* Alberi */
  const alberi = [
    [6.6, 1.6, 1.3], [17.5, 1, 1.1], [15.4, 1.6, 0.9], [34.6, 22.6, 1.2], [36.6, 23.6, 1.3], [38.7, 22.3, 1.4], [40.9, 23.4, 1.3], [43, 22.2, 1.3], [45.3, 21.4, 1.2],
    [48, 20.7, 1], [50.6, 20.4, 1], [53.2, 20.2, 0.9], [55.8, 20, 1], [58.4, 19.8, 1], [62, 19.6, 0.9], [65.4, 19.5, 1],
    [0.8, 23.4, 1.1], [3.2, 23, 1], [5.6, 23.3, 1.1], [8, 22.9, 1], [10.6, 23.2, 1], [13.2, 22.6, 0.9],
    [59.4, 26, 0.9], [59.6, 31.6, 1], [59.2, 37, 1], [1.8, 33, 1], [0.8, 41, 1.1], [1.4, 54.6, 1.4], [3, 57.6, 1.3],
    [47.6, 53.6, 1.3], [50.2, 52, 1.2], [52.8, 50.6, 1.1], [55.4, 49.6, 1.2], [46, 57.4, 1.3], [58, 48.4, 1], [61.6, 4, 1.4], [64.6, 6.4, 1.3], [63.4, 13, 1.4], [55, 5.6, 0.7], [55, 10.8, 0.7],
  ];
  const tronchi = new InstancedMesh(new CylinderGeometry(0.13, 0.18, 1, 6).translate(0, 0.5, 0), mat("tronco"), alberi.length);
  const chiome = ["chioma", "chioma2"].map((n, k) => new InstancedMesh(new IcosahedronGeometry(1, 1).scale(1, 1.15, 1), mat(n), Math.ceil((alberi.length - k) / 2)));
  const M = new Matrix4();
  alberi.forEach(([x, z, r], i) => {
    tronchi.setMatrixAt(i, M.makeTranslation(x, 0, z));
    chiome[i % 2].setMatrixAt(i >> 1, M.makeRotationY(i * 1.7).scale(new Vector3(r, r, r)).setPosition(x, 0.9 + r, z));
  });
  for (const m of [tronchi, ...chiome]) {
    m.castShadow = m.receiveShadow = true;
    scena.add(m);
  }

  /* Fari: di sera hanno un alone */
  const F = new Lotto();
  const alone = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d"), s = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    s.addColorStop(0, "rgba(255,246,205,1)");
    s.addColorStop(0.25, "rgba(255,240,180,.45)");
    s.addColorStop(1, "rgba(255,240,180,0)");
    g.fillStyle = s;
    g.fillRect(0, 0, 64, 64);
    return new SpriteMaterial({ map: new CanvasTexture(c), blending: AdditiveBlending, depthWrite: false, transparent: true });
  })();
  const aloni = new Group();
  for (const [x, z] of [[12, 28], [40, 28], [10, 58.4], [38.6, 58.4], [16, 20.8], [35, 20.8], [16, 3], [35, 3]]) {
    F.palo("metallo", x, z, 0, 8.4, 0.09).box("vetro", x - 0.65, z - 0.12, x + 0.65, z + 0.12, 8.3, 8.8);
    const s = new Sprite(alone);
    s.position.set(x, 8.55, z);
    s.scale.setScalar(4.6);
    aloni.add(s);
  }
  scena.add(F.unisci(), aloni);

  const campi = Object.values(CAMPI).map(terreno);
  scena.add(...campi);
  return { coperchi, campi, aloni };
}

/* ---------- Partite ---------- */
function partite(scena) {
  const posti = [[0.05, 0.5], [0.95, 0.5], [0.24, 0.28], [0.76, 0.3], [0.24, 0.72], [0.76, 0.72], [0.42, 0.4], [0.58, 0.55], [0.4, 0.82], [0.62, 0.16], [0.3, 0.5], [0.7, 0.5],
    [0.18, 0.15], [0.84, 0.16], [0.18, 0.86], [0.83, 0.86], [0.46, 0.18], [0.54, 0.84], [0.35, 0.3], [0.66, 0.68], [0.45, 0.6], [0.52, 0.32]];
  const passaggi = [[0.5, 0.5], [0.4, 0.8], [0.25, 0.7], [0.43, 0.4], [0.62, 0.18], [0.77, 0.32], [0.93, 0.48], [0.7, 0.52]];
  const quanti = { c11: 22, c9: 18, c5: 10 };
  const uomini = [];
  for (const [id, n] of Object.entries(quanti)) for (let i = 0; i < n; i++) uomini.push({ id, i, posto: posti[i] });

  const corpo = new InstancedMesh(new CapsuleGeometry(0.19, 0.42, 3, 8).translate(0, 0.42, 0), new MeshLambertMaterial({ emissive: "#fff", emissiveIntensity: 0 }), uomini.length);
  const testa = new InstancedMesh(new SphereGeometry(0.17, 8, 6).translate(0, 0.98, 0), new MeshLambertMaterial({ color: "#d9a886", emissive: "#d9a886", emissiveIntensity: 0 }), uomini.length);
  const ombre = new InstancedMesh(new CircleGeometry(0.34, 12).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.22, depthWrite: false }), uomini.length + 3);
  const palle = new InstancedMesh(new SphereGeometry(0.17, 10, 8), new MeshLambertMaterial({ color: "#fff", emissive: "#777" }), 3);
  uomini.forEach((u, k) => corpo.setColorAt(k, new Color(u.i % 2 ? "#2a27a0" : "#dfe63a")));
  for (const m of [corpo, testa, ombre, palle]) {
    m.frustumCulled = false;
    scena.add(m);
  }

  const M = new Matrix4();
  // (a, b) da 0 a 1: a lungo il lato lungo del campo, b lungo quello corto
  const punto = (id, a, b) => {
    const { x, z, w, h } = CAMPI[id];
    return w > h ? [x + a * w, z + b * h] : [x + b * w, z + a * h];
  };
  const muovi = (t) => {
    uomini.forEach(({ id, i, posto }, k) => {
      const portiere = i < 2, v = 0.55 + (i % 5) * 0.06;
      const a = posto[0] + (portiere ? 0 : Math.sin(t * v + i * 1.9) * 0.045);
      const b = posto[1] + Math.cos(t * v * 0.8 + i * 2.7) * (portiere ? 0.05 : 0.07);
      const [x, z] = punto(id, a, b);
      const y = 0.15 + (portiere ? 0 : Math.abs(Math.sin(t * 6 + i)) * 0.06);
      M.makeTranslation(x, y, z);
      corpo.setMatrixAt(k, M);
      testa.setMatrixAt(k, M);
      ombre.setMatrixAt(k, M.makeTranslation(x, 0.17, z));
    });
    Object.keys(quanti).forEach((id, k) => {
      const f = (t / 1.5 + k * 2.4) % passaggi.length, i = Math.floor(f), s = f - i, e = s * s * (3 - 2 * s);
      const p = passaggi[i], q = passaggi[(i + 1) % passaggi.length];
      const [x, z] = punto(id, p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e);
      palle.setMatrixAt(k, M.makeTranslation(x, 0.32 + (i % 3 === 0 ? Math.sin(Math.PI * e) * 1.4 : 0), z));
      ombre.setMatrixAt(uomini.length + k, M.makeScale(0.55, 1, 0.55).setPosition(x, 0.17, z));
    });
    for (const m of [corpo, testa, ombre, palle]) m.instanceMatrix.needsUpdate = true;
  };
  return { muovi, corpo, testa };
}

/* ---------- Pagina ---------- */
function monta(pagina) {
  const palco = pagina.querySelector(".cs-palco");
  let renderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return; // Senza WebGL restano l'immagine e l'elenco
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scena = new Scene();
  const camera = new PerspectiveCamera(32, 1, 4, 320);
  const cielo = new HemisphereLight();
  const sole = new DirectionalLight();
  sole.position.set(4, 46, 62);
  sole.target.position.set(33, 0, 30);
  sole.castShadow = true;
  sole.shadow.mapSize.set(2048, 2048);
  Object.assign(sole.shadow.camera, { left: -44, right: 44, top: 42, bottom: -42, near: 5, far: 130 });
  sole.shadow.bias = -0.0006;
  sole.shadow.normalBias = 0.06;
  scena.add(cielo, sole, sole.target);
  const { coperchi, campi, aloni } = costruisci(scena);
  const { muovi, corpo, testa } = partite(scena);
  muovi(0);

  let sporco = true;
  const luce = () => {
    const sera = document.documentElement.dataset.theme === "dark", k = sera ? 1 : 0;
    for (const m of materiali.values()) {
      m.color.set(COLORI[m.userData.nome][k]);
      m.emissive.set(sera && ACCESI[m.userData.nome] ? "#ffcf70" : "#000");
      m.emissiveIntensity = ACCESI[m.userData.nome] || 0;
    }
    cielo.color.set(sera ? "#8e93d8" : "#ffffff");
    cielo.groundColor.set(sera ? "#2c2850" : "#c9bfa8");
    cielo.intensity = sera ? 1.5 : 1.75;
    sole.color.set(sera ? "#aab4ff" : "#fff1d6");
    sole.intensity = sera ? 0.9 : 2.1;
    for (const c of campi) c.material.emissiveIntensity = sera ? 0.42 : 0;
    corpo.material.emissiveIntensity = sera ? 0.14 : 0;
    testa.material.emissiveIntensity = sera ? 0.35 : 0;
    aloni.visible = sera;
    sporco = true;
  };
  luce();
  new MutationObserver(luce).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  /* Zone da toccare */
  const zone = Object.entries(LUOGHI).map(([id, { zona: [x1, z1, x2, z2, h] }]) => {
    const m = new Mesh(new BoxGeometry(x2 - x1, h, z2 - z1));
    m.position.set((x1 + x2) / 2, h / 2, (z1 + z2) / 2);
    m.visible = false;
    m.userData.id = id;
    scena.add(m);
    return m;
  });

  /* Vista */
  const calma = matchMedia("(prefers-reduced-motion: reduce)");
  const vista = { ...TUTTO };
  let volo = null, scelto = null, stretto = 1;
  const limita = (v) => {
    v.x = Math.min(62, Math.max(2, v.x));
    v.z = Math.min(58, Math.max(2, v.z));
    v.alto = Math.min(1.42, Math.max(0.12, v.alto));
    v.r = Math.min(135 * stretto, Math.max(12, v.r));
    return v;
  };
  // Su uno schermo stretto ci si allontana, così la scena entra in larghezza, e la si guarda più dall'alto
  const inquadra = (v) => ({ ...v, r: v.r * stretto, alto: v === TUTTO && stretto > 1.3 ? 0.6 : v.alto });
  const vola = (a, ms = 1300) => {
    const arrivo = limita({ ...vista, ...a });
    // il giro più corto
    arrivo.giro = vista.giro + Math.atan2(Math.sin(arrivo.giro - vista.giro), Math.cos(arrivo.giro - vista.giro));
    if (calma.matches) {
      Object.assign(vista, arrivo);
      volo = null;
    } else volo = { da: { ...vista }, a: arrivo, ms, t: 0 };
    sporco = true;
  };

  const etichette = [...palco.querySelectorAll(".cs-etichetta")];
  const vuoto = new Vector3();
  const disegna = () => {
    const s = Math.sin(vista.alto) * vista.r;
    camera.position.set(vista.x + s * Math.sin(vista.giro), vista.y + Math.cos(vista.alto) * vista.r, vista.z + s * Math.cos(vista.giro));
    camera.lookAt(vista.x, vista.y, vista.z);
    renderer.render(scena, camera);
    const W = palco.clientWidth, H = palco.clientHeight;
    for (const e of etichette) {
      vuoto.set(...LUOGHI[e.dataset.vai].etichetta).project(camera);
      const x = ((vuoto.x + 1) / 2) * W, y = ((1 - vuoto.y) / 2) * H;
      e.hidden = e.dataset.vai === scelto || vuoto.z > 1 || x < 30 || x > W - 30 || y < 40 || y > H - 8;
      e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  };

  const apri = (dt) => {
    let mosso = false;
    for (const [id, c] of Object.entries(coperchi)) {
      const meta = id === scelto ? 1 : 0;
      if (c.aperto === meta) continue;
      mosso = true;
      const passo = calma.matches ? 1 : dt / 900;
      c.aperto = meta ? Math.min(1, c.aperto + passo) : Math.max(0, c.aperto - passo);
      const e = c.aperto * c.aperto * (3 - 2 * c.aperto);
      c.gruppo.position.y = e * 7;
      c.gruppo.visible = c.aperto < 1;
      c.gruppo.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = c.aperto < 0.5;
        if (o.material.transparent !== c.aperto > 0) {
          o.material.transparent = c.aperto > 0;
          o.material.needsUpdate = true;
        }
        o.material.opacity = 1 - e;
      });
    }
    if (mosso) renderer.shadowMap.needsUpdate = true;
    return mosso;
  };

  const misura = () => {
    const w = palco.clientWidth, h = palco.clientHeight;
    if (!w || !h) return;
    const prima = stretto;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    stretto = Math.max(1, 1.28 / camera.aspect);
    vista.r *= stretto / prima;
    if (volo) volo.a.r *= stretto / prima;
    renderer.setSize(w, h, false);
    renderer.shadowMap.needsUpdate = true;
    disegna();
  };

  /* Scelta di un luogo: dall'elenco, dalle etichette o toccando il plastico */
  const tutto = pagina.querySelector(".cs-tutto");
  const scegli = (id, daElenco = false) => {
    scelto = id;
    tutto.hidden = !id;
    pagina.querySelectorAll(".cs-voce").forEach((v) => {
      const si = v.dataset.voce === id;
      v.classList.toggle("is-sel", si);
      v.querySelector("button").setAttribute("aria-expanded", String(si));
    });
    history.replaceState(history.state, "", id ? `#${id}` : location.pathname + location.search);
    vola(inquadra(id ? LUOGHI[id] : TUTTO));
    if (daElenco && palco.getBoundingClientRect().top < 0) palco.scrollIntoView({ behavior: calma.matches ? "auto" : "smooth", block: "start" });
  };
  pagina.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.vai) {
      const id = b.dataset.vai, elenco = !!b.closest(".cs-elenco");
      scegli(elenco && id === scelto ? null : id, elenco);
      // L'etichetta scelta sparisce: il focus passa alla voce dell'elenco
      if (!elenco) pagina.querySelector(`.cs-voce[data-voce="${id}"] button`).focus({ preventScroll: true });
    } else if (b === tutto) {
      const id = scelto;
      scegli(null);
      pagina.querySelector(`.cs-voce[data-voce="${id}"] button`)?.focus({ preventScroll: true });
    } else if (b.dataset.gira) vola({ giro: (volo?.a.giro ?? vista.giro) + Number(b.dataset.gira) }, 500);
    else if (b.dataset.zoom) vola({ r: (volo?.a.r ?? vista.r) * Number(b.dataset.zoom) }, 400);
  });

  /* Trascinamento: un dito o il mouse girano, due dita (o il tasto destro) spostano, pizzico e Ctrl+rotella ingrandiscono */
  const tela = renderer.domElement;
  const dita = new Map();
  let strada = 0;
  const raggio = new Raycaster();
  const sotto = (e) => {
    const r = tela.getBoundingClientRect();
    raggio.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
    return raggio.intersectObjects(zone)[0]?.object.userData.id;
  };
  const sposta = (dx, dy) => {
    const k = (vista.r / palco.clientHeight) * 0.6, s = Math.sin(vista.giro), c = Math.cos(vista.giro);
    vista.x -= (dx * c + dy * s) * k;
    vista.z -= (dy * c - dx * s) * k;
  };
  tela.addEventListener("pointerdown", (e) => {
    dita.set(e.pointerId, [e.clientX, e.clientY]);
    if (dita.size === 1) strada = 0;
    tela.setPointerCapture(e.pointerId);
    volo = null;
  });
  tela.addEventListener("pointermove", (e) => {
    const prima = dita.get(e.pointerId);
    if (!prima) {
      if (e.pointerType === "mouse") tela.style.cursor = sotto(e) ? "pointer" : "grab";
      return;
    }
    const dx = e.clientX - prima[0], dy = e.clientY - prima[1];
    strada += Math.abs(dx) + Math.abs(dy);
    if (dita.size === 2) {
      const altro = [...dita].find(([id]) => id !== e.pointerId)[1];
      const d = (p) => Math.hypot(p[0] - altro[0], p[1] - altro[1]);
      vista.r *= Math.max(20, d(prima)) / Math.max(20, d([e.clientX, e.clientY]));
      sposta(dx / 2, dy / 2);
    } else if (e.buttons & 2 || e.shiftKey) sposta(dx, dy);
    else {
      vista.giro -= dx * 0.0055;
      if (e.pointerType === "mouse") {
        vista.alto -= dy * 0.004;
        tela.style.cursor = "grabbing";
      }
    }
    dita.set(e.pointerId, [e.clientX, e.clientY]);
    limita(vista);
    sporco = true;
  });
  const alza = (e) => {
    const uno = dita.size === 1 && dita.has(e.pointerId);
    dita.delete(e.pointerId);
    tela.style.cursor = "grab";
    if (e.type === "pointerup" && uno && strada < 8 && e.button === 0) {
      const id = sotto(e);
      if (id && id !== scelto) scegli(id);
    }
  };
  tela.addEventListener("pointerup", alza);
  tela.addEventListener("pointercancel", alza);
  tela.addEventListener("contextmenu", (e) => e.preventDefault());
  tela.addEventListener("wheel", (e) => {
    if (!e.ctrlKey) return; // la rotella da sola scorre la pagina
    e.preventDefault();
    volo = null;
    vista.r *= Math.exp(e.deltaY * 0.003);
    limita(vista);
    sporco = true;
  }, { passive: false });

  /* Ciclo: si disegna solo quando serve, e mai fuori dallo schermo */
  let visibile = true, ultimo = 0, tempo = 0, disegnato = 0;
  new IntersectionObserver(([v]) => (visibile = v.isIntersecting)).observe(palco);
  const giro = (ora) => {
    const dt = Math.min(ora - ultimo, 60);
    ultimo = ora;
    if (!visibile || document.hidden) return;
    if (volo) {
      volo.t = Math.min(1, volo.t + dt / volo.ms);
      const e = volo.t < 0.5 ? 4 * volo.t ** 3 : 1 - (-2 * volo.t + 2) ** 3 / 2;
      for (const k of ["x", "y", "z", "giro", "alto", "r"]) vista[k] = volo.da[k] + (volo.a[k] - volo.da[k]) * e;
      if (volo.t === 1) volo = null;
      sporco = true;
    }
    if (apri(dt)) sporco = true;
    if (!calma.matches) tempo += dt / 1000;
    // Quando si muovono solo i giocatori bastano 30 immagini al secondo
    if (!sporco && (calma.matches || ora - disegnato < 32)) return;
    if (!calma.matches) muovi(tempo);
    disegna();
    disegnato = ora;
    sporco = false;
  };

  tela.setAttribute("aria-hidden", "true"); // gli stessi comandi sono nei pulsanti
  palco.prepend(tela);
  misura();
  new ResizeObserver(misura).observe(palco);
  const daIndirizzo = location.hash.slice(1);
  Object.assign(vista, inquadra(TUTTO));
  if (Object.hasOwn(LUOGHI, daIndirizzo)) scegli(daIndirizzo);
  else if (!calma.matches) {
    // Arrivo: la vista scende e gira verso il centro
    Object.assign(vista, inquadra({ ...TUTTO, giro: -0.4, alto: 0.4, r: 128 }));
    vola(inquadra(TUTTO), 2200);
  }
  renderer.shadowMap.needsUpdate = true;
  disegna();
  pagina.classList.add("is-3d");
  renderer.setAnimationLoop(giro);
}

document.querySelectorAll("#centro-sportivo").forEach(monta);
