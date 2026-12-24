const webpushService = require("../src/shared/services/webpush");
const db = require("../src/core/config/database");
const webpush = require("web-push");

jest.mock("../src/core/config/database", () => ({
  query: jest.fn()
}));

jest.mock("web-push", () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn()
}));

describe("Service: WebPush", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("addSubscription", () => {
    it("should reject invalid subscriptions", async () => {
      await expect(webpushService.addSubscription({}, 1))
        .rejects.toThrow("Subscription non valida: mancano endpoint o keys");
        
      await expect(webpushService.addSubscription({ endpoint: "a", keys: {} }, 1))
        .rejects.toThrow("Subscription non valida: mancano p256dh o auth");
    });

    it("should successfully add a complete subscription", async () => {
      const mockResult = {
        rows: [{ id: 1, created_at: new Date(100), updated_at: new Date(100) }] // New insert
      };
      db.query.mockResolvedValue(mockResult);

      const res = await webpushService.addSubscription(
        { endpoint: "ext", keys: { p256dh: "key", auth: "auth" } },
        123
      );
      
      expect(res.id).toBe(1);
      expect(res.isNew).toBe(true);
      expect(db.query).toHaveBeenCalledTimes(1);
    });

    it("should identify an updated subscription", async () => {
      const mockResult = {
        rows: [{ id: 2, created_at: new Date(50), updated_at: new Date(150) }] // Updated
      };
      db.query.mockResolvedValue(mockResult);

      const res = await webpushService.addSubscription(
        { endpoint: "ext", keys: { p256dh: "key", auth: "auth" } },
        4
      );
      expect(res.isNew).toBe(false);
    });
  });

  describe("loadSubscriptions", () => {
    it("should map rows format properly out of the DB", async () => {
      db.query.mockResolvedValue({
        rows: [
          { endpoint: "123", p256dh: "p", auth: "a", user_id: 1, is_admin: true }
        ]
      });

      const subs = await webpushService.loadSubscriptions();
      expect(subs[0].endpoint).toBe("123");
      expect(subs[0].keys.p256dh).toBe("p");
      expect(subs[0].isAdmin).toBe(true);
    });

    it("carica solo le subscription di utenti esistenti e attivi (sospesi esclusi)", async () => {
      db.query.mockResolvedValue({ rows: [] });
      await webpushService.loadSubscriptions();
      const sql = db.query.mock.calls[0][0];
      expect(sql).toMatch(/JOIN utenti u ON u\.id = ps\.user_id/);
      expect(sql).toMatch(/COALESCE\(u\.stato, 'attivo'\) = 'attivo'/);
    });

    it("ricava isAdmin dal ruolo attuale dell'utente, non dalla copia salvata", async () => {
      db.query.mockResolvedValue({ rows: [] });
      await webpushService.loadSubscriptions();
      const sql = db.query.mock.calls[0][0];
      expect(sql).toMatch(/u\.tipo_utente_id = 1/);
      expect(sql).not.toMatch(/ps\.is_admin/);
    });

    it("should return empty array on failure", async () => {
      db.query.mockRejectedValue(new Error("DB Down"));
      const subs = await webpushService.loadSubscriptions();
      expect(subs).toEqual([]);
    });
  });

  describe("header Topic (RFC 8030: max 32 caratteri base64url)", () => {
    const sub = [{ userId: 1, isAdmin: true, endpoint: "https://push.test/1", keys: { p256dh: "a", auth: "b" } }];
    const topic = () => webpush.sendNotification.mock.calls.at(-1)[2].headers.Topic;

    it.each([
      ["sendNotificationToUsers", (p) => webpushService.sendNotificationToUsers([1], p, sub)],
      ["sendNotificationToAdmins", (p) => webpushService.sendNotificationToAdmins(p, sub)],
      ["sendNotificationToAll", (p) => webpushService.sendNotificationToAll(p, sub)],
    ])("%s: un tag lungo diventa un topic valido e stabile", async (_nome, invia) => {
      webpush.sendNotification.mockResolvedValue(true);
      db.query.mockResolvedValue({ rows: [] });
      await invia({ title: "t", tag: "prenotazione-12345-annullata-user-confirm" });
      const primo = topic();
      expect(primo).toMatch(/^[A-Za-z0-9_-]{1,32}$/);
      await invia({ title: "t", tag: "prenotazione-12345-annullata-user-confirm" });
      expect(topic()).toBe(primo);
      await invia({ title: "t", tag: "prenotazione-12346-annullata-user-confirm" });
      expect(topic()).not.toBe(primo);
    });
  });

  describe("sendNotificationToUsers", () => {
    const mockDbSubs = [
      { userId: 1, endpoint: "/ep1", keys: { p256dh: "a", auth: "b" } },
      { userId: 2, endpoint: "/ep2", keys: { p256dh: "c", auth: "d" } }
    ];

    it("should return zeros if no targeted subs exist", async () => {
      const result = await webpushService.sendNotificationToUsers([99], { msg: "Hi" }, mockDbSubs);
      expect(result.sent).toBe(0);
      expect(result.failed).toBe(0);
    });

    it("should successfully send notifications and update success timestamps", async () => {
      webpush.sendNotification.mockResolvedValue(true);
      db.query.mockResolvedValue({ rows: [] }); // Mocks the "updateSuccessTimestamp" query

      const result = await webpushService.sendNotificationToUsers([1], { body: "Text" }, mockDbSubs);
      
      expect(result.sent).toBe(1);
      expect(webpush.sendNotification).toHaveBeenCalledWith(
        { endpoint: "/ep1", keys: expect.any(Object) },
        JSON.stringify({ body: "Text" }),
        expect.any(Object)
      );
    });

    it("should mark sub as removed on HTTP 404/410 webpush error", async () => {
      const err410 = new Error("Gone");
      err410.statusCode = 410;
      webpush.sendNotification.mockRejectedValue(err410);
      db.query.mockResolvedValue({ rows: [] }); // Mocks removeSubscription query execution

      const result = await webpushService.sendNotificationToUsers([2], { }, mockDbSubs);
      
      expect(result.removed).toBe(1);
      expect(result.failed).toBe(0); // 404/410 count as removed, not just randomly failed
      expect(result.sent).toBe(0);
    });

    it("should count as failed and update error metrics on HTTP 403 or generic 500 error", async () => {
      const err500 = new Error("Server Dead");
      err500.statusCode = 500;
      webpush.sendNotification.mockRejectedValue(err500);
      db.query.mockResolvedValue({ rows: [] }); // Mocks incrementErrorCount query execution

      const result = await webpushService.sendNotificationToUsers([1, 2], { }, mockDbSubs);
      
      expect(result.failed).toBe(2);
      // Verify that error_count update query was called multiple times
      expect(db.query).toHaveBeenCalled();
    });
  });

  describe("sendNotificationToAdmins / sendNotificationToAll", () => {
    it("should target admins only", async () => {
      const mockDbSubs = [
        { userId: 1, endpoint: "/ep1", keys: {}, isAdmin: true },
        { userId: 2, endpoint: "/ep2", keys: {}, isAdmin: false }
      ];
      webpush.sendNotification.mockResolvedValue(true);

      const result = await webpushService.sendNotificationToAdmins({ }, mockDbSubs);
      expect(result.sent).toBe(1);
      expect(webpush.sendNotification).toHaveBeenCalledTimes(1);
    });

    it("should fallback cleanly if no admins active", async () => {
        const mockDbSubs = [{ userId: 1, endpoint: "/ep1", keys: {}, isAdmin: false }];
        const result = await webpushService.sendNotificationToAdmins({ }, mockDbSubs);
        expect(result.sent).toBe(0);
    });

    it("broadcast to all targets the entire list", async () => {
      const mockDbSubs = [
        { endpoint: "/ep1", keys: {} },
        { endpoint: "/ep2", keys: {} }
      ];
      webpush.sendNotification.mockResolvedValue(true);

      const result = await webpushService.sendNotificationToAll({ }, mockDbSubs);
      expect(result.sent).toBe(2);
    });

    it("sendNotificationToAdmins errors like 410, 403, 401, 500", async () => {
      const mockDbSubs = [
        { userId: 1, endpoint: "/ep1", keys: {}, isAdmin: true },
        { userId: 2, endpoint: "/ep2", keys: {}, isAdmin: true },
        { userId: 3, endpoint: "/ep3", keys: {}, isAdmin: true },
        { userId: 4, endpoint: "/ep4", keys: {}, isAdmin: true }
      ];
      
      const err410 = new Error("Gone"); err410.statusCode = 410;
      const err403 = new Error("Forbidden"); err403.statusCode = 403;
      const err401 = new Error("Auth"); err401.statusCode = 401;
      const err500 = new Error("Server"); err500.statusCode = 500;
      
      webpush.sendNotification
        .mockRejectedValueOnce(err410)
        .mockRejectedValueOnce(err403)
        .mockRejectedValueOnce(err401)
        .mockRejectedValueOnce(err500);

      const result = await webpushService.sendNotificationToAdmins({ }, mockDbSubs);
      expect(result.removed).toBe(1);
      expect(result.failed).toBe(3);
    });
  });

  describe("DB Helpers (remove, increment, cleanup)", () => {
    it("cleanupFailedSubscriptions should format query well", async () => {
      db.query.mockResolvedValue({ rows: [{ id: 1 }, { id: 2 }] });
      const deletedCount = await webpushService.cleanupFailedSubscriptions(5);
      
      expect(deletedCount).toBe(2);
      expect(db.query).toHaveBeenCalledWith(
        "DELETE FROM push_subscriptions WHERE error_count >= $1 RETURNING id, endpoint",
        [5]
      );
    });

    it("cleanupInvalidSubscriptions rimuove orfane, utenti inesistenti e bannati", async () => {
      db.query.mockResolvedValue({ rows: [{ id: 1 }, { id: 2 }, { id: 3 }] });
      const removed = await webpushService.cleanupInvalidSubscriptions();
      expect(removed).toBe(3);
      const sql = db.query.mock.calls[0][0];
      expect(sql).toMatch(/^DELETE FROM push_subscriptions/);
      expect(sql).toMatch(/ps\.user_id IS NULL/);
      expect(sql).toMatch(/NOT EXISTS \(SELECT 1 FROM utenti u WHERE u\.id = ps\.user_id\)/);
      expect(sql).toMatch(/u\.stato = 'bannato'/);
      expect(sql).not.toMatch(/sospeso/);
    });

    it("getSubscriptionByEndpoint responds accordingly", async () => {
        db.query.mockResolvedValue({ rows: [{ id: 5 }] });
        const sub = await webpushService.getSubscriptionByEndpoint("/api");
        expect(sub.id).toBe(5);

        db.query.mockResolvedValue({ rows: [] });
        const nil = await webpushService.getSubscriptionByEndpoint("/err");
        expect(nil).toBe(null);
    });

    it("catches errors in db helpers", async () => {
        db.query.mockRejectedValue(new Error("db down"));
        await expect(webpushService.removeSubscription("ep")).rejects.toThrow();
        await expect(webpushService.cleanupFailedSubscriptions(5)).rejects.toThrow();
        
        // Pass invalid subscriptionsParam to force synchronous throw (e.g. no .filter method)
        await expect(webpushService.sendNotificationToAdmins({}, {})).rejects.toThrow();
        // Pass invalid subscriptionsParam to force synchronous throw (e.g. no .map method)
        await expect(webpushService.sendNotificationToAll({}, {})).rejects.toThrow();
    });
  });
});
