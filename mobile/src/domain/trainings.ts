/**
 * Formations audio (module 10). Les leçons sont livrées avec l'application : elles
 * s'écoutent sans internet. Aujourd'hui, la synthèse vocale du téléphone lit le texte
 * français paragraphe par paragraphe. Quand les enregistrements existeront, `audio`
 * recevra un fichier par paragraphe et par langue (voir lib/voice.ts : AudioClipProvider).
 */
export type LessonCategory = "money" | "profit" | "credit" | "stock" | "safety";

export type Lesson = {
  id: string;
  category: LessonCategory;
  title: string;
  minutes: number;
  paragraphs: string[];
  takeaway: string;
  /** Enregistrements, un par paragraphe (null tant qu'ils n'existent pas). */
  audio: { fr: number[] | null; wo: number[] | null };
};

export const LESSONS: Lesson[] = [
  {
    id: "separate-money",
    category: "money",
    title: "L'argent de la boutique et l'argent de la maison",
    minutes: 3,
    paragraphs: [
      "Beaucoup de commerçants prennent dans la caisse pour payer le riz de la maison, l'école des enfants ou un baptême. C'est normal, mais si on ne le note pas, on ne sait plus si la boutique gagne de l'argent.",
      "La règle est simple : la boutique et la maison sont deux portefeuilles différents. Quand vous prenez de l'argent dans la caisse pour la maison, notez-le comme une dépense « Maison ».",
      "Dans l'application, au moment d'ajouter une dépense, choisissez « Maison » ou « Commerce ». L'argent de la maison ne diminue pas votre bénéfice, mais vous voyez combien vous avez pris.",
      "Une bonne habitude : décidez d'une somme fixe pour la maison chaque semaine, comme un salaire. Par exemple 15 000 francs le vendredi. Le reste de l'argent reste dans la boutique pour racheter la marchandise.",
      "À la fin du mois, regardez le rapport. Si la maison a pris plus que le bénéfice, la boutique s'appauvrit petit à petit. Ce n'est pas une faute : c'est une information pour mieux décider le mois suivant.",
    ],
    takeaway: "Notez chaque sortie pour la maison et fixez-vous un « salaire » de la semaine.",
    audio: { fr: null, wo: null },
  },
  {
    id: "real-profit",
    category: "profit",
    title: "Calculer son vrai bénéfice",
    minutes: 3,
    paragraphs: [
      "Avoir beaucoup d'argent dans la caisse ne veut pas dire qu'on gagne de l'argent. Une partie de cet argent sert à racheter la marchandise et à payer les dépenses.",
      "Le bénéfice, c'est ce qui reste quand on enlève les dépenses du commerce des ventes. Les dépenses du commerce, ce sont la marchandise, le transport, le loyer, l'électricité, le crédit téléphone pour les clients.",
      "Prenons un exemple. Vous vendez pour 300 000 francs dans le mois. Vous avez acheté pour 220 000 francs de marchandise et payé 30 000 francs de loyer et de transport. Votre bénéfice est de 50 000 francs.",
      "Pour connaître la marge d'un produit, notez son prix d'achat. Un sac de riz acheté 16 000 et vendu 17 500 rapporte 1 500 francs. Un produit qui se vend beaucoup mais qui rapporte peu n'est pas toujours le plus intéressant.",
      "Regardez votre bénéfice chaque semaine sur l'écran d'accueil. S'il baisse, cherchez la dépense qui a augmenté ou le produit qui ne rapporte plus assez.",
    ],
    takeaway: "Bénéfice = ventes moins dépenses du commerce. Notez aussi vos prix d'achat.",
    audio: { fr: null, wo: null },
  },
  {
    id: "safe-credit",
    category: "credit",
    title: "Faire crédit sans perdre d'argent",
    minutes: 4,
    paragraphs: [
      "Faire crédit aide à garder ses clients, surtout les voisins et les habitués. Mais un crédit oublié, c'est de l'argent perdu pour la boutique.",
      "Première règle : tout crédit est noté, même petit, même pour la famille. Notez le nom, le montant et une date de remboursement que le client accepte.",
      "Deuxième règle : fixez une limite. Par exemple, pas plus de 10 000 francs par client tant que l'ancien crédit n'est pas remboursé. Un client qui paie bien peut avoir une limite plus haute.",
      "Troisième règle : rappelez gentiment. Un message poli sur WhatsApp le jour prévu suffit souvent. L'application prépare ce message pour vous, avec le montant exact.",
      "Enfin, regardez le total de vos crédits chaque semaine. Si ce total dépasse ce que vous gagnez en une semaine, ralentissez les nouveaux crédits le temps de récupérer l'argent.",
    ],
    takeaway: "Tout noter, fixer une limite, rappeler poliment à la date prévue.",
    audio: { fr: null, wo: null },
  },
  {
    id: "stock",
    category: "stock",
    title: "Bien gérer son stock",
    minutes: 3,
    paragraphs: [
      "Un produit qui manque, c'est un client qui va chez le voisin. Un produit qui dort sur l'étagère, c'est de l'argent bloqué qui ne travaille pas.",
      "Commencez par vos 5 ou 10 produits les plus vendus. Enregistrez-les avec leur quantité et un seuil d'alerte : l'application vous prévient quand il en reste peu.",
      "Avant d'aller chez le grossiste, ouvrez l'onglet Stock. Achetez d'abord ce qui est en alerte, puis ce qui se vend vite. Évitez d'acheter en grande quantité un produit qui se vend lentement.",
      "Pour les produits chers comme l'huile, le riz ou le sucre, pensez aux achats groupés avec d'autres commerçants du quartier : en achetant ensemble, on obtient un meilleur prix.",
      "Une fois par mois, comptez le stock réel et corrigez les quantités. Les petites différences sont normales ; une grosse différence mérite qu'on cherche pourquoi.",
    ],
    takeaway: "Suivez vos meilleurs produits, achetez d'abord ce qui est en alerte.",
    audio: { fr: null, wo: null },
  },
  {
    id: "mobile-money-safety",
    category: "safety",
    title: "Wave et Orange Money en sécurité",
    minutes: 3,
    paragraphs: [
      "Wave et Orange Money sont pratiques pour être payé sans manipuler d'espèces. Mais les arnaques existent : quelques règles protègent votre argent.",
      "Ne donnez jamais votre code secret, à personne, même à quelqu'un qui dit travailler pour Wave, Orange ou une banque. Un vrai employé ne vous le demandera jamais.",
      "Quand un client dit qu'il a payé, vérifiez le message de confirmation sur VOTRE téléphone, pas sur le sien. Une capture d'écran peut être fausse.",
      "Méfiez-vous des messages « vous avez reçu de l'argent par erreur, renvoyez-le ». Vérifiez votre solde avant de renvoyer quoi que ce soit, et appelez le service client officiel en cas de doute.",
      "Dans l'application, notez le moyen de paiement de chaque vente. Le soir, comparez le total « Wave » et « Orange Money » avec votre solde : vous verrez tout de suite s'il manque quelque chose.",
    ],
    takeaway: "Ne donnez jamais votre code, vérifiez les paiements sur votre propre téléphone.",
    audio: { fr: null, wo: null },
  },
];

