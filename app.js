/* MON BUDGET, version web 3s22 (31.12.2026), sur la base de la version 21
   Socle : coffre chiffré, verrouillage, sauvegarde, cours. Aucune donnée ne quitte l'appareil,
   sauf les symboles de titres et de cryptos demandés aux services de cours. */
'use strict';
const VERSION = 'web 3s22', DEMO = !!self.DEMO, $i = i => document.getElementById(i);
const DEPART = { 'config/main': { show: 'CHF', by: 'cat', rate: 1.082, rateDate: '2026-12-29', v: 18, auto: true, payday: null, marge: 0, but: 20, bourse: false, guide: true, cats: [{ id: 'vie', name: 'Vie courante' }, { id: 'epa', name: 'Épargne' }, { id: 'inv', name: 'Investissement' }] } };
const jourLocal = (t = Date.now()) => { const d = new Date(t); return new Date(t - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) };
function adapter18(D) {
  const S = D['config/main'] = D['config/main'] || {};
  if (!S.v) S.v = 18;
  if (!S.divDepuis) S.divDepuis = jourLocal();
  return D;
}

// ---------- Chiffrement : PBKDF2 (SHA-256) puis AES-GCM 256 ----------
const ITER = 600000, enc = new TextEncoder(), decod = new TextDecoder();
const b64 = b => { let s = ''; const a = new Uint8Array(b); for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s) };
const octets = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function deriver(code, sel, iter) {
  const k = await crypto.subtle.importKey('raw', enc.encode(code.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: octets(sel), iterations: iter }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function chiffrer(c, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { v: 1, sel: c.sel, iter: c.iter, iv: b64(iv), data: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, c.cle, enc.encode(JSON.stringify(data)))) };
}
const dechiffrer = async (cle, x) => JSON.parse(decod.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: octets(x.iv) }, cle, octets(x.data))));
async function nouvelleCle(code) { const sel = b64(crypto.getRandomValues(new Uint8Array(16))); return { sel, iter: ITER, cle: await deriver(code, sel, ITER) } }

// ---------- Stockage sur l'appareil ----------
let base;
const ouvrirBase = () => base ||= new Promise((ok, ko) => { const r = indexedDB.open('mon-budget', 1); r.onupgradeneeded = () => r.result.createObjectStore('coffre'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error) });
const transaction = async (mode, f) => { const b = await ouvrirBase(); return new Promise((ok, ko) => { const t = b.transaction('coffre', mode), r = f(t.objectStore('coffre')); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => ko(t.error) }) };
const lireCoffre = () => transaction('readonly', s => s.get('donnees'));
const poserCoffre = x => transaction('readwrite', s => s.put(x, 'donnees'));

let codeCourt = false, D = null, C = null, aEcrire = false, boucle = null;
/* Chaque changement est chiffré puis écrit aussitôt ; les écritures se suivent sans se croiser */
function ecrire() {
  aEcrire = true;
  return boucle ||= (async () => {
    try { while (aEcrire) { aEcrire = false; await poserCoffre(await chiffrer(C, D)) } }
    catch (e) { aEcrire = true; dire('Attention : pas enregistré sur cet appareil. Fais une sauvegarde complète dans les Réglages.') }
    finally { boucle = null }
  })();
}
addEventListener('beforeunload', e => { if (D && (aEcrire || boucle)) e.preventDefault() });
const dire = t => window.__dit?.(t);
const reglage = p => { window.__sync({ del: [], set: { 'config/main': { ...D['config/main'], ...p } } }); return ecrire() };

// ---------- Écran du code ----------
const memo = { lire: k => { try { return localStorage.getItem('mb-' + k) } catch { return null } }, poser: (k, v) => { try { v == null ? localStorage.removeItem('mb-' + k) : localStorage.setItem('mb-' + k, v) } catch {} } };
function ecran(html, valider) {
  $i('verrou').hidden = false;
  $i('vf').innerHTML = html;
  $i('vf').onsubmit = async e => {
    e.preventDefault(); const b = $i('vf').querySelector('.go'), t = b.textContent;
    if (b.disabled) return; b.disabled = true; b.textContent = 'Un instant…'; $i('verr').textContent = '';
    try { const m = await valider(); if (m) $i('verr').textContent = m } catch (x) { $i('verr').textContent = 'Action impossible. Détail : ' + (x.message || x) }
    b.disabled = false; b.textContent = t;
  };
  const v = $i('voir'); if (v) v.onchange = () => { for (const i of $i('vf').querySelectorAll('.code')) i.type = v.checked ? 'text' : 'password' };
}
const champ = (i, l, a) => `<label>${l}<input id="${i}" class="code" type="password" autocomplete="${a}" autocapitalize="none" autocorrect="off" spellcheck="false" required></label>`;
const VOIR = '<label class="coche"><input type="checkbox" id="voir">Afficher le code</label>', ERR = '<p id="verr" role="alert"></p>';
/* Refuse les codes que n'importe qui essaierait en premier */
function codeFaible(c) {
  if (c.length < 8) return 'Le code doit avoir au moins 8 caractères.';
  if (/^[\d\s.,/-]+$/.test(c)) return 'Un code fait seulement de chiffres se devine trop vite. Ajoute des mots, par exemple quatre mots sans lien.';
  if (/^(motdepasse|password|passwort|azerty(uiop)?|qwertz(uiop)?|qwerty(uiop)?|monbudget|budget|bonjour|soleil|jetaime|doudou|loulou|chouchou|iloveyou|abcdef(gh)?)$/.test(c.toLowerCase().replace(/[^a-zà-ÿ]/g, ''))) return 'Ce mot est parmi les premiers essayés. Choisis plutôt quatre mots sans lien.';
  const d = [...c].slice(1).map((x, i) => x.charCodeAt(0) - c.charCodeAt(i));
  if (d.every(x => x === d[0]) || new Set(c).size < 3) return 'Ce code est trop facile à deviner. Évite les suites et les répétitions.';
  return '';
}
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), installee = matchMedia('(display-mode:standalone)').matches || navigator.standalone === true;
let invite = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; const b = $i('inst'); if (b) b.hidden = false });

/* Avertissement : version courte à la première ouverture, version complète dans les Réglages */
const AVIS = [['Un outil personnel, pas un conseil.', 'Mon budget t’aide à suivre ton argent. Ce n’est ni une banque, ni un conseil financier, fiscal ou d’investissement.'],
  ['Vérifie avant de décider.', 'Un calcul, un cours ou un taux peut être faux ou en retard. Le solde de ta banque fait foi.'],
  ['Personne d’autre n’a la clé.', 'Tes données restent chiffrées sur cet appareil. Code oublié, appareil perdu ou app supprimée : sans sauvegarde et son code, tout est perdu.'],
  ['N’y note aucun secret.', 'Pas de mot de passe, de numéro de carte ni d’identifiant bancaire.'],
  ['Sans garantie.', 'L’app est gratuite et fournie telle quelle. Tu l’utilises sous ta responsabilité, dans les limites de la loi.']];
const NOTES = [['Ce que l’app n’est pas', 'Ni une banque, ni un conseil financier, fiscal ou d’investissement. Elle ne fait aucun paiement. L’analyse, la tendance du franc et les dividendes estimés sont des repères, pas des recommandations. Un placement peut perdre de la valeur.'],
  ['Des chiffres à vérifier', 'Les calculs dépendent de ce que tu saisis. Une erreur reste possible, et les cours et taux peuvent être faux, manquants ou en retard. Compare avec ta banque ou ton courtier avant de décider.'],
  ['Tu peux perdre tes données', 'Elles sont seulement sur cet appareil. Code oublié, appareil perdu ou cassé, app supprimée, données du navigateur effacées : sans sauvegarde et son code, personne ne peut les récupérer. Fais une sauvegarde complète chaque mois et garde-la ailleurs.'],
  ['Ce que le chiffrement ne protège pas', 'Un code court ou facile à deviner, un appareil prêté déverrouillé ou piraté, une personne qui regarde ton écran, et le fichier « Exporter pour analyse », lisible par tous. N’enregistre jamais de mot de passe, de numéro de carte ni d’identifiant bancaire.'],
  ['Fichiers et mises à jour', 'Restaure seulement une sauvegarde que tu as créée toi-même. Ouvre l’app seulement depuis son adresse habituelle. La personne qui gère cette adresse peut mettre l’app à jour. Aucun expert indépendant n’a contrôlé sa sécurité.'],
  ['Tes données personnelles', 'Tes montants et tes noms de comptes ne sont envoyés à personne. Les services de cours et l’hébergeur, GitHub, voient l’adresse internet de ton appareil. Les services de cours voient aussi les symboles demandés.'],
  ['Sans garantie', 'L’app est un projet personnel et gratuit, fourni tel quel, sans garantie de fonctionnement ni d’assistance. Tu l’utilises sous ta responsabilité. Rien ici ne limite les droits que la loi te donne.']];
const texteAvis = l => l.map(([t, x]) => `<p><b style="display:block">${t}</b>${x}</p>`).join('').replace(/ ([:?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
function ecranAvis() {
  ecran(`<h1>Avant de commencer</h1>${texteAvis(AVIS)}<p class="soft">Tu retrouveras ce texte, plus complet, dans les Réglages.</p>${ERR}<button class="go" id="avok">J’ai compris, continuer</button>`, async () => { ecranCreation(); scrollTo(0, 0); $i('verrou').scrollTop = 0; return '' });
}
function ecranCreation() {
  ecran(`<h1>Mon budget</h1><p>${DEMO ? 'Aperçu avec des montants inventés. Choisis un code pour essayer, puis ferme et rouvre pour voir le verrouillage.' : 'Choisis ton code. Il chiffre tes données, qui restent uniquement sur cet appareil.'}</p>
${!DEMO && !installee ? `<div class="avis"><b>Installe d’abord l’app</b>${ios ? 'Dans Safari : bouton Partager, puis « Sur l’écran d’accueil ». Ouvre ensuite l’icône et crée ton code là-bas. Sinon, l’iPhone peut effacer tes données après quelques jours.' : 'Menu du navigateur, puis « Installer » ou « Ajouter à l’écran d’accueil ». Tes données sont ainsi mieux protégées contre un nettoyage automatique.'}<button type="button" id="inst" ${invite ? '' : 'hidden'}>Installer</button></div>` : ''}
${champ('c1', 'Ton code, 8 caractères minimum', 'new-password')}${champ('c2', 'Le même code encore une fois', 'new-password')}${VOIR}
<p class="soft">Plusieurs mots, par exemple quatre mots sans lien entre eux, protègent bien mieux qu’un nombre.</p>
<label class="coche"><input type="checkbox" id="ok" required>J’ai compris : si j’oublie ce code, personne ne peut récupérer mes données.</label>${ERR}<button class="go">Créer mon budget</button>`,
  async () => {
    const c = $i('c1').value, f = codeFaible(c);
    if (f) return f; if (c !== $i('c2').value) return 'Les deux codes sont différents.';
    C = await nouvelleCle(c); D = adapter18(structuredClone(DEMO ? self.exemple() : DEPART)); D['config/main'].avis = jourLocal();
    await ecrire(); if (aEcrire) return 'Cet appareil refuse l’enregistrement. Quitte la navigation privée, puis réessaie.';
    navigator.storage?.persist?.().catch(() => {}); lancer();
  });
  const b = $i('inst'); if (b) b.onclick = async () => { invite?.prompt(); invite = null; b.hidden = true };
}
function ecranOuverture(x) {
  ecran(`<h1>Mon budget</h1><p>Entre ton code pour ouvrir.</p>${champ('c1', 'Ton code', 'current-password')}${VOIR}${ERR}<button class="go">Ouvrir</button><button type="button" id="oubli">Code oublié</button>`,
  async () => {
    const att = +memo.lire('attente') - Date.now(); if (att > 0) return `Trop d’essais. Réessaie dans ${Math.ceil(att / 1000)} secondes.`;
    const cle = await deriver($i('c1').value, x.sel, x.iter); let d;
    try { d = await dechiffrer(cle, x) } catch { const n = +memo.lire('essais') + 1; memo.poser('essais', n); if (n >= 5) memo.poser('attente', Date.now() + 3e4); $i('c1').select(); return 'Ce code ne convient pas.' }
    memo.poser('essais'); memo.poser('attente'); C = { sel: x.sel, iter: x.iter, cle }; D = adapter18(d); codeCourt = !!codeFaible($i('c1').value); lancer();
  });
  $i('c1').focus(); $i('oubli').onclick = () => ecranOubli(x);
}
function ecranOubli(x) {
  ecran(`<h1>Code oublié</h1><p>Le code n’est enregistré nulle part, donc personne ne peut le retrouver ni ouvrir tes données sans lui.</p><p>Regarde d’abord dans le gestionnaire de mots de passe de ton téléphone. Sinon, tu peux repartir de zéro, puis restaurer une sauvegarde si tu connais son code.</p><label>Pour tout effacer, écris EFFACER<input id="eff" autocomplete="off" autocapitalize="characters"></label>${ERR}<button class="go">Effacer et repartir de zéro</button><button type="button" id="ret">Retour</button>`,
  async () => { if ($i('eff').value.trim() !== 'EFFACER') return 'Écris EFFACER en majuscules pour confirmer.'; await transaction('readwrite', s => s.clear()); memo.poser('essais'); memo.poser('attente'); ecranAvis() });
  $i('ret').onclick = () => ecranOuverture(x);
}

// ---------- Une seule fenêtre à la fois ----------
const canal = !DEMO && self.BroadcastChannel ? new BroadcastChannel('mon-budget') : null;
async function reserver() {
  if (DEMO || !navigator.locks) return;
  const prendre = o => new Promise((ok, ko) => navigator.locks.request('mon-budget', o, l => { ok(!!l); return l ? new Promise(() => {}) : null }).catch(ko));
  if (await prendre({ ifAvailable: true })) return;
  await new Promise(suite => {
    ecran(`<h1>Mon budget</h1><p>L’app est déjà ouverte dans une autre fenêtre. Pour ne perdre aucune saisie, une seule peut travailler à la fois.</p>${ERR}<button class="go">Utiliser celle-ci</button>`, async () => { canal?.postMessage('ferme'); await prendre({}); suite() });
  });
}
if (canal) canal.onmessage = async e => { if (e.data !== 'ferme') return; if (D) await ecrire(); location.replace('fermee.html') };

// ---------- Verrouillage ----------
async function verrouiller() { $i('voile').hidden = false; await ecrire(); if (aEcrire) { $i('voile').hidden = true; return } location.reload() }
let cache = 0;
const delai = () => (D['config/main'].verrou ?? 5) * 6e4;
document.addEventListener('visibilitychange', () => {
  if (!D) return;
  if (document.hidden) { cache = Date.now(); $i('voile').hidden = false; if (aEcrire) ecrire() }
  else if (cache && Date.now() - cache >= delai()) verrouiller(); else $i('voile').hidden = true;
});
let touche = Date.now(); for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => touche = Date.now(), true);
setInterval(() => { if (D && Date.now() - Math.max(touche, 0) >= Math.max(delai(), 6e4) && !document.hidden) verrouiller() }, 15000);

// ---------- Fichiers : export, sauvegarde, restauration ----------
async function donner(nom, texte, type) {
  if (DEMO) { dire('Dans l’aperçu, aucun fichier n’est créé. Dans la vraie app, il s’enregistre sur l’appareil.'); return false }
  const f = new File([texte], nom, { type });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) try { await navigator.share({ files: [f] }); return true } catch (e) { if (e.name === 'AbortError') { dire('Partage annulé.'); return false } }
  const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = nom; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4);
  dire('Fichier enregistré dans les téléchargements.'); return true;
}
const COLS = /^(config|comptes|operations|mensuels|titres|ordres|prevus|factures|provisions|pmvts|dividendes|releves)\/[\w.-]+$/;
function verifier(x) {
  const S = x && x['config/main'];
  if (!S || !Object.keys(x).some(k => k.startsWith('comptes/')) || !Object.entries(x).every(([k, v]) => COLS.test(k) && v && typeof v === 'object')) return 'Ce fichier n’est pas une sauvegarde de Mon budget. Rien n’a changé.';
  return (S.v || 1) > 18 ? 'Cette sauvegarde vient d’une version plus récente de l’app. Rien n’a changé.' : '';
}
/* Contrôle de chaque champ avant d'accepter un fichier : un montant est un nombre, une date est une date.
   Rend '' si tout va bien, sinon l'endroit du problème. Les nombres écrits en texte sont convertis. */
