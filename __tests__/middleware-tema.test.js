process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/db";

jest.mock("../src/features/temi/services/dao-tema", () => ({
  getPreferenzaTema: jest.fn(),
  getTemaAttivo: jest.fn(),
  getTemaPersonalizzatoBySlug: jest.fn(),
  getTemiPersonalizzati: jest.fn().mockResolvedValue([]),
}));

const dao = require("../src/features/temi/services/dao-tema");
const { loadTema } = require("../src/core/middlewares/middleware-tema");

function richiesta({ loggato = false, cookie } = {}) {
  return {
    isAuthenticated: () => loggato,
    user: loggato ? { id: 7 } : undefined,
    cookies: cookie ? { tema: cookie } : {},
  };
}

function risposta() {
  return { locals: {}, cookie: jest.fn() };
}

describe("middleware-tema loadTema", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    dao.getTemiPersonalizzati.mockResolvedValue([]);
    jest.spyOn(console, "debug").mockImplementation(() => {});
  });

  it("rispetta la preferenza 'light' dell'utente anche se cookie e tema globale sono diversi", async () => {
    dao.getPreferenzaTema.mockResolvedValue({ tema_id: "light" });
    dao.getTemaAttivo.mockResolvedValue({ tema_attivo: "dark" });
    const res = risposta();
    const next = jest.fn();

    await loadTema(richiesta({ loggato: true, cookie: "sport" }), res, next);

    expect(res.locals.temaId).toBe("light");
    expect(dao.getTemaAttivo).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });

  it("per un visitatore usa il cookie 'light' invece del tema globale", async () => {
    dao.getTemaAttivo.mockResolvedValue({ tema_attivo: "dark" });
    const res = risposta();

    await loadTema(richiesta({ cookie: "light" }), res, jest.fn());

    expect(res.locals.temaId).toBe("light");
  });

  it("senza preferenza né cookie usa il tema globale", async () => {
    dao.getPreferenzaTema.mockResolvedValue(null);
    dao.getTemaAttivo.mockResolvedValue({ tema_attivo: "dark" });
    const res = risposta();

    await loadTema(richiesta({ loggato: true }), res, jest.fn());

    expect(res.locals.temaId).toBe("dark");
    expect(res.cookie).toHaveBeenCalledWith("tema", "dark", expect.any(Object));
  });
});