export type LessonProgress = { position: number; done: boolean };

export function lessonById(id: string): Lesson | undefined {
  return LESSONS.find((l) => l.id === id);
}

/** Part écoutée d'une leçon, de 0 à 1. */
export function lessonRatio(lesson: Lesson, progress: LessonProgress | undefined): number {
  if (!progress) return 0;
  if (progress.done) return 1;
  return Math.min(1, progress.position / lesson.paragraphs.length);
}

/** Paragraphe où reprendre l'écoute (début si la leçon est terminée). */
export function resumeAt(lesson: Lesson, progress: LessonProgress | undefined): number {
  if (!progress || progress.done) return 0;
  return Math.min(Math.max(0, progress.position), lesson.paragraphs.length - 1);
}

export function completedCount(progress: Record<string, LessonProgress>): number {
  return LESSONS.filter((l) => progress[l.id]?.done).length;
}

type Speaker = { speak(text: string, onDone?: () => void): void; stop(): void };

/**
 * Lecteur de leçon : lit les paragraphes l'un après l'autre. Chaque lecture porte un
 * jeton : un « fin de lecture » arrivé après une pause ou un saut est ignoré.
 */
export function createLessonPlayer(options: {
  speaker: Speaker;
  paragraphs: string[];
  start: number;
  onChange: (state: { index: number; playing: boolean }) => void;
  onFinish: () => void;
}) {
  const { speaker, paragraphs, onChange, onFinish } = options;
  let index = options.start;
  let playing = false;
  let token = 0;

  const emit = () => onChange({ index, playing });
  const speakCurrent = () => {
    const mine = ++token;
    speaker.speak(paragraphs[index]!, () => {
      if (mine !== token || !playing) return;
      if (index + 1 >= paragraphs.length) {
        playing = false;
        token++;
        emit();
        onFinish();
        return;
      }
      index += 1;
      emit();
      speakCurrent();
    });
  };

  return {
    play() {
      if (playing) return;
      playing = true;
      emit();
      speakCurrent();
    },
    pause() {
      if (!playing) return;
      playing = false;
      token++;
      speaker.stop();
      emit();
    },
    goTo(next: number) {
      index = Math.min(Math.max(0, next), paragraphs.length - 1);
      emit();
      if (playing) speakCurrent();
    },
    stop() {
      playing = false;
      token++;
      speaker.stop();
    },
    get state() {
      return { index, playing };
    },
  };
}
