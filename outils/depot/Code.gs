/**
 * Dépôts du guide « Composer un écosystème de ressources »
 *
 * Reçoit les dépôts envoyés depuis la page « Déposer » du guide web, sans que la personne ait besoin d'un compte,
 * et les range dans un dossier privé du Google Drive du propriétaire de ce script.
 * Chaque dépôt = un sous-dossier (date · nature · prénom) avec une fiche « description.txt » et les fichiers joints ;
 * le propriétaire reçoit un courriel à chaque dépôt.
 *
 * Déploiement : Déployer > Nouveau déploiement > Application Web ;
 *   Exécuter en tant que : Moi ; Qui a accès : Tout le monde.
 * Puis copier l'URL qui se termine par /exec dans la constante DEPOT_URL du guide (index.html).
 */
const DOSSIER = 'Bibliothèques IA — dépôts du guide web';
const MAX_FICHIERS = 3;
const MAX_OCTETS = 8 * 1024 * 1024;   // par fichier
const MAX_PAR_HEURE = 30;             // garde-fou contre les envois en masse
const EXTENSIONS = ['pdf', 'doc', 'docx', 'odt', 'rtf', 'txt', 'ppt', 'pptx', 'odp', 'xls', 'xlsx', 'ods', 'jpg', 'jpeg', 'png'];
const NATURES = {
  document: 'Document à transformer en modèle',
  modele: 'Modèle rempli ou adapté',
  idee: 'Idée de modèle'
};

function doGet() {
  return ContentService.createTextOutput('Service de dépôt du guide « Composer un écosystème de ressources » : en service.');
}

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.site) return reponse(true);   // champ piège rempli : envoi automatique, rien n'est gardé
    if (!NATURES[d.nature]) return reponse(false, 'Choisissez ce que vous déposez.');
    const texte = String(d.description || '').trim();
    if (texte.length < 20 || texte.length > 5000) return reponse(false, 'Décrivez votre dépôt en quelques lignes (20 à 5000 caractères).');
    if (!(d.droits && d.eleves && d.licence)) return reponse(false, 'Cochez les trois engagements.');
    const fichiers = Array.isArray(d.fichiers) ? d.fichiers : [];
    if (fichiers.length > MAX_FICHIERS) return reponse(false, 'Trois fichiers au plus.');
    if (d.nature !== 'idee' && !fichiers.length) return reponse(false, 'Joignez au moins un fichier.');
    const blobs = [];
    for (const f of fichiers) {
      const nom = propre(f.nom, 'fichier');
      const ext = (nom.split('.').pop() || '').toLowerCase();
      if (EXTENSIONS.indexOf(ext) < 0) return reponse(false, 'Format non accepté : ' + nom);
      const octets = Utilities.base64Decode(String(f.data || ''));
      if (!octets.length || octets.length > MAX_OCTETS) return reponse(false, 'Fichier vide ou trop lourd (8 Mo au plus) : ' + nom);
      const type = /^[\w.+-]+\/[\w.+-]+$/.test(String(f.type || '')) ? f.type : 'application/octet-stream';
      blobs.push(Utilities.newBlob(octets, type, nom));
    }
    if (!compter()) return reponse(false, 'Le service reçoit beaucoup de dépôts en ce moment : réessayez dans une heure, ou écrivez à l’auteur.');

    const quand = Utilities.formatDate(new Date(), 'Europe/Zurich', 'yyyy-MM-dd HH.mm');
    const qui = propre(String(d.nom || '').slice(0, 60), '');
    const courriel = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(d.courriel || '')) ? String(d.courriel).slice(0, 120) : '';
    const sous = racine().createFolder(quand + ' · ' + NATURES[d.nature] + (qui ? ' · ' + qui : ''));
    const fiche = [
      'Nature : ' + NATURES[d.nature],
      'Date : ' + quand,
      'Prénom ou initiales : ' + (qui || '—'),
      'Adresse e-mail : ' + (courriel || '—'),
      'Page d’origine : ' + String(d.page || '—').slice(0, 300),
      '',
      'Description :',
      texte,
      '',
      'Engagements cochés : droit de partager le document ; aucune donnée d’élève identifiable ; licence CC BY-NC-SA 4.0 si le dépôt est retenu.',
      'Fichiers : ' + (blobs.map(b => b.getName()).join(', ') || 'aucun')
    ].join('\n');
    sous.createFile('description.txt', fiche, MimeType.PLAIN_TEXT);
    blobs.forEach(b => sous.createFile(b));
    try {
      MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Bibliothèques IA : nouveau dépôt — ' + NATURES[d.nature],
        fiche + '\n\nDossier du dépôt : ' + sous.getUrl());
    } catch (x) { /* le dépôt est enregistré même si le courriel échoue */ }
    return reponse(true);
  } catch (x) {
    return reponse(false, 'Le dépôt n’a pas pu être enregistré. Réessayez, ou envoyez-le par courriel.');
  }
}

function reponse(ok, message) {
  return ContentService.createTextOutput(JSON.stringify({ok: ok, message: message || ''}))
    .setMimeType(ContentService.MimeType.JSON);
}

function propre(s, defaut) {
  const t = String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^[.\s]+/, '').trim().slice(0, 120);
  return t || defaut;
}

function compter() {
  const verrou = LockService.getScriptLock();
  verrou.waitLock(20000);
  try {
    const cache = CacheService.getScriptCache();
    const n = Number(cache.get('depots') || 0);
    if (n >= MAX_PAR_HEURE) return false;
    cache.put('depots', String(n + 1), 3600);
    return true;
  } finally {
    verrou.releaseLock();
  }
}

function racine() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('dossier');
  if (id) { try { return DriveApp.getFolderById(id); } catch (x) {} }
  const dossier = DriveApp.createFolder(DOSSIER);
  props.setProperty('dossier', dossier.getId());
  return dossier;
}

/** À lancer une fois depuis l'éditeur (bouton Exécuter) : crée le dossier et déclenche l'autorisation. */
function preparer() {
  const dossier = racine();
  Logger.log('Dossier des dépôts : ' + dossier.getUrl());
  MailApp.getRemainingDailyQuota();
}
