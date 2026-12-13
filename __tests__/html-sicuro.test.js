const { pulisciHtml } = require("../src/shared/utils/html-sicuro");

describe("pulisciHtml (contenuti di notizie ed eventi)", () => {
    it("mantiene la formattazione di Quill", () => {
        const html = '<p class="ql-align-center"><strong>Titolo</strong> <em>e</em> <a href="https://x.it" target="_blank">link</a></p>';
        expect(pulisciHtml(html)).toBe('<p class="ql-align-center"><strong>Titolo</strong> <em>e</em> <a href="https://x.it" target="_blank" rel="noopener noreferrer">link</a></p>');
    });

    it.each([
        '<script>alert(1)</script>',
        '<img src="x" onerror="alert(1)">',
        '<a href="javascript:alert(1)">x</a>',
        '<textarea></textarea/><img src=x onerror=alert(1)>',
        '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
        '<svg><animate attributeName=href values=javascript:alert(1) /></svg>',
        '<iframe src="https://evil.example"></iframe>',
        '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">',
    ])("neutralizza %s", (payload) => {
        const out = pulisciHtml(payload);
        // Nessun tag pericoloso reale, nessun gestore di eventi o URL javascript: dentro un tag
        expect(out).not.toMatch(/<(script|iframe|svg|textarea|noscript|meta)\b/i);
        expect(out).not.toMatch(/<[^>]*\son\w+\s*=/i);
        expect(out).not.toMatch(/<[^>]*(href|src)\s*=\s*["']?\s*javascript:/i);
    });

    it("gestisce valori vuoti", () => {
        expect(pulisciHtml(null)).toBe("");
        expect(pulisciHtml(undefined)).toBe("");
    });
});