const NOMBRES = new Set('balance at order amount rate qty price fees div net unit day freq payday marge but verrou v disc titresTot cryptoTot sauveAt majAt majEssai majReste n m emp t r moy min max'.split(' '));
const DATES = new Set('date due next fin ex on priceAt rateDate debut fait divDepuis avis'.split(' ')), LIBRES = new Set('name label note sym cat cleTD plus non majKo'.split(' '));
const OBLIGES = { comptes: ['name', 'cur'], operations: ['date', 'amount', 'cur'], mensuels: ['next', 'amount', 'cur', 'label'], titres: ['name'], ordres: ['titre', 'date', 'qty', 'price'], prevus: ['name', 'date', 'qty', 'price'], factures: ['label', 'due', 'amount', 'cur'], provisions: ['label', 'amount', 'cur'], pmvts: ['env', 'amount'], dividendes: ['titre', 'etat'], releves: ['t', 'r', 'c'] };
const bonneDate = v => /^\d{4}-\d\d(-\d\d)?$/.test(v) && !isNaN(Date.parse(v)), PIEGE = /^(__proto__|constructor|prototype)$/;
function controler(D) {
  const voir = (o, ou, prof) => {
    if (prof > 6) return ou;
    for (const k of Object.keys(o)) {
      const v = o[k], ici = ou + ', ' + k; if (PIEGE.test(k)) return ici;
      if (v == null || typeof v === 'boolean') continue;
      if (typeof v === 'object') { const e = voir(v, ici, prof + 1); if (e) return e; continue }
      if (NOMBRES.has(k)) { if (v === '') o[k] = null; else if (!isFinite(v)) return ici; else o[k] = +v; continue }
      if (typeof v !== 'string') continue;
      if (v.length > 5000) return ici;
      if (DATES.has(k)) { if (v && !bonneDate(v)) return ici; continue }
      if (k === 'cur' && v !== 'EUR' && v !== 'CHF') return ici;
      if (!LIBRES.has(k) && !Array.isArray(o) && (/[<>"]/.test(v) || PIEGE.test(v))) return ici;
    }
    return '';
  };
  const objet = x => x && typeof x === 'object' && !Array.isArray(x), nombres = o => Object.values(o).every(x => typeof x === 'number' && isFinite(x));
  for (const [p, o] of Object.entries(D)) {
    const [col, id] = p.split('/'); if (PIEGE.test(id) || !objet(o)) return p;
    const e = voir(o, p, 0); if (e) return e;
    for (const k of OBLIGES[col] || []) if (o[k] == null || o[k] === '') return p + ', ' + k;
    for (const k of ['name', 'label', 'note', 'titre', 'env', 'acc', 'from', 'to', 'sym', 'cat', 'date', 'due', 'next', 'fin', 'ex']) if (o[k] != null && typeof o[k] !== 'string') return p + ', ' + k;
    for (const k of ['date', 'due', 'next', 'fin', 'ex']) if (o[k] && o[k].length !== 10) return p + ', ' + k;
    if (col === 'mensuels' && o.cr && (!objet(o.cr) || !o.fin || !(o.cr.n >= 0))) return p + ', cr';
    if (col === 'mensuels' && o.last && (!objet(o.last) || !o.last.due)) return p + ', last';
    if (col === 'factures' && o.paye && (!objet(o.paye) || !o.paye.on)) return p + ', paye';
    if (col === 'dividendes' && (o.etat === 'recu' ? !o.date || !isFinite(o.net ?? NaN) : !o.ex)) return p;
    if (col === 'releves' && (!bonneDate(id) || !objet(o.c) || !Object.values(o.c).every(x => Array.isArray(x) && isFinite(x[0]) && typeof x[0] === 'number' && (x[1] === 'EUR' || x[1] === 'CHF')))) return p;
  }
  const S = D['config/main'];
  if (S.cats != null && !(Array.isArray(S.cats) && S.cats.every(c => objet(c) && typeof c.id === 'string' && /^[\w.-]+$/.test(c.id) && typeof c.name === 'string'))) return 'catégories';
  if (S.tendance && !(objet(S.tendance) && Array.isArray(S.tendance.hist) && nombres(S.tendance.hist) && typeof S.tendance.moy === 'number' && typeof S.tendance.min === 'number' && typeof S.tendance.max === 'number' && S.tendance.debut)) delete S.tendance; // redemandée au prochain cours
  if (S.fx && !(objet(S.fx) && nombres(S.fx))) delete S.fx;
  if (S.majKo && !Array.isArray(S.majKo)) delete S.majKo;
  if (S.rate != null && !(S.rate > 0)) return 'taux';
  for (const f of Object.values(S.feries || {})) if (!objet(f) || ['non', 'plus'].some(k => f[k] != null && !(Array.isArray(f[k]) && f[k].every(x => typeof x === 'string')))) return 'jours fériés';
  return '';
}
async function lireSauvegarde(f) {
  if (f.size > 3e7) return dire('Ce fichier est trop gros pour être une sauvegarde de Mon budget. Rien n’a changé.');
  let r = null; try { r = JSON.parse(await f.text()) } catch {}
  const finir = data => { const m = verifier(data); if (m) return dire(m); const e = controler(data); if (e) return dire('Ce fichier est abîmé ou a été modifié. Rien n’a changé. Détail : ' + e.slice(0, 80)); if (D['config/main'].avis) data['config/main'].avis = D['config/main'].avis; else delete data['config/main'].avis; window.__restaure({ date: r.date || 'date inconnue', data: adapter18(data) }) };
  if (!r || r.app !== 'Mon budget') return dire('Ce fichier n’est pas une sauvegarde de Mon budget. Rien n’a changé.');
  if (r.data) return finir(r.data); // sauvegarde de la version iPhone
  const x = r.coffre; if (!x || !x.data || !x.sel || !(x.iter > 0 && x.iter <= 5e6)) return dire('Ce fichier est abîmé. Rien n’a changé.');
  if (x.sel === C.sel) try { return finir(await dechiffrer(C.cle, x)) } catch {}
  window.__form('Code de cette sauvegarde', [['c', 'Le code utilisé quand elle a été créée', 'mdp']], {}, async v => {
    let d; try { d = await dechiffrer(await deriver(v.c, x.sel, x.iter), x) } catch { return 'Ce code ne convient pas, ou le fichier est abîmé.' }
    setTimeout(() => finir(d), 50);
  });
}
async function commande(c) {
  if (c.t === 'ouvre') { if (DEMO) return dire('La restauration ne marche que dans la vraie app.'); const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = () => i.files[0] && lireSauvegarde(i.files[0]); return i.click() }
  if (c.t === 'partage') return donner(c.nom, c.texte, 'text/plain');
  const d = jourLocal(); // le fichier est chiffré avec le code actuel
  if (await donner('Mon budget sauvegarde ' + d + '.json', JSON.stringify({ app: 'Mon budget', version: VERSION, date: d, coffre: await chiffrer(C, D) }), 'application/json')) reglage({ sauveAt: Date.now() });
}
async function changerCode(ancien, neuf) {
  const x = await lireCoffre(); try { await dechiffrer(await deriver(ancien, x.sel, x.iter), x) } catch { return 'Le code actuel ne convient pas.' }
  const f = codeFaible(neuf); if (f) return f;
  if (boucle) await boucle; C = await nouvelleCle(neuf); await ecrire(); return aEcrire ? 'Pas enregistré. Réessaie.' : '';
}

// ---------- Cours : seuls des symboles sont envoyés, jamais de quantité ni de montant ----------
const json = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(12000), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' }); return r.json() };
const aActualiser = () => { const S = D['config/main']; return !DEMO && S.auto !== false && Date.now() - (S.majAt || 0) > 6 * 36e5 && Date.now() - (S.majEssai || 0) > 36e5 };
const ETRANGER = /\.(PA|SW|DE|F|AS|BR|MI|MC|L|LS|ST|CO|OL|HE|VI|VX|TO|T|HK)$/i;
async function majCours() {
  const S = D['config/main'], p = { titres: {}, config: { majEssai: Date.now(), essais: { ...S.essais } } }, ko = []; let fx = S.fx || null;
  try {
    const j = await json('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=CHF,USD,GBP,CAD');
    if (j.rates.CHF > .3 && j.rates.CHF < 3 && j.rates.USD > 0) { fx = j.rates; p.config.fx = fx; p.config.rate = Math.round(1e4 / fx.CHF) / 1e4; p.config.rateDate = j.date }
  } catch {}
  try {
    const x = jourLocal(Date.now() - 91 * 864e5), j = await json('https://api.frankfurter.dev/v1/' + x + '..?base=CHF&symbols=EUR');
    const js = Object.keys(j.rates).sort(), h = js.map(k => j.rates[k].EUR).filter(v => v > .3 && v < 3);
    if (h.length > 20) p.config.tendance = { debut: js[0], moy: h.reduce((s, v) => s + v, 0) / h.length, min: Math.min(...h), max: Math.max(...h), hist: h };
  } catch {}
  const possede = new Set(Object.keys(D).filter(k => k.startsWith('ordres/')).map(k => D[k].titre)), T = Object.keys(D).filter(k => k.startsWith('titres/')).map(k => ({ ...D[k], id: k.slice(7) })).filter(t => possede.has(t.id) && t.sym);
  /* Un cours trois fois plus haut ou plus bas que le dernier connu est refusé : sans doute un mauvais symbole */
  const garder = (t, prix) => { if (!(prix > 0) || (t.price > 0 && (prix / t.price > 3 || prix / t.price < 1 / 3))) return false; p.titres[t.id] = { price: prix, priceAt: jourLocal(), man: false }; return true };
  const K = T.filter(t => t.classe === 'crypto');
  if (K.length) { let j = {}; try { j = await json('https://api.coingecko.com/api/v3/simple/price?vs_currencies=eur&precision=full&ids=' + encodeURIComponent(K.map(t => t.sym).join(','))) } catch {} for (const t of K) if (!t.sym.split(',').some(s => j[s.trim()] && garder(t, j[s.trim()].eur))) ko.push(t.name) }
  const A = S.cleTD ? T.filter(t => t.classe !== 'crypto') : [], es = p.config.essais;
  ko.push(...A.filter(t => ETRANGER.test(t.sym)).map(t => t.name));
  const file = A.filter(t => !ETRANGER.test(t.sym)).sort((x, y) => (es[x.id] || 0) - (es[y.id] || 0)), lot = file.slice(0, 8); // l'offre gratuite accepte 8 titres par minute
  await Promise.all(lot.map(async t => {
    es[t.id] = Date.now();
    try {
      const j = await json('https://api.twelvedata.com/quote?symbol=' + encodeURIComponent(t.sym) + '&apikey=' + encodeURIComponent(S.cleTD));
      if (j.code === 401) p.config.cleKo = true;
      const c = j.currency, k = c === 'EUR' ? 1 : fx && fx[c] ? 1 / fx[c] : 0;
      if (!garder(t, Math.round(+j.close * k * 1e4) / 1e4)) throw 0;
    } catch { ko.push(t.name) }
  }));
  if (lot.length && Object.keys(p.titres).length) p.config.cleKo = false;
  p.config.majKo = ko; p.config.majReste = file.length - lot.length;
  if (Object.keys(p.titres).length || p.config.rate) p.config.majAt = Date.now();
  return p;
}
let enCours = false;
async function actualiser() {
  if (enCours) return; enCours = true;
  if (DEMO) { setTimeout(() => { window.__encours = false; enCours = false; window.__sync({ del: [], set: {} }); dire('Dans l’aperçu, les cours ne sont pas demandés sur internet.') }, 300); return }
  try { window.__patch(await majCours()) } catch { window.__patch({ titres: {}, config: {}, rate: true }) }
  enCours = false;
}
/* La page dépose ses demandes ici ; elles partent dans le même geste, comme l'exige le navigateur */
Object.defineProperty(window, '__cmd', { set: c => { if (c) commande(c).catch(e => dire('Action impossible. Détail : ' + e.message)) }, get: () => null });
Object.defineProperty(window, '__maj', { set: v => { if (v) setTimeout(actualiser, 0) }, get: () => false });
Object.defineProperty(window, '__copy', { set: t => { if (t) navigator.clipboard.writeText(t).catch(() => dire('La copie a été refusée par l’appareil.')) }, get: () => '' });
window.__socle = { VERSION, DEMO, verrouiller, changerCode };

function aller(p) { let n = 0; const f = () => { if (!window.__aller?.(p) && n++ < 40) setTimeout(f, 50) }; f() }
const demandee = u => ['budget', 'achat', 'mensuel', 'factures', 'credits'].find(p => p === new URL(u, location.href).searchParams.get('page'));
function lancer() {
  $i('verrou').hidden = true; $i('vf').innerHTML = ''; touche = Date.now();
  const p = demandee(location.href) || (D['config/main'].ouvre === 'achat' && !D['config/main'].guide ? 'achat' : null);
  if (!DEMO && location.search) history.replaceState(null, '', location.pathname);
  stock(D); application(); if (p) aller(p); else if (!D['config/main'].avis) window.__avis(codeCourt);
  if (aActualiser()) { window.__encours = true; actualiser() }
}
self.launchQueue?.setConsumer(l => { if (D && l.targetURL) { const p = demandee(l.targetURL); if (p) aller(p) } });

async function debut() {
  if (!DEMO && window.top !== window.self) { ecran(`<h1>Mon budget</h1><p>Pour ta sécurité, l’app ne s’ouvre pas à l’intérieur d’un autre site. Ouvre-la depuis son adresse habituelle.</p>${ERR}<button class="go" hidden></button>`, async () => ''); return }
  if (!self.crypto?.subtle || !self.indexedDB) { ecran(`<h1>Mon budget</h1><p>Ce navigateur ne sait pas chiffrer les données ici. Ouvre l’app par son adresse https, avec un navigateur à jour.</p>${ERR}<button class="go" hidden></button>`, async () => ''); return }
  if (!DEMO && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  try { await reserver(); const x = await lireCoffre(); x ? ecranOuverture(x) : ecranAvis() }
  catch (e) { ecran(`<h1>Mon budget</h1><p>Cet appareil refuse l’accès au stockage. Quitte la navigation privée, puis rouvre l’app.</p>${ERR}<button class="go">Réessayer</button>`, async () => location.reload()) }
}

// ---------- Données de la page ----------
function stock(D){const L=[];let v=0;
const snap=p=>({id:p.split('/').pop(),exists:p in D,data:()=>D[p],metadata:{fromCache:false}});
const ch=()=>{v++;for(const f of L)f();ecrire()};
const on=f=>{L.push(f);setTimeout(f,0)};
const doc=p=>({set:async d=>{D[p]=JSON.parse(JSON.stringify(d));ch()},update:async d=>{D[p]={...D[p],...d};ch()},delete:async()=>{delete D[p];ch()},onSnapshot:n=>on(()=>n(snap(p)))});
const collection=c=>{let k;const q={orderBy:f=>(k=f,q),limit:()=>q,onSnapshot:n=>on(()=>{const docs=Object.keys(D).filter(x=>x.startsWith(c+'/')).map(snap);if(k)docs.sort((a,b)=>b.data()[k]-a.data()[k]);n({docs,metadata:{fromCache:false}})})};return q};
window.__stock={use:async()=>({doc,collection})};
window.__take=a=>{const c=window.__copy||'',m=!!window.__maj;window.__copy='';const cmd=window.__cmd||null;window.__cmd=null;window.__maj=false;return JSON.stringify({v,cmd,data:v>a?D:null,copy:c,maj:m,vis:document.visibilityState==='visible'})};
window.__tout=()=>JSON.parse(JSON.stringify(D));window.__remplace=n=>{for(const k in D)delete D[k];Object.assign(D,n);ch();return 1};
window.__sync=p=>{for(const k of p.del)delete D[k];Object.assign(D,p.set);for(const f of L)f();return 1};
window.__ajout=o=>{let n=0;for(const k in o)if(!(k in D)){D[k]=o[k];n++}if(n){ch();window.__noter?.(o)}return n};
window.__patch=p=>{for(const id in p.divs||{})if(!D['dividendes/'+id])D['dividendes/'+id]=p.divs[id];for(const id in p.titres)if(D['titres/'+id])D['titres/'+id]={...D['titres/'+id],...p.titres[id]};D['config/main']={...D['config/main'],...p.config};window.__encours=false;ch();window.__fini?.(p);return 1}}

// ---------- App (pages et calculs de la version 21) ----------
function application(){
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const CATS=['Courses','Restos','Transport','Sport','Maison','Santé','Loisirs','Abonnements','Shopping','Divers'];
const PLACE={Suisse:'Suisse',France:'France',Autre:'Autre'},CUR={EUR:'Euros',CHF:'Francs suisses'};
const pad=n=>String(n).padStart(2,'0'),iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()),today=()=>iso(new Date());
const dt=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)};
const fdate=(s,o={day:'numeric',month:'long'})=>dt(s).toLocaleDateString('fr-FR',o);
const onDay=(y,m,d)=>iso(new Date(y,m,Math.min(d,new Date(y,m+1,0).getDate())));
const FINI='2999-12-31',saut=(r,d,n=1)=>{const x=dt(d);return onDay(x.getFullYear(),x.getMonth()+(+r.freq||1)*n,r.day)},suiv=(r,d=r.next)=>{const x=saut(r,d);return r.fin&&x>r.fin?FINI:x};
/* Mensualités encore à payer */
const nbC=r=>{let n=0,d=r.next;while(d<=r.fin&&n<1200){n++;d=saut(r,d)}return n};
const FREQ={1:'Tous les mois',2:'Tous les 2 mois',3:'Tous les 3 mois',6:'Tous les 6 mois',12:'Tous les ans'},an=d=>d.slice(0,4)===today().slice(0,4)?{}:{year:'numeric'};
const num=s=>{const t=String(s).replace(/[\s'’]/g,'').replace(',','.');return t===''||!isFinite(t)?null:Math.round(+t*100)/100};
const fmt=(v,c,dec=2)=>(+v||0).toLocaleString('fr-FR',{minimumFractionDigits:dec,maximumFractionDigits:dec})+'\u00a0'+(c==='EUR'?'€':'CHF');
let db,S={},A=[],O=[],R=[],T=[],X=[],P=[],FA=[],PV=[],PL=[],DV=[],got={},cat='Courses',month=today().slice(0,7),undo,tt;
const marge=()=>conv(S.marge||0,'CHF','EUR'),tauxE=()=>(1/rate()).toLocaleString('fr-FR',{maximumFractionDigits:4});
const rate=()=>S.rate||1,conv=(v,f,t,r=rate())=>f===t?v:f==='CHF'?v*r:v/r;
const show=()=>S.show||'EUR',M=(eur,dec)=>fmt(conv(eur,'EUR',show()),show(),dec);
/* « environ » devant un total converti */
const ap=(x,t)=>(x?'≈\u00a0':'')+t,autre=l=>l.some(a=>a.cur!==show()&&Math.abs(eur(a))>=.5);
const acc=i=>A.find(a=>a.id===i),name=i=>i?(acc(i)?.name||'Compte supprimé'):'';
function bal(a){
  const bd=iso(new Date(a.at||0));let v=a.balance||0;
  for(const o of O){
    if(o.from!==a.id&&o.to!==a.id)continue;
    if(o.date<bd||(o.date===bd&&o.at<=a.at))continue;
    const x=conv(o.amount,o.cur,a.cur,o.rate||rate());
    if(o.from===a.id)v-=x;if(o.to===a.id)v+=x;
  }
  for(const x of X){if(x.acc!==a.id||x.type==='depart'||x.date<bd||(x.date===bd&&x.at<=(a.at||0)))continue;
    v+=conv(x.type==='vente'?x.qty*x.price-(x.fees||0):-(x.qty*x.price+(x.fees||0)),'EUR',a.cur)}
  for(const d of DV)if(d.etat==='recu'&&d.solde!==false&&d.acc===a.id&&d.at>(a.at||0))v+=conv(d.net,'EUR',a.cur);
  return v;
}
let cl='action';
// ---------- Jours ouvrés (même code dans l'app et le widget) ----------
// Un nombre = nombre de jours après Pâques. Suisse : jours sans paiements bancaires (SIX). France : jours fériés légaux.
const FERIES = {
  CH: [["Nouvel An", "01-01"], ["Berchtold", "01-02"], ["Vendredi saint", -2], ["Lundi de Pâques", 1], ["Fête du travail", "05-01"], ["Ascension", 39], ["Lundi de Pentecôte", 50], ["Fête nationale", "08-01"], ["Noël", "12-25"], ["Saint-Étienne", "12-26"]],
  FR: [["Jour de l'an", "01-01"], ["Lundi de Pâques", 1], ["Fête du travail", "05-01"], ["Victoire 1945", "05-08"], ["Ascension", 39], ["Lundi de Pentecôte", 50], ["Fête nationale", "07-14"], ["Assomption", "08-15"], ["Toussaint", "11-01"], ["Armistice", "11-11"], ["Noël", "12-25"]]
}
const decale = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10)
function paques(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, k = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114
  return y + "-" + String(Math.floor(k / 31)).padStart(2, "0") + "-" + String(k % 31 + 1).padStart(2, "0")
}
const dateFerie = (f, y) => typeof f[1] === "number" ? decale(paques(y), f[1]) : y + "-" + f[1]
function ferie(d, pays, S) {
  const F = (S.feries || {})[pays] || {}, y = +d.slice(0, 4)
  const f = FERIES[pays].find(f => !(F.non || []).includes(f[0]) && dateFerie(f, y) === d)
  return f ? f[0] : (F.plus || []).some(x => x === d || x === d.slice(5)) ? "Jour férié" : ""
}
// Date réelle d'un paiement mensuel : avant ou après un week-end ou un jour férié
function reelle(r, d, A, S) {
  const w = r.we || "apres"
  if (w === "non") return d
  const a = A.find(a => a.id === r.from) || A.find(a => a.id === r.to), p = r.pays || "auto"
  const P = p === "CHFR" ? ["CH", "FR"] : p === "CH" || p === "FR" ? [p] : p === "auto" && a ? ({ Suisse: ["CH"], France: ["FR"] })[a.place] || [] : []
  for (let i = 0; i < 20; i++) {
    const j = new Date(d + "T12:00:00Z").getUTCDay()
    if (j > 0 && j < 6 && !P.some(p => ferie(d, p, S))) break
    d = decale(d, w === "avant" ? -1 : 1)
  }
  return d
}

// ---------- Factures et provisions (même code dans l'app et le widget) ----------
// Date n mois plus tard, le jour j (31 = dernier jour du mois)
const ajoute = (d, n, j) => {
  let [y, m] = d.split("-").map(Number)
  m += n; y += Math.floor((m - 1) / 12); m = (m - 1) % 12 + 1
  return y + "-" + String(m).padStart(2, "0") + "-" + String(Math.min(j, new Date(Date.UTC(y, m, 0)).getUTCDate())).padStart(2, "0")
}
// Une facture fait passer la provision à l'échéance suivante si elle tombe autour de l'échéance prévue
const solde15 = (next, due) => next <= decale(due, 45)
// Compte d'où vient l'argent d'une provision ; sans choix, une provision gardée ailleurs que sur le compte habituel y reste
const source = (v, pv) => v.from || (v.acc === (pv || {}).acc ? (pv || {}).from : v.acc)
function engagements({ A, S, F, V, L, jour, fin, conv, isQ, dev }) {
  const pv = S.prov || {}, j = pv.day || 31, mois = jour.slice(0, 7), r2 = v => Math.round(v * 100) / 100
  const soldes = {}, libre = {}, eur = (v, c) => conv(v, c, "EUR")
  for (const v of V) libre[v.id] = soldes[v.id] = r2(L.filter(l => l.env === v.id).reduce((s, l) => s + l.amount, 0))
  let fac = 0, pro = 0, facMix = false, proMix = false // Mix : au moins un montant converti dans la devise des totaux
  const fact = F.filter(f => !f.paye).sort((x, y) => x.due !== y.due ? (x.due < y.due ? -1 : 1) : (x.at || 0) - (y.at || 0)).map(f => {
    const v = V.find(v => v.id === f.env)
    let couv = 0
    if (v) { couv = r2(Math.min(f.amount, Math.max(0, conv(libre[v.id], v.cur, f.cur)))); libre[v.id] = r2(libre[v.id] - conv(couv, f.cur, v.cur)) }
    if ((isQ(f.from) || !A.some(a => a.id === f.from)) && (f.res !== "mois" || f.due < fin)) { fac += eur(f.amount - couv, f.cur); if (f.cur !== dev && f.amount - couv > 0.004) facMix = true }
    return { ...f, couv }
  })
  const env = V.map(v => {
    let next = v.next
    if (v.freq) for (const f of fact) if (f.env === v.id && solde15(next, f.due)) next = ajoute(next, v.freq, v.day)
    const reste = v.fige || next > "2100" ? 0 : Math.max(0, r2(v.amount - libre[v.id])) // dépense unique déjà facturée : plus rien à verser
    let d = ajoute((v.debut > mois ? v.debut : mois) + "-01", 0, j)
    if (v.fait && v.fait >= d.slice(0, 7)) d = ajoute(v.fait + "-01", 1, j)
    let n = 0, x = d
    while (v.freq && x <= next && n < 60) { n++; x = ajoute(x, 1, j) }
    const m = r2(Math.min(reste, v.m > 0 ? v.m : v.freq ? Math.ceil(reste / Math.max(1, n) * 100 - 1e-6) / 100 : v.amount / 12))
    const dispo = n, nb = m > 0 ? Math.max(1, Math.ceil(reste / m - 0.01)) : 0
    let attente = 0
    for (x = d, n = 0; x < fin && n < 3; n++, x = ajoute(x, 1, j)) attente += Math.min(m, reste - attente)
    if (isQ(source(v, pv))) { pro += eur(attente, v.cur); if (v.cur !== dev && attente > 0.004) proMix = true }
    if (isQ(v.acc)) { pro += eur(Math.max(0, soldes[v.id]), v.cur); if (v.cur !== dev && soldes[v.id] > 0.004) proMix = true }
    return { ...v, solde: soldes[v.id], de: source(v, pv), reste, nb, suite: next, court: v.freq && v.m > 0 ? Math.max(0, r2(reste - m * Math.max(1, dispo))) : 0, mens: m, verser: d, aFaire: m > 0 && d.slice(0, 7) === mois }
  })
  return { fact, env, fac, pro, facMix, proMix }
}
const reel=(r,d=r.next)=>reelle(r,d,A,S),tot2=(r,d=r.next)=>{const x=reel(r,d);return x<d?x:d};

const compteDe=c=>c==='crypto'?acc(S.crypto)||A.find(a=>a.kind==='crypto'):acc('degiro')||A.find(a=>a.kind==='bourse'),courtier=()=>compteDe(cl);
const classe=t=>t?.classe==='crypto'?'crypto':'action',TC=(c=cl)=>T.filter(t=>classe(t)===c),pf=(c=cl)=>portefeuille(TC(c),X,c==='crypto'?S.cryptoTot:S.titresTot);
const estC=a=>['action','crypto'].find(c=>compteDe(c)?.id===a.id);
const eur=a=>conv(bal(a),a.cur,'EUR')+(estC(a)?pf(estC(a)).total:0);
function portefeuille(T, X, tot) {
  const P = {}
  for (const x of [...X].sort((a, b) => a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1)) {
    const p = P[x.titre] = P[x.titre] || { qty: 0, cost: 0, dep: 0 }
    if (x.type === "vente") { const k = p.qty > 0 ? Math.min(1, x.qty / p.qty) : 0; p.cost -= p.cost * k; p.qty = Math.max(0, p.qty - x.qty) }
    else { p.qty += x.qty; p.cost += x.qty * x.price + (x.fees || 0); if (x.type === "depart") p.dep += x.qty }
  }
  const lignes = T.filter(t => P[t.id] && P[t.id].qty > 1e-9).map(t => ({ t, qty: P[t.id].qty, cost: P[t.id].cost, val: P[t.id].qty * (t.price || 0), div: P[t.id].qty * (t.div || 0) }))
  const detail = lignes.reduce((s, l) => s + l.val, 0)
  const depart = T.reduce((s, t) => s + (P[t.id] ? P[t.id].dep * (t.price || 0) : 0), 0)
  const reste = Math.max(0, (tot || 0) - depart)
  return { lignes, detail, reste, total: detail + reste, div: lignes.reduce((s, l) => s + l.div, 0) }
}

const cats=()=>S.cats||[],catDe=a=>cats().some(c=>c.id===a.cat)?a.cat:'sans',nomsCat=()=>({...Object.fromEntries(cats().map(c=>[c.id,c.name])),sans:'Sans catégorie'}),optCat=()=>cats().map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')+'<option value="sans">Sans catégorie</option>';
const enDep=a=>!!a&&(a.dep??a.kind==='quotidien'),isQ=i=>enDep(acc(i));
const eng=(fin=decale(today(),1))=>engagements({A,S,F:FA,V:PV,L:PL,jour:today(),fin,conv,isQ,dev:show()});
function budget(){
  const t=today(),q=A.filter(enDep),known=q;
  if(!q.some(a=>a.at))return null;
  const n=dt(t);let pay=onDay(n.getFullYear(),n.getMonth(),S.payday||1);
  if(pay<=t)pay=onDay(n.getFullYear(),n.getMonth()+1,S.payday||1);
  const days=Math.round((dt(pay)-dt(t))/864e5),have=known.reduce((s,a)=>s+eur(a),0);
  let due=0,dueMix=false;const loin=c=>c!==show();
  for(const r of R){let d=r.next,g=0;while(tot2(r,d)<pay&&g++<24){const v=conv(r.amount,r.cur,'EUR'),sort=(r.from||!r.to)&&(isQ(r.from)||!acc(r.from));
    if(sort)due+=v;if(loin(r.cur)&&(sort||r.from&&isQ(r.to)))dueMix=true;if(r.from&&isQ(r.to)&&(sort||reel(r,d)<pay))due-=v;d=suiv(r,d)}}
  const spent=O.filter(o=>o.type==='achat'&&o.date===t&&isQ(o.from)).reduce((s,o)=>s+conv(o.amount,o.cur,'EUR',o.rate),0);
  const g=eng(pay),rest=have-due-g.fac-g.pro-marge(),per=(rest+spent)/days;
  return{pay,days,have,due,fac:g.fac,pro:g.pro,spent,rest,per,left:per-spent,mh:autre(q),md:dueMix,mf:g.facMix,mp:g.proMix,mm:loin('CHF')&&marge()>0,ms:O.some(o=>o.type==='achat'&&o.date===t&&isQ(o.from)&&loin(o.cur)),miss:q.length-known.length};
}
function render(){
  if(!(got.a&&got.o&&got.r&&got.s&&got.t&&got.x&&got.p&&got.l&&got.f&&got.v&&got.m&&got.d))return;
  $('msg').hidden=true;$('app').hidden=false;discret();
  const by=S.by||'cat';document.querySelectorAll('#by button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===by));
  const vals=A.map(a=>({a,v:eur(a)})),known=vals,neuf=!A.some(a=>a.at),tot=known.reduce((s,x)=>s+x.v,0);
  const nat=x=>conv(x.v,'EUR',x.a.cur),parCur=g=>['EUR','CHF'].map(c=>[c,g.filter(x=>x.a.cur===c)]).filter(([,l])=>l.length).map(([c,l])=>[c,l.reduce((t,x)=>t+nat(x),0)]),
    sous=(g,sep)=>{const l=parCur(g),p=l.filter(([,v])=>Math.abs(v)>=.5);return(p.length?p:l.slice(0,1)).map(([c,v])=>fmt(v,c,0)).join(sep)};
  $('parcur').innerHTML=['EUR','CHF'].map(c=>`<dt>Total en ${c==='EUR'?'€':'CHF'}</dt><dd>${fmt(known.filter(x=>x.a.cur===c).reduce((t,x)=>t+nat(x),0),c)}</dd>`).join('');
  document.querySelector('nav a[href="#bourse"]').hidden=!S.bourse;
  $('total').textContent=ap(autre(A),M(tot,0));
  $('totnote').textContent=!A.length?'Touche « Ajouter un compte » pour commencer.':neuf?'Tous les comptes sont à 0 pour l’instant. Touche « Mettre à jour les soldes ».':`${autre(A)?'Total converti à ':''}1 € = ${tauxE()} CHF, taux du ${S.rateDate?fdate(S.rateDate):'?'}`;
  const pos=known.filter(x=>x.v>0),ptot=pos.reduce((s,x)=>s+x.v,0),names=by==='cat'?nomsCat():by==='place'?PLACE:CUR,grp=a=>by==='cat'?catDe(a):a[by];
  $('map').innerHTML=Object.keys(names).map((k,i)=>{const g=pos.filter(x=>grp(x.a)===k).sort((x,y)=>y.v-x.v);if(!g.length)return'';const s=g.reduce((t,x)=>t+x.v,0);
    return`<h3><span>${esc(names[k])}</span><span>${sous(g,' et ')}, ${Math.round(s/ptot*100)} %</span></h3>${(n=>Array.from({length:n},(_,q)=>g.slice(Math.floor(q*g.length/n),Math.floor((q+1)*g.length/n))))(Math.ceil(g.length/4)).map((l,_,z)=>{const u=l.reduce((t,x)=>t+x.v,0);return`<div class="g g${i%4}" style="height:${Math.max(60,Math.round((58+130*s/ptot)/z.length))}px">${l.map(x=>`<button class="c" data-act="acc" data-id="${esc(x.a.id)}" style="flex-grow:${(x.v/u*100).toFixed(2)}"><span>${esc(x.a.name)}</span><span><b>${fmt(nat(x),x.a.cur,0)}</b></span></button>`).join('')}</div>`}).join('')}`}).join('');
  const b=budget(),bx=b&&(b.mh||b.md||b.mf||b.mp||b.mm||b.ms);
  $('day').innerHTML=b?`<h2>${b.rest<0?S.payday?'Il manque d’ici la paie':'Il manque d’ici la fin du mois':'Budget par jour'}</h2><p class="big" style="color:var(--mag);margin-top:6px">${ap(bx,b.rest<0?M(-b.rest,0):M(Math.max(0,b.left)))}</p>
<p class="soft">${b.rest>=0&&b.left<0?`Budget du jour dépassé de ${M(-b.left)}. `:''}${b.rest>=0?`${b.days} jour${b.days>1?'s':''} ${S.payday?'avant la paie du '+fdate(b.pay):`restant${b.days>1?'s':''} ce mois`}${b.spent>0?`, ${M(b.spent)} dépensés sur ${M(b.per)}`:''}`:'Tes paiements à venir, tes provisions et ta marge dépassent l’argent des comptes choisis.'}${b.miss?` Calcul partiel : ${b.miss} compte${b.miss>1?'s':''} du quotidien sans solde.`:''}</p>
<dl><dt>Sur les comptes choisis</dt><dd>${ap(b.mh,M(b.have))}</dd><dt>${b.due<0?'Virements encore à recevoir':'Encore à payer ou à virer'}</dt><dd>${ap(b.md,M(Math.abs(b.due)))}</dd>${b.fac>.004?`<dt>Factures à payer</dt><dd>${ap(b.mf,M(b.fac))}</dd>`:''}${b.pro>.004?`<dt>Provisions</dt><dd>${ap(b.mp,M(b.pro))}</dd>`:''}${S.marge?`<dt>Marge gardée</dt><dd>${ap(b.mm,M(marge()))}</dd>`:''}</dl>${bx?`<p class="soft" style="margin-top:8px">≈ : montant converti, à 1 € = ${tauxE()} CHF</p>`:''}${(e=>e?`<p class="soft" style="margin-top:8px">${reel(e)<=today()?`${esc(e.label)}, ${fmt(e.amount,e.cur)}, prévu le ${dj(reel(e))} : touche « Reçu » dans « À payer ».`:`Entrée prévue : ${esc(e.label)}, ${fmt(e.amount,e.cur)} le ${dj(reel(e))}. Comptée une fois reçue.`}</p>`:'')(R.filter(r=>!r.from&&isQ(r.to)).sort((x,y)=>reel(x)<reel(y)?-1:1)[0])}`
  :`<h2>Budget par jour</h2><p style="margin:8px 0 14px">${A.some(enDep)?'Entre le solde d’au moins un des comptes choisis et le calcul se fait tout seul.':'Choisis au moins un compte pour faire le calcul.'}</p><div class="row" style="justify-content:start"><button class="go" data-act="soldes">Entrer mes soldes</button><button data-act="choix">Choisir les comptes</button></div>`;
  if(!A.length)$('day').innerHTML='<h2>Bienvenue</h2><p style="margin-top:8px">Suis les étapes ci-dessous. L’app te dira ensuite combien tu peux dépenser chaque jour.</p>';
  $('guide').hidden=!S.guide;if(S.guide){const e=[[A.length,'acc','Ajouter tes comptes','Courant, épargne, avec leur solde actuel'],[S.payday,'set','Indiquer ton jour de paie','Le budget va jusqu’à la prochaine paie'],[R.some(r=>!r.from),'gpay','Ajouter ta paie','Part de : Aucun. Va vers : ton compte courant'],[R.some(r=>r.from&&!r.cr),'gpay','Ajouter tes paiements réguliers','Loyer, assurances, abonnements, épargne'],[PV.length||FA.length||R.some(r=>r.cr),'gpro','Prévoir les grosses dépenses','Facultatif : factures, provisions, crédits']];
    $('guide').innerHTML=`<h2>Pour commencer</h2><div>${e.map(([ok,a,t,d],i)=>`<button class="item" data-act="${a}"><span><b>${ok?'<span style="color:var(--ok)" aria-label="Fait">✓</span>':i+1+'.'} ${t}</b><span class="soft">${d}</span></span><span class="num">${ok?'Fait':'Ouvrir'}</span></button>`).join('')}</div><button data-act="gfin" style="margin-top:12px">Masquer cette liste</button>`}
  $('sauv').hidden=window.__socle.DEMO||!!S.guide||!A.length||Date.now()-(S.sauveAt||0)<30*864e5;$('sauv-t').textContent=S.sauveAt?`Dernière sauvegarde le ${fdate(iso(new Date(S.sauveAt)))}.`:'Aucune sauvegarde pour l’instant.';
  const te=tendance(),tb=$('tend');tb.hidden=!te;if(te){tb.style.color=te.col;tb.setAttribute('aria-label','Tendance du franc : '+te.titre);tb.innerHTML=`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="transform:rotate(${te.n>0?-45:te.n<0?45:0}deg)"><path d="M4 12h15M13 6l6 6-6 6"/></svg>`}
  const sel=$('q-acc'),was=sel.value||S.lastAcc,opts=accOpts();if(sel.dataset.k!==opts){sel.innerHTML=opts;sel.dataset.k=opts;if(acc(was))sel.value=was}
  const ligneC=({a,v})=>`<button class="item" data-act="acc" data-id="${esc(a.id)}"><span><b>${esc(a.name)}</b><span class="soft">${a.note?esc(a.note)+'<br>':''}${a.at?'Solde saisi le '+fdate(iso(new Date(a.at))):'Pas encore rempli'}${estC(a)?`<br>dont ${fmt(bal(a),a.cur)} en espèces`:''}</span></span><span class="num">${fmt(conv(v,'EUR',a.cur),a.cur)}</span></button>`;
  $('accs').innerHTML=Object.keys(names).map(k=>{const g=vals.filter(x=>grp(x.a)===k).sort((x,y)=>y.v-x.v),c='c-'+by+'-'+k,f=!!S.plis?.[c];return g.length?`<h3 style="margin:14px 0 0;font-size:16px"><button class="item pli" data-act="pli" data-v="${esc(c)}" aria-expanded="${!f}"><span>${esc(names[k])} (${g.length})</span><span class="num">${sous(g,'<br>')}</span></button></h3>`+(f?'':g.map(ligneC).join('')):''}).join('');
  const du=O.filter(o=>o.type==='achat'&&o.date===today()).sort((x,y)=>y.at-x.at);$('j-tot').textContent=du.length?ap(du.some(o=>o.cur!==show()),M(du.reduce((t,o)=>t+conv(o.amount,o.cur,'EUR',o.rate),0))):'';$('j-ops').innerHTML=du.map(ligneO).join('')||'<p class="soft" style="margin-top:8px">Aucun achat noté aujourd’hui.</p>';
  renderOps();renderB();verifBut();renderPay();photo();renderBilan();
  const fin=finMois(),tri=(x,y)=>reel(x)<reel(y)?-1:reel(x)>reel(y)?1:0,RG=R.filter(r=>!r.cr),aP=RG.filter(r=>tot2(r)<=fin).sort(tri),reg=RG.filter(r=>tot2(r)>fin&&regleCeMois(r)).sort(tri),tard=RG.filter(r=>tot2(r)>fin&&!regleCeMois(r)).sort(tri);
  const tete=(r,d,ok)=>`<button class="item" style="border:0" data-act="rec" data-id="${esc(r.id)}"><span><b>${ok?'<span style="color:var(--ok)" aria-label="Réglé">✓</span> ':''}${esc(r.label)}</b><span class="soft">${perdu(r)?'<b style="color:var(--mag)">Compte supprimé, à corriger</b>':''}${d}${r.freq>1?'<br>'+FREQ[r.freq]:''}${r.from||r.to?'<br>'+esc([name(r.from),name(r.to)].filter(Boolean).join(' → ')):''}</span></span><span class="num">${fmt(r.amount,r.cur)}</span></button>`,
    boite=(r,d,ok,b)=>`<div style="border-bottom:1px solid var(--line);padding-bottom:${b?12:0}px">${tete(r,d,ok)}${b?`<div class="row" style="justify-content:start">${b}</div>`:''}</div>`,
    quand=r=>{const x=reel(r);return x===r.next?fdate(x,{day:'numeric',month:'long',...an(x)}):`${fdate(x,{weekday:'long',day:'numeric',month:'long',...an(x)})}, ${x>r.next?'reporté':'avancé'} du ${fdate(r.next)}`},
    proch=r=>`${r.from?'Prochain paiement':'Prochaine entrée'} le ${quand(r)}`,
    ch=aP.filter(r=>r.from&&!r.to),som=['EUR','CHF'].map(c=>[c,ch.filter(r=>r.cur===c).reduce((t,r)=>t+r.amount,0)]).filter(([,v])=>v).map(([c,v])=>fmt(v,c)).join(' et '),nv=aP.filter(r=>r.from&&r.to).length;
  $('recs').innerHTML=!RG.length?'<p style="margin-top:14px">Aucun mouvement mensuel. Ajoute ton loyer, tes assurances ou tes abonnements.</p>':
    `<h3 class="ms">À payer ce mois (${aP.length})</h3>`+(aP.length?`<p class="soft">${[som&&'Charges : '+som,nv&&plur(nv,'virement entre tes comptes','virements entre tes comptes')].filter(Boolean).join('. ')}</p>`+aP.map(r=>boite(r,`Prévu le ${quand(r)}${reel(r)<today()?', en retard ou à confirmer':''}`,0,`<button data-act="done" data-id="${esc(r.id)}">${!r.from?'Reçu':r.to?'Viré':'Payé'}</button><button data-act="skip" data-id="${esc(r.id)}">Déjà dans mon solde</button>`)).join(''):'<p style="margin-top:6px">Tout est réglé pour ce mois.</p>')
    +(reg.length?`<h3 class="ms">Réglé ce mois (${reg.length})</h3>`+reg.map(r=>boite(r,proch(r),1,`<button data-act="annul" data-id="${esc(r.id)}">Annuler</button>`)).join(''):'')
    +(tard.length?`<h3 class="ms">Plus tard (${tard.length})</h3>`+tard.map(r=>boite(r,proch(r),0,'')).join(''):'');
  $('sets').innerHTML=`<div class="item"><span><b>Devise des totaux</b><span class="soft">Chaque compte garde sa vraie devise. ≈ : total converti, à 1 € = ${tauxE()} CHF</span></span><div class="seg" id="cur" role="group" aria-label="Devise des totaux" style="flex:none">${['CHF','EUR'].map(c=>`<button data-act="cur" data-v="${c}" aria-pressed="${c===show()}">${c==='EUR'?'€':c}</button>`).join('')}</div></div><button class="item" data-act="choix"><span><b>Comptes comptés</b><span class="soft">Dans le budget par jour : ${esc(A.filter(enDep).map(a=>a.name).join(', ')||'aucun')}</span></span><span class="num">Choisir</span></button><button class="item" data-act="set"><span><b>Jour de paie</b></span><span class="num">${S.payday?'le '+esc(S.payday):'Fin du mois'}</span></button><button class="item" data-act="set"><span><b>Marge à garder</b><span class="soft">Jamais comptée dans le budget du jour</span></span><span class="num">${fmt(S.marge||0,'CHF')}</span></button><button class="item" data-act="set"><span><b>Taux de l’euro</b><span class="soft">${S.auto!==false?'Automatique':'Saisi à la main'}${S.rateDate?', du '+fdate(S.rateDate):''}</span></span><span class="num">1 € = ${tauxE()} CHF</span></button><button class="item" data-act="set"><span><b>Actualisation automatique</b><span class="soft">Taux et cours, chaque jour</span></span><span class="num">${S.auto!==false?'Oui':'Non'}</span></button>${['CH','FR'].map(p=>{const n=prochFerie(p);return`<button class="item" data-act="feries" data-v="${p}"><span><b>Jours fériés ${p==='CH'?'Suisse':'France'}</b><span class="soft">${n?'Prochain : '+esc(n[0])+', '+fdate(n[1]):'Aucun'}</span></span><span class="num">Modifier</span></button>`}).join('')}<button class="item" data-act="cle"><span><b>Cours des actions</b><span class="soft">${S.cleKo?'<b style="color:var(--ko)">Clé refusée, à vérifier</b>':S.cleTD?'Automatiques pour les actions américaines, les autres à la main':'Saisis à la main. Automatiques en option pour les actions américaines'}</span></span><span class="num">${S.cleTD?'Modifier':'Activer'}</span></button><button class="item" data-act="ouvre"><span><b>Page d’ouverture</b><span class="soft">Ce que l’app montre après le code</span></span><span class="num">${S.ouvre==='achat'?'Noter un achat':'Budget du jour'}</span></button><button class="item" data-act="verrou"><span><b>Verrouillage automatique</b><span class="soft">Redemande le code quand l’app n’est plus utilisée</span></span><span class="num">Après ${esc(S.verrou??5)} min</span></button><button class="item" data-act="code"><span><b>Changer le code</b><span class="soft">Les anciennes sauvegardes gardent leur ancien code</span></span><span class="num">Modifier</span></button><button class="item" data-act="ferme"><span><b>Verrouiller maintenant</b></span><span class="num">Fermer</span></button><div class="item"><span><b>Page Bourse</b><span class="soft">${S.bourse?'Affichée dans la barre du bas':'Masquée de la barre du bas, toujours utilisable'}</span></span><span class="row" style="gap:6px;flex:none;flex-wrap:nowrap"><button data-act="obourse">Ouvrir</button><button data-act="mbourse">${S.bourse?'Masquer':'Afficher'}</button></span></div><button class="item" data-act="exporter"><span><b>Exporter pour analyse</b><span class="soft">Un fichier texte lisible, non chiffré : garde-le pour toi</span></span><span class="num">Ouvrir</span></button><button class="item" data-act="sauver"><span><b>Sauvegarde complète</b><span class="soft">Fichier chiffré avec ton code. ${S.sauveAt?'Dernière le '+fdate(iso(new Date(S.sauveAt))):'Aucune pour l’instant'}</span></span><span class="num">Créer</span></button><button class="item" data-act="restaurer"><span><b>Restaurer une sauvegarde</b><span class="soft">Remplace les données actuelles, après deux confirmations</span></span><span class="num">Choisir</span></button><div style="margin-top:28px"><h2>À savoir</h2><p style="margin-top:8px">Mon budget est un outil personnel, sans garantie ni conseil financier. Vérifie les montants avec ta banque avant de décider. Tes données sont seulement sur cet appareil : sans sauvegarde et son code, elles ne se récupèrent pas.</p><button data-act="risques" style="margin-top:12px">Lire les risques et limites</button></div><p class="soft" style="margin-top:24px;text-align:center"><a href="notice.html" target="_blank" rel="noopener" style="color:inherit">Lire la notice</a><br><br>Mon budget · version web 3s22 · 31.12.2026</p>`;
}
/* Bilan : un relevé par jour, gardé dans les données de l'app */
let RL=[],der='',per='91',bk='tot',bd={};
const r2=v=>Math.round(v*100)/100;
function photo(){if(!A.some(a=>a.at))return;const c={};let t=0;[...A].sort((x,y)=>x.id<y.id?-1:1).forEach(a=>{const e=eur(a);t+=e;c[a.id]=[r2(conv(e,'EUR',a.cur)),a.cur]});
  const o={t:r2(t),r:rate(),c},j=today(),k=j+JSON.stringify(o);if(k===der)return;der=k;const old=RL.find(x=>x.id===j);if(old&&JSON.stringify({t:old.t,r:old.r,c:old.c})===JSON.stringify(o))return;setTimeout(()=>db.doc('releves/'+j).set(o),0)}
const curK=()=>acc(bk)?.cur||show();
function valK(o,k=bk){if(k==='tot')return conv(o.t,'EUR',show(),o.r);
  if(k.startsWith('cat:')){const l=A.filter(a=>catDe(a)===k.slice(4)&&o.c[a.id]);return l.length?l.reduce((s,a)=>s+conv(o.c[a.id][0],o.c[a.id][1],show(),o.r),0):null}
  const x=o.c[k],a=acc(k);return x?conv(x[0],x[1],a?a.cur:x[1],o.r):null}
const mixK=(o,k=bk)=>k==='tot'?Object.values(o.c).some(x=>x[1]!==show()&&Math.abs(x[0])>=.5):k.startsWith('cat:')?A.some(a=>catDe(a)===k.slice(4)&&o.c[a.id]&&o.c[a.id][1]!==show()&&Math.abs(o.c[a.id][0])>=.5):false;
const ecartH=(v,c)=>`<span style="color:var(${v>=.5?'--ok':v<=-.5?'--ko':'--ink'})">${v>=.5?'+':v<=-.5?'−':''}${fmt(Math.abs(v),c,0)}</span>`;
let bv='evo';
/* Analyse : des règles fixes, calculées sur l'appareil. n : 0 à régler, 1 à surveiller, 2 en ordre, 3 repère */
function analyse(){
  const L=[],dit=(n,t,x,go)=>L.push({n,t,x,go}),b=budget();if(!b)return L;
  const td=today(),E=(v,c)=>conv(v,c,'EUR'),g=eng(b.pay),som=(l,f)=>l.reduce((t,x)=>t+f(x),0),act=R.filter(r=>!(r.cr&&!nbC(r))),court=l=>l.slice(0,3).join(', ')+(l.length>3?` et ${l.length-3} de plus`:'');
  const rt=act.filter(r=>reel(r)<td),fr=g.fact.filter(f=>f.due<td);
  if(rt.length)dit(0,plur(rt.length,'paiement à confirmer','paiements à confirmer'),`${court(rt.map(r=>r.label))}. Tant que ce n’est pas fait, le budget est faux.`,'mensuel:'+(rt.every(r=>r.cr)?'cre':'reg'));
  if(fr.length)dit(0,plur(fr.length,'facture en retard','factures en retard'),`${court(fr.map(f=>f.label))}, ${M(som(fr,f=>E(f.amount,f.cur)))} en tout.`,'mensuel:fac');
  A.filter(a=>enDep(a)&&a.at&&bal(a)<-.05).forEach(a=>dit(0,`${a.name} est à découvert`,`Solde : ${fmt(bal(a),a.cur)}.`,'comptes'));
  /* achats des 30 derniers jours, à partir de 7 jours de recul */
  const d0=decale(td,-29),ac=O.filter(o=>o.type==='achat'&&isQ(o.from)&&o.date>=d0),prem=O.filter(o=>o.type==='achat').reduce((m,o)=>o.date<m?o.date:m,td),nj=Math.min(30,Math.round((dt(td)-dt(prem))/864e5)+1),moy=nj>=7?som(ac,o=>conv(o.amount,o.cur,'EUR',o.rate))/nj:null,fin=S.payday?'la paie':'la fin du mois',jr=b.days>1?`les ${b.days} jours à venir`:'aujourd’hui';
  if(b.rest<0)dit(0,`Il manque ${M(-b.rest)} d’ici ${fin}`,'Repousse une facture ou baisse un virement vers l’épargne.','mensuel:reg');
  else if(moy!=null&&moy>b.per+.5)dit(1,`Dépenses trop rapides d’ici ${fin}`,`Tu dépenses en moyenne ${M(moy)} par jour. Pour ${jr}, il y a ${M(b.per)} par jour. À ce rythme, il manquera ${M((moy-b.per)*b.days)}.`,'achats');
  else dit(2,`D’ici ${fin}, ça passe`,`${M(b.per)} par jour pour ${jr}${moy!=null?`, contre ${M(moy)} dépensés en moyenne`:''}.`,'vue');
  /* mois type */
  const mens=r=>E(r.amount,r.cur)/(+r.freq||1),inc=som(act.filter(r=>!r.from&&isQ(r.to)),mens),sor=act.filter(r=>r.from&&isQ(r.from)&&!isQ(r.to)),ch=som(sor.filter(r=>!r.to),mens),vi=som(sor.filter(r=>r.to),mens),pr=som(g.env.filter(v=>isQ(v.de)),v=>E(v.mens,v.cur)),rv=inc-ch-vi-pr;
  if(!inc)dit(1,'Mois type impossible à calculer','Ajoute ta paie dans « Régulier » : Part de « Aucun », Va vers ton compte courant.','mensuel:reg');
  else{const x=`Entrées ${M(inc)}, charges ${M(ch)}${vi>.5?`, virements vers tes autres comptes ${M(vi)}`:''}${pr>.5?`, provisions ${M(pr)}`:''}.`,trop=moy!=null&&moy*30.4>rv+1;
    rv<0?dit(0,`Mois type : il manque ${M(-rv)}`,x,'mensuel:reg'):dit(trop?1:2,`Mois type : ${M(rv)} pour vivre`,`${x} Soit ${M(rv/30.4)} par jour${trop?`, alors que tu dépenses ${M(moy)} en moyenne`:''}.`,'mensuel:reg')}
  /* grosses dépenses des trois prochains mois */
  const mo=[0,1,2,3].map(n=>ajoute(td.slice(0,7)+'-01',n,1).slice(0,7)),gr={};
  g.fact.filter(f=>isQ(f.from)&&f.amount-f.couv>.05).forEach(f=>{const k=f.due<td?mo[0]:f.due.slice(0,7);(gr[k]??=[]).push([f.label,E(f.amount-f.couv,f.cur)])});
  act.filter(r=>r.from&&isQ(r.from)&&!r.to&&!r.cr&&r.freq>1).forEach(r=>{let d=r.next,n=0;while(d.slice(0,7)<=mo[3]&&n++<4){(gr[d.slice(0,7)]??=[]).push([r.label,E(r.amount,r.cur)]);d=suiv(r,d)}});
  const lm=mo.filter(k=>gr[k]);if(lm.length){const T0=lm.map(k=>[k,som(gr[k],x=>x[1])]),mx=Math.max(...T0.map(x=>x[1]));dit(inc&&mx>Math.max(0,rv)/2?1:3,'Dépenses en plus des mois normaux',T0.map(([k,v])=>{const n=fdate(k+'-01',{month:'long'});return`${n[0].toUpperCase()+n.slice(1)} : ${M(v)} (${court(gr[k].sort((x,y)=>y[1]-x[1]).map(x=>x[0]))})`}).join('\n'),'mensuel:fac')}
  /* paiements espacés sans provision */
  const sp=act.filter(r=>r.freq>=3&&r.from&&isQ(r.from)&&!r.to&&!r.cr&&!PV.some(v=>{const x=cle(v.label),y=cle(r.label);return x.includes(y)||y.includes(x)}));
  if(sp.length)dit(1,'À provisionner',sp.map(r=>`${r.label} : ${fmt(r.amount,r.cur)} ${FREQ[r.freq].toLowerCase()}, soit ${fmt(r.amount/r.freq,r.cur)} par mois à mettre de côté`).join('\n'),'mensuel:pro');
  if(PV.length){const tr=[...new Set(g.env.map(v=>v.acc))].map(i=>[acc(i),som(g.env.filter(v=>v.acc===i),v=>E(v.solde,v.cur))]).filter(([a,t])=>a&&t-E(bal(a),a.cur)>.05),co=g.env.filter(v=>v.court>.05);
    tr.forEach(([a,t])=>dit(0,`Provisions : il manque ${M(t-E(bal(a),a.cur))}`,`${a.name} a moins d’argent que ses provisions.`,'mensuel:pro'));if(co.length)dit(1,'Provisions trop justes',co.map(v=>`${v.label} : il manquera ${fmt(v.court,v.cur)} à l’échéance`).join('\n'),'mensuel:pro');
    if(!tr.length&&!co.length)dit(2,'Provisions dans les temps',`${M(som(g.env,v=>E(v.solde,v.cur)))} déjà de côté, ${M(som(g.env,v=>E(v.mens,v.cur)))} par mois à verser.`,'mensuel:pro')}
  /* achats : ce mois contre le mois dernier, au même jour */
  const pm=ajoute(td.slice(0,7)+'-01',-1,1).slice(0,7),j=td.slice(8),parC=k=>{const o={};O.filter(x=>x.type==='achat'&&x.date.startsWith(k)&&x.date.slice(8)<=j).forEach(x=>o[x.cat]=(o[x.cat]||0)+conv(x.amount,x.cur,'EUR',x.rate));return o};
  if(prem<=pm+'-05'&&+j>=5){const n=parC(td.slice(0,7)),v=parC(pm),tn=som(Object.values(n),x=>x),tv=som(Object.values(v),x=>x),h=Object.keys(n).filter(c=>n[c]>(v[c]||0)*1.2&&n[c]-(v[c]||0)>45).sort((x,y)=>(n[y]-(v[y]||0))-(n[x]-(v[x]||0)));
    dit(h.length?1:2,h.length?'Achats en hausse':'Achats stables',`${M(tn)} ce mois, contre ${M(tv)} au même jour du mois dernier.${h.length?'\n'+h.slice(0,3).map(c=>`${c} : ${M(n[c])} contre ${M(v[c]||0)}`).join('\n'):''}`,'achats')}
  const cr0=act.filter(r=>r.cr);if(cr0.length){const c=som(cr0,mens),q=inc?c/inc:0;dit(q>1/3?1:3,`Crédits : encore ${M(som(cr0,r=>nbC(r)*E(r.amount,r.cur)))} à payer`,`${M(c)} par mois${inc?`, soit ${Math.round(q*100)} % de tes entrées`:''}. Fin du dernier : ${fdate(cr0.map(r=>r.fin).sort().at(-1),{month:'long',year:'numeric'})}.`,'mensuel:cre')}
  const p=pf('action');if(p.lignes.length){const d=p.div/12,o=S.but||100,F=v=>fmt(v,'EUR'),y=p.detail?p.div/p.detail:0;dit(d>=o?2:3,`Dividendes : ${F(d)} par mois, objectif ${F(o)}`,`Estimation brute.${d<o&&y>0?` Au rendement actuel de tes lignes (${(y*100).toLocaleString('fr-FR',{maximumFractionDigits:1})} %), il faudrait environ ${fmt((o-d)*12/y,'EUR',0)} de titres en plus.`:''}`,'bourse')}
  const vx=A.filter(a=>enDep(a)&&a.at).map(a=>[a,Math.round((dt(td)-dt(iso(new Date(a.at))))/864e5)]).filter(x=>x[1]>10);
  if(vx.length)dit(1,'Soldes à comparer avec ta banque',vx.map(([a,n])=>`${a.name} : saisi il y a ${n} jours`).join('\n'),'comptes');
  return L.sort((x,y)=>x.n-y.n)}
function renderAna(){const l=analyse(),n=k=>l.filter(x=>x.n===k).length,T=['À régler','À surveiller','En ordre','Repères'],C=['--ko','--brown','--ok','--ink'],G=['!','!','✓','i'];
  $('bv-a').innerHTML=!l.length?'<div class="sea"><div class="w"><p>Entre d’abord les soldes de tes comptes.</p></div></div>':`<div class="sea"><div class="w"><p style="font-size:25px;font-weight:800;line-height:1.2">${n(0)?plur(n(0),'point à régler','points à régler'):n(1)?'Rien d’urgent':'Tout est en ordre'}${n(1)?`<br>${plur(n(1),'point à surveiller','points à surveiller')}`:''}</p><p class="soft" style="margin-top:8px">Calculé sur ton appareil avec des règles fixes. Rien n’est envoyé.</p></div></div><div class="w" style="padding-top:4px">`+T.map((t,k)=>n(k)?`<h3 class="ms">${t}</h3>`+l.filter(x=>x.n===k).map(x=>`<button class="item" style="align-items:start" data-act="va" data-v="${x.go}"><span aria-hidden="true" style="flex:none;width:24px;height:24px;border-radius:12px;background:var(${C[k]});color:var(--land);font:800 14px/24px system-ui;text-align:center">${G[k]}</span><span style="flex:1"><b>${esc(x.t)}</b><span class="soft" style="white-space:pre-line">${esc(x.x)}</span></span><span aria-hidden="true" class="soft" style="font-size:20px;line-height:24px">›</span></button>`).join(''):'').join('')+'</div>'}
function renderBilan(){
  if(view!=='bilan')return;document.querySelectorAll('#bv button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===bv));$('bv-e').hidden=bv!=='evo';$('bv-a').hidden=bv!=='ana';if(bv==='ana')return renderAna();const L=[...RL].sort((x,y)=>x.id<y.id?-1:1),sel=$('bl-k');
  const op=`<optgroup label="Général"><option value="tot">Total de tous les comptes</option></optgroup><optgroup label="Catégories">${Object.entries(nomsCat()).filter(([k])=>A.some(a=>catDe(a)===k)).map(([k,n])=>`<option value="cat:${esc(k)}">${esc(n)}</option>`).join('')}</optgroup><optgroup label="Comptes">${accOpts()}</optgroup>`;
  if(sel.dataset.k!==op){sel.innerHTML=op;sel.dataset.k=op}sel.value=bk;if(sel.selectedIndex<0){bk='tot';sel.value=bk}
  document.querySelectorAll('#bl-p button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===per));
  const c=curK(),de=per==='0'?'':decale(today(),-per),P=L.filter(o=>o.id>=de).map(o=>({d:o.id,v:valK(o),x:mixK(o)})).filter(p=>p.v!=null),z=P[P.length-1];
  $('bl-v').textContent=z?ap(z.x,fmt(z.v,c,0)):'';
  $('bl-e').innerHTML=P.length>1?`${ap(z.x||P[0].x,ecartH(z.v-P[0].v,c))} depuis le ${fdate(P[0].d,{day:'numeric',month:'long',year:'numeric'})}`:'';
  if(P.length<2)$('bl-g').innerHTML=`<p style="margin-top:16px">${z?'Premier relevé enregistré aujourd’hui. La courbe apparaît au deuxième jour de relevé.':'Entre d’abord tes soldes dans « Comptes ».'}</p>`;
  else courbe(P,c);
  const n=L.length;$('bl-d').hidden=n<2;if(!n){$('bl-t').innerHTML='';$('bl-n').textContent='';return}
  const a0=bd.a||L[0].id,b0=bd.b||today(),pris=d=>L.filter(o=>o.id<=d).pop()||L[0],x=pris(a0),y=pris(b0);
  for(const[i,v]of[['bl-a',a0],['bl-b',b0]]){$(i).min=L[0].id;$(i).max=today();if(document.activeElement!==$(i))$(i).value=v}
  const ids=[...A.map(a=>a.id),...new Set([x,y].flatMap(o=>Object.keys(o.c)).filter(i=>!acc(i)))],court={day:'numeric',month:'short'},deux=n>1;
  const lig=(nom,u,v,q,xu,xv)=>`<tr><th scope="row">${esc(nom)}</th>${deux?`<td>${u==null?'–':ap(xu,fmt(u,q,0))}</td>`:''}<td>${v==null?'–':ap(xv,fmt(v,q,0))}</td>${deux?`<td>${u==null||v==null?(v==null?'supprimé':'nouveau'):ap(xu||xv,ecartH(v-u,q))}</td>`:''}</tr>`;
  $('bl-t').innerHTML=`<thead><tr><th scope="col">Compte</th>${deux?`<th scope="col">${fdate(x.id,court)}</th>`:''}<th scope="col">${fdate(y.id,court)}</th>${deux?'<th scope="col">Écart</th>':''}</tr></thead><tbody>${ids.filter(i=>x.c[i]||y.c[i]).map(i=>lig(acc(i)?.name||'Compte supprimé',valK(x,i),valK(y,i),acc(i)?.cur||(x.c[i]||y.c[i])[1])).join('')}${lig('Total, '+(show()==='EUR'?'€':'CHF'),valK(x,'tot'),valK(y,'tot'),show(),mixK(x,'tot'),mixK(y,'tot')).replace(/\u00a0(CHF|€)/g,'')}</tbody>`;
  const pas=[[a0,x],[b0,y]].filter(([d,o])=>d!==o.id&&deux).map(([d,o])=>`Pas de relevé le ${fdate(d)} : celui du ${fdate(o.id)} est utilisé.`);
  $('bl-n').textContent=[...pas,'Un relevé par jour, les jours où tu ouvres l’app. Le total suit le taux de l’euro de chaque jour.'].join(' ')}
function courbe(P,c){
  const W=Math.max(260,$('bl-g').clientWidth),H=200,hp=26,bp=24,mn=Math.min(...P.map(p=>p.v)),mx=Math.max(...P.map(p=>p.v)),e=(mx-mn)||Math.abs(mx)*.02||1,brut=e/2,p10=10**Math.floor(Math.log10(brut)),pas=[1,2,5,10].map(k=>k*p10).find(k=>k>=brut),lo=Math.floor(mn/pas)*pas,hi=Math.max(lo+pas,Math.ceil(mx/pas)*pas);
  const t=d=>dt(d).getTime(),t0=t(P[0].d),t1=t(P[P.length-1].d),X=d=>8+(t(d)-t0)/(t1-t0)*(W-16),Y=v=>H-bp-(v-lo)/(hi-lo)*(H-bp-hp),dc=pas<1?2:0,G=[];for(let v=lo;v<=hi+pas/2;v+=pas)G.push(v);
  const o={day:'numeric',month:'short',...(P[0].d.slice(0,4)!==P[P.length-1].d.slice(0,4)?{year:'2-digit'}:{})},f=P[P.length-1];
  $('bl-g').innerHTML=`<p class="soft" id="bl-r" style="min-height:21px;margin-top:12px">Glisse le doigt sur la courbe pour lire un jour.</p><svg id="bl-c" class="courbe" viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Courbe du ${fdate(P[0].d)} au ${fdate(f.d)}, de ${fmt(P[0].v,c,0)} à ${fmt(f.v,c,0)}">${G.map(v=>`<line x1="0" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--soft)" stroke-opacity=".3"/><text x="0" y="${Y(v)-4}">${fmt(v,c,dc)}</text>`).join('')}<text x="0" y="${H-5}">${fdate(P[0].d,o)}</text><text x="${W}" y="${H-5}" text-anchor="end">${fdate(f.d,o)}</text><polyline fill="none" stroke="var(--mag)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${P.map(p=>X(p.d).toFixed(1)+','+Y(p.v).toFixed(1)).join(' ')}"/><line id="bl-x" y1="${hp-8}" y2="${H-bp}" stroke="var(--ink)" visibility="hidden"/><circle id="bl-o" r="5" cx="${X(f.d)}" cy="${Y(f.v)}" fill="var(--mag)" stroke="var(--sea)" stroke-width="2"/></svg>`;
  const g=$('bl-c'),lire=e=>{const q=(e.clientX-g.getBoundingClientRect().left)/g.clientWidth*W,p=P.reduce((m,p)=>Math.abs(X(p.d)-q)<Math.abs(X(m.d)-q)?p:m);$('bl-o').setAttribute('cx',X(p.d));$('bl-o').setAttribute('cy',Y(p.v));const x=$('bl-x');x.setAttribute('x1',X(p.d));x.setAttribute('x2',X(p.d));x.setAttribute('visibility','visible');$('bl-r').innerHTML=`${fdate(p.d,{weekday:'long',day:'numeric',month:'long',year:'numeric'})} : <b style="color:var(--ink)">${ap(p.x,fmt(p.v,c))}</b>`};
  g.addEventListener('pointerdown',lire);g.addEventListener('pointermove',lire)}
const E=(v,d)=>fmt(v,'EUR',d),qt=v=>(+v||0).toLocaleString('fr-FR',{maximumFractionDigits:8}),EP=v=>v&&Math.abs(v)<1?(+v).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumSignificantDigits:4})+'\u00a0€':E(v),cr=()=>cl==='crypto',titre=i=>T.find(t=>t.id===i);
window.__fini=p=>{if(!T.length)return;const n=Object.keys(p.titres).length;if(p.rate||(!n&&!p.config.rate))toast('Actualisation impossible pour l’instant. Les anciens cours sont gardés.');else toast(n?`${n} cours actualisé${n>1?'s':''}${p.config.rate?', taux CHF à jour':''}`:'Taux CHF à jour')};
const PAL=[5,10,15,25,40,60,80,100,150,200],palier=d=>PAL.find(p=>p>d+.005)||Math.ceil((d+1)/50)*50;
let glisse=false,enBut=false;
async function verifBut(){
  const d=pf('action').div/12,b=S.but||100;if(enBut||glisse||!(d>0)||d<b-.005)return;
  enBut=true;const n=palier(d);await saveSet({but:n});enBut=false;toast(`Objectif de ${E(b,0)} atteint ! Prochain palier : ${E(n,0)} par mois.`)}
const tendance=()=>{const d=S.tendance;if(!d||S.auto===false||!(d.hist?.length>20))return null;
  const now=rate(),e=now/d.moy-1,p=Math.abs(e*100).toFixed(1).replace('.',','),n=e>=.005?1:e<=-.005?-1:0;
  return{...d,min:Math.min(d.min,now),max:Math.max(d.max,now),hist:[...d.hist,now],now,n,col:n>0?'var(--ok)':n<0?'var(--ko)':'var(--ink)',titre:n>0?'Franc fort : bon moment':n<0?'Franc faible : attends si tu peux':'Franc dans la moyenne',txt:n?`Le franc vaut ${p} % de ${n>0?'plus':'moins'} que sa moyenne des 3 derniers mois. ${n>0?'Tes francs donnent plus d’euros que d’habitude.':'Tes francs donnent moins d’euros que d’habitude.'}`:'Le taux est proche de sa moyenne des 3 derniers mois : attendre ou virer maintenant ne change presque rien.'}};
const pct=l=>l.cost?(l.val-l.cost)/l.cost:0,TRI={val:(x,y)=>y.val-x.val,pct:(x,y)=>pct(y)-pct(x),gain:(x,y)=>(y.val-y.cost)-(x.val-x.cost),nom:(x,y)=>x.t.name.localeCompare(y.t.name,'fr'),div:(x,y)=>y.div-x.div||y.val-x.val};
const TYPE={achat:'Achat',vente:'Vente',depart:'Déjà détenue'};
const dc1=d=>d.split('-').reverse().join('.');
function renderB(){
  document.querySelectorAll('#b-cl button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===cl));$('b-lab').textContent=cr()?'Mes cryptos':'Mes actions et ETF';
  const p=pf(),c=courtier(),cash=c?conv(bal(c),c.cur,'EUR'):0,gain=p.lignes.reduce((s,l)=>s+l.val-l.cost,0),but=S.but||100,dm=p.div/12;
  $('b-tot').textContent=E(p.total,0);
  $('b-note').textContent=`${p.lignes.length} ligne${p.lignes.length>1?'s':''} détaillée${p.lignes.length>1?'s':''}`+(p.lignes.length?`, ${gain<0?'moins-value':'plus-value'} de ${E(Math.abs(gain))}`:'')+`. Espèces : ${E(cash)}.`+(p.reste?` Dont ${E(p.reste,0)} pas encore détaillés.`:'');
  $('b-div').innerHTML=cr()?'<p class="soft"><a href="https://www.coingecko.com" target="_blank" rel="noopener noreferrer" style="color:inherit">Powered by CoinGecko</a></p>':`<div class="prog"><i style="width:${Math.min(100,dm/but*100)}%"></i></div><p><b>${E(dm)}</b> de dividendes bruts estimés par mois, objectif ${E(but,0)}${dm<but?`, encore ${E(but-dm)}`:''}</p><p>Reçu en net : <b>${E(recuMoy())}</b> par mois en moyenne</p>`;
  $('b-but').hidden=cr();if(!glisse){$('b-rng').max=Math.max(200,but);$('b-rng').value=but;$('b-butv').textContent=E(but,0)}
  $('b-tri').value=S.tri||'val';
  const ko=(S.majKo||[]).filter(n=>TC().some(t=>t.name===n));$('b-auto').disabled=!!window.__encours;$('b-auto').textContent=window.__encours?'Actualisation…':'Actualiser les cours';
  $('b-maj').textContent=(S.majAt?'Actualisé le '+new Date(S.majAt).toLocaleString('fr-FR',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})+'.':'Pas encore actualisé.')+(S.majAt&&ko.length?' Pas trouvés, à saisir à la main : '+ko.join(', ')+'.':'')+(!cr()&&S.majReste>0?` Encore ${S.majReste} à demander : attends une minute et recommence.`:'')+(!cr()&&!S.cleTD&&TC().length?' Les cours des actions se saisissent à la main, ou s’activent dans les Réglages.':'');
  renderDiv();
  let lib=cash;const pl=P.filter(x=>classe(x)===cl).sort((x,y)=>x.date<y.date?-1:1);
  const vir=d=>R.filter(r=>c&&r.to===c.id).reduce((s,r)=>{let n=r.next,g=0,k=0;while(reel(r,n)<=d&&g++<60){k++;n=suiv(r,n)}return s+k*conv(r.amount,r.cur,'EUR')},0);
  let cum=0;
  $('plans').innerHTML=pl.map(x=>{const m=x.qty*x.price;cum+=m;const solde=lib+vir(x.date)-cum;
    return`<div style="border-bottom:1px solid var(--line);padding-bottom:10px"><button class="item" style="border:0" data-act="plan" data-id="${esc(x.id)}"><span><b>${esc(x.name)}</b><span class="soft">${fdate(x.date,{day:'numeric',month:'long',year:'numeric'})}, ${qt(x.qty)} × ${EP(x.price)}${x.div?`, +${E(x.qty*x.div/12)} par mois`:''}</span><br><span class="soft">${solde>=-.005?`Couvert, il restera ${E(solde)}`:`<b class="up">Il manquera ${E(-solde)}</b>`}</span></span><span class="num">${E(m)}</span></button><button data-act="achete" data-id="${esc(x.id)}">Acheté</button></div>`}).join('');
  $('p-note').textContent=pl.length?`Total prévu : ${E(cum)}. Le calcul compte tes espèces et tes virements mensuels vers ${c?.name||'ton courtier'}.`:'Prépare tes prochains achats : l’app vérifie si tes espèces et tes virements suffiront.';
  const etf=t=>/\b(ETF|UCITS)\b/i.test(t.name),af=k=>S.aff?.[k]!==false,ligne=l=>{const g=l.val-l.cost,sg=g<0?'−':'+',
    a=[af('qty')&&af('price')?`${qt(l.qty)} × ${EP(l.t.price||0)}`:af('qty')?`${qt(l.qty)} ${cr()?'unités':l.qty>1?'titres':'titre'}`:af('price')?`cours ${EP(l.t.price||0)}`:'',af('avg')?`prix moyen ${EP(l.cost/l.qty)}`:''].filter(Boolean).join(', '),
    dc=af('price')&&l.t.priceAt?(v=>v?`<b style="color:var(--ko)">${v}</b>`:'')(l.t.priceAt<decale(today(),-35)?`cours du ${dc1(l.t.priceAt)}, à mettre à jour`:'')||`cours ${l.t.man===false?'automatique':'saisi'} du ${dc1(l.t.priceAt)}`:'',
    d=!cr()&&af('div')&&l.div?`${E(l.div)} de dividendes par an`:'',
    gp=l.cost?`${sg}${Math.abs(g/l.cost*100).toFixed(1).replace('.',',')} %`:'',ga=[af('gain')?sg+E(Math.abs(g)):'',af('pct')&&gp?(af('gain')?`(${gp})`:gp):''].filter(Boolean).join(' '),
    v=af('val')?E(l.val):'',gauche=[a,dc,d].filter(Boolean).join('<br>');
    return`<button class="item" data-act="titre" data-id="${esc(l.t.id)}"${gauche?'':' style="padding:7px 0"'}><span><b>${esc(l.t.name)}</b>${gauche?`<span class="soft">${gauche}</span>`:''}</span><span class="num">${v}${v&&ga?(gauche?'<br>':' '):''}${ga?`<span class="soft">${ga}</span>`:''}</span></button>`};
  const grp=cr()?[['Cryptos',p.lignes]]:[['Actions',p.lignes.filter(l=>!etf(l.t))],['ETF',p.lignes.filter(l=>etf(l.t))]];
  $('lignes').innerHTML=grp.filter(g=>g[1].length).map(([n,l])=>`<h4 style="margin:14px 0 0"><button class="item pli" data-act="pli" data-v="${n}" aria-expanded="${!S.plis?.[n]}"><span>${n} (${l.length})</span><span class="num">${E(l.reduce((s,x)=>s+x.val,0))}</span></button></h4>`+(S.plis?.[n]?'':[...l].sort(TRI[S.tri]||TRI.val).map(ligne).join(''))).join('')||`<p class="soft" style="margin-top:8px">${cr()?'Aucune crypto':'Aucune action'} pour l’instant.</p>`;
  $('b-hist').setAttribute('aria-expanded',!!S.hist);$('b-histn').textContent=X.filter(x=>classe(titre(x.titre))===cl).length;$('ordres').hidden=!S.hist;
  $('ordres').innerHTML=X.filter(x=>classe(titre(x.titre))===cl).sort((x,y)=>x.date===y.date?y.at-x.at:x.date<y.date?1:-1).slice(0,200).map(x=>`<button class="item" data-act="ordre" data-id="${esc(x.id)}"><span><b>${esc(titre(x.titre)?.name||x.titre)}</b><span class="soft">${TYPE[x.type]}, ${fdate(x.date,{day:'numeric',month:'long',year:'numeric'})}, ${qt(x.qty)} × ${EP(x.price)}</span></span><span class="num">${E(x.qty*x.price+(x.type==='vente'?-1:1)*(x.fees||0))}</span></button>`).join('')||'<p class="soft" style="margin-top:8px">Rien de noté.</p>';
  $('titres').innerHTML=TC().map(t=>`<option value="${esc(t.name)}">`).join('');
}
/* Dividendes : proposés après le détachement, comptés seulement une fois validés */
const qteAu=(i,ex)=>Math.max(0,X.filter(x=>x.titre===i&&(x.date<ex||x.type==='depart'&&x.date===ex)).reduce((q,x)=>q+(x.type==='vente'?-x.qty:x.qty),0)),brutD=d=>r2((d.unit||0)*qteAu(d.titre,d.ex)),recus=()=>DV.filter(d=>d.etat==='recu'),
  attD=()=>DV.filter(d=>d.etat==='attente'&&qteAu(d.titre,d.ex)>1e-9).sort((x,y)=>x.ex<y.ex?-1:1),somD=l=>l.reduce((s,d)=>s+d.net,0),nomD=d=>titre(d.titre)?.name||d.titre;
const recuMoy=()=>{const de=S.divDepuis||today(),an1=decale(today(),-365);return somD(recus().filter(d=>d.date>an1))/Math.min(12,Math.max(1,(dt(today())-dt(de))/864e5/30.4))};
function renderDiv(){
  const at=attD();$('n-bou').hidden=!at.length;if(cr()){$('b-dv').innerHTML='';return}
  const k=today(),l=recus(),bt=(a,i,x)=>`<button data-act="${a}" data-id="${esc(i)}">${x}</button>`,non=DV.filter(d=>d.etat==='non'),ouv=!!S.plis?.divs,
    par=[...new Set(l.map(d=>d.titre))].map(i=>[i,l.filter(d=>d.titre===i).sort((x,y)=>x.date<y.date?1:-1)]).sort((x,y)=>somD(y[1])-somD(x[1]));
  $('b-dv').innerHTML=`<h3>Dividendes</h3><p class="soft">Net reçu ce mois : <b style="color:var(--ink)">${E(somD(l.filter(d=>d.date.startsWith(k.slice(0,7)))))}</b>. En ${k.slice(0,4)} : <b style="color:var(--ink)">${E(somD(l.filter(d=>d.date.startsWith(k.slice(0,4)))))}</b>.</p>`
  +(at.length?`<h4 class="ms" style="font-size:17px">À confirmer (${at.length})</h4>`+at.map(d=>`<div style="border-bottom:1px solid var(--line);padding-bottom:12px"><div class="item" style="border:0"><span><b>${esc(nomD(d))}</b><span class="soft">Détaché le ${dj(d.ex)}<br>${qt(qteAu(d.titre,d.ex))} × ${EP(d.unit)}, brut estimé</span></span><span class="num">${E(brutD(d))}</span></div><div class="row" style="justify-content:start">${bt('drecu',d.id,'Reçu')}${bt('dnon',d.id,'Pas reçu')}</div></div>`).join(''):'')
  +`<button data-act="dplus" style="margin-top:12px">Ajouter un dividende reçu</button>`
  +(l.length||non.length?`<button class="item pli" data-act="pli" data-v="divs" aria-expanded="${ouv}" style="margin-top:8px"><span>Dividendes reçus</span><span class="num">${E(somD(l))}</span></button>`+(ouv?par.map(([i,z])=>z.map(d=>`<button class="item" data-act="drecu" data-id="${esc(d.id)}"><span><b>${esc(nomD(d))}</b><span class="soft">Reçu le ${dj(d.date)}</span></span><span class="num">${E(d.net)}</span></button>`).join('')+(z.length>1?`<p class="soft" style="text-align:right;margin:4px 0">${esc(titre(i)?.name||i)} : ${E(somD(z))} au total</p>`:'')).join('')+non.map(d=>`<div class="item"><span><b>${esc(nomD(d))}</b><span class="soft">Marqué « Pas reçu », détaché le ${dj(d.ex)}</span></span>${bt('dremet',d.id,'Remettre')}</div>`).join(''):''):'')}
function divForm(d){const nv=!d,f=[...(nv?[['name','Action ou ETF','tit']]:[]),['net','Montant net reçu (€)','num'],['date','Date de réception','date'],['esp','Espèces '+(compteDe('action')?.name||''),'sel',opt({plus:'Ajouter ce montant',deja:'Déjà dans mon solde'})]];
  form(nv?'Dividende reçu':nomD(d),f,nv?{date:today(),esp:'plus'}:{net:d.net??brutD(d),date:d.date||today(),esp:d.solde===false?'deja':'plus'},r=>{
    if(!(r.net>0)||!r.date)return'Il faut un montant et une date.';if(r.date>today())return'La date ne peut pas être dans le futur.';if(d&&d.ex&&r.date<d.ex)return`La date doit être après le détachement du ${dj(d.ex)}.`;
    const t=nv?TC('action').find(x=>x.name.toLowerCase()===r.name.toLowerCase()):null;if(nv&&!t)return'Choisis une action de ta liste.';
    return run(()=>db.doc('dividendes/'+(d?.id||'m'+Date.now())).set({...(d?strip(d):{titre:t.id}),etat:'recu',net:r.net,date:r.date,solde:r.esp!=='deja',at:d?.etat==='recu'?d.at:Date.now(),acc:d?.acc||compteDe('action')?.id||''}),'Dividende enregistré')},
    d?.etat==='recu'&&(()=>d.ex?run(()=>db.doc('dividendes/'+d.id).set({titre:d.titre,ex:d.ex,unit:d.unit,etat:'attente'}),'Remis à confirmer'):remove('dividendes',d,'Dividende supprimé')()))}
/* Export lisible, pour analyse */
function texteExport(mois){
  const n2=v=>v==null?'':v.toLocaleString('fr-CH',{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:false}).replace(',','.'),c1=x=>String(x??'').replace(/[;\n\r\t]+/g,' ').trim(),T0=[],w=(...l)=>T0.push(l.map(c1).join(' ; ')),h=t=>T0.push('','## '+t),td=today(),
    db0=mois?(()=>{let[y,a]=td.split('-').map(Number);a-=mois-1;while(a<1){a+=12;y--}return y+'-'+pad(a)+'-01'})():'',dans=d=>d>=db0,sh=show(),E2=v=>conv(v,'EUR',sh),b=budget(),g=eng(b?b.pay:undefined),comptes=[...A];
  T0.push('# Mon budget, export du '+td,'Version web 3s22. Période : '+(db0?db0+' au '+td:'toutes les données')+'. Totaux en '+sh+', 1 EUR = '+(1/rate()).toFixed(4)+' CHF (taux du '+(S.rateDate||'?')+'). Colonnes séparées par « ; ».');
  h('Situation');w('Total des comptes',n2(E2(A.reduce((t,a)=>t+eur(a),0))),sh);
  if(b){w('Budget par jour',n2(E2(Math.max(0,b.left))),sh);w('Jours restants',b.days);w('Sur les comptes comptés',n2(E2(b.have)),sh);w('Encore à payer ou à virer',n2(E2(b.due)),sh);w('Factures réservées',n2(E2(b.fac)),sh);w('Provisions réservées',n2(E2(b.pro)),sh);w('Reste après réserves et marge',n2(E2(b.rest)),sh)}
  w('Marge gardée',n2(S.marge||0),'CHF');w('Jour de paie',S.payday||'non réglé, calcul jusqu’à la fin du mois');
  h('Comptes');w('Nom','Catégorie','Pays','Solde','Devise','Compté dans le budget','Usage');comptes.forEach(a=>w(a.name,nomsCat()[catDe(a)],a.place,n2(conv(eur(a),'EUR',a.cur)),a.cur,enDep(a)?'oui':'non',a.note));
  const ops=O.filter(o=>dans(o.date)).sort((x,y)=>x.date<y.date?-1:x.date>y.date?1:x.at-y.at),ach=ops.filter(o=>o.type==='achat'),val=o=>E2(conv(o.amount,o.cur,'EUR',o.rate)),ms=[...new Set(ops.map(o=>o.date.slice(0,7)))],so=l=>l.reduce((t,o)=>t+val(o),0);
  h('Par mois ('+sh+')');w('Mois','Entrées','Charges','Achats','Virements entre comptes');ms.forEach(k=>{const l=ops.filter(o=>o.date.startsWith(k)),f=t=>n2(so(l.filter(o=>o.type===t)));w(k,f('revenu'),f('mensuel'),f('achat'),f('virement'))});if(!ms.length)w('Aucun mouvement');
  h('Achats par catégorie ('+sh+')');if(ach.length){w('Catégorie',...ms);CATS.filter(c=>ach.some(o=>o.cat===c)).forEach(c=>w(c,...ms.map(k=>n2(so(ach.filter(o=>o.cat===c&&o.date.startsWith(k)))))))}else w('Aucun achat');
  h('Achats');if(ach.length)w('Date','Montant','Devise','Catégorie','Détail','Compte');ach.forEach(o=>w(o.date,n2(o.amount),o.cur,o.cat,o.label,name(o.from)));
  h('Autres mouvements');const au=ops.filter(o=>o.type!=='achat');if(au.length)w('Date','Type','Nom','Montant','Devise','De','Vers');au.forEach(o=>w(o.date,{revenu:'entrée',virement:'virement',mensuel:'charge'}[o.type]||o.type,o.label,n2(o.amount),o.cur,name(o.from),name(o.to)));
  const RG=R.filter(r=>!r.cr),CR=R.filter(r=>r.cr);h('Paiements réguliers');if(RG.length)w('Nom','Montant','Devise','Fréquence','Prochaine date','De','Vers','Réglé ce mois');RG.sort((x,y)=>x.next<y.next?-1:1).forEach(r=>w(r.label,n2(r.amount),r.cur,FREQ[r.freq||1],reel(r),name(r.from)||'entrée d’argent',name(r.to)||'dépense',regleCeMois(r)?'oui':'non'));
  if(CR.length){h('Crédits');w('Nom','Mensualité','Devise','Fréquence','Prochaine date','Compte débité','Payées','Total','Reste à payer','Dernière mensualité','Somme empruntée','Réglé ce mois');CR.forEach(r=>{const k=nbC(r);w(r.label,n2(r.amount),r.cur,FREQ[r.freq||1],k?reel(r):'terminé',name(r.from),r.cr.n-k,r.cr.n,n2(k*r.amount),k?r.fin:'',r.cr.emp?n2(r.cr.emp):'',regleCeMois(r)?'oui':'non')})}
  h('Factures');const fp=FA.filter(f=>f.paye&&dans(f.paye.on));if(g.fact.length+fp.length)w('Nom','Montant','Devise','Échéance','État','Provision');g.fact.forEach(f=>w(f.label,n2(f.amount),f.cur,f.due,f.due<td?'en retard':'à payer',f.env?(envDe(f.env)?.label||'')+' (couvre '+n2(f.couv)+')':''));fp.forEach(f=>w(f.label,n2(f.amount),f.cur,f.due,'payée le '+f.paye.on,envDe(f.env)?.label));
  h('Provisions');if(g.env.length)w('Nom','Objectif','Devise','Échéance','Mis de côté','Par mois','Reste','Versements restants','Gardé sur');g.env.forEach(v=>w(v.label,n2(v.amount),v.cur,v.suite>'2100'?'payée':v.freq?v.suite:'sans date',n2(v.solde),n2(v.mens),n2(v.reste),v.nb,name(v.acc)));
  for(const k of['action','crypto']){const p=pf(k),co=compteDe(k);h(k==='action'?'Actions et ETF (EUR)':'Cryptos (EUR)');w('Valeur totale',n2(p.total),'espèces',co?n2(conv(bal(co),co.cur,'EUR')):'');
    if(p.lignes.length)w('Nom','Quantité','Prix moyen','Cours','Valeur','Gain','Gain %',...(k==='action'?['Dividendes bruts par an']:[]));[...p.lignes].sort((x,y)=>y.val-x.val).forEach(l=>w(l.t.name,l.qty,+(l.cost/l.qty).toPrecision(6),l.t.price,n2(l.val),n2(l.val-l.cost),(pct(l)*100).toFixed(1),...(k==='action'?[n2(l.div)]:[])));
    const or=X.filter(x=>x.type!=='depart'&&dans(x.date)&&classe(titre(x.titre))===k);if(or.length){T0.push('Ordres :');or.forEach(x=>w(x.date,TYPE[x.type],titre(x.titre)?.name,x.qty,x.price))}}
  h('Dividendes (EUR)');w('Objectif par mois',n2(S.but||100));w('Estimation brute par mois',n2(pf('action').div/12));w('Net reçu, moyenne par mois',n2(recuMoy()),'suivi depuis le '+(S.divDepuis||td));recus().filter(d=>dans(d.date)).sort((x,y)=>x.date<y.date?-1:1).forEach(d=>w('Reçu',d.date,nomD(d),n2(d.net)));attD().forEach(d=>w('À confirmer','détaché le '+d.ex,nomD(d),n2(brutD(d))+' brut'));
  if(P.length){h('Achats prévus (EUR)');P.forEach(x=>w(x.date,x.name,x.qty,x.price))}
  h('Relevés des comptes');let rl=[...RL].filter(o=>dans(o.id)).sort((x,y)=>x.id<y.id?-1:1);const pas=Math.ceil(rl.length/60);rl=rl.filter((o,i)=>(rl.length-1-i)%pas===0||!i);w('Date','Total '+sh,...comptes.map(a=>a.name+' '+a.cur));rl.forEach(o=>w(o.id,n2(valK(o,'tot')),...comptes.map(a=>n2(valK(o,a.id)))));
  return T0.join('\n')+'\n'}
/* Restauration : deux confirmations, et retour possible */
function confRest(r){const n=(o,p)=>Object.keys(o).filter(k=>k.startsWith(p+'/')).length,re=o=>`${plur(n(o,'comptes'),'compte','comptes')}, ${plur(n(o,'operations'),'mouvement','mouvements')}, ${plur(n(o,'ordres'),'ordre de bourse','ordres de bourse')}`,av=window.__tout();
  const ecran=(t,x,a,b)=>{$('df').innerHTML=`<h2 id="dt">${t}</h2><p>${x}</p><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><button type="button" id="cg">${a[0]}</button><button type="button" id="cd">${b[0]}</button></div>`;$('cg').onclick=a[1];$('cd').onclick=b[1];$('df').onsubmit=e=>e.preventDefault()},non=()=>$('dlg').close();
  if($('dlg').open)$('dlg').close();
  ecran('Restaurer cette sauvegarde ?',`<b>Sauvegarde du ${esc(r.date)} :</b> ${re(r.data)}.<br><br><b>Données actuelles :</b> ${re(av)}. Elles seront remplacées.`,['Garder mes données',non],['Continuer',()=>ecran('Dernière confirmation','Toutes les données actuelles vont être remplacées par la sauvegarde.',['Remplacer',()=>{try{window.__remplace(r.data)}catch{window.__remplace(av);non();return toast('Ce fichier ne peut pas être affiché. Tes données d’avant sont gardées.')}non();toast('Sauvegarde restaurée',()=>{window.__remplace(av);toast('Données d’avant remises')})}],['Garder mes données',non])]);$('dlg').showModal()}
const cle=n=>n.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'t'+Date.now();
const majTitre=(n,p,date,div)=>{const id=TC().find(t=>t.name.toLowerCase()===n.toLowerCase())?.id||(cr()?'cr-':'')+cle(n),t=titre(id)||{name:n},neuf=!t.price||!t.priceAt||date>=t.priceAt;
  return db.doc('titres/'+id).set({...strip(t),name:t.name,price:neuf?p:t.price,man:neuf?true:t.man,priceAt:neuf?date:t.priceAt,div:div??t.div??0,classe:cl,divAuto:div==null&&!!t.divAuto}).then(()=>id)};
function ordreForm(o,plan){
  form(o.id?'Modifier l’ordre':'Achat ou vente',[['name',cr()?'Crypto':'Action ou ETF','tit'],['type','Opération','sel',opt(TYPE)],['qty','Quantité','dec'],['price',cr()?'Prix pour 1 unité (€)':'Prix par action (€)','dec'],['fees','Frais (€)','num'],...(cr()?[]:[['div','Dividende annuel par action (€, facultatif)','dec']]),['date','Date','date']],o,async r=>{
    if(!r.name||!(r.qty>0)||!(r.price>0)||!r.date)return'Il faut un nom, une quantité, un prix et une date.';if(r.date>today())return'La date ne peut pas être dans le futur. Utilise « Prévoir un achat ».';
    if(r.type==='vente'){const i=TC().find(t=>t.name.toLowerCase()===r.name.toLowerCase())?.id,h=portefeuille(T,X.filter(x=>x.id!==o.id),0).lignes.find(l=>l.t.id===i)?.qty||0;if(r.qty>h+1e-9)return`Tu n’as que ${qt(h)} ${cr()?'unité(s)':'action(s)'} de cette ligne.`}
    return run(async()=>{const id=await majTitre(r.name,r.price,r.date,r.div);await db.doc('ordres/'+(o.id||'x'+Date.now())).set({titre:id,type:r.type,qty:r.qty,price:r.price,fees:r.fees||0,date:r.date,at:o.at||Date.now(),acc:o.acc||courtier()?.id||''});if(plan)await db.doc('prevus/'+plan).delete()},'Enregistré')},o.id&&remove('ordres',X.find(x=>x.id===o.id),'Ordre supprimé'))}
const ligneO=o=>`<button class="item" data-act="op" data-id="${esc(o.id)}"><span><b>${esc(o.label||o.cat||(o.type==='revenu'?'Entrée':'Virement'))}</b><span class="soft">${fdate(o.date)}, ${o.type==='achat'?esc(o.cat)+', ':''}${esc([name(o.from),name(o.to)].filter(Boolean).join(' → '))}</span></span><span class="num">${o.type==='achat'||o.type==='mensuel'?'−':o.type==='revenu'?'+':''}${fmt(o.amount,o.cur)}</span></button>`;
const prochFerie=p=>{for(let i=0,d=today();i<370;i++,d=decale(d,1)){const n=ferie(d,p,S);if(n)return[n,d]}};
const finMois=()=>{const n=dt(today());return onDay(n.getFullYear(),n.getMonth(),31)};
/* Dernière échéance réglée : par un mouvement enregistré, ou notée « déjà dans mon solde » */
const regle=r=>{const p='r-'+r.id+'-',l=O.filter(o=>o.id.startsWith(p)&&/^\d{4}-\d\d-\d\d$/.test(o.id.slice(p.length))).map(o=>({due:o.id.slice(p.length),op:o.id,on:o.date}));if(r.last?.due)l.push(r.last);return l.filter(x=>x.due<r.next).sort((x,y)=>x.due<y.due?1:-1)[0]},
  regleCeMois=r=>{const l=regle(r),k=today().slice(0,7);return!!l&&(l.due.startsWith(k)||l.on?.startsWith(k))};
let ong='reg';
const dL={day:'numeric',month:'long'},dj=d=>fdate(d,{...dL,...an(d)}),envDe=i=>PV.find(v=>v.id===i);
function renderPay(){
  const g=eng(),pa=FA.filter(f=>f.paye).sort((x,y)=>x.paye.at<y.paye.at?1:-1).slice(0,15),av=g.env.filter(v=>v.aFaire);
  document.querySelectorAll('#ong button').forEach(b=>{const v=b.dataset.v,n=v==='fac'?g.fact.length:v==='pro'?new Set(av.map(v=>v.acc)).size:v==='cre'?R.filter(r=>r.cr&&tot2(r)<=finMois()).length:0;b.setAttribute('aria-pressed',v===ong);b.innerHTML={reg:'Régulier',fac:'Factures',pro:'Provisions',cre:'Crédits'}[v]+(n?`<i>${n}</i>`:'')});
  for(const k of['reg','fac','pro','cre'])$('o-'+k).hidden=k!==ong;
  const cadre=h=>`<div style="border-bottom:1px solid var(--line);padding-bottom:12px">${h}</div>`,bt=(a,i,l)=>`<button data-act="${a}" data-id="${esc(i)}">${l}</button>`,mq='<b style="color:var(--mag)">Compte supprimé, à corriger</b><br>',
    lf=(f,d,b,ok)=>cadre(`<button class="item" style="border:0" data-act="fac" data-id="${esc(f.id)}"><span><b>${ok?'<span style="color:var(--ok)" aria-label="Payée">✓</span> ':''}${esc(f.label)}</b><span class="soft">${acc(f.from)?'':mq}${d}</span></span><span class="num">${fmt(f.amount,f.cur)}</span></button><div class="row" style="justify-content:start">${b}</div>`);
  const tf=['EUR','CHF'].map(c=>[c,g.fact.filter(f=>f.cur===c).reduce((t,f)=>t+f.amount,0)]).filter(([,v])=>v).map(([c,v])=>fmt(v,c)).join(' et ');
  $('facs').innerHTML=(g.fact.length?`<h3 class="ms">À payer (${g.fact.length})</h3><p class="soft">Total : ${tf}</p>`+g.fact.map(f=>{const v=envDe(f.env),r=f.amount-f.couv;return lf(f,`${f.due<today()?'<b style="color:var(--ko)">En retard</b>, échéance le':'Échéance le'} ${dj(f.due)}<br>${esc(name(f.from))}${v?`<br>Provision ${esc(v.label)} : ${r<.005?'couvre tout':`couvre ${fmt(f.couv,f.cur)}, reste ${fmt(r,f.cur)} sur le budget`}`:''}${f.res==='mois'?'<br>Retirée du budget le mois de l’échéance':''}`,bt('fpay',f.id,'Payée')+bt('fdeja',f.id,'Déjà dans mon solde'))}).join(''):'<p style="margin-top:14px">Aucune facture à payer.</p>')
    +(pa.length?`<h3 class="ms">Payées</h3>`+pa.map(f=>lf(f,`Payée le ${dj(f.paye.on)}`,bt('fann',f.id,'Annuler'),1)).join(''):'');
  renderCre();
  if(!PV.length){$('pros').innerHTML='<p style="margin-top:14px">Exemple : une assurance de 1 200 CHF par an demande 100 CHF par mois. Le jour de la facture, l’argent est déjà là.</p>';return}
  const accs=[...new Set(g.env.map(v=>v.acc))];
  $('pros').innerHTML=accs.map(i=>{
    const a=acc(i),l=g.env.filter(v=>v.acc===i),c=a?.cur||'CHF',tot=l.reduce((t,v)=>t+conv(v.solde,v.cur,c),0),ec=a?bal(a)-tot:0,px=l.some(v=>v.cur!==c&&v.solde>0),q=isQ(i),k=today().slice(0,7);
    const etat=!a?'':ec<-.05?`${ap(px,fmt(tot,c))} réservés. <b style="color:var(--ko)">Il manque ${fmt(-ec,c)} sur le compte</b>`:q||l.some(v=>v.de===i)?`${ap(px,fmt(tot,c))} réservés, ${ap(px,fmt(Math.max(0,ec),c))} libres.${q?' Les provisions sont retirées de ton budget par jour.':''}`:ec<.05?`${fmt(tot,c)} en provisions, comme sur le compte.`:`${fmt(tot,c)} en provisions. ${fmt(ec,c)} du compte ne sont dans aucune provision.`;
    const actions=[...new Set(l.map(v=>v.de))].map(o=>{const z=l.filter(v=>v.de===o),f=z.filter(v=>v.aFaire),ici=o===i,src=acc(o),cs=src?.cur||c,id=i+'|'+o,lot=PL.filter(p=>p.lot&&p.date.startsWith(k)&&z.some(v=>v.id===p.env)).sort((x,y)=>y.at-x.at)[0]?.lot;
      return f.length?cadre(`<div class="item" style="border:0"><span><b>${ici?'À mettre de côté ce mois':'À virer ce mois'}</b><span class="soft">${f[0].verser<today()?'Prévu le ':'Pour le '}${dj(f[0].verser)}<br>${ici?'L’argent reste sur ce compte':`${src?esc(src.name):mq} → ${esc(a?.name||'?')}`}</span></span><span class="num">${ap(f.some(v=>v.cur!==cs),fmt(f.reduce((t,v)=>t+conv(v.mens,v.cur,cs),0),cs))}</span></div>${a&&src?`<div class="row" style="justify-content:start">${bt('verse',id,ici?'Mis de côté':'Viré')}${ici?'':bt('versedeja',id,'Déjà dans mon solde')}</div>`:''}`)
        :lot?cadre(`<div class="item" style="border:0"><span><b><span style="color:var(--ok)" aria-label="Fait">✓</span> ${ici?'Mis de côté':'Viré depuis '+esc(src?.name||'?')} ce mois</b></span></div>${bt('verseann',lot,'Annuler')}`):''}).join('');
    return`<h3 class="ms">${esc(a?.name||'Compte supprimé')}</h3><p class="soft">${a?etat:mq}</p>${actions}`
    +l.map(v=>cadre(`<button class="item" style="border:0;padding-bottom:4px" data-act="env" data-id="${esc(v.id)}"><span><b>${esc(v.label)}</b><span class="soft">${v.suite>'2100'?`${fmt(v.amount,v.cur)}, une seule fois`:v.freq?`${fmt(v.amount,v.cur)} ${v.suite<today()?'<b style="color:var(--ko)">échus</b> le':'le'} ${dj(v.suite)}`:v.fige?'Déjà sur le compte, à répartir entre les provisions':`Objectif ${fmt(v.amount,v.cur)} par an`}<br>${g.fact.some(f=>f.env===v.id)?`Facture notée, en attente de paiement${v.freq&&v.suite!==v.next&&v.suite<'2100'?'. La suite prépare la prochaine':''}<br>`:''}${v.mens?`${fmt(v.mens,v.cur)} par mois<br>Encore ${fmt(v.reste,v.cur)} en ${plur(v.nb,'versement','versements')}, ${v.nb>1?'le premier':''} le ${dj(v.verser)}`.replace(',  le',', le'):v.suite>'2100'&&!g.fact.some(f=>f.env===v.id)?'Payée, tu peux supprimer cette provision':v.fige?'Aucun nouveau versement':'Complète'}${v.court>.05?`<br><b style="color:var(--ko)">Il manquera ${fmt(v.court,v.cur)} à l’échéance</b>`:''}</span></span><span class="num">${fmt(v.solde,v.cur)}</span></button><div class="prog" style="margin:4px 0 10px;height:8px"><i style="width:${Math.max(0,Math.min(100,v.solde/v.amount*100))}%"></i></div>${bt('envfac',v.id,'Noter la facture')}`)).join('')}).join('')+'<button data-act="provset" style="margin-top:16px">Réglages des provisions</button>'}
function renderCre(){
  const l=R.filter(r=>r.cr).map(r=>({r,k:nbC(r)})),oc=l.filter(x=>x.k).sort((x,y)=>reel(x.r)<reel(y.r)?-1:1),fi=l.filter(x=>!x.k),bt=(a,i,t)=>`<button data-act="${a}" data-id="${esc(i)}">${t}</button>`,
    par=f=>['EUR','CHF'].map(c=>[c,oc.filter(x=>x.r.cur===c).reduce((t,x)=>t+f(x),0)]).filter(([,v])=>v).map(([c,v])=>fmt(v,c)).join(' et '),
    carte=({r,k})=>{const n=r.cr.n,p=n-k,q=reel(r),tot=r2(n*r.amount+(r.cr.plus||0)),int=r.cr.emp?r2(tot-r.cr.emp):0,du=k&&tot2(r)<=finMois(),ok=regleCeMois(r);
      return`<div style="border-bottom:1px solid var(--line);padding-bottom:12px"><button class="item" style="border:0;padding-bottom:4px" data-act="cre" data-id="${esc(r.id)}"><span><b>${k?'':'<span style="color:var(--ok)" aria-label="Terminé">✓</span> '}${esc(r.label)}</b><span class="soft">${acc(r.from)?'':'<b style="color:var(--mag)">Compte supprimé, à corriger</b><br>'}${k?`${fmt(r.amount,r.cur)}, ${FREQ[r.freq].toLowerCase()}<br>${ok&&!du?'<b style="color:var(--ok)">✓ Réglé ce mois.</b> ':''}${k===1?'Dernière':'Prochaine'} le ${dj(q)}${q<today()?', en retard ou à confirmer':''}<br>${esc(name(r.from))}`:'Entièrement remboursé'}</span></span><span class="num">${k?fmt(r2(k*r.amount),r.cur)+'<span class="soft" style="display:block;font-weight:400">à payer</span>':fmt(0,r.cur)}</span></button>
<div class="prog" style="margin:4px 0 6px;height:8px"><i style="width:${n?p/n*100:0}%"></i></div><p class="soft" style="margin-bottom:10px">${p} sur ${n} mensualités payées${k?`, fin ${fdate(r.fin,{month:'long',year:'numeric'})}`:''}${int>0?`<br>Coût du crédit : ${fmt(int,r.cur)} en tout`:''}</p><div class="row" style="justify-content:start;flex-wrap:wrap;gap:8px">${du?bt('done',r.id,'Payée')+bt('skip',r.id,'Déjà dans mon solde'):ok?bt('annul',r.id,'Annuler'):''}${k?bt('cresol',r.id,'Payer en avance'):''}</div></div>`};
  $('cres').innerHTML=!l.length?'<p style="margin-top:14px">Exemple : 36 mensualités de 320 CHF. L’app affiche ce qu’il reste à payer et la date de fin.</p>':
    (oc.length?`<h3 class="ms">En cours (${oc.length})</h3><p class="soft">Reste à payer : <b style="color:var(--ink)">${par(x=>r2(x.k*x.r.amount))}</b>, intérêts compris. Ce total n’est pas déduit de ton solde total.</p>`+oc.map(carte).join(''):'')+(fi.length?`<h3 class="ms">Terminés (${fi.length})</h3>`+fi.map(carte).join(''):'')}
/* Payer une facture : la part couverte sort de la provision, le reste du compte choisi */
async function payerF(id,deja){const f=eng().fact.find(x=>x.id===id);if(!f)return;const v=envDe(f.env),now=today(),n=Date.now(),src=FA.find(x=>x.id===id),av=v&&v.freq&&solde15(v.next,f.due),base={cur:f.cur,date:now,rate:rate()};
  if(!acc(f.from))return toast('Choisis d’abord un compte pour cette facture.');
  await run(async()=>{if(!deja){if(v&&f.couv>0&&v.acc!==f.from&&acc(v.acc))await db.doc('operations/fv-'+id).set({...base,type:'virement',label:'Provision '+v.label,amount:f.couv,from:v.acc,to:f.from,at:n});await db.doc('operations/f-'+id).set({...base,type:'mensuel',label:f.label,amount:f.amount,from:f.from,to:'',at:n+1})}
    if(v&&f.couv>0)await db.doc('pmvts/pf-'+id).set({env:v.id,amount:-r2(conv(f.couv,f.cur,v.cur)),date:now,at:n});
    if(av)await db.doc('provisions/'+v.id).update({next:ajoute(v.next,v.freq,v.day)});
    await db.doc('factures/'+id).set({...strip(src),paye:{on:now,at:n,env:av?v.id:'',next:av?v.next:''}})},f.label+(deja?' payée, soldes inchangés':' payée, soldes mis à jour'),()=>annulF(id))}
const annulF=id=>{const f=FA.find(x=>x.id===id);if(!f?.paye)return false;const p=f.paye;return run(async()=>{for(const k of['operations/f-','operations/fv-','pmvts/pf-'])await db.doc(k+id).delete();if(p.env&&envDe(p.env))await db.doc('provisions/'+p.env).update({next:p.next});await db.doc('factures/'+id).set({...strip(f),paye:null})},f.label+' : à payer de nouveau')};
async function verser(cle,deja){const[i,o]=cle.split('|'),l=eng().env.filter(v=>v.acc===i&&v.de===o&&v.aFaire),de=acc(o),n=Date.now(),lot='pv-'+n,now=today();if(!l.length||!de)return;
  const som=r2(l.reduce((t,v)=>t+conv(v.mens,v.cur,de.cur),0));
  await run(async()=>{if(i!==o&&!deja)await db.doc('operations/'+lot).set({type:'virement',label:'Provisions',amount:som,cur:de.cur,from:o,to:i,date:now,at:n,rate:rate()});
    for(const v of l){await db.doc('pmvts/'+lot+'-'+v.id).set({env:v.id,amount:v.mens,date:now,at:n,lot,avant:v.fait||''});await db.doc('provisions/'+v.id).update({fait:now.slice(0,7)})}},fmt(som,de.cur)+' ajoutés aux provisions',()=>annulV(lot))}
const annulV=lot=>run(async()=>{for(const p of PL.filter(p=>p.lot===lot)){if(envDe(p.env))await db.doc('provisions/'+p.env).update({fait:p.avant});await db.doc('pmvts/'+p.id).delete()}await db.doc('operations/'+lot).delete()},'Versement annulé');
function provForm(apres){const p=S.prov,q=acc('salaire')?.id||A[0]?.id;form('Tes provisions, par défaut',[['from','L’argent vient de','sel',accOpts()],['acc','Le garder sur','sel',(p?'':'<option value="+">Nouveau compte « Provisions »</option>')+accOpts()],['day','Jour du versement (31 : dernier jour du mois)','num']],p||{from:q,acc:'+',day:31},async r=>{
  if(!r.from)return'Ajoute d’abord un compte.';if(!(r.day>=1&&r.day<=31)||r.day%1)return'Le jour va de 1 à 31.';
  return run(async()=>{if(r.acc==='+'){const a=acc(r.from);r.acc='c'+Date.now();await db.doc('comptes/'+r.acc).set({name:'Provisions',cur:a.cur,place:a.place,cat:cats().some(c=>c.id==='epa')?'epa':'sans',kind:'cote',dep:false,balance:0,at:Date.now(),order:Date.now()})}
    if(p&&r.acc!==p.acc&&r.tout!==false)for(const v of PV.filter(v=>v.acc===p.acc&&!eng().env.find(e=>e.id===v.id).solde))await db.doc('provisions/'+v.id).update({acc:r.acc});
    await db.doc('config/main').set({...S,prov:r});if(apres)setTimeout(apres,50)},'Enregistré')})}
const annuler=r=>{const l=regle(r);return l?run(async()=>{if(l.op)await db.doc('operations/'+l.op).delete();await db.doc('mensuels/'+r.id).update({next:l.due,...(l.op?{}:{last:null})})},r.label+' : à payer de nouveau'):false};
const perdu=r=>!!((r.from&&!acc(r.from))||(r.to&&!acc(r.to)));
const accOpts=(none)=>(none?`<option value="">${none}</option>`:'')+A.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');
const sum=(m)=>O.filter(o=>o.type==='achat'&&o.date.startsWith(m)).reduce((s,o)=>s+conv(o.amount,o.cur,'EUR',o.rate),0);
const flt=()=>S.flt||'achat';
function monthOps(){const q=$('find').value.trim().toLowerCase();return O.filter(o=>o.date.startsWith(month)&&(flt()==='tout'||(flt()==='achat')===(o.type==='achat'))&&(!q||[o.label,o.cat,name(o.from),name(o.to)].join(' ').toLowerCase().includes(q))).sort((x,y)=>x.date===y.date?y.at-x.at:x.date<y.date?1:-1)}
function renderOps(){
  const n=fdate(month+'-01',{month:'long',year:'numeric'});$('mname').textContent=n[0].toUpperCase()+n.slice(1);
  const t=sum(month),p=iso(new Date(+month.slice(0,4),+month.slice(5)-2,1)).slice(0,7),pt=sum(p);
  const mx1=(k,c)=>O.some(o=>o.type==='achat'&&o.date.startsWith(k)&&o.cur!==show()&&(!c||o.cat===c));$('mtot').textContent=ap(mx1(month),M(t));$('mcmp').textContent='d’achats ce mois'+(pt?`, contre ${ap(mx1(p),M(pt))} en ${fdate(p+'-01',{month:'long'})}`:'');
  const c={};O.filter(o=>o.type==='achat'&&o.date.startsWith(month)).forEach(o=>c[o.cat]=(c[o.cat]||0)+conv(o.amount,o.cur,'EUR',o.rate));
  const e=Object.entries(c).sort((x,y)=>y[1]-x[1]),mx=e[0]?.[1]||1;
  $('cats').innerHTML=e.map(([k,v])=>`<div class="bar"><span>${esc(k)}</span><span><i style="width:${v/mx*100}%"></i></span><span class="num">${ap(mx1(month,k),M(v))}</span></div>`).join('');
  document.querySelectorAll('#flt button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===flt()));
  $('ops').innerHTML=monthOps().map(ligneO).join('')||`<p style="padding:18px 0">${flt()==='achat'?'Aucun achat':flt()==='autre'?'Aucune charge ni virement':'Rien de noté'} pour ce mois ou cette recherche.</p>`;
}
function toast(m,u){clearTimeout(tt);undo=u;const t=$('toast');t.firstElementChild.textContent=m;t.lastElementChild.hidden=!u;t.hidden=false;tt=setTimeout(()=>t.hidden=true,6000)}
const run=async(f,m,u)=>{try{await f();if(m)toast(m,u);return true}catch(e){toast(e?.code==='quota_exceeded'?'Espace plein : rien n’a été enregistré.':'Pas enregistré. Vérifie ta connexion et réessaie.');return false}};
const chk=(k,l)=>`<label style="display:flex;align-items:center;gap:12px;min-height:44px;font-size:16px"><input type="checkbox" id="f-${esc(k)}" style="width:24px;height:24px;min-height:0;flex:none;accent-color:var(--mag)">${esc(l)}</label>`;
const dec=s=>{const t=String(s).replace(/[\s'’]/g,'').replace(',','.');return t===''||!isFinite(t)?null:+t};
const strip=o=>{const{id,...r}=o;return r};
const saveSet=p=>run(()=>db.doc('config/main').set({...S,...p}));
/* Fenêtre de saisie : champs [clé, libellé, type, options] */
function form(title,fields,v,save,del){
  $('df').innerHTML=`<h2 id="dt">${esc(title)}</h2>`+fields.map(([k,l,t,o])=>t==='chk'?chk(k,l):`<label>${esc(l)}${t==='sel'?`<select id="f-${esc(k)}">${o}</select>`:t==='area'?`<textarea id="f-${esc(k)}" autocomplete="off"></textarea>`:`<input id="f-${esc(k)}" ${t==='num'?'inputmode="decimal" placeholder="0"':t==='dec'?'inputmode="decimal"':t==='tit'?'list="titres"':t==='date'?'type="date"':t==='mdp'?'type="password" autocapitalize="none"':''} autocomplete="off">`}</label>`).join('')+`<p id="ferr" role="alert" style="color:var(--mag)"></p><button class="go">Enregistrer</button><div class="row">${del?'<button type="button" id="fdel">Supprimer</button>':'<span></span>'}<button type="button" id="fx">Fermer</button></div>`;
  for(const[k,,t]of fields){const e=$('f-'+k),x=v[k];if(t==='chk'){e.checked=!!x;continue}if(x!=null)e.value=t==='num'||t==='dec'?String(x).replace('.',','):x}
  $('fx').onclick=()=>$('dlg').close();if(del)$('fdel').onclick=async()=>{if(await del()!==false)$('dlg').close()};
  $('df').onsubmit=async ev=>{ev.preventDefault();const r={};for(const[k,l,t]of fields){if(t==='chk'){r[k]=$('f-'+k).checked;continue}const s=$('f-'+k).value;r[k]=t==='mdp'?s:t==='num'?num(s):t==='dec'?dec(s):s.trim();if((t==='num'||t==='dec')&&s.trim()&&r[k]==null){$('ferr').textContent=`${l} : écris un nombre, par exemple 120,50.`;return}}
    const x=await save(r);if(typeof x==='string')$('ferr').textContent=x;else if(x!==false)$('dlg').close()};
  $('dlg').showModal();
}
const opt=o=>Object.entries(o).map(([k,l])=>`<option value="${k}">${l}</option>`).join(''),CO='<option value="EUR">€</option><option value="CHF">CHF</option>';
const plur=(n,a,b)=>n+' '+(n>1?b:a);
function suppr(a){
  const nO=O.filter(o=>o.from===a.id||o.to===a.id).length,nR=R.filter(r=>r.from===a.id||r.to===a.id).length+FA.filter(f=>!f.paye&&f.from===a.id).length+PV.filter(v=>v.acc===a.id).length,c=estC(a),nL=c?pf(c).lignes.length:0,li=[nO&&plur(nO,'mouvement','mouvements'),nR&&plur(nR,'paiement ou provision','paiements ou provisions')].filter(Boolean);
  const ecran=(t,x,g,d)=>{$('df').innerHTML=`<h2 id="dt">${t}</h2><p>${x}</p><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><button type="button" id="cg">${g[0]}</button><button type="button" id="cd">${d[0]}</button></div>`;$('cg').onclick=g[1];$('cd').onclick=d[1];$('df').onsubmit=e=>e.preventDefault()};
  const non=()=>$('dlg').close();
  ecran(`Supprimer ${esc(a.name)} ?`,`Son solde de ${fmt(conv(eur(a),'EUR',a.cur),a.cur)} sortira de ton total.${li.length?` ${li.join(' et ')} y ${nO+nR>1?'sont liés':'est lié'}.`:''}${nL?` Tes ${nL} lignes de ${c==='crypto'?'cryptos':'placements'} ne seront plus comptées dans le total.`:''}`,['Garder',non],['Continuer',()=>
    ecran('Dernière confirmation',`Veux-tu vraiment supprimer ${esc(a.name)} ?`,['Supprimer le compte',async()=>{if(await remove('comptes',a,'Compte supprimé')())non()}],['Garder',non])])}
const remove=(col,o,m)=>()=>run(()=>db.doc(col+'/'+o.id).delete(),m,()=>run(()=>db.doc(col+'/'+o.id).set(strip(o)),'Rétabli'));
window.__avis=court=>{$('df').innerHTML=`<h2 id="dt">À lire une fois</h2>${texteAvis(AVIS)}${court?'<p><b style="display:block;color:var(--ko)">Ton code est facile à deviner.</b>Il marche toujours, mais change-le dans les Réglages : quatre mots sans lien protègent bien mieux. Fais ensuite une nouvelle sauvegarde.</p>':''}<p class="soft">Tes données n’ont pas changé. Tu retrouveras ce texte, plus complet, dans les Réglages.</p><button class="go">J’ai compris</button>`;
  $('df').onsubmit=async e=>{e.preventDefault();$('dlg').close();await saveSet({avis:today()})};$('dlg').showModal();$('dlg').scrollTop=0};
const act={
  risques(){$('df').innerHTML=`<h2 id="dt">Risques et limites</h2>${texteAvis(NOTES)}<button class="go">Fermer</button>`;$('df').onsubmit=e=>{e.preventDefault();$('dlg').close()};$('dlg').showModal();$('dlg').scrollTop=0},
  flt:b=>saveSet({flt:b.dataset.v}),
  pli(b){const n=b.dataset.v;return saveSet({plis:{...S.plis,[n]:!S.plis?.[n]}})},
  hist(){return saveSet({hist:!S.hist})},
  aff(){const L=[['qty','Quantité'],['price','Cours'],['avg','Prix moyen'],['val','Valeur'],['gain','Gain en €'],['pct','Gain en %'],['div','Dividendes par an']];form('Infos affichées par ligne',L.map(([k,l])=>[k,l,'chk']),Object.fromEntries(L.map(([k])=>[k,S.aff?.[k]!==false])),r=>saveSet({aff:r}))},
  auto(){window.__maj=true;window.__encours=true;renderB()},
  disc(b){const d=+b.dataset.v;if(d!==(S.disc||0))run(()=>db.doc('config/main').set({...S,disc:d}))},va(b){const[v,o]=b.dataset.v.split(':');if(o)ong=o;view=v;route();renderPay()},bv(b){bv=b.dataset.v;renderBilan();scrollTo(0,0)},
  cle(){form('Cours automatiques des actions',[['k','Ta clé Twelve Data','text']],{k:S.cleTD||''},r=>saveSet({cleTD:r.k,cleKo:false,auto:true}).then(x=>{if(x&&r.k)act.auto();return x}));
    $('dt').insertAdjacentHTML('afterend','<p class="soft">Facultatif. Crée un compte gratuit sur <a href="https://twelvedata.com/register" target="_blank" rel="noopener noreferrer" style="color:inherit">twelvedata.com</a>, copie ta clé et colle-la ici. L’offre gratuite couvre les actions américaines, 8 par minute. Le service voit les symboles demandés, jamais tes quantités ni tes montants. Pour arrêter, vide ce champ.</p>')},
  ouvre(){form('Page d’ouverture',[['o','Après le code, afficher','sel',opt({budget:'Budget du jour',achat:'Noter un achat'})]],{o:S.ouvre||'budget'},r=>saveSet({ouvre:r.o}))},
  verrou(){form('Verrouillage automatique',[['m','Redemander le code après','sel',opt({1:'1 minute',5:'5 minutes',15:'15 minutes',60:'1 heure'})]],{m:S.verrou??5},r=>saveSet({verrou:+r.m}))},
  code(){form('Changer le code',[['a','Code actuel','mdp'],['n','Nouveau code, 8 caractères minimum','mdp'],['b','Nouveau code encore une fois','mdp']],{},async r=>{if(r.n!==r.b)return'Les deux nouveaux codes sont différents.';const e=await window.__socle.changerCode(r.a,r.n);if(e)return e;toast('Code changé. Fais une nouvelle sauvegarde.')})},
  ferme(){window.__socle.verrouiller()},
  gpay(){view='mensuel';ong='reg';route();renderPay()},gpro(){view='mensuel';ong='pro';route();renderPay()},gfin(){saveSet({guide:false}).then(()=>scrollTo(0,0))},obourse(){view='bourse';route()},mbourse(){saveSet({bourse:!S.bourse})},reglages(){vers('reglages')},bilan(){vers('bilan')},per(b){per=b.dataset.v;renderBilan()},
  tend(){const t=tendance();if(!t)return;const L=[["Aujourd’hui",t.now],['Plus haut',t.max],['Moyenne',t.moy],['Plus bas',t.min]],H=t.hist,W=300,y=v=>70-(v-t.min)/((t.max-t.min)||1)*60;
    $('df').innerHTML=`<h2 id="dt" style="color:${t.col}">${t.titre}</h2><p>${t.txt}</p><svg viewBox="0 0 ${W} 80" style="width:100%" role="img" aria-label="Valeur du franc en euros sur 3 mois"><line x1="0" x2="${W}" y1="${y(t.moy)}" y2="${y(t.moy)}" stroke="var(--soft)" stroke-dasharray="4 4"/><polyline fill="none" stroke="var(--mag)" stroke-width="2.5" stroke-linejoin="round" points="${H.map((v,i)=>(i/(H.length-1)*W).toFixed(1)+','+y(v).toFixed(1)).join(' ')}"/></svg><p class="soft">1 franc en euros depuis le ${fdate(t.debut)}. Pointillés : moyenne.</p><div>${L.map(([n,v])=>`<div class="item"><span><b>${n}</b><span class="soft">1 CHF = ${v.toLocaleString('fr-FR',{minimumFractionDigits:4,maximumFractionDigits:4})} €</span></span><span class="num">${fmt(v*1000,'EUR',0)}</span></div>`).join('')}</div><p class="soft">À droite : ce que donnent 1 000 CHF au taux du marché, avant la marge de ta banque. C’est une comparaison avec le passé, pas une prévision.</p><button class="go">Fermer</button>`;
    $('df').onsubmit=e=>{e.preventDefault();$('dlg').close()};$('dlg').showModal()},
  feries(b){const p=b.dataset.v,F=S.feries?.[p]||{},y=+today().slice(0,4),L=FERIES[p],d=f=>{const x=dateFerie(f,y);return x<today()?dateFerie(f,y+1):x},ec=x=>x.split('-').reverse().join('.');
    form('Jours fériés '+(p==='CH'?'Suisse':'France'),[...L.map((f,i)=>['h'+i,f[0]+', '+fdate(d(f),{day:'numeric',month:'long',year:'numeric'}),'chk']),['plus','Autres dates, une par ligne : 01.03 pour chaque année, 24.12.2027 pour une seule fois','area']],{...Object.fromEntries(L.map((f,i)=>['h'+i,!(F.non||[]).includes(f[0])])),plus:(F.plus||[]).map(ec).join('\n')},r=>{
      const plus=[];for(const l of r.plus.split('\n').map(x=>x.trim()).filter(Boolean)){const k=l.match(/^(\d{1,2})[.\/](\d{1,2})(?:[.\/](\d{4}))?\.?$/),a=k&&(k[3]||'2028')+'-'+pad(k[2])+'-'+pad(k[1]);if(!k||isNaN(Date.parse(a))||iso(dt(a))!==a)return`« ${l} » n’est pas une date. Exemple : 01.03 ou 24.12.2027.`;plus.push(k[3]?a:a.slice(5))}
      return saveSet({feries:{...S.feries,[p]:{non:L.filter((f,i)=>!r['h'+i]).map(f=>f[0]),plus}}})})},
  choix(){form('Comptes comptés dans le budget par jour',A.map(a=>[a.id,a.name,'chk']),Object.fromEntries(A.map(a=>[a.id,enDep(a)])),r=>run(()=>Promise.all(A.map(a=>db.doc('comptes/'+a.id).update({dep:r[a.id]}))),'Comptes mis à jour'))},
  cur:b=>saveSet({show:b.dataset.v}),by:b=>saveSet({by:b.dataset.v}),
  mon:b=>{month=iso(new Date(+month.slice(0,4),+month.slice(5)-1+ +b.dataset.v,1)).slice(0,7);renderOps()},
  soldes(){const v={};A.forEach(a=>{const x=bal(a);v[a.id]=Math.round(x*100)/100||null});
    form('Mes soldes aujourd’hui',A.map(a=>[a.id,estC(a)?`${a.name}, espèces hors ${estC(a)==='crypto'?'cryptos':'actions'} (${a.cur==='EUR'?'€':'CHF'})`:a.name+(/(€|CHF)$/.test(a.name)?'':` (${a.cur==='EUR'?'€':'CHF'})`),'num']),v,async r=>{const n=Date.now();
      return run(()=>Promise.all(A.map(a=>db.doc('comptes/'+a.id).update({balance:r[a.id]||0,at:n}))),'Soldes à jour')})},
  cats(){let L=cats().map(c=>({...c}));const lire=()=>L.forEach((c,i)=>c.name=$('ct-'+i).value.trim());
    const dess=e=>{$('df').innerHTML=`<h2 id="dt">Mes catégories</h2><p class="soft">Supprimer une catégorie ne supprime aucun compte : ils passent dans « Sans catégorie ».</p>`+L.map((c,i)=>`<div class="row" style="flex-wrap:nowrap;gap:6px"><input id="ct-${i}" aria-label="Nom de la catégorie ${i+1}" maxlength="30" value="${esc(c.name)}" style="flex:1"><button type="button" data-ct="up" data-i="${i}" aria-label="Monter" ${i?'':'disabled'}>↑</button><button type="button" data-ct="x" data-i="${i}">Retirer</button></div>`).join('')+`<button type="button" data-ct="plus">Ajouter une catégorie</button><p id="ferr" role="alert" style="color:var(--mag)">${e||''}</p><button class="go">Enregistrer</button><button type="button" data-ct="fin">Fermer</button>`;
      $('df').querySelectorAll('[data-ct]').forEach(b=>b.onclick=()=>{const i=+b.dataset.i,t=b.dataset.ct;if(t==='fin')return $('dlg').close();lire();if(t==='up')[L[i-1],L[i]]=[L[i],L[i-1]];if(t==='x')L.splice(i,1);if(t==='plus')L.push({id:'k'+Date.now(),name:''});dess();if(t==='plus')$('ct-'+(L.length-1)).focus()})};
    dess();$('df').onsubmit=async e=>{e.preventDefault();lire();if(L.some(c=>!c.name))return dess('Donne un nom à chaque catégorie.');if(new Set(L.map(c=>c.name.toLowerCase())).size<L.length)return dess('Deux catégories ont le même nom.');if(await run(()=>db.doc('config/main').set({...S,cats:L}),'Catégories enregistrées'))$('dlg').close()};
    $('dlg').showModal()},
  acc(b){const a=acc(b.dataset.id),x=a?bal(a):null,v=a?{...a,balance:Math.round(x*100)/100}:{cat:cats()[0]?.id||'sans',place:'Suisse',cur:'CHF'};if(a)v.cat=catDe(a);
    form(a?a.name:'Nouveau compte',[['name','Nom','text'],['balance',a&&estC(a)?'Espèces, hors titres et cryptos':'Solde actuel','num'],['cur','Devise','sel',CO],['cat','Catégorie','sel',optCat()],['note','À quoi il sert (facultatif)','text'],['place','Pays','sel',opt(PLACE)]],v,r=>{if(!r.name)return'Donne un nom au compte.';
      r.balance=r.balance||0;const same=a&&r.balance===v.balance&&r.cur===a.cur;
      return run(()=>db.doc('comptes/'+(a?.id||'c'+Date.now())).set({...r,balance:same?a.balance:r.balance,at:same?a.at||0:Date.now(),order:a?.order??Date.now(),kind:a?.kind||({vie:'quotidien',inv:'bourse'}[r.cat]||'cote'),dep:a?enDep(a):r.cat==='vie'}),'Compte enregistré')},a&&(()=>{suppr(a);return false}))},
  op(b){const o=O.find(x=>x.id===b.dataset.id);if(o)opForm(o)},
  ong(b){ong=b.dataset.v;renderPay();scrollTo(0,0)},
  fpay(b){payerF(b.dataset.id)},fdeja(b){payerF(b.dataset.id,true)},fann(b){annulF(b.dataset.id)},verse(b){verser(b.dataset.id)},versedeja(b){verser(b.dataset.id,true)},verseann(b){annulV(b.dataset.id)},provset(){provForm()},
  envfac(b){const v=envDe(b.dataset.id);act.fac({dataset:{}},{label:v.label,amount:v.amount,cur:v.cur,due:v.freq&&v.next>=today()?v.next:today(),from:source(v,S.prov),env:v.id,res:'now'})},
  fac(b,pre){const f=FA.find(x=>x.id===b.dataset.id);if(f?.paye)return toast('Facture déjà payée. Touche « Annuler » pour la modifier.');
    form(f?f.label:'Nouvelle facture',[['label','Nom','text'],['amount','Montant','num'],['cur','Devise','sel',CO],['due','Échéance','date'],['from','Payée avec','sel',accOpts()],['env','Financée par','sel','<option value="">Mon budget courant</option>'+PV.map(v=>`<option value="${esc(v.id)}">Provision ${esc(v.label)}</option>`).join('')],['res','Retirer du budget par jour','sel',opt({now:'Dès maintenant',mois:'Le mois de l’échéance'})]],f||pre||{cur:show(),due:today(),from:acc('salaire')?.id||A[0]?.id,env:'',res:'now'},r=>{
      if(!r.label||!(r.amount>0)||!r.due)return'Il faut un nom, un montant et une échéance.';if(!r.from)return'Choisis un compte.';
      return run(async()=>{await db.doc('factures/'+(f?.id||'f'+Date.now())).set({...r,at:f?.at||Date.now(),paye:null});if(pre){ong='fac';renderPay();scrollTo(0,0)}},'Facture enregistrée')},f&&remove('factures',f,'Facture supprimée'))},
  env(b){if(!S.prov)return provForm(()=>act.env({dataset:{}}));const v=envDe(b.dataset.id),so=v?eng().env.find(e=>e.id===v.id).solde:0;
    form(v?v.label:'Nouvelle provision',[['label','Nom','text'],['amount','Montant de la facture','num'],['cur','Devise','sel',CO],['freq','Fréquence de la facture','sel',opt({12:'Tous les ans',6:'Tous les 6 mois',3:'Tous les 3 mois',2:'Tous les 2 mois',1:'Tous les mois',24:'Tous les 2 ans',0:'Pas de date, simple réserve',1200:'Une seule fois'})],['next','Prochaine facture (vide si pas de date)','date'],['solde','Déjà mis de côté','num'],['m','Montant par mois (vide : calculé)','num'],['from','L’argent vient de','sel',accOpts()],['acc','Le garder sur (même compte : aucun virement)','sel',accOpts()],['deb','Commencer les versements','sel',opt({now:'Ce mois',plus:'Le mois prochain'})]],v?{...v,solde:so||null,m:v.m||null,from:source(v,S.prov),deb:v.debut>today().slice(0,7)?'plus':'now'}:{cur:acc(S.prov.from)?.cur||'CHF',freq:12,from:S.prov.from,acc:S.prov.acc,deb:'now'},r=>{
      r.freq=+r.freq;if(!r.label||!(r.amount>0))return'Il faut un nom et un montant.';if(r.freq&&!r.next)return'Il faut la date de la prochaine facture.';if((r.solde||0)<0||(r.m||0)<0)return'Les montants ne peuvent pas être négatifs.';if(!r.acc||!r.from)return'Choisis les deux comptes.';
      const{solde,deb,...x}=r,mo=today().slice(0,7),debut=deb==='plus'?ajoute(mo+'-01',1,1).slice(0,7):'',id=v?.id||'e'+Date.now(),d=r2((solde||0)-so),j=x.next?+x.next.slice(8):31;
      return run(async()=>{await db.doc('provisions/'+id).set({...x,fige:!!v?.fige,debut,m:x.m||0,day:v&&v.next===x.next?v.day:x.next&&ajoute(x.next,0,31)===x.next?31:j,fait:v?.fait||'',order:v?.order||Date.now()});if(d)await db.doc('pmvts/s'+Date.now()).set({env:id,amount:d,date:today(),at:Date.now()})},'Provision enregistrée')},
      v&&(()=>{const l=PL.filter(p=>p.env===v.id);return run(async()=>{for(const p of l)await db.doc('pmvts/'+p.id).delete();await db.doc('provisions/'+v.id).delete()},'Provision supprimée, tes comptes ne changent pas',()=>run(async()=>{await db.doc('provisions/'+v.id).set(strip(v));for(const p of l)await db.doc('pmvts/'+p.id).set(strip(p))},'Rétablie'))}))},
  dplus(){divForm()},drecu(b){const d=DV.find(x=>x.id===b.dataset.id);if(d)divForm(d)},
  dnon(b){const i=b.dataset.id,e=x=>run(()=>db.doc('dividendes/'+i).update({etat:x}));run(()=>db.doc('dividendes/'+i).update({etat:'non'}),'Retiré de la liste',()=>e('attente'))},dremet(b){run(()=>db.doc('dividendes/'+b.dataset.id).update({etat:'attente'}),'Remis à confirmer')},
  exporter(){const nom='Mon budget export '+today()+'.txt';
    $('df').innerHTML=`<h2 id="dt">Exporter pour analyse</h2><label>Période<select id="x-p">${opt({1:'Ce mois',3:'3 mois',12:'1 an',0:'Tout'})}</select></label><p class="soft">Voici exactement ce qui part. L’app n’envoie rien sans toi.</p><textarea id="x-t" readonly aria-label="Contenu du fichier" style="font:12px/1.4 ui-monospace,monospace;min-height:260px"></textarea><button class="go">Partager le fichier</button><div class="row"><button type="button" id="x-c">Copier le texte</button><button type="button" id="x-f">Fermer</button></div>`;
    const g=()=>$('x-t').value=texteExport(+$('x-p').value);$('x-p').value='3';g();$('x-p').onchange=g;$('x-f').onclick=()=>$('dlg').close();
    $('x-c').onclick=()=>{window.__copy=$('x-t').value;$('dlg').close();toast('Texte copié.')};
    $('df').onsubmit=e=>{e.preventDefault();window.__cmd={t:'partage',nom,texte:$('x-t').value};$('dlg').close()};$('dlg').showModal()},
  sauver(){window.__cmd={t:'sauve'};toast('Préparation de la sauvegarde…')},restaurer(){window.__cmd={t:'ouvre'}},
  mvt(){opForm({type:'virement',date:today(),cur:show()},true)},
  rec(b){const r=R.find(x=>x.id===b.dataset.id);
    form(r?r.label:'Nouveau paiement régulier',[['label','Nom','text'],['amount','Montant','num'],['cur','Devise','sel',CO],['next','Prochaine date','date'],['freq','Fréquence','sel',opt(FREQ)],['rep','Jour du paiement','sel',opt({fix:'Le même jour du mois',fin:'Le dernier jour du mois'})],['we','Si c’est un week-end ou un jour férié','sel',opt({apres:'Jour ouvré suivant',avant:'Jour ouvré précédent',non:'Ne rien changer'})],['pays','Jours fériés à suivre','sel',opt({auto:'Automatique, pays du compte',CH:'Suisse',FR:'France',CHFR:'Suisse et France',non:'Aucun, week-ends seulement'})],['from','Part de','sel',accOpts('Aucun (entrée d’argent)')],['to','Va vers','sel',accOpts('Dépense, aucun compte')]],r?{...r,freq:r.freq||1,rep:r.day===31?'fin':'fix',we:r.we||'apres',pays:r.pays||'auto'}:{cur:show(),next:today(),from:A[0]?.id,freq:1,rep:'fix',we:'apres',pays:'auto'},({rep,...x})=>{
      if(!x.label||!(x.amount>0)||!x.next)return'Il faut un nom, un montant et une date.';if($('f-from').selectedIndex<0||$('f-to').selectedIndex<0)return'Choisis un compte à la place de celui qui a été supprimé.';if(!x.from&&!x.to)return'Choisis au moins un compte.';if(x.from===x.to)return'Choisis deux comptes différents.';
      if(rep==='fin'){const n=dt(x.next);x.next=onDay(n.getFullYear(),n.getMonth(),31)}
      return run(()=>db.doc('mensuels/'+(r?.id||'m'+Date.now())).set({...x,freq:+x.freq||1,day:rep==='fin'?31:r&&r.next===x.next&&r.day!==31?r.day:dt(x.next).getDate(),last:r?.last||null}),'Enregistré')},r&&remove('mensuels',r,'Mouvement supprimé'))},
  cre(b){const r=R.find(x=>x.id===b.dataset.id&&x.cr),k=r?nbC(r):0;
    form(r?r.label:'Nouveau crédit',[['label','Nom','text'],['amount','Mensualité, intérêts compris','num'],['cur','Devise','sel',CO],['n','Nombre total de mensualités','num'],['p','Mensualités déjà payées','num'],['next','Date de la prochaine mensualité','date'],['freq','Fréquence','sel',opt(FREQ)],['rep','Jour du paiement','sel',opt({fix:'Le même jour du mois',fin:'Le dernier jour du mois'})],['we','Si c’est un week-end ou un jour férié','sel',opt({apres:'Jour ouvré suivant',avant:'Jour ouvré précédent',non:'Ne rien changer'})],['from','Compte débité','sel',accOpts()],['emp','Somme empruntée (facultatif)','num']],r?{...r,next:k?r.next:r.fin,n:r.cr.n,p:r.cr.n-k,emp:r.cr.emp||null,rep:r.day===31?'fin':'fix'}:{cur:show(),next:today(),freq:1,p:0,rep:'fix',we:'apres',from:(A.find(enDep)||A[0])?.id},({rep,n,p,emp,...x})=>{
      p=p||0;if(!x.label||!(x.amount>0)||!x.next)return'Il faut un nom, une mensualité et une date.';if(!(n>=1&&n<=600)||n%1)return'Le nombre de mensualités va de 1 à 600.';if(p<0||p>n||p%1)return'Les mensualités déjà payées vont de 0 à '+n+'.';if((emp||0)<0)return'La somme empruntée ne peut pas être négative.';if(!x.from)return'Choisis le compte débité.';
      if(emp&&!r?.cr.plus&&n*x.amount<emp-1)return'La somme empruntée dépasse le total des mensualités. Vérifie les montants.';
      x.freq=+x.freq||1;if(rep==='fin'){const d=dt(x.next);x.next=onDay(d.getFullYear(),d.getMonth(),31)}
      const g=n-p,o={...x,to:'',pays:r?.pays||'auto',day:rep==='fin'?31:r&&k&&r.next===x.next&&r.day!==31?r.day:dt(x.next).getDate(),last:r?.last||null,cr:{n,emp:emp||0,plus:r?.cr.plus||0}};
      o.fin=saut(o,x.next,g?g-1:r&&!k?0:-1);if(!g)o.next=FINI;
      return run(()=>db.doc('mensuels/'+(r?.id||'k'+Date.now())).set(o),'Crédit enregistré')},r&&remove('mensuels',r,'Crédit supprimé, tes comptes ne changent pas'))},
  cresol(b){const r=R.find(x=>x.id===b.dataset.id);if(!r)return;const k=nbC(r);
    form('Payer en avance',[['mt','Montant payé en plus à la banque','num'],['k','Mensualités restantes ensuite (0 : crédit soldé)','num'],['amount','Mensualité ensuite','num'],['sol','Ton compte','sel',opt({oui:'Baisser le solde maintenant',non:'Déjà dans mon solde'})]],{k:0,amount:r.amount,sol:'oui'},x=>{
      if(!(x.mt>0))return'Il faut le montant payé.';if(x.k==null||x.k<0||x.k>k||x.k%1)return'Les mensualités restantes vont de 0 à '+k+'.';if(x.k&&!(x.amount>0))return'Il faut la nouvelle mensualité.';
      const p=r.cr.n-k,am=x.k?x.amount:r.amount,o={...strip(r),amount:am,next:x.k?r.next:FINI,fin:saut(r,r.next,x.k-1),cr:{...r.cr,n:p+x.k,plus:r2((r.cr.plus||0)+x.mt+p*(r.amount-am))}},id='operations/ra-'+r.id+'-'+Date.now();
      return run(async()=>{if(x.sol==='oui')await db.doc(id).set({type:'mensuel',label:r.label+', paiement en avance',amount:x.mt,cur:r.cur,from:r.from,to:'',date:today(),at:Date.now(),rate:rate()});await db.doc('mensuels/'+r.id).set(o)},x.k?'Crédit mis à jour':'Crédit soldé',()=>run(async()=>{if(x.sol==='oui')await db.doc(id).delete();await db.doc('mensuels/'+r.id).set(strip(r))},'Annulé'))})},
  async done(b){const r=R.find(x=>x.id===b.dataset.id);if(!r)return;b.disabled=true;const id='operations/r-'+r.id+'-'+r.next,now=today();
    await run(async()=>{await db.doc(id).set({type:!r.from?'revenu':r.to?'virement':'mensuel',label:r.label,amount:r.amount,cur:r.cur,from:r.from||'',to:r.to||'',date:now,at:Date.now(),rate:rate()});await db.doc('mensuels/'+r.id).update({next:suiv(r)})},r.label+' réglé, soldes mis à jour',()=>run(async()=>{await db.doc(id).delete();await db.doc('mensuels/'+r.id).update({next:r.next})},'Annulé'));b.disabled=false},
  skip(b){const r=R.find(x=>x.id===b.dataset.id);if(r)run(()=>db.doc('mensuels/'+r.id).update({next:suiv(r),last:{due:r.next,on:today()}}),r.label+' réglé, soldes inchangés',()=>run(()=>db.doc('mensuels/'+r.id).update({next:r.next,last:r.last||null}),'Annulé'))},
  annul(b){const r=R.find(x=>x.id===b.dataset.id);if(r)annuler(r)},
  set(){const man=S.auto===false,t0=tauxE();form('Réglages',[['auto','Actualiser les cours et le taux chaque jour','chk'],['payday','Jour de paie (1 à 31)','num'],['marge','Marge à garder (CHF)','num'],...(man?[['taux','1 € en CHF','text']]:[])],{auto:!man,payday:S.payday,marge:S.marge||0,taux:t0},r=>{
      if(r.payday!=null&&(r.payday<1||r.payday>31||r.payday%1))return'Le jour de paie va de 1 à 31.';const p={auto:r.auto,payday:r.payday,marge:r.marge||0};
      if(man&&r.taux!==t0){const t=+r.taux.replace(',','.');if(!(t>.3&&t<3))return'Le taux doit ressembler à 0,92.';p.rate=1/t;p.rateDate=today()}
      return saveSet(p)})},
  async copy(){const t=[['Date','Type','Libellé','Catégorie','Montant','Devise','De','Vers'],...monthOps().map(o=>[o.date,o.type,o.label,o.cat,String(o.amount).replace('.',','),o.cur,name(o.from),name(o.to)])].map(r=>r.map(x=>{const s=String(x??'').replace(/[\t\n]/g,' ');return/^[=+@-]/.test(s)?"'"+s:s}).join('\t')).join('\n');
    try{window.__copy=t;toast('Liste copiée. Colle-la dans Excel.')}catch{toast('La copie a été refusée par l’appareil.')}},
  ordre(b){const x=X.find(y=>y.id===b.dataset.id),t=x&&titre(x.titre);ordreForm(x?{...x,name:t?.name||x.titre,div:t?.div||null}:{type:'achat',date:today()})},
  achete(b){const x=P.find(y=>y.id===b.dataset.id);if(x)ordreForm({type:'achat',name:x.name,qty:x.qty,price:x.price,div:x.div||null,date:today()},x.id)},
  plan(b){const x=P.find(y=>y.id===b.dataset.id);form(x?x.name:'Prévoir un achat',[['name',cr()?'Crypto':'Action ou ETF','tit'],['qty','Quantité','dec'],['price',cr()?'Prix estimé pour 1 unité (€)':'Prix estimé par action (€)','dec'],...(cr()?[]:[['div','Dividende annuel par action (€, facultatif)','dec']]),['date','Date prévue','date']],x?{...x,div:x.div||null}:{date:today()},r=>{
    if(!r.name||!(r.qty>0)||!(r.price>0)||!r.date)return'Il faut un nom, une quantité, un prix et une date.';return run(()=>db.doc('prevus/'+(x?.id||'p'+Date.now())).set({...r,div:r.div||0,classe:cl}),'Achat prévu enregistré')},x&&remove('prevus',x,'Achat prévu supprimé'))},
  titre(b){const t=titre(b.dataset.id);if(!t)return;form(t.name,[['name','Nom','text'],['price','Cours actuel (€)','dec'],...(cr()?[]:[['div','Dividende annuel par action (€)','dec']]),['sym',cr()?'Identifiant CoinGecko (ex. bitcoin)':'Symbole américain (ex. AAPL), vide : cours saisi à la main','text']],{...t,div:t.div||null},r=>{if(!r.name||!(r.price>0))return'Il faut un nom et un cours.';return run(()=>db.doc('titres/'+t.id).set({...strip(t),name:r.name,price:r.price,priceAt:r.price===t.price?t.priceAt:today(),man:r.price===t.price?t.man:true,div:r.div||0,divAuto:!!t.divAuto&&(r.div||0)===(t.div||0),sym:r.sym}),'Enregistré')})},
  cours(){const l=pf().lignes.map(x=>x.t);if(!l.length)return toast(cr()?'Ajoute d’abord une crypto.':'Ajoute d’abord une action.');const v=Object.fromEntries(l.map(t=>[t.id,t.price]));form('Cours du jour (€)',l.map(t=>[t.id,t.name,'dec']),v,r=>run(()=>Promise.all(l.filter(t=>r[t.id]>0).map(t=>db.doc('titres/'+t.id).update({price:r[t.id],priceAt:today(),man:true}))),'Cours à jour'))},
  cl(b){cl=b.dataset.v;renderB()},
  depart(){if(cr())return form('Cryptos pas encore détaillées',[['t','Valeur de toutes les cryptos déjà détenues (€)','num']],{t:S.cryptoTot||null},r=>saveSet({cryptoTot:r.t||0}));form('Titres pas encore détaillés',[['titresTot','Valeur de tous les titres déjà détenus (€)','num']],{titresTot:S.titresTot||null},r=>saveSet({titresTot:r.titresTot||0}))},
  coller(){form('Coller mes lignes',[['txt',cr()?'Une crypto par ligne : nom ; quantité ; prix d’achat ; cours':'Une action par ligne : nom ; quantité ; prix d’achat ; cours ; dividende annuel','area']],{},async r=>{
    const l=r.txt.split('\n').map(x=>x.trim()).filter(Boolean).map(x=>x.split(/[;\t]/).map(y=>y.trim())),bad=l.findIndex(c=>!c[0]||!(dec(c[1])>0)||!(dec(c[2])>0));
    if(!l.length)return'Colle au moins une ligne.';if(bad>=0)return`Ligne ${bad+1} à corriger. Exemple : ${cr()?'Solana ; 1,5 ; 120 ; 130':'Nestlé ; 5 ; 90 ; 92,50 ; 3'}`;
    return run(async()=>{const n=Date.now(),d=today();for(let i=0;i<l.length;i++){const c=l[i],id=await majTitre(c[0],dec(c[3])>0?dec(c[3]):dec(c[2]),d,c[4]?dec(c[4]):null);await db.doc('ordres/x'+(n+i)).set({titre:id,type:'depart',qty:dec(c[1]),price:dec(c[2]),fees:0,date:d,at:n+i,acc:courtier()?.id||''})}},l.length+' ligne(s) ajoutée(s)')})},
  undo(){$('toast').hidden=true;undo?.()},
  cat(b){cat=b.dataset.v;chips();keep()}
};
function opForm(o,isNew){const a=o.type==='achat',f=[['amount','Montant','num'],['cur','Devise','sel',CO],['label','Détail','text']];
  if(a)f.push(['cat','Catégorie','sel',CATS.map(c=>`<option>${c}</option>`).join('')],['from','Payé avec','sel',accOpts()]);
  else f.push(['from','Part de','sel',accOpts('Aucun (entrée d’argent)')],['to','Va vers','sel',accOpts('Aucun compte')]);
  f.push(['date','Date','date']);
  form(isNew?'Virement ou entrée d’argent':'Modifier',f,o,r=>{if(!(r.amount>0)||!r.date)return'Il faut un montant et une date.';if(r.date>today())return'La date ne peut pas être dans le futur.';if(!a&&!r.from&&!r.to)return'Choisis au moins un compte.';if(!a&&r.from===r.to)return'Choisis deux comptes différents.';
    const type=a?'achat':!r.from?'revenu':r.to?'virement':'mensuel';
    return run(()=>db.doc('operations/'+(o.id||'o'+Date.now())).set({...strip(o),...r,type,at:o.at||Date.now(),rate:o.rate||rate()}),'Enregistré')},!isNew&&(()=>{const r=R.find(x=>regle(x)?.op===o.id),k=o.id.replace(/^fv?-/,'');if(/^fv?-/.test(o.id)&&FA.find(x=>x.id===k)?.paye)return annulF(k);if(o.id.startsWith('pv-')&&PL.some(p=>p.lot===o.id))return annulV(o.id);return r?annuler(r):remove('operations',o,'Supprimé')()}))}
const chips=()=>$('q-cat').innerHTML=CATS.map(c=>`<button type="button" data-act="cat" data-v="${c}" aria-pressed="${c===cat}">${c}</button>`).join('');
const Q=['q-amt','q-cur','q-acc','q-date','q-lab'],keep=()=>window.__stock?.hot?.snapshot(()=>({q:Object.fromEntries(Q.map(i=>[i,$(i).value])),cat,month}));
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b)act[b.dataset.act](b)});
$('b-rng').addEventListener('input',e=>{glisse=true;$('b-butv').textContent=E(+e.target.value,0)});$('b-rng').addEventListener('change',async e=>{const v=+e.target.value;await saveSet({but:v});glisse=false;render()});$('b-tri').addEventListener('change',e=>saveSet({tri:e.target.value}));$('find').addEventListener('input',renderOps);$('quick').addEventListener('input',keep);
$('q-acc').addEventListener('change',()=>{const a=acc($('q-acc').value);if(a)$('q-cur').value=a.cur});
let busy=false;
$('quick').addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const n=num($('q-amt').value),from=$('q-acc').value,d=$('q-date').value||today();
  if(!(n>0))return toast('Écris un montant, par exemple 12,50.');if(!from)return toast('Ajoute d’abord un compte.');if(d>today())return toast('La date ne peut pas être dans le futur.');
  busy=true;const id='operations/o'+Date.now();
  if(await run(()=>db.doc(id).set({type:'achat',amount:n,cur:$('q-cur').value,cat,label:$('q-lab').value.trim(),from,date:d,at:Date.now(),rate:rate()}),'Achat ajouté',()=>run(()=>db.doc(id).delete(),'Achat retiré'))){$('q-amt').value='';$('q-lab').value='';$('q-date').value='';keep()}
  busy=false});
let view='vue',avant='vue';const TIT={vue:'Aujourd’hui',comptes:'Comptes',achats:'Achats',bourse:'Bourse',mensuel:'À payer',bilan:'Bilan',reglages:'Réglages'};
function vers(v){if(view===v)view=avant;else{if(view!=='reglages'&&view!=='bilan')avant=view;view=v}route()}
$('bl-k').addEventListener('change',e=>{bk=e.target.value;renderBilan()});for(const k of['a','b'])$('bl-'+k).addEventListener('change',e=>{bd[k]=e.target.value;renderBilan()});
/* Mode discret : 1 = montants, 2 = noms, 3 = les deux. Seul le texte affiché change, jamais les données. */
const vrai=new WeakMap(),PTS='••••',HORS='nav,#top,#ong,#q-cat,main h2,script,style';let nomsK='',nomsX=null;
function nomsRe(){const l=[...new Set([...A.flatMap(a=>[a.name,a.note]),...R.map(r=>r.label),...FA.map(f=>f.label),...PV.map(v=>v.label),...T.map(t=>t.name),...P.map(p=>p.name),...DV.map(d=>nomD(d))].map(x=>String(x||'').trim()).filter(x=>x.length>1))].sort((x,y)=>y.length-x.length),k=l.join('\n');
  if(k!==nomsK){nomsK=k;nomsX=l.length?new RegExp('(^|[^\\p{L}\\p{N}])('+l.map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')(?![\\p{L}\\p{N}])','gu'):null}return nomsX}
const cacheM=x=>x.split(/(1\s€\s=\s[\d,]+\sCHF)/).map((p,i)=>i%2?p:p.replace(/[−+-]?\d[\d\s.,’']*(€|CHF|%)/g,PTS).replace(/\d[\d\s.,]*×/g,PTS+' ×').replace(/(^|[^\d.,])\d+[.,]\d{2}(?![\d.,]\d|\d)/g,'$1'+PTS)).join('');
function masque(n,d){const x=n.nodeValue,e=n.parentElement;if(!x||!x.trim()||!e||e.closest(HORS)||e.tagName==='OPTION'&&!e.hasAttribute('value'))return;
  let y=x;if(d&2){const q=nomsRe();y=e.closest('[data-act=op] b')?PTS+'••':q?y.replace(q,'$1'+PTS+'••'):y}if(d&1)y=cacheM(y);if(y!==x){vrai.set(n,[x,y]);n.nodeValue=y}}
const textes=(r,f)=>{if(r.nodeType===3)return f(r);if(r.nodeType!==1)return;const w=document.createTreeWalker(r,4),l=[];while(w.nextNode())l.push(w.currentNode);l.forEach(f)};
const veille=new MutationObserver(l=>{const d=S.disc||0;if(!d)return;for(const x of l){if(x.type==='characterData')masque(x.target,d);else x.addedNodes.forEach(n=>n.isConnected&&textes(n,t=>masque(t,d)))}veille.takeRecords()});
veille.observe(document.body,{childList:true,subtree:true,characterData:true});
let discA=0;function discret(){const d=S.disc||0;document.querySelectorAll('#oeil button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.v===d));if(d===discA)return;discA=d;document.documentElement.classList.toggle('d1',!!(d&1));document.documentElement.classList.toggle('d2',!!(d&2));
  textes(document.body,n=>{const v=vrai.get(n);if(v&&n.nodeValue===v[1])n.nodeValue=v[0]});if(d)textes(document.body,n=>masque(n,d));veille.takeRecords()}
const haut=()=>{const e=$('sonde').offsetHeight,r=document.documentElement.style;r.setProperty('--tt',e+'px');r.setProperty('--hh',(e+94)+'px')};
new ResizeObserver(haut).observe($('sonde'));haut();addEventListener('resize',()=>{haut();renderBilan()});
/* Glisser à gauche ou à droite pour changer de page */
{const TP=['vue','comptes','achats','bourse','mensuel','bilan'],mn=$('app'),calme=matchMedia('(prefers-reduced-motion:reduce)').matches;let tc=null,anim=false;
const pose=(x,ms)=>{mn.style.transition=ms&&!calme?`transform ${ms}ms ease-out`:'none';mn.style.transform=x?`translateX(${x}px)`:''},pages=()=>TP.filter(p=>p!=='bourse'||S.bourse),vois=dx=>{const l=pages();return l[l.indexOf(view)+(dx<0?1:-1)]};
document.addEventListener('touchstart',e=>{if(tc?.on)pose(0,150);tc=null;if(anim||e.touches.length>1||$('dlg').open||!pages().includes(view)||e.target.closest('input[type=range],svg.courbe,select,textarea')||e.target===document.activeElement&&e.target.matches('input'))return;const t=e.touches[0];tc={x:t.clientX,y:t.clientY,t:Date.now(),on:false,dx:0}},{passive:true});
document.addEventListener('touchmove',e=>{if(!tc)return;const t=e.touches[0],dx=t.clientX-tc.x,dy=t.clientY-tc.y;if(!tc.on){if(Math.abs(dx)<12&&Math.abs(dy)<12)return;if(Math.abs(dx)<1.5*Math.abs(dy)){tc=null;return}tc.on=true}if(e.cancelable)e.preventDefault();tc.dx=dx;pose(vois(dx)?dx:dx*.2)},{passive:false});
const fin=ok=>{const c=tc;tc=null;if(!c?.on)return;const n=vois(c.dx),a=Math.abs(c.dx);if(!ok||!n||!(a>90||a>35&&Date.now()-c.t<260))return pose(0,180);
  anim=true;const s=c.dx<0?-1:1,W=innerWidth;pose(s*W,130);setTimeout(()=>{view=n;route();pose(-s*W*.5);mn.offsetWidth;pose(0.001,170);setTimeout(()=>{pose(0);anim=false},calme?0:180)},calme?0:130)};
document.addEventListener('touchend',()=>fin(true));document.addEventListener('touchcancel',()=>fin(false))}
function route(){const v=view;$('tit').textContent=TIT[v];$('bil').setAttribute('aria-pressed',v==='bilan');$('gear').setAttribute('aria-pressed',v==='reglages');for(const s of document.querySelectorAll('main>section'))s.hidden=s.id!=='v-'+v;for(const a of document.querySelectorAll('nav a'))a.hash==='#'+v?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');scrollTo(0,0);renderBilan()}
window.__form=form;window.__dit=t=>{toast(t);return 1};window.__restaure=r=>{confRest(r);return 1};
window.__aller=p=>{if($('app').hidden)return 0;if($('dlg').open)$('dlg').close();const o={mensuel:'reg',factures:'fac',credits:'cre'}[p];if(o)ong=o;view=o?'mensuel':'vue';route();renderPay();if(p==='achat'){scrollTo(0,$('quick').getBoundingClientRect().top+scrollY-$('top').offsetHeight-44);$('q-amt').focus({preventScroll:true})}return 1};
window.__noter=o=>{const l=Object.values(o);toast(l.length===1?`Achat du raccourci ajouté : ${fmt(l[0].amount,l[0].cur)}`:`${l.length} achats du raccourci ajoutés`)};
document.querySelector('nav').addEventListener('click',e=>{const a=e.target.closest('a');if(a){e.preventDefault();view=a.hash.slice(1);route()}});document.addEventListener('visibilitychange',()=>{if(!document.hidden)render()});let jour=today();setInterval(()=>{if(today()!==jour){jour=today();render()}},30000);
async function start(d){
  if(d?.cat)cat=d.cat;if(d?.month)month=d.month;chips();route();
  const back=()=>{for(const i of Q)if(d?.q?.[i])$(i).value=d.q[i]};back();
  const slow=setTimeout(()=>{$('msg').hidden=false;$('msg').textContent='Tes données ne répondent pas encore. Elles s’afficheront dès que la connexion revient.'},10000);
  db=await window.__stock?.use?.('db');
  if(!db){clearTimeout(slow);$('msg').textContent='Tes données ne sont pas accessibles ici. Ferme puis rouvre l’app.';return}
  const fail=()=>{clearTimeout(slow);$('msg').hidden=false;$('msg').textContent='La connexion aux données s’est arrêtée. Ferme puis rouvre la page.'};
  const on=(k,s)=>{if(!s.metadata.fromCache)got[k]=true;if(got.a&&got.o&&got.r&&got.s)clearTimeout(slow);const first=$('app').hidden;render();if(first&&!$('app').hidden){back();if(!d?.q?.['q-cur']){const a=acc($('q-acc').value);if(a)$('q-cur').value=a.cur}}};
  const list=s=>s.docs.map(x=>({...x.data(),id:x.id}));
  db.collection('comptes').onSnapshot(s=>{const vide=!A.length;A=list(s).sort((x,y)=>(x.order||0)-(y.order||0));on('a',s);if(vide&&A.length){const a=acc($('q-acc').value)||A[0];$('q-cur').value=a.cur}},fail);
  db.collection('operations').orderBy('at','desc').limit(1000).onSnapshot(s=>{O=list(s);on('o',s)},fail);
  db.collection('mensuels').onSnapshot(s=>{R=list(s);on('r',s)},fail);
  db.collection('titres').onSnapshot(s=>{T=list(s);on('t',s)},fail);
  db.collection('ordres').onSnapshot(s=>{X=list(s);on('x',s)},fail);
  db.collection('prevus').onSnapshot(s=>{P=list(s);on('p',s)},fail);
  db.collection('factures').onSnapshot(s=>{FA=list(s);on('f',s)},fail);
  db.collection('provisions').onSnapshot(s=>{PV=list(s).sort((x,y)=>(x.order||0)-(y.order||0));on('v',s)},fail);
  db.collection('pmvts').onSnapshot(s=>{PL=list(s);on('m',s)},fail);
  db.collection('dividendes').onSnapshot(s=>{DV=list(s);on('d',s)},fail);
  db.collection('releves').onSnapshot(s=>{RL=list(s);on('l',s)},fail);
  db.doc('config/main').onSnapshot(s=>{S=s.data()||{};on('s',s)},fail);
}
window.__stock?.hot?.ready?window.__stock.hot.ready(start):start(window.__stock?.hot?.data);
}

debut();
