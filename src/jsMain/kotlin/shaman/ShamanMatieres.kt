package shaman.moteurs

// ============================================================================
// Moteurs de matières universitaires : 119 moteurs (un par matière), regroupés derrière le domaine COURS.
//   - MatiereMoteur : un moteur complet (chapitres + 8 blocs × 25 variantes = 152 587 890 625 réponses complètes) ;
//   - CoursMoteur   : le moteur du domaine COURS ; il choisit la matière d'après le message (ou la conversation en cours)
//                     puis laisse la matière répondre. Même algorithme que MoteurCours dans shaman-moteurs.js.
// Données : shaman-matieres.json (domaine « COURS » + liste des matières), fusionnées dans le lexique par shaman-chatbot.js.
// ============================================================================

import kotlin.math.ln
import kotlin.math.pow
import kotlin.random.Random

/** Une matière : identifiant (clé de shaman-cours.json), nom affiché, lot, mots-clés et chapitres (+ thème général « id|general »). */
class DonneesMatiere(
    val id: String, val nom: String, val lot: String, val mots: String,
    val chapitres: List<DonneesTheme>
)

/** Données du domaine COURS vues par le moteur global : tous les chapitres de toutes les matières. */
internal fun agregerCours(d: DonneesDomaine, matieres: List<DonneesMatiere>): DonneesDomaine {
    val themes = ArrayList<DonneesTheme>()
    for (m in matieres) themes.addAll(m.chapitres)
    return DonneesDomaine(d.id, d.mots, themes, d.blocs)
}

/** Le moteur d'une matière : ses chapitres, ses mots-clés, ses 8 blocs de 25 variantes. */
class MatiereMoteur(
    val matiere: DonneesMatiere,
    cue: String,
    blocs: Map<BlocType, List<String>>,
    hasard: Random
) : MoteurThematique(
    Domaine.COURS,
    DonneesDomaine(Domaine.COURS.name, matiere.mots + ", " + cue, matiere.chapitres, blocs),
    hasard
) {
    /** Mots-clés propres à la matière (sans les mots de cours génériques). */
    val motsMatiere: List<String> = Texte.liste(matiere.mots)

    /** Le nom de la matière : suffit à la désigner quand un mot de cours l'accompagne. */
    val motsNom: List<String> = Texte.liste(matiere.nom)
    val nomMulti: Boolean = matiere.nom.contains(' ')

    /** Thème de repli : vue d'ensemble de la matière. */
    val general: String = matiere.id + "|general"
}

/**
 * Le moteur du domaine COURS. Une matière est retenue si :
 *  - le message la nomme (mot-clé de la matière, ou son nom avec un mot de cours : « cours », « chapitre », « explique »…) ;
 *  - ou si la conversation est déjà dans cette matière ;
 *  - ou si un chapitre est reconnu avec un mot de cours.
 * Sinon la confiance est 0 : une phrase de la vie courante ne part jamais dans un cours.
 */
class CoursMoteur(
    d: DonneesDomaine,
    hasard: Random,
    donneesMatieres: List<DonneesMatiere>
) : MoteurThematique(Domaine.COURS, agregerCours(d, donneesMatieres), hasard) {

    val matieres: List<MatiereMoteur> = donneesMatieres.map { MatiereMoteur(it, d.mots, d.blocs, hasard) }
    private val cue: List<String> = Texte.liste(d.mots)
    private val parId: Map<String, MatiereMoteur> = matieres.associateBy { it.matiere.id }
    private val etiquetteRe = Regex("^<ton\\|votre> (?:chapitre|cours) d(?:e |')(.+)$")

    fun nombreMatieres(): Int = matieres.size

    private fun matiereDe(themeId: String?): MatiereMoteur? {
        if (themeId == null) return null
        val i = themeId.indexOf('|')
        if (i <= 0) return null
        return parId[themeId.substring(0, i)]
    }

    override fun evaluer(jetons: List<Jeton>, norm: String, themeVerrouille: String?): Intention {
        val verrou = matiereDe(themeVerrouille)
        val cueVu = Texte.chercher(cue, jetons, norm).isNotEmpty()
        var meilleure: Intention? = null
        var meilleureMatiere: MatiereMoteur? = null
        var meilleurScore = 0.0
        for (m in matieres) {
            val estVerrou = m === verrou
            val nomVu = cueVu && Texte.chercher(m.motsNom, jetons, norm).isNotEmpty()
            val matVu = nomVu || Texte.chercher(m.motsMatiere, jetons, norm).isNotEmpty()
            if (!matVu && !estVerrou && !cueVu) continue
            var ev = m.evaluer(jetons, norm, if (estVerrou) themeVerrouille else null)
            if (!matVu && !estVerrou && ev.theme == null) continue
            // matière nommée, ou chapitre reconnu dans la matière en cours : +1 point de confiance
            val bonus = if (matVu || (estVerrou && ev.confiance > 0.0)) 1.0 else 0.0
            if (bonus > 0.0) {
                val points = if (ev.confiance >= 1.0) 30.0 else -ln(1.0 - ev.confiance) / ln(2.0)
                ev = ev.copy(confiance = 1.0 - 0.5.pow(points + 1.0))
            }
            val score = ev.confiance + bonus + (if (nomVu) (if (m.nomMulti) 2.0 else 1.0) else 0.0)
            if (meilleure == null || score > meilleurScore + 1e-9 || (estVerrou && score >= meilleurScore - 1e-9)) {
                meilleure = ev
                meilleureMatiere = m
                meilleurScore = score
            }
        }
        val b = meilleure ?: return Intention(Domaine.COURS, null, 0.0, emptyList())
        val theme = b.theme ?: meilleureMatiere?.general
        // les mots de cours (« explique », « chapitre »…) ne sont pas des éléments concrets du sujet
        val elements = b.elements.filter { e -> Texte.chercher(cue, Texte.jetons(e), Texte.normaliser(e)).isEmpty() }
        return b.copy(theme = theme, elements = elements)
    }

    /** Libellé court du chapitre (« dérivation », « analyse mathématique »…), tiré du gabarit « <ton|votre> chapitre de … ». */
    private fun etiquette(themeId: String?): String {
        val t = themeDe(themeId) ?: return ""
        val r = etiquetteRe.find(t.libelle) ?: return ""
        return r.groupValues[1]
    }

    override fun repondre(message: String, contexte: Contexte): ReponseSms {
        val jetons = Texte.jetons(message)
        val ev = evaluer(jetons, Texte.normaliser(message), contexte.theme)
        val m = matiereDe(ev.theme) ?: return super.repondre(message, contexte)
        var els: List<String> = if (contexte.elements.isNotEmpty()) contexte.elements else ev.elements
        if (els.isEmpty()) {
            val e = etiquette(ev.theme)
            if (e.isNotEmpty()) els = listOf(e)
        }
        return m.repondre(message, contexte.copy(theme = ev.theme, elements = els))
    }

    /** Somme des capacités des matières : chaque matière peut assembler 25^8 = 152 587 890 625 réponses complètes. */
    override fun nombreCombinaisons(): Long {
        var total = 0L
        for (m in matieres) total += m.nombreCombinaisons()
        return total
    }
}
