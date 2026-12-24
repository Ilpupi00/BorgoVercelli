const multer = require("multer");
const path = require("path");
const fs = require("fs");

// Determina il percorso della directory uploads
// Su Railway: usa il volume montato su /data/uploads
// In locale: usa src/public/uploads per sviluppo
const uploadDir = process.env.RAILWAY_ENVIRONMENT
  ? "/data/uploads"
  : path.join(process.cwd(), "src", "public", "uploads");

console.log("[MULTER] Upload directory:", uploadDir);

// Crea la directory se non esiste
if (!fs.existsSync(uploadDir)) {
  console.log("[MULTER] Creating upload directory:", uploadDir);
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Il tipo dichiarato dal client decide l'estensione, mai il nome originale: così /uploads
// non può servire una pagina HTML. SVG escluso perché può contenere script.
const ESTENSIONI = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/avif": ".avif",
};

const nomeSicuro = (file) =>
  path.parse(file.originalname).name.replace(/[^a-zA-Z0-9]/g, "_").slice(0, 80) +
  ESTENSIONI[file.mimetype];

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = Date.now() + "-" + nomeSicuro(file);
    cb(null, uniqueName);
  },
});

const squadraStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = "squadra_" + Date.now() + "_" + nomeSicuro(file);
    cb(null, uniqueName);
  },
});

const fileFilter = (req, file, cb) => {
  if (Object.hasOwn(ESTENSIONI, file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error("Formato non supportato: usa JPEG, PNG, GIF, WebP o AVIF"), false);
  }
};

const uploadConfig = {
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB max
  },
};

// Export per uso generale
const upload = multer({
  storage,
  ...uploadConfig,
});

// Export per squadre (con prefisso nel nome file)
const uploadSquadra = multer({
  storage: squadraStorage,
  ...uploadConfig,
});

module.exports = {
  upload,
  uploadSquadra,
  uploadDir,
  uploadConfig,
  ESTENSIONI,
};
