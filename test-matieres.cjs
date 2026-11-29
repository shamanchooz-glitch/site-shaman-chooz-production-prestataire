// Tests des 119 moteurs de matières. Usage : node test-matieres.cjs [shaman-moteurs.js] [conversations_par_matiere]
// Vérifie : structure des données, capacité >= 100 milliards par matière, détection de chaque matière et de chaque chapitre,
// absence de faux positifs sur la vie courante, puis simulation de masse (aucune erreur, aucun hors-sujet, aucun doublon consécutif).
const fs = require('fs'), path = require('path'), vm = require('vm');
const lex = JSON.parse(fs.readFileSync(path.join(__dirname, 'shaman-lexicon.json'), 'utf8'));
const mat = JSON.parse(fs.readFileSync(path.join(__dirname, 'shaman-matieres.json'), 'utf8'));
lex.moteurs.domaines = lex.moteurs.domaines.filter((d) => d.id !== 'COURS');
lex.moteurs.domaines.push(mat.domaine);
lex.moteurs.matieres = mat.matieres;
const fichier = path.resolve(process.argv[2] || path.join(__dirname, 'shaman-moteurs.js'));
const parMatiere = parseInt(process.argv[3] || '1000', 10);
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync(fichier, 'utf8'), { filename: fichier });
const M = globalThis.ShamanMoteursJS, norm = M._internes.norm;
let fails = 0, n = 0;
const ok = (c, m, d) => { n++; console.log((c ? 'OK   ' : 'FAIL ') + m + (!c && d ? '\n       ' + String(d).slice(0, 600) : '')); if (!c) fails++; };
const BLOCS = ['OUVERTURE', 'EMPATHIE', 'INFORMATION', 'CONSEIL', 'ACTION', 'ENCOURAGEMENT', 'QUESTION', 'CLOTURE'];
const mk = (seed) => M.create(lex.moteurs, { seed: seed || 7 });

/* ---------- 1. structure ---------- */
const ids = mat.matieres.map((m) => m.id);
ok(mat.matieres.length === 119 && new Set(ids).size === 119, '119 matières distinctes', mat.matieres.length);
const cours = JSON.parse(fs.readFileSync(path.join(__dirname, 'shaman-cours.json'), 'utf8'));
const chapitres = mat.matieres.reduce((a, m) => a.concat(m.chapitres.filter((c) => !/\|general$/.test(c.id))), []);
ok(chapitres.length === Object.keys(cours).length && chapitres.every((c) => cours[c.id]), 'chaque cours de shaman-cours.json a son chapitre dans sa matière', chapitres.length);
ok(mat.matieres.every((m) => m.chapitres.some((c) => c.id === m.id + '|general')), 'chaque matière a son thème général');
ok(BLOCS.every((b) => mat.domaine.blocs[b] && mat.domaine.blocs[b].length === 25 && new Set(mat.domaine.blocs[b]).size === 25), '8 blocs × 25 variantes distinctes');
const sansConseil = mat.matieres.reduce((a, m) => a.concat(m.chapitres.filter((c) => !c.conseils.length).map((c) => c.id)), []);
ok(sansConseil.length === 0, 'tous les chapitres ont du contenu de cours', sansConseil.join(' ; '));
const o0 = mk();
const st = o0.stats().moteurs.COURS;
const cap = 25 ** 8;
ok(st.matieres === 119 && st.combinaisons === 119 * cap, '119 moteurs, chacun ' + cap.toLocaleString('fr-FR') + ' réponses complètes (≥ 100 milliards) ; total ' + st.combinaisons.toLocaleString('fr-FR'), JSON.stringify(st));
ok(cap >= 1e11, 'capacité par matière ≥ 100 milliards');
const parasites = [];
mat.matieres.forEach((m) => m.chapitres.forEach((c) => c.conseils.concat(c.actions, [c.libelle]).forEach((t) => { if (/[{}\[\]]/.test(t) || /<[^<>|]*>/.test(t) || (t.match(/<[^<>|]*\|[^<>|]*>/g) || []).join('') !== (t.match(/<[^<>]*>/g) || []).join('')) parasites.push(c.id + ' : ' + t); })));
ok(parasites.length === 0, 'aucun caractère de gabarit parasite dans les données', parasites.slice(0, 5).join('\n       '));

