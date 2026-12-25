'use strict';

const sanitizeHtml = require('sanitize-html');

/**
 * Pulisce l'HTML scritto con l'editor (Quill) di notizie ed eventi:
 * tiene la formattazione e toglie script, gestori di eventi e link javascript:.
 */
const OPZIONI = {
  allowedTags: [
    'p', 'br', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'code',
    'ul', 'ol', 'li', 'a', 'img', 'hr',
  ],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height'],
    '*': ['class'],
  },
  // Solo le classi che Quill usa per allineamento, rientri e dimensioni
  allowedClasses: { '*': [/^ql-[a-z0-9-]+$/] },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['http', 'https', 'data'] },
  allowProtocolRelative: false,
  // I tag non permessi diventano testo visibile invece di essere scartati: evita i casi
  // limite noti di sanitize-html <=2.17.7 su textarea/noscript (la 2.18 non gira su Node 18)
  disallowedTagsMode: 'escape',
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }),
  },
};

function pulisciHtml(html) {
  return sanitizeHtml(String(html ?? ''), OPZIONI);
}

/** Testo semplice per riassunti e anteprime (da mostrare sempre con <%= %>) */
function testoSemplice(html) {
  return String(html ?? '')
    .replace(/<\/(p|li|h\d|blockquote|pre)>|<br[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = { pulisciHtml, testoSemplice };
