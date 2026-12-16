// Medaglia 3D dello stemma, montata sugli elementi [data-stemma-3d].
// Il modello viene da createObjectModel.ts (generato con img2threejs da object-sculpt-spec.json);
// qui ci sono solo scena, stampe e rotazione. Ricompila con: npm run build:stemma
import * as THREE from 'three';
import {
  createMedagliaStemmaBorgoVercelliModel,
  createMedagliaStemmaBorgoVercelliEnvironment,
} from './createObjectModel';

const LOGO_URL = '/assets/images/Logo.png';
// Il disco stampato occupa 0.897 della metà larghezza del logo: 0.885 fa toccare l'anello al bordo.
const LOGO_REPEAT = 0.885;
// shortcut: le mappe PBR estratte dai ritagli pesano ~7,8 MB in tutto e sulla medaglia non si
// notano; il loader le sostituisce con un pixel vuoto e i materiali usano colore e ruvidità del
// spec. Se serve più resa, servirle ridotte da /assets e togliere questo filtro.
const PBR_MAP = /_(albedo|ao|height|normal|roughness)\.png$/;
const EMPTY_PNG =
  'data:image/png;base64,iVBORw0KGBgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

function stampaRetro(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fdfdfd';
  g.fillRect(0, 0, 1024, 1024);
  g.fillStyle = '#2304a0';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 92px Georgia, serif';
  g.fillText('A.S.D.', 512, 380);
  g.font = 'bold 112px Georgia, serif';
  g.fillText('BorgoVercelli', 512, 512);
  g.font = 'bold 120px Georgia, serif';
  g.fillText('2022', 512, 670);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// I tappi del cilindro hanno le UV lungo +X: si ruota la stampa di 90° per averla dritta.
function raddrizza(texture: THREE.Texture, repeat = 1): void {
  texture.center.set(0.5, 0.5);
  texture.rotation = Math.PI / 2;
  texture.repeat.set(repeat, repeat);
}

function applicaStampa(mesh: THREE.Mesh | undefined, map: THREE.Texture, bump?: THREE.Texture): void {
  if (!mesh) return;
  const material = mesh.material as THREE.MeshStandardMaterial;
  material.normalMap = null;
  material.roughnessMap = null;
  material.aoMap = null;
  material.map = map;
  material.bumpMap = bump ?? null;
  material.bumpScale = -1.5;
  material.color.set('#ffffff');
  material.needsUpdate = true;
}

function supportaWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function montaStemma(host: HTMLElement): void {
  if (!supportaWebGL()) return; // resta l'immagine statica già nel markup

  THREE.DefaultLoadingManager.setURLModifier((url) => (PBR_MAP.test(url) ? EMPTY_PNG : url));

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.environment = createMedagliaStemmaBorgoVercelliEnvironment(renderer);
  const key = new THREE.DirectionalLight('#ffffff', 2.2);
  key.position.set(0.5, 0.8, 1.0);
  const rim = new THREE.DirectionalLight('#dfe63a', 0.8);
  rim.position.set(-0.8, 0.2, -0.6);
  scene.add(key, rim, new THREE.HemisphereLight('#e8e8ff', '#1a1840', 0.9));

  const model = createMedagliaStemmaBorgoVercelliModel();
  model.rotation.x = Math.PI / 2; // asse del tornio (Y) verso la camera
  const perno = new THREE.Group();
  perno.add(model);
  scene.add(perno);

  // Senza le mappe PBR restano colore, ruvidità e metallo del spec (bordo indigo smaltato).
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const material = mesh.material as THREE.MeshStandardMaterial;
    for (const key of ['map', 'normalMap', 'roughnessMap', 'aoMap', 'bumpMap', 'displacementMap'] as const) {
      material[key] = null;
    }
    material.needsUpdate = true;
  });

  const meshes = model.userData.sculptRuntime.meshes as Record<string, THREE.Mesh>;
  // Il generatore mette il colore a bianco quando usa le mappe: si rimette quello del spec.
  const smalto: Record<string, string> = { rim: '#2304a0', core: '#1d038a' };
  for (const [id, colore] of Object.entries(smalto)) {
    (meshes[id]?.material as THREE.MeshStandardMaterial | undefined)?.color.set(colore);
  }
  const logo = new THREE.TextureLoader().load(LOGO_URL);
  logo.colorSpace = THREE.SRGBColorSpace;
  logo.anisotropy = renderer.capabilities.getMaxAnisotropy();
  raddrizza(logo, LOGO_REPEAT);
  const rilievo = logo.clone();
  rilievo.colorSpace = THREE.NoColorSpace;
  applicaStampa(meshes['face-front'], logo, rilievo);
  const retro = stampaRetro();
  raddrizza(retro);
  applicaStampa(meshes['face-back'], retro);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(0, 0.15, 2.3);
  camera.lookAt(0, 0, 0);

  const ridimensiona = () => {
    const size = Math.max(1, Math.round(host.clientWidth));
    renderer.setSize(size, size, false);
  };
  ridimensiona();
  new ResizeObserver(ridimensiona).observe(host);

  const fermo = window.matchMedia('(prefers-reduced-motion: reduce)');
  let visibile = true;
  new IntersectionObserver(([entry]) => (visibile = entry.isIntersecting)).observe(host);

  let ultimo = 0;
  renderer.setAnimationLoop((t) => {
    if (!visibile || document.hidden) return;
    const dt = ultimo ? Math.min(t - ultimo, 100) : 0;
    ultimo = t;
    // Rotazione lenta (un giro ogni ~8 s); con "riduci movimento" resta ferma di tre quarti.
    perno.rotation.y = fermo.matches ? -0.45 : perno.rotation.y + dt * 0.00078;
    renderer.render(scene, camera);
  });

  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', 'Stemma A.S.D. BorgoVercelli 2022 in 3D');
  host.replaceChildren(renderer.domElement);
  host.dataset.stemma3dPronto = '';
}

document.querySelectorAll<HTMLElement>('[data-stemma-3d]').forEach(montaStemma);