/* ---------- 2. détection de chaque matière et de chaque chapitre ---------- */
const eleves = {};
let mauvaisMat = [], mauvaisCh = [];
const etiq = (c) => { const r = /^<ton\|votre> (?:chapitre|cours) d(?:e |')(.+)$/.exec(c.libelle); return r ? r[1] : c.id.split('|')[1]; };
mat.matieres.forEach((m, i) => {
  const o = mk(100 + i);
  const r = o.traiter('d' + i, 'Je voudrais un cours de ' + norm(m.nom));
  if (!(r.domaine === 'COURS' && r.theme && r.theme.split('|')[0] === m.id)) mauvaisMat.push(m.id + ' -> ' + r.domaine + '/' + r.theme);
  m.chapitres.filter((c) => !/\|general$/.test(c.id)).forEach((c, j) => {
    const o2 = mk(500 + i * 10 + j);
    const r2 = o2.traiter('e', 'Explique-moi le chapitre ' + etiq(c) + ' du cours de ' + norm(m.nom));
    if (!(r2.domaine === 'COURS' && r2.theme === c.id)) mauvaisCh.push(c.id + ' -> ' + r2.domaine + '/' + r2.theme);
  });
});
ok(mauvaisMat.length === 0, 'chaque matière est reconnue par son nom (119/119)', mauvaisMat.join('\n       '));
ok(mauvaisCh.length === 0, 'chaque chapitre est reconnu (357/357)', mauvaisCh.slice(0, 12).join('\n       ') + (mauvaisCh.length > 12 ? '\n       … ' + mauvaisCh.length + ' au total' : ''));

/* ---------- 3. pas de faux positifs ---------- */
const vie = ["Mon patron me met la pression", "Je prépare un entretien d'embauche demain", "Raconte-moi une histoire", "Je suis au chômage depuis 3 mois",
  "Je cherche un emploi de nounou", "Comment financer mon projet ?", "Mon mari et moi nous disputons souvent", "J'ai besoin d'un logement à Abidjan",
  "Combien coûte votre service de placement ?", "Je cherche une servante pour ma famille", "Mon enfant a de la fièvre", "Quel temps fait-il demain ?",
  "Je veux créer ma boutique en ligne", "Mon voisin fait trop de bruit", "Je veux apprendre à cuisiner", "Bonjour, comment ça va ?",
  "Je voudrais un conseil pour mon CV", "Je cherche un agent de sécurité", "Mon salaire est en retard", "Comment gérer le stress au travail ?"];
const faux = [];
vie.forEach((msg, i) => { const r = mk(900 + i).traiter('v', msg); if (r.domaine === 'COURS') faux.push(msg + ' -> ' + r.theme); });
ok(faux.length === 0, 'aucune phrase de vie courante / de l\'agence ne part dans les cours (' + vie.length + ' phrases)', faux.join('\n       '));

/* ---------- 4. conversation suivie : le sujet reste verrouillé ---------- */
{
  const o = mk(3), p = 'conv';
  const a = o.traiter(p, 'Explique-moi la dérivation en analyse mathématique');
  const b = o.traiter(p, 'suite'), c = o.traiter(p, 'donne un exemple'), d = o.traiter(p, 'et pour l\'intégration ?'), e = o.traiter(p, 'merci beaucoup');
  ok(a.domaine === 'COURS' && b.domaine === 'COURS' && c.domaine === 'COURS' && /^analyse mathematique\|/.test(b.theme) && /^analyse mathematique\|/.test(c.theme), 'la suite du cours reste dans la matière');
  ok(d.theme === 'analyse mathematique|integration', 'changement de chapitre dans la même matière', d.theme);
  ok(e.parties.length >= 1, 'remerciement : réponse polie');
}
{
  const o = mk(4), p = 'tv';
  const a = o.traiter(p, 'Explique-moi la dérivation'), b = o.traiter(p, 'Et en droit civil, la responsabilité civile ?');
  ok(b.domaine === 'COURS' && /^droit civil\|/.test(b.theme), 'changement de matière en cours de conversation', b.domaine + '/' + b.theme);
}

/* ---------- 5. simulation de masse ---------- */
const RELANCES = ['suite', 'donne un exemple', 'je ne comprends pas', 'explique plus en détail', 'quiz', 'continue', 'résume'];
const exemplesHs = [];
let msgs = 0, erreurs = [], marqueurs = 0, longs = 0, doublons = 0, horsSujet = 0, sansReponse = 0, total = 0;
const t0 = Date.now();
mat.matieres.forEach((m, i) => {
  const o = mk(2000 + i);
  const chs = m.chapitres.filter((c) => !/\|general$/.test(c.id));
  for (let k = 0; k < parMatiere; ) {
    const p = 'sim' + i + '_' + k; let derniere = null;
    for (let t = 0; t < 8 && k < parMatiere; t++, k++) {
      let msg;
      if (t === 0) msg = 'Explique-moi ' + norm(m.nom);
      else if (t === 3) msg = 'Et pour ' + etiq(chs[(k + t) % chs.length]) + ' en ' + norm(m.nom) + ' ?';
      else msg = RELANCES[(i + k + t) % RELANCES.length];
      let r;
      try { r = o.traiter(p, msg); } catch (e) { erreurs.push(m.id + ' : ' + msg + ' : ' + e.message); continue; }
      msgs++;
      const texte = (r.parties || []).join(' ');
      if (!r.parties || !r.parties.length) { sansReponse++; continue; }
      if (/[{}<>\[\]|]/.test(texte)) marqueurs++;
      if (r.parties.length > 3 || r.parties.some((x) => x.length > 160)) longs++;
      if (derniere !== null && derniere === texte) doublons++;
      derniere = texte;
      if (r.type === 'MOTEUR' && r.domaine === 'COURS' && r.theme && r.theme.split('|')[0] !== m.id && t !== 3 && t !== 0) { horsSujet++; if (exemplesHs.length < 8) exemplesHs.push(m.id + ' / « ' + msg + ' » -> ' + r.theme); }
      else if (r.type === 'MOTEUR' && t === 0 && !(r.domaine === 'COURS' && r.theme && r.theme.split('|')[0] === m.id)) { horsSujet++; if (exemplesHs.length < 8) exemplesHs.push(m.id + ' / « ' + msg + ' » -> ' + r.domaine); }
      else if (r.type !== 'MOTEUR' && t === 0) { horsSujet++; if (exemplesHs.length < 8) exemplesHs.push(m.id + ' / « ' + msg + ' » -> ' + r.type); }
    }
    o.oublier(p);
  }
});
console.log('       ' + msgs.toLocaleString('fr-FR') + ' messages simulés en ' + Math.round((Date.now() - t0) / 1000) + ' s');
ok(erreurs.length === 0, 'simulation : aucune exception', erreurs.slice(0, 5).join('\n       '));
ok(sansReponse === 0, 'simulation : toujours une réponse', sansReponse);
ok(marqueurs === 0, 'simulation : aucun marqueur de gabarit visible', marqueurs);
ok(longs === 0, 'simulation : jamais plus de 3 SMS de 160 caractères', longs);
ok(doublons === 0, 'simulation : jamais deux réponses identiques de suite', doublons);
ok(horsSujet === 0, 'simulation : aucun hors-sujet (la matière demandée reste la matière traitée)', horsSujet + '\n       ' + exemplesHs.join('\n       '));

console.log('\n' + (n - fails) + '/' + n + ' vérifications réussies');
process.exit(fails ? 1 : 0);
