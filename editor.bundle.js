// Règles de validation et de mise en forme des fiches (logique pure).
//
// ATTENTION : ces règles DOIVENT rester alignées sur celles de
// lib/features/flashcards/domain/content_parser.dart (ContentParser). Toute
// modification d'un côté doit être reportée de l'autre. La parité est testée par
// test/tools/editor_parity_test.dart (Flutter), tools/editeur-fiches/test/parity.test.mjs
// et les fixtures partagées tools/editeur-fiches/test/fixtures/*.json.
// Chaque fonction validateXxx ci-dessous correspond à un bloc de validation du parser.
//
// UMD minimal : module.exports sous Node, window.ContentRules dans le navigateur.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ContentRules = factory();
  }
})(typeof window !== 'undefined' ? window : this, function () {
  var ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  var BID_PATTERN = /^(passe|X|XX|[1-7](T|K|C|P|SA))$/;
  var SEATS = ['N', 'E', 'S', 'O'];
  var SUITS = ['P', 'C', 'K', 'T'];
  // Du plus fort au plus faible.
  var RANKS = ['A', 'R', 'D', 'V', '10', '9', '8', '7', '6', '5', '4', '3', '2'];
  var VULNERABILITIES = ['personne', 'NS', 'EO', 'tous'];
  var SEAT_NAMES = { N: 'Nord', E: 'Est', S: 'Sud', O: 'Ouest' };
  var VULNERABILITY_NAMES = {
    personne: 'Personne', NS: 'Nord-Sud', EO: 'Est-Ouest', tous: 'Tous',
  };
  var SUIT_SYMBOLS = { P: '♠', C: '♥', K: '♦', T: '♣' };
  var MAX_HAND_SIZE = 13;
  var MIN_DIFFICULTY = 1;
  var MAX_DIFFICULTY = 3;
  var CHICANE = '-';
  var MAX_WRONG_ANSWERS = 8;
  var MAX_TITLE_LENGTH = 60;
  // Mauvaises réponses que l'app montre à la fois ; au-delà, elle en tire au hasard.
  var SHOWN_WRONG_ANSWERS = 3;

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function has(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function isText(value) {
    // U+0085 est un espace pour l'app (Dart), pas pour JavaScript.
    return typeof value === 'string' && value.replace(/\u0085/g, ' ').trim().length > 0;
  }

  // Valeur citée dans un message ; un objet reçu d'un fichier abîmé peut ne pas se convertir en texte.
  function shown(value) {
    return typeof value === 'string' ? value : 'valeur abîmée';
  }

  // ---------------------------------------------------------------- saisie

  function splitWords(text) {
    var trimmed = String(text).trim();
    return trimmed === '' ? [] : trimmed.split(/\s+/);
  }

  function parseAuction(text) {
    return splitWords(text);
  }

  function parseCards(text) {
    return splitWords(text);
  }

  // Découpe « ARD109 » en rangs ; « - » ou « » : chicane ; null si inconnu.
  function parseRanks(text) {
    if (text === CHICANE) return [];
    var result = [];
    var i = 0;
    while (i < text.length) {
      var isTen = text.indexOf('10', i) === i;
      var code = isTen ? '10' : text[i];
      if (RANKS.indexOf(code) < 0) return null;
      result.push(code);
      i += isTen ? 2 : 1;
    }
    return result;
  }

  function sortRanks(ranks) {
    return ranks.slice().sort(function (a, b) {
      return RANKS.indexOf(a) - RANKS.indexOf(b);
    });
  }

  function parseCard(text) {
    if (typeof text !== 'string' || text.length < 2) return null;
    if (SUITS.indexOf(text[0]) < 0) return null;
    var rank = text.substring(1);
    if (RANKS.indexOf(rank) < 0) return null;
    return { suit: text[0], rank: rank };
  }

  // ------------------------------------------------------------ validation

  function requiredText(object, key, message, errors) {
    if (!isText(object[key])) errors.push(message);
  }

  function optionalText(object, key, message, errors) {
    if (has(object, key)) requiredText(object, key, message, errors);
  }

  // Une couleur d'une main : ajoute ses cartes à `seen`, renvoie leur nombre
  // (0 si la couleur est invalide, une erreur est alors ajoutée).
  function validateSuit(seat, suit, value, seen, errors) {
    var where = SEAT_NAMES[seat] + ', ' + suit;
    if (SUITS.indexOf(suit) < 0) {
      errors.push('Couleur inconnue dans la main ' + SEAT_NAMES[seat] + ' : ' + suit + '.');
      return 0;
    }
    var ranks = typeof value === 'string' && value !== CHICANE ? parseRanks(value) : null;
    if (ranks === null) {
      errors.push('Rangs invalides (' + where + ') : '
        + (typeof value === 'string' ? value : JSON.stringify(value)) + '.');
      return 0;
    }
    if (new Set(ranks).size !== ranks.length) {
      errors.push('Rang en double (' + where + ') : ' + value + '.');
      return 0;
    }
    ranks.forEach(function (rank) {
      var code = suit + rank;
      if (seen.has(code)) errors.push('La carte ' + code + ' apparaît dans deux mains.');
      seen.add(code);
    });
    return ranks.length;
  }

  function validateHand(seat, hand, seen, errors) {
    if (!isObject(hand) || Object.keys(hand).length === 0) {
      errors.push('La main ' + SEAT_NAMES[seat] + ' est vide ou invalide.');
      return;
    }
    var count = 0;
    Object.keys(hand).forEach(function (suit) {
      count += validateSuit(seat, suit, hand[suit], seen, errors);
    });
    if (count > MAX_HAND_SIZE) {
      errors.push('La main ' + SEAT_NAMES[seat] + ' a plus de ' + MAX_HAND_SIZE + ' cartes.');
    }
  }

  function validateHands(hands, errors) {
    if (!isObject(hands) || Object.keys(hands).length === 0) {
      errors.push('Les mains sont vides ou invalides.');
      return;
    }
    var seen = new Set();
    Object.keys(hands).forEach(function (seat) {
      if (SEATS.indexOf(seat) < 0) {
        errors.push('Position inconnue : ' + seat + '.');
      } else {
        validateHand(seat, hands[seat], seen, errors);
      }
    });
  }

  function validateAuction(deal, errors) {
    if (!Array.isArray(deal.encheres)) {
      errors.push('Les enchères doivent être une liste.');
      return;
    }
    if (!has(deal, 'donneur')) errors.push('Les enchères exigent un donneur.');
    deal.encheres.forEach(function (bid) {
      if (typeof bid !== 'string' || !BID_PATTERN.test(bid)) {
        errors.push('Enchère inconnue : ' + shown(bid) + '.');
      }
    });
  }

  // `lead` : l'entame déjà lue (ou null), comptée parmi les cartes jouées.
  function validatePlayedCards(cards, lead, errors) {
    if (!Array.isArray(cards)) {
      errors.push('Les cartes jouées doivent être une liste.');
      return;
    }
    var played = new Set();
    if (lead !== null) played.add(lead.suit + lead.rank);
    cards.forEach(function (text) {
      if (parseCard(text) === null) {
        errors.push('Carte jouée invalide : ' + shown(text) + '.');
      } else if (played.has(text)) {
        errors.push('La carte ' + shown(text) + ' est jouée deux fois.');
      } else {
        played.add(text);
      }
    });
  }

  function validateDeal(deal, errors) {
    // Le joueur ou les points seuls ne montrent rien : ce n'est pas un jeu.
    if (!isObject(deal) || Object.keys(deal).every(function (key) { return key === 'joueur' || key === 'points'; })) {
      errors.push('Le jeu est vide.');
      return;
    }
    if (has(deal, 'donneur') && SEATS.indexOf(deal.donneur) < 0) {
      errors.push('Donneur invalide : N, E, S ou O attendu.');
    }
    if (has(deal, 'joueur') && SEATS.indexOf(deal.joueur) < 0) {
      errors.push('Joueur invalide : N, E, S ou O attendu.');
    }
    if (has(deal, 'points') && typeof deal.points !== 'boolean') {
      errors.push('Points invalides : true ou false attendu.');
    }
    if (has(deal, 'vulnerabilite') && VULNERABILITIES.indexOf(deal.vulnerabilite) < 0) {
      errors.push('Vulnérabilité invalide : personne, NS, EO ou tous attendu.');
    }
    if (has(deal, 'mains')) validateHands(deal.mains, errors);
    if (has(deal, 'encheres')) validateAuction(deal, errors);
    var lead = null;
    if (has(deal, 'entame')) {
      lead = parseCard(deal.entame);
      if (lead === null) errors.push('Entame invalide : ' + shown(deal.entame) + '.');
    }
    if (has(deal, 'cartesJouees')) validatePlayedCards(deal.cartesJouees, lead, errors);
  }

  function validateCardThemes(themes, knownTopicIds, errors, warnings) {
    if (themes === undefined || themes === null) return;
    if (!Array.isArray(themes) || themes.some(function (t) { return typeof t !== 'string'; })) {
      errors.push('Les thèmes doivent être une liste de textes.');
      return;
    }
    themes.forEach(function (t) {
      if (knownTopicIds.indexOf(t) < 0) warnings.push('Thème inconnu ignoré : ' + t);
    });
  }

  function validateKeywords(keywords, errors) {
    if (!Array.isArray(keywords) || keywords.some(function (k) { return !isText(k); })) {
      errors.push('Les mots-clés doivent être une liste de textes non vides.');
    }
  }

  // Sans majuscules ni espaces, pour comparer deux réponses.
  function answerKey(text) {
    return text.replace(/\s+/g, '').toLowerCase();
  }

  // Position de la première mauvaise réponse identique à la bonne ou à une précédente, sinon -1.
  function twinAnswerIndex(answer, wrongAnswers) {
    var seen = new Set(isText(answer) ? [answerKey(answer)] : []);
    return wrongAnswers.findIndex(function (wrong) {
      if (!isObject(wrong) || !isText(wrong.texte)) return false;
      var key = answerKey(wrong.texte);
      if (seen.has(key)) return true;
      seen.add(key);
      return false;
    });
  }

  function validateWrongAnswers(card, errors) {
    var list = card.mauvaisesReponses;
    if (!Array.isArray(list) || list.length === 0 || list.length > MAX_WRONG_ANSWERS) {
      errors.push('Il faut de 1 à ' + MAX_WRONG_ANSWERS + ' mauvaises réponses.');
      return;
    }
    list.forEach(function (wrong, index) {
      var label = 'Mauvaise réponse ' + (index + 1) + ' : ';
      if (!isObject(wrong) || !isText(wrong.texte)) {
        errors.push(label + 'le texte est obligatoire.');
      } else if (has(wrong, 'pourquoi') && !isText(wrong.pourquoi)) {
        errors.push(label + 'le « pourquoi » ne doit pas être vide.');
      }
    });
    if (twinAnswerIndex(card.reponse, list) >= 0) {
      errors.push('Deux réponses sont identiques.');
    }
  }

  function isValidDifficulty(value) {
    return Number.isInteger(value) && value >= MIN_DIFFICULTY && value <= MAX_DIFFICULTY;
  }

  function validateFlashcard(card, knownTopicIds) {
    var errors = [];
    var warnings = [];
    if (!isObject(card)) {
      return { errors: ['La fiche doit être un objet.'], warnings: warnings };
    }
    if (typeof card.id !== 'string' || !ID_PATTERN.test(card.id)) {
      errors.push('L\'identifiant est absent ou invalide (minuscules, chiffres et tirets).');
    }
    optionalText(card, 'titre', 'Le titre ne doit pas être vide.', errors);
    if (isText(card.titre) && card.titre.length > MAX_TITLE_LENGTH) errors.push('Le titre est trop long (' + MAX_TITLE_LENGTH + ' caractères au plus).');
    requiredText(card, 'question', 'La question est obligatoire.', errors);
    requiredText(card, 'reponse', 'La réponse est obligatoire.', errors);
    validateWrongAnswers(card, errors);
    optionalText(card, 'explication', 'L\'explication ne doit pas être vide.', errors);
    if (!isValidDifficulty(card.difficulte)) {
      errors.push('La difficulté doit être 1, 2 ou 3.');
    }
    validateCardThemes(card.themes, knownTopicIds, errors, warnings);
    if (has(card, 'motsCles')) validateKeywords(card.motsCles, errors);
    if (has(card, 'jeu')) validateDeal(card.jeu, errors);
    return { errors: errors, warnings: warnings };
  }

  function validateTopics(list) {
    var errors = [];
    if (!Array.isArray(list)) {
      return { errors: ['La liste des thèmes est invalide.'], warnings: [] };
    }
    var seen = new Set();
    list.forEach(function (topic, index) {
      var label = 'Thème ' + (index + 1) + ' : ';
      if (!isObject(topic)) {
        errors.push(label + 'ce n\'est pas un objet.');
        return;
      }
      if (typeof topic.id !== 'string' || !ID_PATTERN.test(topic.id)) {
        errors.push(label + 'identifiant absent ou invalide.');
      } else if (seen.has(topic.id)) {
        errors.push(label + 'identifiant en double (' + topic.id + ').');
      } else {
        seen.add(topic.id);
      }
      if (!isText(topic.nom)) errors.push(label + 'le nom est obligatoire.');
      if (has(topic, 'description') && !isText(topic.description)) {
        errors.push(label + 'la description ne doit pas être vide.');
      }
    });
    return { errors: errors, warnings: [] };
  }

  // Indices des fiches que l'app ignorerait (invalides, ou id déjà vu).
  function invalidFlashcardIndexes(cards, knownTopicIds) {
    var seen = new Set();
    var invalid = [];
    cards.forEach(function (card, index) {
      var bad = validateFlashcard(card, knownTopicIds).errors.length > 0;
      if (!bad) {
        if (seen.has(card.id)) bad = true;
        else seen.add(card.id);
      }
      if (bad) invalid.push(index);
    });
    return invalid;
  }

  // --------------------------------------------------------- normalisation

  function normalizeHand(hand) {
    var result = {};
    SUITS.forEach(function (suit) {
      if (!has(hand, suit)) return;
      var value = hand[suit];
      var ranks = typeof value === 'string' ? parseRanks(value) : null;
      result[suit] = ranks === null ? value : sortRanks(ranks).join('');
    });
    return result;
  }

  function normalizeDeal(deal) {
    var result = {};
    if (!isObject(deal)) return result;
    if (has(deal, 'donneur')) result.donneur = deal.donneur;
    if (has(deal, 'vulnerabilite')) result.vulnerabilite = deal.vulnerabilite;
    if (isObject(deal.mains)) {
      var hands = {};
      SEATS.forEach(function (seat) {
        if (isObject(deal.mains[seat]) && Object.keys(deal.mains[seat]).length > 0) {
          hands[seat] = normalizeHand(deal.mains[seat]);
        }
      });
      if (Object.keys(hands).length > 0) result.mains = hands;
    }
    if (Array.isArray(deal.encheres) && deal.encheres.length > 0) {
      result.encheres = deal.encheres.slice();
    }
    if (has(deal, 'entame') && deal.entame !== '') result.entame = deal.entame;
    if (Array.isArray(deal.cartesJouees) && deal.cartesJouees.length > 0) {
      result.cartesJouees = deal.cartesJouees.slice();
    }
    if (has(deal, 'joueur') && Object.keys(result).length > 0) result.joueur = deal.joueur;
    if (deal.points === true && Object.keys(result).length > 0) result.points = true;
    return result;
  }

  // Les cases laissées entièrement vides ne sont pas des réponses.
  function normalizeWrongAnswers(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (wrong) {
      return isText(wrong.texte) || isText(wrong.pourquoi);
    }).map(function (wrong) {
      var result = { texte: wrong.texte };
      if (isText(wrong.pourquoi)) result.pourquoi = wrong.pourquoi;
      return result;
    });
  }

  function normalizeFlashcard(card) {
    var result = { id: card.id };
    if (Array.isArray(card.themes) && card.themes.length > 0) result.themes = card.themes.slice();
    if (isText(card.titre)) result.titre = card.titre.trim();
    result.question = card.question;
    result.reponse = card.reponse;
    result.mauvaisesReponses = normalizeWrongAnswers(card.mauvaisesReponses);
    if (isText(card.explication)) result.explication = card.explication;
    result.difficulte = card.difficulte;
    if (Array.isArray(card.motsCles) && card.motsCles.length > 0) {
      result.motsCles = card.motsCles.slice();
    }
    var deal = normalizeDeal(card.jeu);
    if (Object.keys(deal).length > 0) result.jeu = deal;
    return result;
  }

  function normalizeTopic(topic) {
    var result = { id: topic.id, nom: topic.nom };
    if (isText(topic.description)) result.description = topic.description;
    return result;
  }

  function exportFlashcards(list) {
    return JSON.stringify(list.map(normalizeFlashcard), null, 2) + '\n';
  }

  function exportTopics(list) {
    return JSON.stringify(list.map(normalizeTopic), null, 2) + '\n';
  }

  // ----------------------------------------------------------------- aperçu

  function bidText(code) {
    if (code === 'passe') return 'Passe';
    if (code === 'X') return 'Contre';
    if (code === 'XX') return 'Surcontre';
    var denomination = code.substring(1);
    if (denomination === 'SA') return code;
    return code[0] + (SUIT_SYMBOLS[denomination] || denomination);
  }

  function cardText(code) {
    var card = parseCard(code);
    return card === null ? code : card.rank + SUIT_SYMBOLS[card.suit];
  }

  function handText(hand) {
    var parts = [];
    SUITS.forEach(function (suit) {
      if (!has(hand, suit)) return;
      var ranks = typeof hand[suit] === 'string' ? parseRanks(hand[suit]) : null;
      if (ranks === null) return;
      var text = ranks.length === 0 ? '—' : sortRanks(ranks).join(' ');
      parts.push(SUIT_SYMBOLS[suit] + ' ' + text);
    });
    return parts.join('  ');
  }

  // Mêmes lignes que dealTextLines (lib/.../widgets/deal_text.dart).
  function dealPreviewLines(deal) {
    var lines = [];
    if (!isObject(deal)) return lines;
    var header = [];
    if (SEAT_NAMES[deal.donneur]) header.push('Donneur : ' + SEAT_NAMES[deal.donneur]);
    if (VULNERABILITY_NAMES[deal.vulnerabilite]) {
      header.push('Vulnérabilité : ' + VULNERABILITY_NAMES[deal.vulnerabilite]);
    }
    if (header.length > 0) lines.push(header.join(' · '));
    if (isObject(deal.mains)) {
      SEATS.forEach(function (seat) {
        if (isObject(deal.mains[seat])) {
          lines.push(SEAT_NAMES[seat] + ' : ' + handText(deal.mains[seat]));
        }
      });
    }
    if (Array.isArray(deal.encheres) && deal.encheres.length > 0) {
      lines.push('Enchères : ' + deal.encheres.map(bidText).join(' – '));
    }
    if (typeof deal.entame === 'string' && deal.entame !== '') {
      lines.push('Entame : ' + cardText(deal.entame));
    }
    if (Array.isArray(deal.cartesJouees) && deal.cartesJouees.length > 0) {
      lines.push('Puis : ' + deal.cartesJouees.map(cardText).join(' '));
    }
    return lines;
  }

  return {
    SEATS: SEATS,
    SUITS: SUITS,
    RANKS: RANKS,
    MAX_HAND_SIZE: MAX_HAND_SIZE,
    MAX_WRONG_ANSWERS: MAX_WRONG_ANSWERS,
    SHOWN_WRONG_ANSWERS: SHOWN_WRONG_ANSWERS,
    answerKey: answerKey,
    twinAnswerIndex: twinAnswerIndex,
    SEAT_NAMES: SEAT_NAMES,
    SUIT_SYMBOLS: SUIT_SYMBOLS,
    ID_PATTERN: ID_PATTERN,
    isText: isText,
    isValidDifficulty: isValidDifficulty,
    validateTopics: validateTopics,
    validateDeal: validateDeal,
    validateFlashcard: validateFlashcard,
    invalidFlashcardIndexes: invalidFlashcardIndexes,
    parseAuction: parseAuction,
    parseCards: parseCards,
    parseRanks: parseRanks,
    dealPreviewLines: dealPreviewLines,
    normalizeFlashcard: normalizeFlashcard,
    MAX_TITLE_LENGTH: MAX_TITLE_LENGTH, exportFlashcards: exportFlashcards,
    exportTopics: exportTopics,
  };
});

window.AtelierThemes = [{"id":"ouvertures","nom":"Ouvertures","description":"Choisir la bonne ouverture selon les points et la répartition."},{"id":"reponses-1sa","nom":"Réponses à 1 SA","description":"Répondre à l'ouverture d'1 Sans-Atout de son partenaire."},{"id":"conventions","nom":"Conventions","description":"Stayman, Texas et autres enchères conventionnelles."},{"id":"entames","nom":"Entames","description":"Choisir la première carte contre un contrat adverse."},{"id":"majeures","nom":"Majeures"},{"id":"mineures","nom":"Mineures"},{"id":"sans-atout","nom":"Sans-atout"},{"id":"reponses-majeure","nom":"Réponses à 1 en majeure"},{"id":"reponses-mineure","nom":"Réponses à 1 en mineure"},{"id":"redemande-ouvreur","nom":"Redemande de l’ouvreur"},{"id":"deuxieme-enchere-repondant","nom":"2e enchère du répondant"}];

window.AtelierWords = 'abaisser abandon abdiquer abeille abolir aborder aboutir aboyer abrasif abreuver abriter abroger abrupt absence absolu absurde abusif abyssal academie acajou acarien accabler accepter acclamer accolade accroche accuser acerbe achat acheter aciduler acier acompte acquerir acronyme acteur actif actuel adepte adequat adhesif adjectif adjuger admettre admirer adopter adorer adoucir adresse adroit adulte adverbe aerer aeronef affaire affecter affiche affreux affubler agacer agencer agile agiter agrafer agreable agrume aider aiguille ailier aimable aisance ajouter ajuster alarmer alchimie alerte algebre algue aliener aliment alleger alliage allouer allumer alourdir alpaga altesse alveole amateur ambigu ambre amenager amertume amidon amiral amorcer amour amovible amphibie ampleur amusant analyse anaphore anarchie anatomie ancien aneantir angle angoisse anguleux animal annexer annonce annuel anodin anomalie anonyme anormal antenne antidote anxieux apaiser aperitif aplanir apologie appareil appeler apporter appuyer aquarium aqueduc arbitre arbuste ardeur ardoise argent arlequin armature armement armoire armure arpenter arracher arriver arroser arsenic arteriel article aspect asphalte aspirer assaut asservir assiette associer assurer asticot astre astuce atelier atome atrium atroce attaque attentif attirer attraper aubaine auberge audace audible augurer aurore automne autruche avaler avancer avarice avenir averse aveugle aviateur avide avion aviser avoine avouer avril axial axiome badge bafouer bagage baguette baignade balancer balcon baleine balisage bambin bancaire bandage banlieue banniere banquier barbier baril baron barque barrage bassin bastion bataille bateau batterie baudrier bavarder belette belier belote benefice berceau berger berline bermuda besace besogne betail beurre biberon bicycle bidule bijou bilan bilingue billard binaire biologie biopsie biotype biscuit bison bistouri bitume bizarre blafard blague blanchir blessant blinder blond bloquer blouson bobard bobine boire boiser bolide bonbon bondir bonheur bonifier bonus bordure borne botte boucle boueux bougie boulon bouquin bourse boussole boutique boxeur branche brasier brave brebis breche breuvage bricoler brigade brillant brioche brique brochure broder bronzer brousse broyeur brume brusque brutal bruyant buffle buisson bulletin bureau burin bustier butiner butoir buvable buvette cabanon cabine cachette cadeau cadre cafeine caillou caisson calculer calepin calibre calmer calomnie calvaire camarade camera camion campagne canal caneton canon cantine canular capable caporal caprice capsule capter capuche carabine carbone caresser caribou carnage carotte carreau carton cascade casier casque cassure causer caution cavalier caverne caviar cedille ceinture celeste cellule cendrier censurer central cercle cerebral cerise cerner cerveau cesser chagrin chaise chaleur chambre chance chapitre charbon chasseur chaton chausson chavirer chemise chenille chequier chercher cheval chien chiffre chignon chimere chiot chlorure chocolat choisir chose chouette chrome chute cigare cigogne cimenter cinema cintrer circuler cirer cirque citerne citoyen citron civil clairon clameur claquer classe clavier client cligner climat clivage cloche clonage cloporte cobalt cobra cocasse cocotier coder codifier coffre cogner cohesion coiffer coincer colere colibri colline colmater colonel combat comedie commande compact concert conduire confier congeler connoter consonne contact convexe copain copie corail corbeau cordage corniche corpus correct cortege cosmique costume coton coude coupure courage couteau couvrir coyote crabe crainte cravate crayon creature crediter cremeux creuser crevette cribler crier cristal critere croire croquer crotale crucial cruel crypter cubique cueillir cuillere cuisine cuivre culminer cultiver cumuler cupide curatif curseur cyanure cycle cylindre cynique daigner damier danger danseur dauphin debattre debiter deborder debrider debutant decaler decembre dechirer decider declarer decorer decrire decupler dedale deductif deesse defensif defiler defrayer degager degivrer deglutir degrafer dejeuner delice deloger demander demeurer demolir denicher denouer dentelle denuder depart depenser dephaser deplacer deposer deranger derober desastre descente desert designer desobeir dessiner destrier detacher detester detourer detresse devancer devenir deviner devoir diable dialogue diamant dicter differer digerer digital digne diluer dimanche diminuer dioxyde directif diriger discuter disposer dissiper distance divertir diviser docile docteur dogme doigt domaine domicile dompter donateur donjon donner dopamine dortoir dorure dosage doseur dossier dotation douanier double douceur douter doyen dragon draper dresser dribbler droiture duperie duplexe durable durcir dynastie eblouir ecarter echarpe echelle eclairer eclipse eclore ecluse ecole economie ecorce ecouter ecraser ecremer ecrivain ecrou ecume ecureuil edifier eduquer effacer effectif effigie effort effrayer effusion egaliser egarer ejecter elaborer elargir electron elegant elephant eleve eligible elitisme eloge elucider eluder emballer embellir embryon emeraude emission emmener emotion emouvoir empereur employer emporter emprise emulsion encadrer enchere enclave encoche endiguer endosser endroit enduire energie enfance enfermer enfouir engager engin englober enigme enjamber enjeu enlever ennemi ennuyeux enrichir enrobage enseigne entasser entendre entier entourer entraver enumerer envahir enviable envoyer enzyme eolien epaissir epargne epatant epaule epicerie epidemie epier epilogue epine episode epitaphe epoque epreuve eprouver epuisant equerre equipe eriger erosion erreur eruption escalier espadon espece espiegle espoir esprit esquiver essayer essence essieu essorer estime estomac estrade etagere etaler etanche etatique eteindre etendoir eternel ethanol ethique ethnie etirer etoffer etoile etonnant etourdir etrange etroit etude euphorie evaluer evasion eventail evidence eviter evolutif evoquer exact exagerer exaucer exceller excitant exclusif excuse executer exemple exercer exhaler exhorter exigence exiler exister exotique expedier explorer exposer exprimer exquis extensif extraire exulter fable fabuleux facette facile facture faiblir falaise fameux famille farceur farfelu farine farouche fasciner fatal fatigue faucon fautif faveur favori febrile feconder federer felin femme femur fendoir feodal fermer feroce ferveur festival feuille feutre fevrier fiasco ficeler fictif fidele figure filature filetage filiere filleul filmer filou filtrer financer finir fiole firme fissure fixer flairer flamme flasque flatteur fleau fleche fleur flexion flocon flore fluctuer fluide fluvial folie fonderie fongible fontaine forcer forgeron formuler fortune fossile foudre fougere fouiller foulure fourmi fragile fraise franchir frapper frayeur fregate freiner frelon fremir frenesie frere friable friction frisson frivole froid fromage frontal frotter fruit fugitif fuite fureur furieux furtif fusion futur gagner galaxie galerie gambader garantir gardien garnir garrigue gazelle gazon geant gelatine gelule gendarme general genie genou gentil geologie geometre geranium germe gestuel geyser gibier gicler girafe givre glace glaive glisser globe gloire glorieux golfeur gomme gonfler gorge gorille goudron gouffre goulot goupille gourmand goutte graduel graffiti graine grand grappin gratuit gravir grenat griffure griller grimper grogner gronder grotte groupe gruger grutier gruyere guepard guerrier guide guimauve guitare gustatif gymnaste gyrostat habitude hachoir halte hameau hangar hanneton haricot harmonie harpon hasard helium hematome herbe herisson hermine heron hesiter heureux hiberner hibou hilarant histoire hiver homard hommage homogene honneur honorer honteux horde horizon horloge hormone horrible houleux housse hublot huileux humain humble humide humour hurler hydromel hygiene hymne hypnose idylle ignorer iguane illicite illusion image imbiber imiter immense immobile immuable impact imperial implorer imposer imprimer imputer incarner incendie incident incliner incolore indexer indice inductif inedit ineptie inexact infini infliger informer infusion ingerer inhaler inhiber injecter injure innocent inoculer inonder inscrire insecte insigne insolite inspirer instinct insulter intact intense intime intrigue intuitif inutile invasion inventer inviter invoquer ironique irradier irreel irriter isoler ivoire ivresse jaguar jaillir jambe janvier jardin jauger jaune javelot jetable jeton jeudi jeunesse joindre joncher jongler joueur jouissif journal jovial joyau joyeux jubiler jugement junior jupon juriste justice juteux juvenile kayak kimono kiosque label labial labourer lacerer lactose lagune laine laisser laitier lambeau lamelle lampe lanceur langage lanterne lapin largeur larme laurier lavabo lavoir lecture legal leger legume lessive lettre levier lexique lezard liasse liberer libre licence licorne liege lievre ligature ligoter ligue limer limite limonade limpide lineaire lingot lionceau liquide lisiere lister lithium litige littoral livreur logique lointain loisir lombric loterie louer lourd loutre louve loyal lubie lucide lucratif lueur lugubre luisant lumiere lunaire lundi luron lutter luxueux machine magasin magenta magique maigre maillon maintien mairie maison majorer malaxer malefice malheur malice mallette mammouth mandater maniable manquant manteau manuel marathon marbre marchand mardi maritime marqueur marron marteler mascotte massif materiel matiere matraque maudire maussade mauve maximal mechant meconnu medaille medecin mediter meduse meilleur melange melodie membre memoire menacer mener menhir mensonge mentor mercredi merite merle messager mesure metal meteore methode metier meuble miauler microbe miette mignon migrer milieu million mimique mince mineral minimal minorer minute miracle miroiter missile mixte mobile moderne moelleux mondial moniteur monnaie monotone monstre montagne monument moqueur morceau morsure mortier moteur motif mouche moufle moulin mousson mouton mouvant multiple munition muraille murene murmure muscle museum musicien mutation muter mutuel myriade myrtille mystere mythique nageur nappe narquois narrer natation nation nature naufrage nautique navire nebuleux nectar nefaste negation negliger negocier neige nerveux nettoyer neurone neutron neveu niche nickel nitrate niveau noble nocif nocturne noirceur noisette nomade nombreux nommer normatif notable notifier notoire nourrir nouveau novateur novembre novice nuage nuancer nuire nuisible numero nuptial nuque nutritif obeir objectif obliger obscur observer obstacle obtenir obturer occasion occuper ocean octobre octroyer octupler oculaire odeur odorant offenser officier offrir ogive oiseau oisillon olfactif olivier ombrage omettre onctueux onduler onereux onirique opale opaque operer opinion opportun opprimer opter optique orageux orange orbite ordonner oreille organe orgueil orifice ornement orque ortie osciller osmose ossature otarie ouragan ourson outil outrager ouvrage ovation oxyde oxygene ozone paisible palace palmares palourde palper panache panda pangolin paniquer panneau panorama pantalon papaye papier papoter papyrus paradoxe parcelle paresse parfumer parler parole parrain parsemer partager parure parvenir passion pasteque paternel patience patron pavillon pavoiser payer paysage peigne peintre pelage pelican pelle pelouse peluche pendule penetrer penible pensif penurie pepite peplum perdrix perforer periode permuter perplexe persil perte peser petale petit petrir peuple pharaon phobie phoque photon phrase physique piano pictural piece pierre pieuvre pilote pinceau pipette piquer pirogue piscine piston pivoter pixel pizza placard plafond plaisir planer plaque plastron plateau pleurer plexus pliage plomb plonger pluie plumage pochette poesie poete pointe poirier poisson poivre polaire policier pollen polygone pommade pompier ponctuel ponderer poney portique position posseder posture potager poteau potion pouce poulain poumon pourpre poussin pouvoir prairie pratique precieux predire prefixe prelude prenom presence pretexte prevoir primitif prince prison priver probleme proceder prodige profond progres proie projeter prologue promener propre prospere proteger prouesse proverbe prudence pruneau psychose public puceron puiser pulpe pulsar punaise punitif pupitre purifier puzzle pyramide quasar querelle question quietude quitter quotient racine raconter radieux ragondin raideur raisin ralentir rallonge ramasser rapide rasage ratisser ravager ravin rayonner reactif reagir realiser reanimer recevoir reciter reclamer recolter recruter reculer recycler rediger redouter refaire reflexe reformer refrain refuge regalien region reglage regulier reiterer rejeter rejouer relatif relever relief remarque remede remise remonter remplir remuer renard renfort renifler renoncer rentrer renvoi replier reporter reprise reptile requin reserve resineux resoudre respect rester resultat retablir retenir reticule retomber retracer reunion reussir revanche revivre revolte revulsif richesse rideau rieur rigide rigoler rincer riposter risible risque rituel rival riviere rocheux romance rompre ronce rondin roseau rosier rotatif rotor rotule rouge rouille rouleau routine royaume ruban rubis ruche ruelle rugueux ruiner ruisseau ruser rustique rythme sabler saboter sabre sacoche safari sagesse saisir salade salive salon saluer samedi sanction sanglier sarcasme sardine saturer saugrenu saumon sauter sauvage savant savonner scalpel scandale scelerat scenario sceptre schema science scinder score scrutin sculpter seance secable secher secouer secreter sedatif seduire seigneur sejour selectif semaine sembler semence seminal senateur sensible sentence separer sequence serein sergent serieux serrure serum service sesame sevir sevrage sextuple sideral siecle sieger siffler sigle signal silence silicium simple sincere sinistre siphon sirop sismique situer skier social socle sodium soigneux soldat soleil solitude soluble sombre sommeil somnoler sonde songeur sonnette sonore sorcier sortir sosie sottise soucieux soudure souffle soulever soupape source soutirer souvenir spacieux spatial special sphere spiral stable station sternum stimulus stipuler strict studieux stupeur styliste sublime substrat subtil subvenir succes sucre suffixe suggerer suiveur sulfate superbe supplier surface suricate surmener surprise sursaut survie suspect syllabe symbole symetrie synapse syntaxe systeme tabac tablier tactile tailler talent talisman talonner tambour tamiser tangible tapis taquiner tarder tarif tartine tasse tatami tatouage taupe taureau taxer temoin temporel tenaille tendre teneur tenir tension terminer terne terrible tetine texte theme theorie therapie thorax tibia tiede timide tirelire tiroir tissu titane titre tituber toboggan tolerant tomate tonique tonneau toponyme torche tordre tornade torpille torrent torse tortue totem toucher tournage tousser toxine traction trafic tragique trahir train trancher travail trefle tremper tresor treuil triage tribunal tricoter trilogie triomphe tripler triturer trivial trombone tronc tropical troupeau tuile tulipe tumulte tunnel turbine tuteur tutoyer tuyau tympan typhon typique tyran ubuesque ultime ultrason unanime unifier union unique unitaire univers uranium urbain urticant usage usine usuel usure utile utopie vacarme vaccin vagabond vague vaillant vaincre vaisseau valable valise vallon valve vampire vanille vapeur varier vaseux vassal vaste vecteur vedette vegetal vehicule veinard veloce vendredi venerer venger venimeux ventouse verdure verin vernir verrou verser vertu veston veteran vetuste vexant vexer viaduc viande victoire vidange video vignette vigueur vilain village vinaigre violon vipere virement virtuose virus visage viseur vision visqueux visuel vital vitesse viticole vitrine vivace vivipare vocation voguer voile voisin voiture volaille volcan voltiger volume vorace vortex voter vouloir voyage voyelle wagon xenon yacht zebre zenith zeste zoologie'.split(' ');

// Tous les textes affichés. Les parties entre accolades sont remplacées à l'affichage.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AtelierTexts = factory();
  }
})(typeof window !== 'undefined' ? window : this, function () {
  return {
    appName: 'L’atelier de Bridgitte',
    saved: 'Gardé ici',
    notSaved: 'Non enregistré',
    storageWarning: 'Attention : cet appareil ne permet pas de garder tes fiches. Elles seront perdues '
      + 'quand tu fermeras la page. Envoie-les avant de partir.',
    keptHere: 'Tes fiches sont gardées sur cet appareil.',
    welcome: {
      hello: 'Bonjour, je suis Bridgitte ! Je pose des questions de bridge à mes joueurs. '
        + 'Tu m’aides à en écrire de nouvelles ?',
      name: 'Comment t’appelles-tu ?',
      namePlaceholder: 'Ton prénom',
      create: 'Créer ma première fiche',
      resume: 'Reprendre un fichier déjà envoyé',
    },
    home: {
      title: 'Mes fiches',
      completeOne: '1 terminée',
      completeMany: '{n} terminées',
      incomplete: '{n} à compléter',
      done: 'Terminée',
      todo: 'À compléter',
      missingOne: 'Il manque {what}',
      untitled: 'Fiche sans question',
      edit: 'Modifier',
      resumeEdit: 'Continuer',
      duplicate: 'Dupliquer',
      remove: 'Supprimer',
      create: '+ Nouvelle fiche',
      send: 'Proposer mes fiches',
      foundOne: '1 fiche retrouvée.',
      foundMany: '{n} fiches retrouvées.',
      keptOne: '1 fiche déjà modifiée ici : ta version est gardée.',
      keptMany: '{n} fiches déjà modifiées ici : tes versions sont gardées.',
    },
    missing: {
      titre: 'un titre plus court', question: 'la question', reponse: 'la bonne réponse', mauvaisesReponses: 'une mauvaise réponse',
      difficulte: 'le niveau', declarant: 'le mort en Nord', cartes: 'des cartes dans une main', conflits: 'ton choix',
    },
    confirm: {
      removeTitle: 'Supprimer cette fiche ?',
      removeText: 'Elle sera effacée pour de bon.',
      remove: 'Supprimer',
      dealerTitle: 'Changer de donneur ?',
      dealerText: 'Les enchères déjà saisies seront effacées.',
      dealer: 'Changer',
      noDealerTitle: 'Enlever le donneur ?',
      noDealer: 'Enlever',
      cancel: 'Annuler',
      restoreTitle: 'Revenir à cette version ?',
      restoreText: 'Les fiches et les thèmes redeviendront ceux du {date}. La version actuelle restera dans l’historique.',
      restore: 'Revenir',
    },
    access: {
      hello: 'Bonjour ! Mon atelier est privé. Écris le code qu’on t’a donné.',
      code: 'Ton code',
      example: 'Six mots, avec ou sans tirets',
      enter: 'Entrer',
      checking: 'Un instant…',
      wrong: 'Ce n’est pas le bon code.',
      empty: 'Écris ton code.',
      closed: 'L’atelier est fermé pour le moment. Réessaie plus tard.',
      title: 'Code d’accès',
      level: 'Tu es entré avec le code de niveau {n}.',
      forget: 'Oublier le code',
      forgetHelp: 'Tes fiches resteront sur cet appareil. Il faudra écrire le code pour revenir.',
    },
    library: {
      title: 'Fiches de Bridgitte',
      search: 'Chercher un mot',
      searchExample: 'Par exemple : cœur',
      theme: 'Le thème',
      anyTheme: 'Tous les thèmes',
      level: 'Le niveau',
      anyLevel: 'Tous les niveaux',
      none: 'Aucune fiche ne correspond.',
      one: '1 fiche',
      many: '{n} fiches',
      clear: 'Effacer les filtres',
      show: 'Voir',
      loading: 'Les fiches arrivent…',
      failed: 'Impossible de charger les fiches. Vérifie ta connexion.',
      retry: 'Réessayer',
      card: 'Une fiche de Bridgitte',
      gone: 'Cette fiche n’existe plus.',
      keywords: 'Mots-clés : {list}',
      back: 'Retour à la liste',
    },
    proposals: {
      change: 'Changement',
      steps: {
        toSend: 'Pas encore partie', pending: 'En attente', modified: 'Modifiée depuis', accepted: 'Acceptée',
        corrected: 'Acceptée avec des corrections',
        refused: 'Refusée', unchanged: 'Rien de changé', ready: 'À envoyer',
      },
      reply: 'Réponse : {text}',
      withdraw: 'Retirer la proposition',
      forget: 'Enlever de la liste',
      others: 'Mes autres demandes',
      removal: 'Suppression',
      reason: 'Pourquoi : {text}',
      proposeChange: 'Proposer un changement',
      proposeRemoval: 'Proposer de la supprimer',
      alreadyAsked: 'Tu as demandé la suppression de cette fiche.',
      removalTitle: 'Supprimer cette fiche ?',
      removalHelp: 'Elle restera dans Bridgitte tant que ta demande n’est pas acceptée.',
      why: 'Pourquoi la supprimer ?',
      whyExample: 'Par exemple : la réponse est fausse',
      sendRemoval: 'Envoyer la demande',
      readyOne: '1 proposition prête à partir.',
      readyMany: '{n} propositions prêtes à partir.',
      help: 'Elles seront relues avant d’entrer dans Bridgitte. Tu verras la réponse dans « Mes fiches ».',
      unchangedOne: '1 fiche n’a rien de changé : elle reste ici.',
      unchangedMany: '{n} fiches n’ont rien de changé : elles restent ici.',
      send: 'Proposer',
      sending: 'Envoi {n} sur {total}…',
      sendingOne: 'Envoi…',
      nothingTitle: 'Rien à proposer pour le moment',
      allSent: 'Tout est déjà parti.',
      file: 'Enregistrer dans un fichier, en secours',
      sentOne: 'C’est envoyé. Merci !',
      sentMany: '{n} propositions envoyées. Merci !',
      withdrawn: 'Ta proposition est retirée.',
      answered: 'Trop tard : elle a déjà reçu une réponse.',
      left: 'Ce qui n’est pas parti reste ici : tu pourras réessayer.',
      offline: 'Pas de connexion.',
      denied: 'L’envoi est refusé pour le moment. Réessaie dans quelques minutes.',
      failed: 'L’envoi n’a pas marché.',
      similar: 'Une fiche de Bridgitte ressemble à la tienne :',
      similarAnswer: 'Sa bonne réponse :',
    },
    check: {
      ask: 'Faire vérifier',
      doubt: 'J’ai un doute',
      title: 'Faire vérifier cette fiche',
      newHelp: 'Elle attendra dans « À valider ». Quelqu’un avec un code de niveau 2 ou 3 pourra l’accepter ou la refuser. Elle n’entre pas dans Bridgitte avant.',
      changeHelp: 'Elle attendra dans « À valider ». Quelqu’un avec un code de niveau 3 pourra répondre. D’ici là, Bridgitte garde la version actuelle.',
      mine: 'C’est ta version modifiée qui sera vérifiée.',
      what: 'Ce que tu te demandes',
      example: 'Par exemple : est-ce vrai aussi avec une majeure 5e ?',
      send: 'Demander',
      resend: 'Renvoyer la demande',
      withdraw: 'Retirer la demande',
      waiting: 'Quelqu’un doit encore répondre au sujet de cette fiche : regarde « Mes fiches ».',
      sent: 'C’est demandé. Tu verras la réponse dans « Mes fiches ».',
      steps: { toSend: 'Pas encore partie', pending: 'En vérification', modified: 'Modifiée depuis', accepted: 'Vérifiée', corrected: 'Vérifiée, avec des corrections', refused: 'À corriger' },
      hint: 'Un doute sur une fiche ? « Faire vérifier », sous la fiche, demande d’abord l’avis des autres.',
      chip: 'À vérifier',
      question: 'Le doute : {text}',
      nothing: 'La fiche n’est pas modifiée : dis seulement si elle est bonne. Si elle est à corriger, écris pourquoi.',
      moved: 'La fiche de Bridgitte a changé depuis cette demande : elle ne peut plus être validée ainsi.',
      good: 'Elle est bonne',
      bad: 'À corriger',
    },
    merge: {
      chip: 'Mise à jour : relis-la',
      open: 'Choisir',
      title: 'Quelle version garder ?',
      help: 'Cette partie de la fiche a changé dans Bridgitte et chez toi. Tout le reste est déjà à jour.',
      theirs: 'Dans Bridgitte',
      mine: 'Chez toi',
      keepTheirs: 'Garder celle de Bridgitte',
      keepMine: 'Garder la mienne',
      done: 'C’est réglé. Relis la fiche, puis envoie-la.',
      gone: 'Il n’y a plus rien à choisir.',
      stopped: 'Bridgitte avait changé : j’ai remis tes changements sur la nouvelle version. Relis les fiches marquées, puis envoie-les.',
    },
    admin: {
      send: 'Enregistrer dans Bridgitte',
      readyOne: '1 modification prête.',
      readyMany: '{n} modifications prêtes.',
      help: 'Pas besoin d’un autre accord : Bridgitte sera à jour en une minute environ.',
      sentOne: 'C’est parti. Bridgitte sera à jour dans une minute environ.',
      sentMany: '{n} modifications parties. Bridgitte sera à jour dans une minute environ.',
      done: 'C’est enregistré dans Bridgitte.',
      refused: 'Bridgitte n’a pas tout pris : regarde la réponse sous la fiche.',
      change: 'Modifier cette fiche',
      remove: 'Supprimer de Bridgitte',
      removalHelp: 'Elle sera retirée de Bridgitte. Tu pourras la retrouver dans l’historique.',
      sendRemoval: 'Supprimer',
      asked: 'La suppression de cette fiche est en cours.',
    },
    review: {
      title: 'À valider',
      loading: 'Je cherche les propositions…',
      failed: 'Je n’arrive pas à lire les propositions.',
      none: 'Rien à relire pour le moment.',
      refresh: 'Actualiser',
      proposed: 'Propositions',
      read: 'Relire',
      by: 'Proposée par {name}, le {date}',
      types: { ajout: 'Nouvelle fiche', changement: 'Changement', suppression: 'Suppression' },
      gone: 'Cette proposition n’est plus à relire.',
      newTheme: 'Nouveau thème : {name}',
      taken: 'Cette fiche est déjà dans Bridgitte : tu peux seulement refuser.',
      missing: 'Cette fiche n’est plus dans Bridgitte : tu peux seulement refuser.',
      moved: 'Attention : la fiche de Bridgitte a changé depuis cette proposition. Si tu acceptes, tu remplaces la version actuelle.',
      movedRemoval: 'Attention : la fiche de Bridgitte a changé depuis cette demande. Voici la version actuelle.',
      nothing: 'Bridgitte a déjà exactement cette version.',
      before: 'Avant',
      after: 'Après',
      empty: '(rien)',
      changes: 'Ce qui change',
      whole: 'La fiche après le changement',
      fields: {
        titre: 'Le titre', question: 'La question', reponse: 'La bonne réponse', mauvaisesReponses: 'Les mauvaises réponses',
        explication: 'L’explication', difficulte: 'Le niveau', themes: 'Les thèmes', motsCles: 'Les mots-clés', jeu: 'Le jeu',
      },
      word: 'Un mot pour {name}',
      wordExample: 'Par exemple : merci, très bonne question !',
      accept: 'Accepter',
      refuse: 'Refuser',
      back: 'Retour à la liste',
      busy: 'En cours… Cela prend une minute environ.',
      noted: { yes: 'Acceptée', corrected: 'Acceptée avec corrections', no: 'Refusée' },
      correct: 'Corriger',
      correctAgain: 'Reprendre la correction',
      correcting: 'Tu corriges la fiche de {name}. Rien ne part avant ta réponse.',
      backToRequest: 'Retour',
      corrections: 'Tes corrections',
      corrected: 'La fiche corrigée',
      acceptCorrected: 'Accepter avec mes corrections',
      unfinished: 'Ta correction est incomplète. {what}.',
      drop: 'Abandonner mes corrections',
      dropTitle: 'Abandonner tes corrections ?',
      dropText: 'Elles seront effacées. La proposition redevient comme son auteur l’a envoyée.',
      dropAction: 'Effacer',
      correctionLost: 'Une proposition que tu corrigeais a changé ou a déjà sa réponse : ta correction est oubliée. Il faut relire.',
      wordNoted: 'Ton mot : {text}',
      change: 'Changer',
      undo: 'Annuler ma réponse',
      confirm: 'Confirmer ({n})',
      confirmHelp: 'Rien n’est envoyé avant « Confirmer ».',
      sending: 'Envoi {n} sur {total}…',
      sendingOne: 'Envoi…',
      doneOne: '1 réponse appliquée.',
      doneMany: '{n} réponses appliquées.',
      returnedOne: '1 fiche à relire.',
      returnedMany: '{n} fiches à relire.',
      kept: 'Tes réponses sont gardées : tu pourras réessayer.',
      slow: 'C’est envoyé, mais le résultat tarde. Regarde la liste dans quelques minutes.',
      someone: 'cette personne',
    },
    reports: {
      title: 'Signalées par des joueurs',
      chip: 'Signalée',
      one: '1 signalement',
      many: '{n} signalements',
      failed: 'Je n’arrive pas à lire les signalements.',
      gone: 'Cette fiche n’est plus dans Bridgitte.',
      screen: 'Fiche signalée',
      reasons: {
        reponse: 'La réponse semble fausse', explication: 'L’explication n’est pas claire', faute: 'Il y a une faute', autre: 'Autre',
      },
      tally: '{reason} : {n}',
      words: 'Ce qu’ils disent',
      noWords: 'Personne n’a écrit de mot.',
      reading: 'Je lis les autres signalements…',
      chosen: 'Réponse choisie : {text}',
      when: 'Le {date}, version {app}',
      help: 'La fiche reste dans l’app. Une fois corrigée, ou si elle est bonne, ferme le signalement.',
      settle: 'C’est réglé',
      dismiss: 'Sans suite',
      settled: 'C’est noté : la fiche n’est plus signalée.',
    },
    history: {
      title: 'Historique',
      open: 'Voir l’historique',
      help: 'Chaque changement garde la version d’avant : on peut toujours y revenir.',
      loading: 'Je cherche les versions…',
      failed: 'Je n’arrive pas à lire l’historique.',
      current: 'Version actuelle',
      restore: 'Revenir à cette version',
      added: 'Ajoutée : {text}',
      changed: 'Changée : {text}',
      removed: 'Supprimée : {text}',
      theme: 'Thème ajouté ou renommé : {text}',
      lostTheme: 'Thème enlevé : {text}',
      nothing: 'Première version, ou rien de changé dans les fiches.',
      more: 'Voir plus',
      restored: 'C’est fait : Bridgitte est revenue à cette version.',
      download: 'Télécharger toutes les fiches',
      downloaded: 'Le fichier « {name} » est prêt.',
    },
    themes: {
      title: 'Thèmes',
      help: 'Un thème ajouté par erreur peut être supprimé. Les fiches, elles, restent.',
      open: 'Supprimer un thème',
      mine: 'Ajoutés ici, pas encore dans Bridgitte',
      online: 'Dans Bridgitte',
      unused: 'Aucune fiche',
      usedOne: '1 fiche',
      usedMany: '{n} fiches',
      remove: 'Supprimer',
      none: 'Il n’y a aucun thème à supprimer.',
      confirmTitle: 'Supprimer le thème «\u00a0{name}\u00a0»\u00a0?',
      loseNone: 'Aucune fiche ne l’utilise.',
      loseOne: '1 fiche le perdra, sans autre changement.',
      loseMany: '{n} fiches le perdront, sans autre changement.',
      everyone: 'Il disparaîtra aussi de l’application.',
      done: 'Le thème est supprimé de Bridgitte.',
    },
    decks: {
      tab: 'Decks',
      title: 'Mes decks',
      help: 'Un deck, c’est une liste de fiches. Les élèves les reçoivent au hasard, les plus faciles d’abord.',
      noCode: 'Pour créer des decks, il faut un code enseignant. Si tu en as un, tape-le dans les paramètres ; sinon, demande-le à l’administrateur.',
      create: 'Nouveau deck',
      others: 'Decks des autres',
      noOther: 'Aucun pour le moment.',
      unnamed: 'Deck sans nom',
      empty: 'Aucune fiche',
      one: '1 fiche',
      many: '{n} fiches',
      steps: { draft: 'Pas encore enregistré', toSend: 'Pas encore parti', pending: 'Envoi en cours', refused: 'À revoir', accepted: 'Enregistré' },
      removing: 'Suppression en cours',
      conflictChip: 'Changé ailleurs',
      edit: 'Modifier',
      show: 'Voir',
      copy: 'Copier',
      remove: 'Supprimer',
      resend: 'Envoyer à nouveau',
      copyOf: 'Copie de {name}',
      newTitle: 'Nouveau deck',
      editTitle: 'Modifier le deck',
      name: 'Le nom du deck',
      nameExample: 'Par exemple : les ouvertures',
      nameHelp: 'Il sera visible de tous : n’y mets ni nom de personne, ni nom d’école.',
      pick: 'Choisir les fiches',
      add: 'Ajouter',
      inside: 'Dans le deck',
      addAll: 'Ajouter ces {n} fiches',
      done: 'C’est bon',
      place: 'Place de : {name}',
      up: 'Monter',
      down: 'Descendre',
      takeOut: 'Enlever du deck',
      save: 'Enregistrer le deck',
      back: 'Retour',
      missing: 'Ce deck n’existe plus.',
      changed: 'Ce deck a changé sur un autre appareil depuis que tu as commencé.',
      gone: 'Ce deck a été supprimé depuis que tu as commencé.',
      keepMine: 'Garder ce que j’ai fait',
      takeOnline: 'Prendre l’autre version',
      forget: 'L’oublier aussi',
      chooseFirst: 'Choisis d’abord quelle version garder, en haut de la page.',
      sending: 'C’est parti. Le deck sera enregistré dans une minute environ.',
      saved: 'Ton deck est enregistré.',
      removed: 'Le deck est supprimé.',
      left: 'Ton deck reste sur cet appareil : tu pourras l’envoyer à nouveau.',
      confirmTitle: 'Supprimer le deck «\u00a0{name}\u00a0»\u00a0?',
      confirmText: 'Les fiches, elles, restent dans Bridgitte.',
      errors: {
        name: 'Donne un nom au deck',
        longName: 'Le nom est trop long : 60 caractères au plus',
        cards: 'Mets au moins une fiche dans le deck',
        tooMany: 'Un deck contient 500 fiches au plus.',
      },
    },
    // Diaporama d'un deck, et choix avant de le télécharger.
    slides: {
      open: 'PowerPoint',
      title: 'Télécharger en PowerPoint',
      help: 'Une diapo par fiche, dans l’ordre du deck. Tu pourras tout modifier dans PowerPoint.',
      screen: 'Pour projeter',
      screenHelp: 'La réponse et l’explication apparaissent au clic.',
      paper: 'Pour imprimer',
      paperHelp: 'Les questions seules, sans les réponses.',
      making: 'Je prépare le fichier…',
      done: '« {name} » est dans tes téléchargements.',
      doneSome: '« {name} » est dans tes téléchargements, sans {n} fiche(s) introuvable(s).',
      failed: 'Le fichier n’a pas pu être préparé. Réessaie.',
      unnamedFile: 'Deck de Bridgitte',
      printedFile: ' (à imprimer)',
      answer: 'Réponse :',
      why: 'Pourquoi ?',
      handOf: 'Main {ofSeat}',
      vulnerable: 'Vulnérabilité : {who}',
      sides: { personne: 'aucune', NS: 'Nord-Sud', EO: 'Est-Ouest', tous: 'Tous vulnérables' },
      points: '{n} H',
      roles: { dummy: 'le mort', player: 'toi' },
      played: 'a joué',
      contract: 'Contrat :',
      by: 'par {seat}',
      trick: 'Pli {n}',
      leads: '{seat} entame',
      starts: '{seat} commence',
      earlier: 'Plis 1 à {n}',
      score: ' : Nord-Sud {ns}, Est-Ouest {eo}',
      earlierHidden: ' : déjà joués',
      names: {
        question: 'Question', answer: 'Réponse', why: 'Explication', auction: 'Enchères', mat: 'Tapis', seat: 'Joueur', hand: 'Cartes',
        trick: 'Titre du pli', toPlay: 'À jouer', contract: 'Contrat', points: 'Points',
      },
    },
    classes: {
      tab: 'Classes',
      title: 'Mes classes',
      help: 'Donne à un groupe d’élèves les decks qu’il doit apprendre.',
      noCode: 'Pour créer des classes, il faut un code enseignant. Si tu en as un, tape-le dans les paramètres ; sinon, demande-le à l’administrateur.',
      create: 'Nouvelle classe',
      unnamed: 'Classe sans nom',
      unreadable: 'Nom à réécrire',
      noDeck: 'Aucun deck',
      oneDeck: '1 deck',
      manyDecks: '{n} decks',
      steps: { draft: 'Pas encore enregistrée', toSend: 'Pas encore partie', pending: 'Envoi en cours', refused: 'À revoir', accepted: 'Enregistrée' },
      newTitle: 'Nouvelle classe',
      editTitle: 'Modifier la classe',
      name: 'Le nom de la classe',
      nameExample: 'Par exemple : débutants du mardi',
      nameHelp: 'Toi seul le vois.',
      code: 'Le code de la classe',
      codeHelp: 'Le même pour tous tes élèves. Ils le tapent dans les réglages de Bridgitte, à « Ma classe ».',
      lost: 'Le nom et le code de cette classe ne peuvent plus être lus. Écris un nom et donne un nouveau code.',
      copy: 'Copier',
      changeCode: 'Changer le code',
      codeConfirm: 'Changer le code de la classe ?',
      codeConfirmText: 'Une fois la classe enregistrée, l’ancien code ne marchera plus. Tes élèves devront taper le nouveau.',
      decks: 'Ses decks',
      decksHelp: 'Tes élèves découvriront les fiches du premier deck, puis celles du suivant.',
      noDeckYet: 'Aucun deck pour le moment : tu peux en ajouter plus tard.',
      addDeck: 'Ajouter un deck',
      noOtherDeck: 'Il n’y a pas d’autre deck à ajouter.',
      add: 'Ajouter',
      mine: 'à toi',
      place: 'Place de : {name}',
      takeOut: 'Enlever de la classe',
      save: 'Enregistrer la classe',
      missing: 'Cette classe n’existe plus.',
      changed: 'Cette classe a changé sur un autre appareil depuis que tu as commencé.',
      gone: 'Cette classe a été supprimée depuis que tu as commencé.',
      sending: 'C’est parti. La classe sera enregistrée dans une minute environ.',
      saved: 'Ta classe est enregistrée.',
      removed: 'La classe est supprimée.',
      left: 'Ta classe reste sur cet appareil : tu pourras l’envoyer à nouveau.',
      confirmTitle: 'Supprimer la classe «\u00a0{name}\u00a0»\u00a0?',
      confirmText: 'Son code ne marchera plus et ses élèves retrouveront toutes les fiches. Les decks restent.',
      usedOne: '1 classe l’utilise : elle le perdra.',
      usedMany: '{n} classes l’utilisent : elles le perdront.',
      usedMineOne: '1 de tes classes l’utilise : elle le perdra.',
      usedMineMany: '{n} de tes classes l’utilisent : elles le perdront.',
      errors: {
        name: 'Donne un nom à la classe',
        code: 'Donne un nouveau code à la classe',
        tooMany: 'Une classe a 100 decks au plus.',
      },
    },
    teachers: {
      codeTitle: 'Code enseignant',
      codeHelp: 'Il te donne tes decks et tes classes. C’est l’administrateur qui le crée.',
      code: 'Ton code enseignant',
      enter: 'Valider',
      toSettings: 'Ouvrir les paramètres',
      known: 'Ton code enseignant est enregistré sur cet appareil.',
      welcome: 'C’est bon : tu peux maintenant créer tes decks et tes classes.',
      forgetHelp: 'Si tu l’oublies ici, tes decks et tes classes enregistrés restent dans Bridgitte.',
      empty: 'Écris ton code enseignant.',
      wrong: 'Ce code n’est pas reconnu. S’il est tout neuf, attends une minute et réessaie.',
      changed: 'Ton code enseignant ne marche plus. Demande le nouveau à l’administrateur.',
      unread: 'Je n’arrive pas à vérifier ce code. Vérifie ta connexion.',
      title: 'Enseignants',
      help: 'Donne un code à chaque enseignant pour qu’il ait ses propres decks.',
      open: 'Gérer les enseignants',
      name: 'Ajouter un enseignant',
      nameExample: 'Son prénom',
      nameNeeded: 'Écris son prénom',
      create: 'Créer son code',
      rename: 'Nouveau prénom pour {name}',
      saveName: 'Enregistrer',
      busy: 'Un instant, je m’en occupe…',
      issued: 'Voici le code de {name} :',
      issuedHelp: 'Donne-le-lui. Il marchera dans une minute environ. Tu pourras le revoir ici.',
      copy: 'Copier',
      copied: 'Le code est copié.',
      notCopied: 'Je n’ai pas pu le copier : recopie-le à la main.',
      noted: 'C’est bon',
      none: 'Pas encore d’enseignant.',
      unreadable: 'Prénom à réécrire',
      noDeck: 'Aucun deck',
      oneDeck: '1 deck',
      manyDecks: '{n} decks',
      oneClass: '1 classe',
      manyClasses: '{n} classes',
      showCode: 'Voir le code',
      hideCode: 'Cacher le code',
      close: 'Fermer',
      noCode: 'Son code ne peut pas être montré. Donne-lui-en un nouveau pour pouvoir le revoir.',
      newCode: 'Nouveau code',
      changeName: 'Changer le prénom',
      remove: 'Retirer',
      codeConfirm: 'Donner un nouveau code à {name} ?',
      codeConfirmText: 'L’ancien ne marchera plus. Ses decks et ses classes restent.',
      codeConfirmLost: 'Comme son code actuel ne peut pas être lu, il faudra réécrire le nom de ses classes et changer leur code.',
      removeConfirm: 'Retirer {name} ?',
      removeConfirmText: 'Son code ne marchera plus. Ses decks restent : tu pourras les supprimer un par un.',
      loseClass: 'Sa classe sera supprimée : ses élèves retrouveront toutes les fiches.',
      loseClasses: 'Ses {n} classes seront supprimées : leurs élèves retrouveront toutes les fiches.',
      renamed: 'Le prénom est changé. La liste se met à jour dans une minute environ.',
      removed: 'C’est fait. La liste se met à jour dans une minute environ.',
    },
    settings: {
      title: 'Paramètres',
      appearance: 'Apparence',
      choices: { light: 'Clair', dark: 'Sombre', device: 'Appareil' },
      deviceHelp: 'L’atelier suit le réglage de ton appareil.',
      // La même que copyrightNotice dans l'app (lib/app/app_version.dart).
      copyright: 'Bridgitte © 2026 anthow. Tous droits réservés. Les fiches appartiennent à leurs auteurs.',
      back: 'Retour',
    },
    nav: {
      home: 'Mes fiches',
      previous: 'Précédent',
      next: 'Suivant',
      finish: 'Terminer',
      step: 'Étape {n} sur 4',
      steps: ['Jeu', 'Question', 'Classement', 'Aperçu'],
    },
    question: {
      title: 'Quelle est ta question ?',
      help: 'Écris comme si tu parlais à un ami.',
      bidHelp: 'Pour une enchère, écris 2C, 2K, 2P, 2T ou 2SA\u00a0: le symbole s’affichera tout seul. '
        + 'Écris X pour Contre, XX pour Surcontre et P pour Passe. '
        + 'Pour des points, écris 15H ou 15-17 HL. '
        + 'Cœur, pique, carreau et trèfle deviennent aussi des symboles.',
      shown: 'Les joueurs verront :',
      cardTitle: 'Le titre',
      cardTitleExample: 'Par exemple : ouvrir avec 4-4 en majeures',
      cardTitleHelp: 'Pour retrouver la fiche dans une liste. Il ne s’affiche pas pendant la séance.',
      question: 'La question',
      questionExample: 'Par exemple : ton partenaire ouvre d’1 SA. Tu as 5 cartes à cœur. Que dis-tu ?',
      answer: 'La bonne réponse',
      answerExample: 'Par exemple : 2 Carreaux.',
      wrong: 'Mauvaise réponse {n}',
      wrongExample: 'Par exemple : 2 Cœurs.',
      wrongWhy: 'Pourquoi c’est faux ?',
      wrongWhyExample: 'Par exemple : ce serait le Texas pour les piques.',
      addWrong: '+ Ajouter une mauvaise réponse',
      removeWrong: 'Retirer',
      removeWrongLabel: 'Retirer la mauvaise réponse {n}',
      shuffled: 'Pour le joueur, les réponses seront mélangées. Tu peux écrire jusqu’à 8 mauvaises réponses : l’app en montrera 3 au hasard.',
      why: 'Pourquoi ?',
      optional: '(facultatif)',
      whyExample: 'Par exemple : c’est le Texas, le partenaire annoncera 2 Cœurs et jouera le coup.',
    },
    classify: {
      tags: 'Niveau et thèmes',
      title: 'Où ranger cette fiche ?',
      level: 'Le niveau',
      levels: ['Débutant', 'Intermédiaire', 'Avancé'],
      themes: 'Les thèmes',
      newTheme: 'Proposer un nouveau thème',
      newThemeExample: 'Par exemple : jeu de la carte',
      addTheme: 'Ajouter',
    },
    deal: {
      title: 'Le jeu de cartes',
      ofSeat: { N: 'de Nord', E: 'd’Est', S: 'de Sud', O: 'd’Ouest' },
      optional: 'Cette étape est facultative : tu peux la passer avec « Suivant ».',
      parts: { hands: 'Les mains', auction: 'Les enchères', play: 'Les cartes jouées' },
      empty: 'vide',
      touch: 'Touche les cartes {ofSeat}.',
      points: '{count} H',
      totalPoints: ' ({total} HL)',
      honorPoint: '{seat} : {count} point d’honneur ({total} HL)',
      honorPoints: '{seat} : {count} points d’honneur ({total} HL)',
      full: 'Cette main a déjà 13 cartes.',
      shortOne: 'Il manque 1 carte à la main {ofSeat}.',
      shortMany: 'Il manque {n} cartes à la main {ofSeat}.',
      taken: 'Cette carte est déjà chez un autre joueur.',
      dealer: 'Le donneur',
      vulnerability: 'La vulnérabilité',
      vulnerabilities: { personne: 'Personne', NS: 'Nord-Sud', EO: 'Est-Ouest', tous: 'Tous' },
      chooseDealer: 'Choisis d’abord le donneur.',
      turnBefore: 'C’est à',
      turnAfter: 'de parler.',
      over: 'Les enchères sont terminées.',
      highBids: 'Voir les contrats de 4 à 7',
      pass: 'Passe',
      double: 'Contre',
      redouble: 'Surcontre',
      undoBid: 'Annuler la dernière enchère',
      playHelp: 'Touche les cartes dans l’ordre où elles sont jouées. La première est l’entame.',
      trick: 'Pli {number}',
      tricksDone: 'Les plis joués',
      wonBy: 'remporté par {seat}',
      playTurnAfter: 'de jouer.',
      unknownTurn: 'Termine les enchères ou remplis les mains pour savoir qui joue.',
      allPlayed: 'Toutes les cartes sont jouées.',
      positions: ['1re', '2e', '3e', '4e'],
      ownCard: '{card}, main {ofSeat}',
      notInHand: '{card}, pas dans la main {ofSeat}',
      deduced: 'La main {ofSeat} est complétée avec les 13 cartes restantes.',
      issues: {
        other: '{card} est dans la main {ofOwner}, mais c’est {seat} qui joue.',
        missing: '{card} n’est pas dans la main {ofSeat}.',
      },
      player: 'Qui répond ?',
      guessed: 'Deviné d’après le jeu. Tu peux en choisir un autre.',
      showPoints: 'Montrer les points HL dans la question',
      pointsNoPlayer: 'Choisis d’abord qui répond pour pouvoir montrer ses points.',
      pointsMissing: 'Il faut les 13 cartes {ofSeat} pour compter ses points.',
      playerIsDummy: 'Le joueur que tu avais choisi est maintenant le mort : choisis-en un autre.',
      turnTableWhy: 'D’habitude, le déclarant est en Sud et le mort en Nord.',
      turnTable: 'Tourner la table',
      checkTexts: 'Vérifie ces textes, les places ont changé',
      seatMoved: '{from} devient {to}',
      textsChecked: 'J’ai vérifié',
      textNames: {
        titre: 'Le titre', question: 'La question', reponse: 'La bonne réponse', texte: 'Mauvaise réponse {n}',
        pourquoi: 'Mauvaise réponse {n}, pourquoi', explication: 'Pourquoi ?',
      },
      lead: 'Entame',
      then: 'Puis',
      undoPlay: 'Annuler la dernière carte',
      of: '{rank} de {suit}',
      heldBy: '{card}, déjà chez {seat}',
      played: '{card}, déjà jouée',
      suits: { P: 'pique', C: 'cœur', K: 'carreau', T: 'trèfle', SA: 'sans atout' },
      ranks: { A: 'As', R: 'Roi', D: 'Dame', V: 'Valet' },
    },
    preview: {
      title: 'Voilà ta fiche',
      help: 'C’est ce que verront les joueurs.',
      correction: 'Après avoir répondu, ils verront la correction. Les réponses seront mélangées.',
      drawn: 'À chaque fois, ils auront le choix entre la bonne réponse et 3 mauvaises tirées au hasard.',
      right: 'Bonne réponse',
      wrong: 'Mauvaise réponse',
      why: 'Pourquoi ?',
      hand: 'Main {ofSeat}',
      answers: 'Répond',
      points: '{total} HL',
      dealer: 'Donneur : {seat}',
      vulnerability: 'Vulnérabilité : {value}',
      auction: 'Enchères',
    },
    send: {
      thanks: 'Merci {name} !',
      thanksAnonymous: 'Merci !',
      readyOne: 'Ta fiche terminée est prête à partir.',
      readyMany: 'Tes {n} fiches terminées sont prêtes à partir.',
      leftOne: 'Celle à compléter reste ici.',
      leftMany: 'Les {n} fiches à compléter restent ici.',
      share: 'Envoyer par mail ou message',
      download: 'Enregistrer sur mon appareil',
      fileName: 'Le fichier s’appelle « {name} ». Envoie-le par mail ou par messagerie.',
      downloaded: 'Le fichier « {name} » est prêt. Envoie-le par mail ou par messagerie.',
      nothingTitle: 'Pas encore de fiche à envoyer',
      nothing: 'Aucune fiche n’est terminée. Il faut à chaque fiche une question, une bonne réponse, une mauvaise réponse et un niveau.',
    },
    errors: {
      author: 'Écris ton prénom',
      titre: 'Le titre est trop long : 60 caractères au plus',
      question: 'Écris la question',
      reponse: 'Écris la bonne réponse',
      mauvaisesReponses: 'Écris au moins une mauvaise réponse',
      wrongWithoutText: 'Écris la mauvaise réponse qui va avec ce « pourquoi »',
      sameAnswers: 'Deux réponses sont identiques : change l’une des deux',
      difficulte: 'Choisis un niveau',
      reason: 'Écris pourquoi',
      file: 'Ce fichier n’a pas été reconnu. Choisis un fichier préparé avec l’atelier.',
    },
  };
});

// Apparence de l'atelier : claire, sombre, ou celle de l'appareil (logique pure).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AtelierAppearance = factory();
  }
})(typeof window !== 'undefined' ? window : this, function () {
  var CHOICES = ['light', 'dark', 'device'];

  function isChoice(value) {
    return CHOICES.indexOf(value) >= 0;
  }

  // Choix relu de la sauvegarde ; celui de l'appareil s'il est absent ou inconnu.
  function restore(value) {
    return isChoice(value) ? value : 'device';
  }

  // Thème à afficher. index.html refait ce calcul avant le premier affichage.
  function themeOf(choice, deviceIsDark) {
    if (choice === 'device') return deviceIsDark ? 'dark' : 'light';
    return choice;
  }

  return { CHOICES: CHOICES, isChoice: isChoice, restore: restore, themeOf: themeOf };
});

// Enchères permises par les règles (logique pure).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./content-rules.js'));
  } else {
    root.AtelierAuction = factory(root.ContentRules);
  }
})(typeof window !== 'undefined' ? window : this, function (rules) {
  // Du plus faible au plus fort.
  var DENOMINATIONS = ['T', 'K', 'C', 'P', 'SA'];
  var CONTRACTS = [];
  [1, 2, 3, 4, 5, 6, 7].forEach(function (level) {
    DENOMINATIONS.forEach(function (denomination) {
      CONTRACTS.push(level + denomination);
    });
  });

  // Colonnes d'un tableau d'enchères, comme dans l'app : Sud d'abord, le mort étant toujours en Nord.
  var COLUMNS = ['S', 'O', 'N', 'E'];

  function nextSeat(seat) {
    return rules.SEATS[(rules.SEATS.indexOf(seat) + 1) % rules.SEATS.length];
  }

  function isPass(bid) {
    return bid === 'passe';
  }

  function isAuctionOver(bids) {
    if (bids.length < 4) return false;
    if (bids.every(isPass)) return true;
    return bids.slice(-3).every(isPass) && bids.some(function (bid) {
      return CONTRACTS.indexOf(bid) >= 0;
    });
  }

  function allowedBids(dealer, bids) {
    if (!dealer || isAuctionOver(bids)) return [];
    var highest = -1;
    var last = -1;
    bids.forEach(function (bid, index) {
      highest = Math.max(highest, CONTRACTS.indexOf(bid));
      if (!isPass(bid)) last = index;
    });
    var allowed = ['passe'].concat(CONTRACTS.slice(highest + 1));
    // Un écart impair désigne une enchère du camp adverse.
    if (last >= 0 && (bids.length - last) % 2 === 1) {
      if (CONTRACTS.indexOf(bids[last]) >= 0) allowed.push('X');
      if (bids[last] === 'X') allowed.push('XX');
    }
    return allowed;
  }

  // Un texte qui n'est que ce mot, souvent une réponse.
  var CALLS = {
    p: 'Passe', passe: 'Passe', x: 'Contre', contre: 'Contre',
    xx: 'Surcontre', surcontre: 'Surcontre', 'double contre': 'Surcontre',
  };

  function callIn(text) {
    var key = text.trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(CALLS, key) ? { suit: null, bid: CALLS[key] } : null;
  }

  var MAX_POINTS = 40;

  // « 15h », « 15-17 HL », « 15+ H » ; null si le nombre est trop grand ou l'intervalle à l'envers.
  function pointsIn(match) {
    var from = Number(match[3]);
    var to = match[4] ? Number(match[4]) : null;
    var more = Boolean(match[5] || match[7]);
    if ((to === null ? from : to) > MAX_POINTS || (to !== null && (from >= to || more))) return null;
    return {
      suit: null, bid: from + (to === null ? '' : '-' + to) + (more ? '+' : '') + '\u00a0' + match[6].toUpperCase(),
    };
  }

  var SUIT_NAME = /c(?:œ|oe)urs?|piques?|carreaux?|tr(?:è|e\u0300?)fles?|[ckpt]/giu;
  var SUIT_INITIALS = { c: 'C', p: 'P', t: 'T' };
  // Ce qui annonce une couleur juste avant une lettre seule : « 5 p », « Roi de P », « à P ».
  var SUIT_CONTEXT = /(?:^|[^\p{L}\p{N}])(?:\d{1,2}|à|a|en|de|du|des|les|le|au|aux|cartes?|fit|couleur|majeure|mineure)[ \u00a0]$/iu;

  // Un tiret suivi d'autre chose qu'une couleur : « T-shirt ».
  var HYPHENATED = /^-(?!(?:c(?:œ|oe)urs?|piques?|carreaux?|tr(?:è|e\u0300?)fles?|[ckpt])(?![\p{L}\p{N}]))[\p{L}\p{N}]/iu;

  // Une lettre seule n'est une couleur que si elle ne peut pas être autre chose.
  // `listed` : elle suit une autre couleur (« C ou P », « T, K »).
  function isSuitLetter(letter, before, after, listed) {
    if (/^['’]/.test(after)) return false; // c'est, t'as
    if (/(?:^|\n)[ \u00a0]*$/.test(before) && after.charAt(0) === ')') return false; // c) d'une liste
    if (HYPHENATED.test(after) || (/-$/.test(before) && !listed)) return false; // T-shirt, a-t-il
    if (letter === 'c' && /^[ \u00a0](?:est|était|étaient)(?!\p{L})/iu.test(after)) return false;
    if (letter === 't' && /^[ \u00a0](?:il|elle|on)(?!\p{L})/iu.test(after)) return false; // a t il
    // Sans contexte, « p » peut être Passe.
    return letter !== 'p' || listed || SUIT_CONTEXT.test(before);
  }

  // Couleurs nommées dans un texte (« cœur », « Piques », « K ») : { start, stop, part }.
  function suitsIn(text) {
    var attached = /[\p{L}\p{N}]/u;
    var found = [];
    var pattern = new RegExp(SUIT_NAME.source, 'giu');
    var match = pattern.exec(text);
    while (match !== null) {
      var start = match.index;
      var stop = start + match[0].length;
      var word = match[0].toLowerCase();
      var before = text.slice(0, start);
      var last = found[found.length - 1];
      var listed = Boolean(last) && /^(?:[ \u00a0]?[-–,/][ \u00a0]?|[ \u00a0](?:ou|et)[ \u00a0])$/i.test(text.slice(last.stop, start));
      if (attached.test(text.charAt(start - 1)) || attached.test(text.charAt(stop))) {
        // Un morceau du mot écarté ne compte pas non plus : ses bords sont collés.
        pattern.lastIndex = start + 1;
      } else if (word.length > 1 ? !/(?:par[ \u00a0]|contre-)$/i.test(before) : isSuitLetter(word, before, text.slice(stop), listed)) {
        var suit = word === 'k' || word.indexOf('ca') === 0 ? 'K' : SUIT_INITIALS[word.charAt(0)];
        found.push({ start: start, stop: stop, part: { suit: suit } });
      }
      match = pattern.exec(text);
    }
    return found;
  }

  // Découpe un texte en repérant les points et les enchères (« 2C », « 1 SA », « 1sa »), isolés des autres lettres et
  // chiffres. « X », « XX » et « P » (majuscules) sont Contre, Surcontre et Passe ; en toutes lettres,
  // ces mots ne sont reconnus que seuls : « contre 4P » peut vouloir dire autre chose.
  // Une couleur nommée (« cœur », « K ») donne { suit } sans enchère.
  // Mêmes règles que bid_text_parser.dart dans l'app : les cas de test sont partagés.
  function splitBids(text) {
    var alone = callIn(text);
    if (alone) return [alone];
    var pattern = new RegExp('([1-7])(?:([PCKTpckt])|[ \\u00a0]?[Ss][Aa])'
      + '|(\\d{1,2})(?:[ \\u00a0]*[-–—à][ \\u00a0]*(\\d{1,2}))?(\\+)?[ \\u00a0]?([Hh][Ll][Dd]|[Hh][Ll]|[Hh])(\\+)?|XX?|P', 'g');
    var attached = /[\p{L}\p{N}]/u;
    var suits = suitsIn(text);
    var found = suits.slice();
    var match = pattern.exec(text);
    while (match !== null) {
      var stop = match.index + match[0].length;
      // « 2 P » : la couleur, pas Passe.
      var isSuit = match[0] === 'P' && suits.some(function (one) { return one.start === match.index; });
      var isolated = !attached.test(text.charAt(match.index - 1)) && !attached.test(text.charAt(stop))
        && !(match[3] && text.charAt(stop) === '+');
      if (isSuit || !isolated) {
        // Un morceau du texte écarté peut encore compter.
        pattern.lastIndex = match.index + 1;
      } else {
        var part = match[1] ? contractIn(match) : match[3] ? pointsIn(match) : callIn(match[0]);
        if (part) found.push({ start: match.index, stop: stop, part: part });
      }
      match = pattern.exec(text);
    }
    found.sort(function (a, b) { return a.start - b.start; });
    var parts = [];
    var end = 0;
    found.forEach(function (one) {
      if (one.start > end) parts.push(text.slice(end, one.start));
      parts.push(one.part);
      end = one.stop;
    });
    if (end < text.length) parts.push(text.slice(end));
    return parts;
  }

  function contractIn(match) {
    var suit = match[2] ? match[2].toUpperCase() : null;
    return { level: match[1], suit: suit, bid: match[1] + '\u00a0' + (suit ? rules.SUIT_SYMBOLS[suit] : 'SA') };
  }

  return {
    splitBids: splitBids, COLUMNS: COLUMNS,
    CONTRACTS: CONTRACTS, nextSeat: nextSeat, allowedBids: allowedBids, isAuctionOver: isAuctionOver,
  };
});

// Composition d'un jeu en cliquant (logique pure). Le brouillon manipule des listes de cartes
// (« PA », « C10 ») ; le format de l'app n'est reconstruit qu'à la fin.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./content-rules.js'));
  } else {
    root.AtelierDealBuilder = factory(root.ContentRules);
  }
})(typeof window !== 'undefined' ? window : this, function (rules) {
  var HONOR_POINTS = { A: 4, R: 3, D: 2, V: 1 };

  function honorPoints(cards) {
    return cards.reduce(function (total, card) {
      return total + (HONOR_POINTS[card.slice(1)] || 0);
    }, 0);
  }

  // 1 point par carte à partir de la 5e d'une couleur, quels que soient ses honneurs.
  function lengthPoints(cards) {
    return rules.SUITS.reduce(function (total, suit) {
      var length = cards.filter(function (card) { return card[0] === suit; }).length;
      return total + Math.max(0, length - 4);
    }, 0);
  }

  function totalPoints(cards) {
    return honorPoints(cards) + lengthPoints(cards);
  }

  function handFromApp(hand) {
    var cards = [];
    rules.SUITS.forEach(function (suit) {
      var value = hand && hand[suit];
      if (value === undefined) return;
      rules.parseRanks(value).forEach(function (rank) {
        cards.push(suit + rank);
      });
    });
    return cards;
  }

  function fromAppDeal(deal) {
    var source = deal || {};
    var hands = {};
    rules.SEATS.forEach(function (seat) {
      hands[seat] = handFromApp((source.mains || {})[seat]);
    });
    return {
      donneur: source.donneur || null,
      vulnerabilite: source.vulnerabilite || null,
      mains: hands,
      encheres: (source.encheres || []).slice(),
      entame: source.entame || null,
      cartesJouees: (source.cartesJouees || []).slice(),
      joueur: source.joueur || null,
      points: source.points === true,
    };
  }

  // Dans une main complète, une couleur vide est une chicane ; sinon elle est omise.
  function handToApp(cards) {
    var hand = {};
    rules.SUITS.forEach(function (suit) {
      var ranks = rules.RANKS.filter(function (rank) { return cards.indexOf(suit + rank) >= 0; });
      if (ranks.length > 0 || cards.length === rules.MAX_HAND_SIZE) hand[suit] = ranks.join('');
    });
    return hand;
  }

  function toAppDeal(deal) {
    var result = {};
    if (deal.donneur) result.donneur = deal.donneur;
    if (deal.vulnerabilite) result.vulnerabilite = deal.vulnerabilite;
    var hands = {};
    rules.SEATS.forEach(function (seat) {
      if (deal.mains[seat].length > 0) hands[seat] = handToApp(deal.mains[seat]);
    });
    if (Object.keys(hands).length > 0) result.mains = hands;
    if (deal.encheres.length > 0) result.encheres = deal.encheres.slice();
    if (deal.entame) result.entame = deal.entame;
    if (deal.cartesJouees.length > 0) result.cartesJouees = deal.cartesJouees.slice();
    // Sans aucune main, la place du joueur et ses points ne veulent plus rien dire.
    if (deal.joueur && result.mains) result.joueur = deal.joueur;
    if (deal.points && result.mains) result.points = true;
    return Object.keys(result).length > 0 ? result : null;
  }

  function ownerOf(deal, card) {
    return rules.SEATS.find(function (seat) { return deal.mains[seat].indexOf(card) >= 0; }) || null;
  }

  function toggleCard(deal, seat, card) {
    var owner = ownerOf(deal, card);
    if (owner !== null && owner !== seat) return { deal: deal, refused: 'taken' };
    var cards = deal.mains[seat];
    if (owner === null && cards.length >= rules.MAX_HAND_SIZE) return { deal: deal, refused: 'full' };
    var changed = owner === null
      ? cards.concat(card)
      : cards.filter(function (other) { return other !== card; });
    return { deal: withHand(deal, seat, changed), refused: null };
  }

  // Toutes les cartes du jeu, par couleur puis de la plus forte à la plus faible.
  function deck() {
    var cards = [];
    rules.SUITS.forEach(function (suit) {
      rules.RANKS.forEach(function (rank) { cards.push(suit + rank); });
    });
    return cards;
  }

  // Les mains auxquelles il manque de 1 à 3 cartes : presque sûrement un oubli. Plus courte, une
  // main est montrée en partie exprès (une seule couleur, une fin de coup).
  function shortHands(deal) {
    return rules.SEATS.filter(function (seat) {
      var count = (deal.mains[seat] || []).length;
      return count >= rules.MAX_HAND_SIZE - 3 && count < rules.MAX_HAND_SIZE;
    });
  }

  // Quand trois mains sont complètes : la quatrième et les 13 cartes qui lui reviennent, sinon null.
  function deduceHand(deal) {
    var open = rules.SEATS.filter(function (seat) { return deal.mains[seat].length < rules.MAX_HAND_SIZE; });
    if (open.length !== 1) return null;
    return {
      seat: open[0],
      cards: deck().filter(function (card) { return [null, open[0]].indexOf(ownerOf(deal, card)) >= 0; }),
    };
  }

  function withHand(deal, seat, cards) {
    var hands = Object.assign({}, deal.mains);
    hands[seat] = cards;
    return Object.assign({}, deal, { mains: hands });
  }

  function playCard(deal, card) {
    if (deal.entame === card || deal.cartesJouees.indexOf(card) >= 0) return deal;
    if (!deal.entame) return Object.assign({}, deal, { entame: card });
    return Object.assign({}, deal, { cartesJouees: deal.cartesJouees.concat(card) });
  }

  function undoPlay(deal) {
    if (deal.cartesJouees.length > 0) {
      return Object.assign({}, deal, { cartesJouees: deal.cartesJouees.slice(0, -1) });
    }
    return Object.assign({}, deal, { entame: null });
  }

  return {
    shortHands: shortHands,
    fromAppDeal: fromAppDeal, toAppDeal: toAppDeal,
    honorPoints: honorPoints, lengthPoints: lengthPoints, totalPoints: totalPoints,
    deck: deck, deduceHand: deduceHand, withHand: withHand,
    toggleCard: toggleCard, ownerOf: ownerOf, playCard: playCard, undoPlay: undoPlay,
  };
});

// Plis : qui joue chaque carte, qui gagne, et si la carte vient de la bonne main (logique pure).
// Tout est déduit du jeu : le format de l'app ne garde que la suite des cartes jouées.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./content-rules.js'), require('./auction.js'),
      require('./deal-builder.js'));
  } else {
    root.AtelierPlay = factory(root.ContentRules, root.AtelierAuction, root.AtelierDealBuilder);
  }
})(typeof window !== 'undefined' ? window : this, function (rules, auction, builder) {
  var TRICK_SIZE = 4;
  var DECK_SIZE = 52;

  // Siège situé `count` places après `seat` (count peut être négatif).
  function seatAfter(seat, count) {
    return rules.SEATS[(rules.SEATS.indexOf(seat) + count + TRICK_SIZE) % TRICK_SIZE];
  }

  function contractOf(dealer, bids) {
    if (!dealer || !auction.isAuctionOver(bids)) return null;
    var calls = bids.map(function (bid, index) {
      return { bid: bid, trump: bid.slice(1), seat: seatAfter(dealer, index % TRICK_SIZE), side: index % 2 };
    }).filter(function (call) { return auction.CONTRACTS.indexOf(call.bid) >= 0; });
    if (calls.length === 0) return null;
    var last = calls[calls.length - 1];
    var first = calls.find(function (call) {
      return call.side === last.side && call.trump === last.trump;
    });
    return { bid: last.bid, trump: last.trump, declarer: first.seat };
  }

  // Place (0 à 3) de la carte gagnante, ou -1 si l'atout inconnu empêche de trancher.
  function winningIndex(cards, trump) {
    var led = cards[0][0];
    var followed = cards.every(function (card) { return card[0] === led; });
    if (trump === null && !followed) return -1;
    var suit = cards.some(function (card) { return card[0] === trump; }) ? trump : led;
    var best = -1;
    cards.forEach(function (card, index) {
      if (card[0] !== suit) return;
      if (best < 0 || rules.RANKS.indexOf(card.slice(1)) < rules.RANKS.indexOf(cards[best].slice(1))) {
        best = index;
      }
    });
    return best;
  }

  // Premier joueur du pli, d'après la première carte qui est dans une main.
  function leaderFromHands(deal, cards) {
    var index = cards.findIndex(function (card) { return builder.ownerOf(deal, card) !== null; });
    return index < 0 ? null : seatAfter(builder.ownerOf(deal, cards[index]), -index);
  }

  function issueOf(deal, card, seat) {
    if (seat === null) return null;
    var owner = builder.ownerOf(deal, card);
    if (owner === seat) return null;
    if (owner !== null) return { type: 'other', owner: owner };
    return deal.mains[seat].length === rules.MAX_HAND_SIZE ? { type: 'missing' } : null;
  }

  function playedCards(deal) {
    return (deal.entame ? [deal.entame] : []).concat(deal.cartesJouees);
  }

  // Cartes que le joueur dont c'est le tour peut jouer : celles de sa main si elle est complète, sinon
  // toutes celles qui ne sont pas chez un autre. Joueur inconnu : toutes les cartes non jouées.
  function playable(deal) {
    var played = playedCards(deal);
    var left = builder.deck().filter(function (card) { return played.indexOf(card) < 0; });
    var turn = analyse(deal).turn;
    if (turn === null) return left;
    var hand = deal.mains[turn];
    var own = left.filter(function (card) { return hand.indexOf(card) >= 0; });
    if (hand.length === rules.MAX_HAND_SIZE && own.length > 0) return own;
    return left.filter(function (card) { return [null, turn].indexOf(builder.ownerOf(deal, card)) >= 0; });
  }

  function analyse(deal) {
    var contract = contractOf(deal.donneur, deal.encheres);
    var trump = contract && contract.trump;
    var leader = contract && seatAfter(contract.declarer, 1);
    var played = playedCards(deal);
    var tricks = [];
    var turn = leader;
    for (var start = 0; start < played.length; start += TRICK_SIZE) {
      var cards = played.slice(start, start + TRICK_SIZE);
      var first = leader || leaderFromHands(deal, cards);
      var winner = null;
      if (cards.length === TRICK_SIZE && first !== null) {
        var index = winningIndex(cards, trump);
        winner = index < 0 ? null : seatAfter(first, index);
        leader = winner;
        turn = winner;
      } else {
        leader = null;
        turn = first === null || cards.length === TRICK_SIZE ? null : seatAfter(first, cards.length);
      }
      tricks.push({ cards: describeCards(deal, cards, first), winner: winner });
    }
    return { tricks: tricks, turn: played.length >= DECK_SIZE ? null : turn };
  }

  function describeCards(deal, cards, first) {
    return cards.map(function (card, index) {
      var seat = first === null ? null : seatAfter(first, index);
      return { card: card, seat: seat, issue: issueOf(deal, card, seat) };
    });
  }

  return { TRICK_SIZE: TRICK_SIZE, seatAfter: seatAfter, contractOf: contractOf, analyse: analyse, playedCards: playedCards, playable: playable };
});

// Places à la table : le mort, le joueur qui répond, et la table tournée (logique pure).
//
// ATTENTION : dummyOf et playerOf suivent les mêmes règles que
// lib/features/flashcards/domain/deal_seats.dart, et shownPoints que hand_points.dart ;
// les cas de test sont partagés (test/fixtures/players.json et points.json).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./content-rules.js'), require('./auction.js'), require('./play.js'),
      require('./deal-builder.js'));
  } else {
    root.AtelierSeating = factory(root.ContentRules, root.AtelierAuction, root.AtelierPlay, root.AtelierDealBuilder);
  }
})(typeof window !== 'undefined' ? window : this, function (rules, auction, play, builder) {
  var DECLARER_SEAT = 'S';
  // Un mot isolé, avec sa majuscule. « Est-ce », « Est-il » : c'est le verbe.
  var NAMED_SEAT = /(^|[^\p{L}\p{N}])(Nord|Sud|Ouest|Est(?!-\p{Ll}))(?![\p{L}\p{N}])/u;

  function declarerOf(deal) {
    var contract = play.contractOf(deal.donneur, deal.encheres);
    return contract && contract.declarer;
  }

  function dummyOf(deal) {
    var declarer = declarerOf(deal);
    return declarer && play.seatAfter(declarer, 2);
  }

  // La seule main donnée hors celle du mort, sinon celle de qui doit parler, sinon null.
  function guessPlayer(deal) {
    var dummy = dummyOf(deal);
    var seats = rules.SEATS.filter(function (seat) { return seat !== dummy && deal.mains[seat].length > 0; });
    if (seats.length === 1) return seats[0];
    var bids = deal.encheres;
    if (!deal.donneur || bids.length === 0 || auction.isAuctionOver(bids)) return null;
    var toSpeak = play.seatAfter(deal.donneur, bids.length % rules.SEATS.length);
    return seats.indexOf(toSpeak) >= 0 ? toSpeak : null;
  }

  // Place du joueur : celle que la fiche précise (sauf si c'est le mort), sinon la place devinée.
  function playerOf(deal) {
    return deal.joueur && deal.joueur !== dummyOf(deal) ? deal.joueur : guessPlayer(deal);
  }

  // Les points du joueur ne se comptent que si sa main est connue en entier.
  function canShowPoints(deal) {
    var player = playerOf(deal);
    return player !== null && deal.mains[player].length === rules.MAX_HAND_SIZE;
  }

  // Points HL à montrer dans la question, ou null.
  function shownPoints(deal) {
    return deal.points && canShowPoints(deal) ? builder.totalPoints(deal.mains[playerOf(deal)]) : null;
  }

  // Nombre de places dont il faut tourner la table pour amener le déclarant en Sud.
  function turnsNeeded(deal) {
    var declarer = declarerOf(deal);
    if (declarer === null) return 0;
    var count = rules.SEATS.length;
    return (rules.SEATS.indexOf(DECLARER_SEAT) - rules.SEATS.indexOf(declarer) + count) % count;
  }

  function needsTurning(deal) {
    return turnsNeeded(deal) > 0;
  }

  function turnVulnerability(value, turns) {
    if (turns % 2 === 0) return value;
    return { NS: 'EO', EO: 'NS' }[value] || value;
  }

  // Les enchères et les cartes jouées sont des suites : elles suivent le donneur et le déclarant.
  function turnTable(deal) {
    var turns = turnsNeeded(deal);
    function moved(seat) { return seat && play.seatAfter(seat, turns); }
    var hands = {};
    rules.SEATS.forEach(function (seat) { hands[moved(seat)] = deal.mains[seat]; });
    return Object.assign({}, deal, {
      donneur: moved(deal.donneur), joueur: moved(deal.joueur), mains: hands,
      vulnerabilite: turnVulnerability(deal.vulnerabilite, turns),
    });
  }

  // Textes de la fiche où une place est nommée. `index` : la mauvaise réponse concernée.
  function textsNamingSeats(card) {
    var all = [{ field: 'titre', text: card.titre || '' }, { field: 'question', text: card.question }, { field: 'reponse', text: card.reponse }];
    card.mauvaisesReponses.forEach(function (wrong, index) {
      all.push({ field: 'texte', index: index, text: wrong.texte });
      all.push({ field: 'pourquoi', index: index, text: wrong.pourquoi });
    });
    all.push({ field: 'explication', text: card.explication });
    return all.filter(function (entry) { return NAMED_SEAT.test(entry.text); });
  }

  return {
    declarerOf: declarerOf, dummyOf: dummyOf, playerOf: playerOf, canShowPoints: canShowPoints, shownPoints: shownPoints, turnsNeeded: turnsNeeded,
    needsTurning: needsTurning, turnTable: turnTable, textsNamingSeats: textsNamingSeats,
  };
});

// Règles des decks et des enseignants, communes à l'atelier et au programme qui reçoit les demandes.
// Une classe en ligne : { id, enseignant, version, decks, marque, prive } ; `marque` : tirée de son code ; `prive` : nom et code chiffrés.
// Un deck en ligne : { id, nom, fiches, enseignant, version } ; `fiches` : identifiants, dans l'ordre de l'enseignant.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./content-rules.js'));
  } else {
    root.AtelierDeckRules = factory(root.ContentRules);
  }
})(typeof window !== 'undefined' ? window : this, function (rules) {
  var FORMAT = 'bridgitte-decks';
  var VERSION = 1;
  var MAX_NAME = 60;
  var MAX_CARDS = 500;
  var MAX_DECKS = 200;
  var MAX_CLASSES = 100;
  var MAX_CLASS_DECKS = 100;
  var CLASS_CODE = /^[A-Z2-9]{4}-[A-Z2-9]{4}$/;
  var ID = /^[0-9a-f]{24}$/;
  // Largement assez pour une clé ou un prénom chiffrés.
  var MAX_SECRET = 2000;

  function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }

  function isId(value) { return typeof value === 'string' && ID.test(value); }

  function isShort(value) { return typeof value === 'string' && value !== '' && value.length <= MAX_SECRET; }

  // Ce qui empêche d'enregistrer ce deck : name, longName, cards, tooMany, broken, ou null.
  function problem(deck) {
    if (!isObject(deck) || !isId(deck.id) || typeof deck.nom !== 'string' || !Array.isArray(deck.fiches)) return 'broken';
    if (deck.nom.trim() === '') return 'name';
    if (deck.nom.trim().length > MAX_NAME) return 'longName';
    if (deck.fiches.length === 0) return 'cards';
    if (deck.fiches.length > MAX_CARDS) return 'tooMany';
    var sound = deck.fiches.every(function (id) { return typeof id === 'string' && rules.ID_PATTERN.test(id); });
    return sound && new Set(deck.fiches).size === deck.fiches.length ? null : 'broken';
  }

  function isSecret(value) { return isObject(value) && isShort(value.iv) && isShort(value.donnees); }

  // Ne garde que les champs connus. null si l'enseignant est abîmé.
  function toTeacher(raw) {
    if (!isSecret(raw) || !isId(raw.id) || !isId(raw.marque) || !isObject(raw.clePublique)
      || !isShort(raw.clePublique.x) || !isShort(raw.clePublique.y)) return null;
    var teacher = {
      id: raw.id, marque: raw.marque, clePublique: { kty: 'EC', crv: 'P-256', x: raw.clePublique.x, y: raw.clePublique.y },
      iv: raw.iv, donnees: raw.donnees,
    };
    ['nom', 'code'].forEach(function (field) {
      if (isSecret(raw[field])) teacher[field] = { iv: raw[field].iv, donnees: raw[field].donnees };
    });
    return teacher;
  }

  // Deck déjà enregistré ; il peut être vide si toutes ses fiches ont été supprimées de Bridgitte. null s'il est abîmé.
  function toDeck(raw) {
    if (!isObject(raw) || !isId(raw.enseignant) || !Number.isInteger(raw.version) || raw.version < 1) return null;
    var found = problem(raw);
    if (found !== null && found !== 'cards') return null;
    return { id: raw.id, nom: raw.nom.trim(), fiches: raw.fiches.slice(), enseignant: raw.enseignant, version: raw.version };
  }

  // Classe enregistrée. null si elle est abîmée.
  function toClass(raw) {
    if (!isObject(raw) || !isId(raw.id) || !isId(raw.enseignant) || !isId(raw.marque) || !isSecret(raw.prive)
      || !Number.isInteger(raw.version) || raw.version < 1 || !Array.isArray(raw.decks) || raw.decks.length > MAX_CLASS_DECKS
      || !raw.decks.every(isId) || new Set(raw.decks).size !== raw.decks.length) return null;
    return {
      id: raw.id, enseignant: raw.enseignant, version: raw.version, decks: raw.decks.slice(), marque: raw.marque,
      prive: { iv: raw.prive.iv, donnees: raw.prive.donnees },
    };
  }

  function uniqueIds(list, test) { return Array.from(new Set(list.filter(test))); }

  // Classe gardée sur un appareil (voir classes.js), ou null si elle est abîmée.
  function toClassDraft(raw) {
    var draft = isObject(raw) && Array.isArray(raw.decks) ? toLocal(raw) : null;
    return draft && Object.assign(draft, { code: CLASS_CODE.test(raw.code) ? raw.code : '', decks: uniqueIds(raw.decks, isId) });
  }

  // Deck gardé sur un appareil (voir decks.js), ou null s'il est abîmé. Il peut n'avoir encore ni nom ni fiche.
  function toDraft(raw) {
    var draft = isObject(raw) && Array.isArray(raw.fiches) ? toLocal(raw) : null;
    return draft && Object.assign(draft, {
      fiches: uniqueIds(raw.fiches, function (id) { return typeof id === 'string' && rules.ID_PATTERN.test(id); }),
    });
  }

  // Ce qu'ont en commun les éléments gardés sur un appareil (voir drafts.js).
  function toLocal(raw) {
    if (!isId(raw.id) || !isId(raw.enseignant) || typeof raw.nom !== 'string'
      || !Number.isInteger(raw.depuis) || raw.depuis < 0 || ['draft', 'toSend', 'pending', 'refused', 'accepted'].indexOf(raw.status) < 0) return null;
    var sent = raw.status !== 'draft';
    if (sent && (!isId(raw.demande) || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date))) return null;
    var draft = {
      id: raw.id, enseignant: raw.enseignant, nom: raw.nom, depuis: raw.depuis, vu: raw.vu === true, status: raw.status,
    };
    if (raw.supprime === true) draft.supprime = true;
    return sent ? Object.assign(draft, {
      demande: raw.demande, date: raw.date, number: Number.isInteger(raw.number) ? raw.number : null, reply: String(raw.reply || ''),
    }) : draft;
  }

  // { teachers, decks, classes }, ou null si ce n'est pas la copie des decks. Une entrée abîmée est écartée seule.
  function parse(text) {
    var file;
    try {
      file = JSON.parse(text);
    } catch (error) {
      return null;
    }
    if (!isObject(file) || file.format !== FORMAT || file.version !== VERSION || !Array.isArray(file.enseignants) || !Array.isArray(file.decks)) return null;
    return {
      teachers: file.enseignants.map(toTeacher).filter(Boolean), decks: file.decks.map(toDeck).filter(Boolean),
      classes: (Array.isArray(file.classes) ? file.classes : []).map(toClass).filter(Boolean),
    };
  }

  // Le texte publié. `cardIds` : les fiches de Bridgitte ; les autres sortent des decks. De même pour les decks des classes.
  function build(content, cardIds) {
    var known = new Set(cardIds);
    var decks = content.decks.map(toDeck).filter(Boolean);
    var knownDecks = new Set(decks.map(function (deck) { return deck.id; }));
    return JSON.stringify({
      format: FORMAT, version: VERSION,
      enseignants: content.teachers.map(toTeacher).filter(Boolean),
      decks: decks.map(function (deck) {
        return Object.assign({}, deck, { fiches: deck.fiches.filter(function (id) { return known.has(id); }) });
      }),
      classes: content.classes.map(toClass).filter(Boolean).map(function (item) {
        return Object.assign({}, item, { decks: item.decks.filter(function (id) { return knownDecks.has(id); }) });
      }),
    }) + '\n';
  }

  return {
    MAX_NAME: MAX_NAME, MAX_CARDS: MAX_CARDS, MAX_DECKS: MAX_DECKS, MAX_CLASSES: MAX_CLASSES, MAX_CLASS_DECKS: MAX_CLASS_DECKS,
    isId: isId, isSecret: isSecret, problem: problem, toTeacher: toTeacher, toDeck: toDeck, toDraft: toDraft,
    toClass: toClass, toClassDraft: toClassDraft,
    parse: parse, build: build,
  };
});

// État de l'atelier et ses transformations (logique pure : aucune modification en place).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./content-rules.js'), require('./texts.js'),
      require('./auction.js'), require('./deal-builder.js'), require('./play.js'), require('./seating.js'),
      require('./appearance.js'), require('./deck-rules.js'));
  } else {
    root.AtelierStore = factory(root.ContentRules, root.AtelierTexts, root.AtelierAuction,
      root.AtelierDealBuilder, root.AtelierPlay, root.AtelierSeating, root.AtelierAppearance, root.AtelierDeckRules);
  }
})(typeof window !== 'undefined' ? window : this, function (rules, texts, auction, builder, play, seating, appearance, deckRules) {
  var ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
  var ID_LENGTH = 8;
  // Les identifiants sont publics : jamais de prénom dedans.
  var ID_PREFIX = 'fiche-';
  // Les champs exigés pour quitter chaque étape (1 : le jeu, facultatif ; 2 : la question ; 3 : le classement).
  var STEP_FIELDS = { 2: ['titre', 'question', 'reponse', 'mauvaisesReponses'], 3: ['difficulte'] };

  var CONFLICT_FIELDS = ['titre', 'question', 'reponse', 'explication', 'difficulte', 'jeu'];

  function createState(options) {
    return {
      appThemes: options.appThemes, author: '', cards: [], proposedThemes: [], proposals: [], decisions: [], corrections: [], screen: 'home',
      editing: null, confirm: null, errors: {}, message: null, success: false,
      storageAvailable: true, send: null, appearance: 'device',
      // `status` : checking, locked, closed (aucun code publié) ou open. Jamais sauvegardé avec les fiches.
      access: options.access || { status: 'open', level: null, error: null, typed: '' },
      tab: 'mine', removal: null, check: null, conflict: null, sending: null, askAuthor: false,
      library: { status: 'loading', themes: [], cards: [], query: '', theme: '', level: 0, shown: null },
      // Propositions à relire. `busy` : une réponse est en cours. `shown` : numéro de la demande ouverte.
      // `returned` : raisons des réponses rendues, par numéro ; `sending` : { n, total } pendant l'envoi.
      review: { status: 'idle', items: [], shown: null, word: '', busy: false, sending: null, returned: {} },
      // Fiches signalées par les joueurs (voir reports.js). `shown` : la fiche ouverte.
      reports: { status: 'idle', items: [], shown: null, busy: false },
      // `versions` : [{ version, date, difference }], la plus récente d'abord.
      history: { status: 'idle', versions: [], more: false },
      // Decks commencés ou en route sur cet appareil (voir decks.js).
      decks: [],
      // De même pour les classes (voir classes.js).
      classes: [],
      // `me` : identifiant de l'enseignant qui a tapé son code ; `names` : prénoms, pour l'administrateur ;
      // `waiting` : le code retenu par l'appareil est en cours de vérification ;
      // `issued` : { name, code } d'un code tout neuf ; `revealed` : { id, code } du code regardé. Rien de tout cela n'est sauvegardé.
      teaching: {
        status: 'idle', teachers: [], online: [], classes: [], me: null, waiting: false, code: { checking: false, error: null }, shown: null, shownClass: null,
        names: {}, busy: false, issued: null, renaming: null, revealed: null,
      },
    };
  }

  function assign(object, changes) {
    return Object.assign({}, object, changes);
  }

  // Sans accents ni majuscules, pour comparer deux noms.
  function plain(text) {
    return String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/\s+/g, ' ').trim();
  }

  function slug(text) {
    return plain(text).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function newId(random) {
    var suffix = '';
    for (var i = 0; i < ID_LENGTH; i += 1) {
      suffix += ID_ALPHABET[Math.floor(random() * ID_ALPHABET.length)];
    }
    return ID_PREFIX + suffix;
  }

  function isBlank(value) {
    return typeof value !== 'string' || value.trim() === '';
  }

  function emptyWrong() {
    return { texte: '', pourquoi: '' };
  }

  function isBlankWrong(wrong) {
    return isBlank(wrong.texte) && isBlank(wrong.pourquoi);
  }

  // Ce qui empêche d'utiliser les mauvaises réponses, ou null. `index` : la case à corriger ;
  // `error` : la clé du message dans texts.errors.
  function wrongAnswerIssue(card) {
    var list = card.mauvaisesReponses;
    if (list.every(isBlankWrong)) return { index: 0, error: 'mauvaisesReponses' };
    var orphan = list.findIndex(function (wrong) {
      return isBlank(wrong.texte) && !isBlank(wrong.pourquoi);
    });
    if (orphan >= 0) return { index: orphan, error: 'wrongWithoutText' };
    var twin = rules.twinAnswerIndex(card.reponse, list);
    return twin >= 0 ? { index: twin, error: 'sameAnswers' } : null;
  }

  function cardStatus(card) {
    var missing = [];
    if ((card.titre || '').trim().length > rules.MAX_TITLE_LENGTH) missing.push('titre');
    if (isBlank(card.question)) missing.push('question');
    if (isBlank(card.reponse)) missing.push('reponse');
    if (wrongAnswerIssue(card)) missing.push('mauvaisesReponses');
    if (!rules.isValidDifficulty(card.difficulte)) missing.push('difficulte');
    if (isSoundDeal(card.jeu) && seating.needsTurning(builder.fromAppDeal(card.jeu))) missing.push('declarant');
    if (isSoundDeal(card.jeu) && builder.shortHands(builder.fromAppDeal(card.jeu)).length > 0) missing.push('cartes');
    if (card.conflits) missing.push('conflits');
    var complete = missing.length === 0
      && rules.validateFlashcard(rules.normalizeFlashcard(card), []).errors.length === 0;
    return { complete: complete, missing: missing };
  }

  // Un jeu absent, ou bien formé selon les règles de l'app (les jeux partiels le sont).
  function isSoundDeal(jeu) {
    if (jeu === undefined) return true;
    var errors = [];
    rules.validateDeal(jeu, errors);
    return errors.length === 0;
  }

  function isOptionalString(value) {
    return value === undefined || typeof value === 'string';
  }

  // Mauvaises réponses relues, ou null si elles sont abîmées. Une fiche d'avant le QCM n'en a
  // pas : elle reçoit une case à remplir.
  function toWrongAnswers(raw) {
    if (raw === undefined) return [emptyWrong()];
    if (!Array.isArray(raw) || !raw.every(function (wrong) {
      return wrong !== null && typeof wrong === 'object'
        && isOptionalString(wrong.texte) && isOptionalString(wrong.pourquoi);
    })) return null;
    if (raw.length === 0) return [emptyWrong()];
    return raw.map(function (wrong) {
      return { texte: wrong.texte || '', pourquoi: wrong.pourquoi || '' };
    });
  }

  // Fiche relue (sauvegarde ou fichier), ou null si ce n'en est pas une ou si elle est abîmée.
  function toCard(raw) {
    if (raw === null || typeof raw !== 'object' || typeof raw.id !== 'string' || raw.id === ''
      || typeof raw.question !== 'string' || typeof raw.reponse !== 'string'
      || !isOptionalString(raw.explication) || !isOptionalString(raw.titre)
      || !isSoundDeal(raw.jeu)) {
      return null;
    }
    var wrongAnswers = toWrongAnswers(raw.mauvaisesReponses);
    if (wrongAnswers === null) return null;
    var card = {
      id: raw.id,
      themes: Array.isArray(raw.themes)
        ? raw.themes.filter(function (id) { return typeof id === 'string'; }) : [],
      question: raw.question,
      reponse: raw.reponse,
      mauvaisesReponses: wrongAnswers,
      explication: raw.explication || '',
      difficulte: typeof raw.difficulte === 'number' ? raw.difficulte : null,
    };
    if (raw.titre) card.titre = raw.titre;
    if (raw.jeu !== undefined) card.jeu = raw.jeu;
    // L'atelier ne modifie pas les mots-clés, mais il les garde.
    var keywords = Array.isArray(raw.motsCles) ? raw.motsCles.filter(rules.isText) : [];
    if (keywords.length > 0) card.motsCles = keywords;
    // Version de Bridgitte, pour une fiche dont on propose un changement.
    var origin = raw.origine === undefined ? null : toCard(raw.origine);
    if (origin) card.origine = origin;
    if (origin && raw.aRelire === true) card.aRelire = true;
    var conflicts = origin && Array.isArray(raw.conflits) ? raw.conflits.map(toConflict).filter(Boolean) : [];
    if (conflicts.length > 0) card.conflits = conflicts;
    return card;
  }

  // Partie changée ici et dans Bridgitte (voir merge.js), ou null.
  function toConflict(raw) {
    if (raw === null || typeof raw !== 'object') return null;
    if (raw.field === 'mauvaisesReponses') {
      var list = Array.isArray(raw.list) ? toWrongAnswers(raw.list) : null;
      return list && { field: raw.field, list: list };
    }
    return CONFLICT_FIELDS.indexOf(raw.field) >= 0 ? { field: raw.field } : null;
  }

  // Proposition relue (voir proposals.js), ou null si elle est abîmée.
  function toProposal(raw) {
    if (raw === null || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.cardId !== 'string'
      || typeof raw.question !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)
      || ['ajout', 'changement', 'suppression'].indexOf(raw.kind) < 0
      || ['toSend', 'pending', 'accepted', 'refused'].indexOf(raw.status) < 0) return null;
    var proposal = {
      id: raw.id, kind: raw.kind, cardId: raw.cardId, question: raw.question, date: raw.date, status: raw.status,
      number: typeof raw.number === 'number' ? raw.number : null,
      reason: String(raw.reason || ''), reply: String(raw.reply || ''),
    };
    if (typeof raw.lot === 'string') proposal.lot = raw.lot;
    if (Array.isArray(raw.passees)) proposal.passees = raw.passees.filter(rules.isText);
    if (raw.corrected === true) proposal.corrected = true;
    if (raw.adopted === true) proposal.adopted = true;
    if (raw.check === true) Object.assign(proposal, { check: true, doubt: String(raw.doubt || '') });
    ['fiche', 'origine', 'sent'].forEach(function (field) {
      var card = raw[field] === undefined ? null : toCard(raw[field]);
      if (card) proposal[field] = rules.normalizeFlashcard(card);
    });
    if (proposal.kind !== 'ajout' && !proposal.origine) return null;
    return proposal.kind !== 'suppression' && !proposal.fiche ? null : proposal;
  }

  // Réponse notée, pas encore confirmée (voir review.js).
  function isDecision(raw) {
    return raw !== null && typeof raw === 'object' && typeof raw.id === 'string' && typeof raw.number === 'number'
      && typeof raw.signature === 'string'
      && typeof raw.accepted === 'boolean' && typeof raw.word === 'string' && (raw.seen === null || typeof raw.seen === 'string');
  }

  // Correction d'une proposition (voir review.js), ou null si elle est abîmée.
  function toCorrection(raw) {
    var card = raw !== null && typeof raw === 'object' ? toCard(raw.card) : null;
    if (!card || typeof raw.number !== 'number' || typeof raw.signature !== 'string'
      || (raw.seen !== null && typeof raw.seen !== 'string')) return null;
    return {
      number: raw.number, signature: raw.signature, seen: raw.seen, card: card,
      themes: Array.isArray(raw.themes) ? raw.themes.filter(isTheme) : [],
    };
  }

  function isTheme(theme) {
    return theme !== null && typeof theme === 'object' && typeof theme.id === 'string'
      && rules.ID_PATTERN.test(theme.id) && typeof theme.nom === 'string' && theme.nom !== '';
  }

  // « Majeure » et « Majeures » sont le même thème.
  function singular(name) { return plain(name).replace(/s(?= |$)/g, ''); }

  // Thème de l'app ou déjà proposé portant ce nom, au pluriel près ; le nom exact passe d'abord.
  function findTheme(state, name) {
    var all = state.appThemes.concat(state.proposedThemes);
    return all.find(function (theme) { return plain(theme.nom) === plain(name); })
      || all.find(function (theme) { return singular(theme.nom) === singular(name); });
  }

  function countTheme(cards, id) {
    return cards.filter(function (card) { return card.themes.indexOf(id) >= 0; }).length;
  }

  function withoutTheme(card, id) {
    return (card.themes || []).indexOf(id) < 0 ? card : assign(card, { themes: card.themes.filter(function (other) { return other !== id; }) });
  }

  // Un thème ajouté ici quitte la liste, les fiches et ce qui n'est pas encore parti.
  function removeTheme(state, id) {
    return assign(state, {
      proposedThemes: state.proposedThemes.filter(function (theme) { return theme.id !== id; }),
      cards: state.cards.map(function (card) { return withoutTheme(card, id); }),
      corrections: state.corrections.map(function (other) { return assign(other, { card: withoutTheme(other.card, id) }); }),
      proposals: state.proposals.map(function (proposal) {
        return proposal.status === 'toSend' && proposal.fiche ? assign(proposal, { fiche: withoutTheme(proposal.fiche, id) }) : proposal;
      }),
    });
  }

  // Un thème supprimé de Bridgitte ne doit pas rester, invisible, dans les fiches d'ici.
  // Il quitte aussi leur version de départ : sinon, au retour du thème (copie en ligne en retard), la fiche semblerait l'avoir perdu ici.
  function withKnownThemes(state) {
    var known = new Set(state.appThemes.concat(state.proposedThemes).map(function (theme) { return theme.id; }));
    function clean(card) {
      return !card || !card.themes || card.themes.every(function (id) { return known.has(id); }) ? card
        : assign(card, { themes: card.themes.filter(function (id) { return known.has(id); }) });
    }
    return assign(state, {
      cards: state.cards.map(function (card) {
        var next = clean(card);
        var origin = clean(card.origine);
        return origin === card.origine ? next : assign(next, { origine: origin });
      }),
      proposals: state.proposals.map(function (proposal) {
        var fiche = proposal.status === 'accepted' ? clean(proposal.fiche) : proposal.fiche;
        return fiche === proposal.fiche ? proposal : assign(proposal, { fiche: fiche });
      }),
    });
  }

  // Répare les copies abîmées le 28/12/2026 : ces quatre thèmes, tout juste créés, leur ont été retirés par erreur.
  var LOST_THEMES = ['reponses-majeure', 'reponses-mineure', 'redemande-ouvreur', 'deuxieme-enchere-repondant'];

  function withLostThemes(card) {
    if (!card.aRelire || !card.origine) return card;
    var lost = card.origine.themes.filter(function (id) { return card.themes.indexOf(id) < 0 && LOST_THEMES.indexOf(id) >= 0; });
    if (lost.length === 0) return card;
    var next = assign(card, { themes: card.origine.themes.filter(function (id) { return lost.indexOf(id) >= 0 || card.themes.indexOf(id) >= 0; })
      .concat(card.themes.filter(function (id) { return card.origine.themes.indexOf(id) < 0; })) });
    if (JSON.stringify(rules.normalizeFlashcard(next)) === JSON.stringify(rules.normalizeFlashcard(card.origine))) delete next.aRelire;
    return next;
  }

  function findCard(state, id) {
    return state.cards.find(function (card) { return card.id === id; });
  }

  // Correction en cours d'une proposition, ou undefined (voir review.js).
  function openCorrection(state) {
    var number = state.editing && state.editing.correction;
    return number ? state.corrections.find(function (other) { return other.number === number; }) : undefined;
  }

  // La fiche ouverte dans l'éditeur : une des siennes, ou la correction d'une proposition. undefined si elle n'existe plus.
  function editedCard(state) {
    if (!state.editing.correction) return findCard(state, state.editing.id);
    var correction = openCorrection(state);
    return correction && correction.card;
  }

  // Thèmes que l'on n'a pas encore dans Bridgitte : les siens, et ceux de l'auteur pendant une correction.
  function newThemes(state) {
    var correction = openCorrection(state);
    return correction ? state.proposedThemes.concat(correction.themes.filter(function (theme) {
      return !state.appThemes.concat(state.proposedThemes).some(function (other) { return other.id === theme.id; });
    })) : state.proposedThemes;
  }

  function comparable(card) {
    var result = rules.normalizeFlashcard(card);
    return JSON.stringify(result.themes ? assign(result, { themes: result.themes.slice().sort() }) : result);
  }

  // Retour à la proposition. Une correction qui ne change rien est oubliée.
  function leaveCorrection(state) {
    var correction = openCorrection(state);
    var item = state.review.items.find(function (other) { return other.number === state.editing.correction; });
    var useless = correction && item && comparable(correction.card) === comparable(item.card);
    return assign(state, {
      screen: 'request', editing: null, confirm: null, errors: {},
      corrections: useless ? state.corrections.filter(function (other) { return other !== correction; }) : state.corrections,
    });
  }

  function freshId(state, random) {
    var id = newId(random);
    while (findCard(state, id)) id = newId(random);
    return id;
  }

  function open(state, id) {
    return assign(state, {
      screen: 'edit', editing: { id: id, step: 1, part: 'hands', seat: 'S' }, errors: {},
    });
  }

  function isEmpty(card) {
    return isBlank(card.titre || '') && isBlank(card.question) && isBlank(card.reponse) && isBlank(card.explication)
      && card.mauvaisesReponses.every(isBlankWrong)
      && card.difficulte === null && card.themes.length === 0 && !card.jeu;
  }

  function showHome(state) {
    return assign(state, { screen: 'home', editing: null, confirm: null, errors: {}, send: null });
  }

  // La fiche quittée sans rien y avoir mis est retirée.
  function goHome(state) {
    var editing = state.editing;
    if (editing && editing.correction) return leaveCorrection(state);
    var cards = editing
      ? state.cards.filter(function (card) { return card.id !== editing.id || !isEmpty(card); })
      : state.cards;
    return showHome(assign(state, { cards: cards }));
  }

  function isFirstVisit(state) {
    return state.cards.length === 0 && state.proposals.length === 0;
  }

  function changeLibrary(state, change) {
    return assign(state, { library: assign(state.library, change) });
  }

  function changeCard(state, change) {
    if (state.editing.correction) {
      return assign(state, {
        corrections: state.corrections.map(function (other) {
          return other.number === state.editing.correction ? assign(other, { card: change(other.card) }) : other;
        }),
      });
    }
    return assign(state, {
      cards: state.cards.map(function (card) {
        return card.id === state.editing.id ? change(card) : card;
      }),
    });
  }

  function currentDeal(state) {
    return builder.fromAppDeal(editedCard(state).jeu);
  }

  function changeDeal(state, change) {
    var deal = currentDeal(state);
    var next = change(deal);
    if (next === deal) return state;
    // Le mort ne joue pas : la fin des enchères peut enlever le joueur choisi.
    var isDummy = next.joueur !== null && next.joueur === seating.dummyOf(next);
    if (isDummy) next = assign(next, { joueur: null });
    if (next.points && !seating.canShowPoints(next)) next = assign(next, { points: false });
    return changeCard(isDummy ? assign(state, { message: texts.deal.playerIsDummy }) : state, function (card) {
      var result = assign(card, {});
      var jeu = builder.toAppDeal(next);
      if (jeu) result.jeu = jeu;
      else delete result.jeu;
      return result;
    });
  }

  function withoutError(state, field) {
    var errors = assign(state.errors, {});
    delete errors[field];
    return assign(state, { errors: errors });
  }

  function stepErrors(card, step) {
    var fields = STEP_FIELDS[step] || [];
    var errors = {};
    cardStatus(card).missing.forEach(function (field) {
      if (fields.indexOf(field) < 0) return;
      var key = field === 'mauvaisesReponses' ? wrongAnswerIssue(card).error : field;
      errors[field] = texts.errors[key];
    });
    return errors;
  }

  function nextStep(state) {
    var step = state.editing.step;
    var errors = stepErrors(editedCard(state), step);
    if (Object.keys(errors).length > 0) return assign(state, { errors: errors });
    return assign(state, {
      editing: assign(state.editing, { step: Math.min(step + 1, 4) }), errors: {},
    });
  }

  function previousStep(state) {
    if (state.editing.step === 1) return goHome(state);
    return assign(state, {
      editing: assign(state.editing, { step: state.editing.step - 1 }), errors: {},
    });
  }

  function changeWrongAnswers(state, change) {
    return changeCard(withoutError(state, 'mauvaisesReponses'), function (card) {
      return assign(card, { mauvaisesReponses: change(card.mauvaisesReponses) });
    });
  }

  function setThemes(state, change) {
    return changeCard(state, function (card) {
      return assign(card, { themes: change(card.themes) });
    });
  }

  function checkTheme(state, id) {
    return setThemes(state, function (themes) {
      return themes.indexOf(id) >= 0 ? themes : themes.concat(id);
    });
  }

  function proposeTheme(state, name) {
    var nom = String(name).trim();
    if (nom === '') return state;
    var existing = findTheme({ appThemes: state.appThemes, proposedThemes: newThemes(state) }, nom);
    if (existing) return checkTheme(state, existing.id);
    var base = slug(nom) || 'theme';
    var taken = state.appThemes.concat(newThemes(state)).map(function (theme) { return theme.id; });
    var id = base;
    for (var i = 2; taken.indexOf(id) >= 0; i += 1) id = base + '-' + i;
    var proposed = state.proposedThemes.concat({ id: id, nom: nom });
    return checkTheme(assign(state, { proposedThemes: proposed }), id);
  }

  function confirm(state) {
    var asked = state.confirm;
    var closed = assign(state, { confirm: null });
    if (!asked) return closed;
    if (asked.type === 'delete') {
      return assign(closed, {
        cards: state.cards.filter(function (card) { return card.id !== asked.id; }),
      });
    }
    if (asked.type === 'correction') {
      return assign(closed, {
        corrections: state.corrections.filter(function (other) { return other.number !== asked.number; }),
        decisions: state.decisions.filter(function (other) { return other.number !== asked.number; }),
      });
    }
    // Un thème de Bridgitte est supprimé par une demande (voir main.js).
    if (asked.type === 'theme') return asked.online ? closed : removeTheme(closed, asked.id);
    return changeDeal(closed, function (deal) {
      return assign(deal, { donneur: asked.value, encheres: [] });
    });
  }

  // Toucher à nouveau le choix en cours l'enlève.
  function toggled(current, value) {
    return current === value ? null : value;
  }

  // Les enchères dépendent du donneur : les effacer demande confirmation.
  function setDealer(state, value) {
    var deal = currentDeal(state);
    var donneur = toggled(deal.donneur, value);
    if (deal.encheres.length > 0) return assign(state, { confirm: { type: 'dealer', value: donneur } });
    return changeDeal(state, function () { return assign(deal, { donneur: donneur }); });
  }

  // Retient la main déduite et son contenu d'avant, pour pouvoir la rendre (null : aucune).
  function setDeduced(state, deduced) {
    return assign(state, { editing: assign(state.editing, { deduced: deduced }) });
  }

  // Donne à la quatrième main les 13 cartes restantes.
  function completeHand(state, found) {
    var before = currentDeal(state).mains[found.seat];
    var next = changeDeal(state, function (deal) { return builder.withHand(deal, found.seat, found.cards); });
    return assign(setDeduced(next, { seat: found.seat, cards: before }), {
      message: texts.deal.deduced.replace('{ofSeat}', texts.deal.ofSeat[found.seat]), success: true,
    });
  }

  // Une carte retirée : la main déduite d'elle n'est plus sûre et reprend son contenu d'avant, sauf si
  // c'est elle qu'on modifie.
  function releaseHand(state, seat) {
    var deduced = state.editing.deduced;
    if (!deduced) return state;
    var next = deduced.seat === seat ? state : changeDeal(state, function (deal) {
      return builder.withHand(deal, deduced.seat, deduced.cards);
    });
    return setDeduced(next, null);
  }

  function toggleCard(state, card) {
    var seat = state.editing.seat;
    var deal = currentDeal(state);
    var result = builder.toggleCard(deal, seat, card);
    if (result.refused) return assign(state, { message: texts.deal[result.refused] });
    var next = changeDeal(state, function () { return result.deal; });
    var size = result.deal.mains[seat].length;
    if (size < deal.mains[seat].length) return releaseHand(next, seat);
    var found = size === rules.MAX_HAND_SIZE ? builder.deduceHand(result.deal) : null;
    return found ? completeHand(next, found) : next;
  }

  function setSeat(state, seat) {
    var next = assign(state, { editing: assign(state.editing, { seat: seat }) });
    var found = builder.deduceHand(currentDeal(next));
    return found && found.seat === seat ? completeHand(next, found) : next;
  }

  function setPlayer(state, value) {
    return changeDeal(state, function (deal) {
      return value === seating.dummyOf(deal) ? deal : assign(deal, { joueur: toggled(deal.joueur, value) });
    });
  }

  function togglePoints(state) {
    return changeDeal(state, function (deal) {
      return seating.canShowPoints(deal) ? assign(deal, { points: !deal.points }) : deal;
    });
  }

  // `turned` : de combien de places la table a tourné depuis que les textes ont été vérifiés.
  function turnTable(state) {
    var deal = currentDeal(state);
    var turns = seating.turnsNeeded(deal);
    if (turns === 0) return state;
    var editing = state.editing;
    var named = seating.textsNamingSeats(editedCard(state)).length > 0;
    var next = changeDeal(state, function () { return seating.turnTable(deal); });
    return assign(next, {
      editing: assign(editing, {
        seat: play.seatAfter(editing.seat, turns), deduced: null,
        turned: named ? ((editing.turned || 0) + turns) % rules.SEATS.length : null,
      }),
    });
  }

  var handlers = {
    setAuthor: function (state, action) {
      return assign(withoutError(state, 'author'), { author: action.value });
    },
    newCard: function (state, action) {
      // Le prénom n'est exigé qu'à la première visite.
      if (state.cards.length === 0 && isBlank(state.author)) {
        return assign(state, { errors: { author: texts.errors.author } });
      }
      var id = freshId(state, action.random);
      var card = {
        id: id, themes: [], question: '', reponse: '', mauvaisesReponses: [emptyWrong()],
        explication: '', difficulte: null,
      };
      return open(assign(state, { cards: state.cards.concat(card) }), id);
    },
    editCard: function (state, action) {
      if (!findCard(state, action.id)) return state;
      return changeCard(open(state, action.id), function (card) {
        if (!card.aRelire) return card;
        var read = assign(card, {});
        delete read.aRelire;
        return read;
      });
    },
    duplicateCard: function (state, action) {
      var cards = [];
      state.cards.forEach(function (card) {
        cards.push(card);
        if (card.id !== action.id) return;
        var copy = JSON.parse(JSON.stringify(card));
        copy.id = freshId(state, action.random);
        delete copy.origine;
        delete copy.conflits;
        delete copy.aRelire;
        cards.push(copy);
      });
      return assign(state, { cards: cards });
    },
    askDelete: function (state, action) {
      return assign(state, { confirm: { type: 'delete', id: action.id } });
    },
    confirm: confirm,
    cancel: function (state) { return assign(state, { confirm: null }); },
    goHome: goHome,
    openSend: function (state, action) {
      return assign(goHome(state), {
        screen: 'send', send: { date: action.date, canShare: action.canShare },
      });
    },
    accessChecking: function (state, action) {
      return assign(state, { access: { status: 'checking', level: null, error: null, typed: action.typed || '' } });
    },
    accessOpened: function (state, action) {
      return assign(state, { access: { status: 'open', level: action.level, error: null, typed: '' } });
    },
    // `error` : ce qui ne va pas avec le code écrit, ou rien quand on n'en a pas encore écrit.
    accessRefused: function (state, action) {
      return assign(showHome(state), {
        access: { status: action.closed ? 'closed' : 'locked', level: null, error: action.error || null, typed: action.typed || '' },
        tab: 'mine',
      });
    },
    setTab: function (state, action) { return assign(goHome(state), { tab: action.tab }); },
    libraryLoaded: function (state, action) {
      // Les thèmes de la base remplacent ceux livrés avec la page.
      return changeLibrary(withKnownThemes(assign(settleThemes(state, action.themes), { appThemes: action.themes })),
        { status: 'ready', themes: action.themes, cards: action.cards });
    },
    // Les fiches déjà chargées restent consultables.
    libraryFailed: function (state) {
      return state.library.status === 'ready' ? state : changeLibrary(state, { status: 'failed' });
    },
    libraryLoading: function (state) {
      return state.library.status === 'ready' ? state : changeLibrary(state, { status: 'loading' });
    },
    filterLibrary: function (state, action) {
      var change = {};
      change[action.field] = action.field === 'level' ? Number(action.value) : action.value;
      return changeLibrary(state, change);
    },
    clearFilters: function (state) { return changeLibrary(state, { query: '', theme: '', level: 0 }); },
    showCard: function (state, action) {
      return changeLibrary(assign(state, { screen: 'card', errors: {}, askAuthor: isBlank(state.author) }),
        { shown: action.id, from: state.screen });
    },
    // On revient là d'où l'on venait : la liste, ou le deck en cours.
    closeCard: function (state) {
      return ['deck', 'deckPick'].indexOf(state.library.from) >= 0 ? assign(state, { screen: state.library.from }) : goHome(state);
    },
    sendingStep: function (state, action) { return assign(state, { sending: action.step }); },
    historyChanged: function (state, action) {
      return assign(state, { history: assign(state.history, action.changes) });
    },
    openHistory: function (state) { return assign(goHome(state), { screen: 'history' }); },
    askRestore: function (state, action) {
      return assign(state, { confirm: { type: 'restore', version: action.version, date: action.date } });
    },
    openThemes: function (state) { return assign(state, { screen: 'themes' }); },
    // On revient là d'où l'on venait : la fiche en cours, ou les paramètres.
    closeThemes: function (state) { return assign(state, { screen: state.editing ? 'edit' : 'settings' }); },
    askThemeRemoval: function (state, action) {
      var mine = state.proposedThemes.find(function (theme) { return theme.id === action.id; });
      var theme = mine || state.appThemes.find(function (other) { return other.id === action.id; });
      if (!theme) return state;
      return assign(state, { confirm: {
        type: 'theme', id: theme.id, nom: theme.nom, online: !mine, count: countTheme(mine ? state.cards : state.library.cards, theme.id),
      } });
    },
    openSettings: function (state) { return assign(goHome(state), { screen: 'settings' }); },
    openTeachers: function (state) { return assign(state, { screen: 'teachers', errors: {}, teaching: assign(state.teaching, { revealed: null }) }); },
    pickCards: function (state) { return assign(state, { screen: 'deckPick', errors: {} }); },
    donePicking: function (state) { return assign(state, { screen: 'deck' }); },
    ask: function (state, action) { return assign(state, { confirm: action.confirm }); },
    setErrors: function (state, action) { return assign(state, { errors: action.errors }); },
    setAppearance: function (state, action) {
      return appearance.isChoice(action.value) ? assign(state, { appearance: action.value }) : state;
    },
    notifySuccess: function (state, action) {
      return assign(state, { message: action.message, success: true });
    },
    notifyProblem: function (state, action) { return assign(state, { message: action.message, success: false }); },
    storageUnavailable: function (state) { return assign(state, { storageAvailable: false }); },
    setText: function (state, action) {
      return changeCard(withoutError(state, action.field), function (card) {
        var result = assign(card, {});
        result[action.field] = action.value;
        return result;
      });
    },
    addWrong: function (state) {
      return changeWrongAnswers(state, function (list) {
        return list.length < rules.MAX_WRONG_ANSWERS ? list.concat(emptyWrong()) : list;
      });
    },
    removeWrong: function (state, action) {
      return changeWrongAnswers(state, function (list) {
        return list.length > 1
          ? list.filter(function (wrong, index) { return index !== action.index; })
          : list;
      });
    },
    setWrong: function (state, action) {
      return changeWrongAnswers(state, function (list) {
        return list.map(function (wrong, index) {
          if (index !== action.index) return wrong;
          var result = assign(wrong, {});
          result[action.field] = action.value;
          return result;
        });
      });
    },
    setDifficulty: function (state, action) {
      return changeCard(withoutError(state, 'difficulte'), function (card) {
        return assign(card, { difficulte: action.value });
      });
    },
    toggleTheme: function (state, action) {
      return setThemes(state, function (themes) {
        return themes.indexOf(action.id) >= 0
          ? themes.filter(function (id) { return id !== action.id; })
          : themes.concat(action.id);
      });
    },
    proposeTheme: function (state, action) { return proposeTheme(state, action.name); },
    next: nextStep,
    previous: previousStep,
    finish: goHome,
    setPart: function (state, action) {
      return assign(state, { editing: assign(state.editing, { part: action.part }) });
    },
    setSeat: function (state, action) { return setSeat(state, action.seat); },
    toggleCard: function (state, action) { return toggleCard(state, action.card); },
    setDealer: function (state, action) { return setDealer(state, action.value); },
    setVulnerability: function (state, action) {
      return changeDeal(state, function (deal) {
        return assign(deal, { vulnerabilite: toggled(deal.vulnerabilite, action.value) });
      });
    },
    setPlayer: function (state, action) { return setPlayer(state, action.value); },
    togglePoints: togglePoints,
    turnTable: turnTable,
    seatsChecked: function (state) {
      return assign(state, { editing: assign(state.editing, { turned: null }) });
    },
    bid: function (state, action) {
      return changeDeal(state, function (deal) {
        if (auction.allowedBids(deal.donneur, deal.encheres).indexOf(action.bid) < 0) return deal;
        return assign(deal, { encheres: deal.encheres.concat(action.bid) });
      });
    },
    undoBid: function (state) {
      return changeDeal(state, function (deal) {
        return assign(deal, { encheres: deal.encheres.slice(0, -1) });
      });
    },
    playCard: function (state, action) {
      return changeDeal(state, function (deal) {
        return play.playable(deal).indexOf(action.card) < 0 ? deal : builder.playCard(deal, action.card);
      });
    },
    undoPlay: function (state) { return changeDeal(state, builder.undoPlay); },
  };

  function update(state, action) {
    if (!Object.prototype.hasOwnProperty.call(handlers, action.type)) return state;
    // Un message ne reste affiché que jusqu'à l'action suivante.
    return handlers[action.type](assign(state, { message: null, success: false }), action);
  }

  function serialize(state) {
    return JSON.stringify({
      author: state.author, cards: state.cards, proposedThemes: state.proposedThemes, proposals: state.proposals,
      decisions: state.decisions, corrections: state.corrections, decks: state.decks, classes: state.classes,
    });
  }

  // Contenu d'une sauvegarde, ou null si elle est illisible.
  function readSaved(text) {
    var saved;
    try {
      saved = JSON.parse(text);
    } catch (error) {
      return null;
    }
    if (saved === null || typeof saved !== 'object' || !Array.isArray(saved.cards)) return null;
    var corrections = Array.isArray(saved.corrections) ? saved.corrections.map(toCorrection).filter(Boolean) : [];
    return {
      author: typeof saved.author === 'string' ? saved.author : '',
      cards: saved.cards.map(toCard).filter(Boolean),
      proposedThemes: Array.isArray(saved.proposedThemes) ? saved.proposedThemes.filter(isTheme) : [],
      proposals: Array.isArray(saved.proposals) ? saved.proposals.map(toProposal).filter(Boolean) : [],
      corrections: corrections,
      // Sans sa correction, un accord publierait la version fautive.
      decisions: Array.isArray(saved.decisions) ? saved.decisions.filter(function (raw) {
        return isDecision(raw) && (!raw.corrected || corrections.some(function (other) { return other.number === raw.number; }));
      }) : [],
      decks: Array.isArray(saved.decks) ? saved.decks.map(deckRules.toDraft).filter(Boolean) : [],
      classes: Array.isArray(saved.classes) ? saved.classes.map(deckRules.toClassDraft).filter(Boolean) : [],
    };
  }

  // Un thème proposé que l'app a adopté n'est plus « proposé » ; les fiches suivent son identifiant.
  function settleThemes(saved, appThemes) {
    var adopted = new Map();
    var proposed = saved.proposedThemes.filter(function (theme) {
      var known = findTheme({ appThemes: appThemes, proposedThemes: [] }, theme.nom)
        || appThemes.find(function (other) { return other.id === theme.id; });
      if (known) adopted.set(theme.id, known.id);
      return !known;
    });
    if (adopted.size === 0) return saved;
    function follow(card) {
      var themes = card.themes.map(function (id) { return adopted.get(id) || id; });
      return assign(card, { themes: Array.from(new Set(themes)) });
    }
    return assign(saved, {
      proposedThemes: proposed, cards: saved.cards.map(follow),
      corrections: saved.corrections.map(function (other) { return assign(other, { card: follow(other.card) }); }),
    });
  }

  function restore(text, options) {
    var state = createState(options);
    var saved = readSaved(text);
    if (saved === null) return state;
    saved.cards = saved.cards.filter(function (card) { return !isEmpty(card); }).map(withLostThemes);
    return assign(state, settleThemes(saved, state.appThemes));
  }

  // Un autre onglet a sauvegardé : on reprend ses données sans changer d'écran.
  function syncFromStorage(state, text) {
    var saved = readSaved(text);
    if (saved === null) return state;
    var next = assign(state, settleThemes(saved, state.appThemes));
    return next.editing && !editedCard(next) ? showHome(next) : next;
  }

  return {
    isFirstVisit: isFirstVisit,
    createState: createState, update: update, cardStatus: cardStatus, newId: newId,
    serialize: serialize, restore: restore,
    syncFromStorage: syncFromStorage, editedCard: editedCard, newThemes: newThemes, open: open, slug: slug, toCard: toCard, isTheme: isTheme,
    findTheme: findTheme, countTheme: countTheme, wrongAnswerIssue: wrongAnswerIssue,
  };
});

// Fichier envoyé à l'auteur de l'app, et sa reprise (logique pure).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./content-rules.js'), require('./texts.js'), require('./store.js'));
  } else {
    root.AtelierExchange = factory(root.ContentRules, root.AtelierTexts, root.AtelierStore);
  }
})(typeof window !== 'undefined' ? window : this, function (rules, texts, store) {
  var FORMAT = 'atelier-bridgitte';
  var VERSION = 1;

  // Extension .txt : le menu de partage des navigateurs refuse les autres.
  function fileName(author, date) {
    return 'fiches-' + (store.slug(author) || 'fiche') + '-' + date + '.txt';
  }

  // Seulement les nouvelles fiches : un changement ne se propose qu'en ligne.
  function buildFile(state, date) {
    var own = state.cards.filter(function (card) { return !card.origine; });
    var cards = own.filter(function (card) { return store.cardStatus(card).complete; })
      .map(rules.normalizeFlashcard);
    var themes = state.proposedThemes.filter(function (theme) {
      return cards.some(function (card) { return (card.themes || []).indexOf(theme.id) >= 0; });
    }).map(function (theme) {
      return { id: theme.id, nom: theme.nom };
    });
    var content = {
      format: FORMAT, version: VERSION, auteur: state.author, date: date, themes: themes, fiches: cards,
    };
    return {
      name: fileName(state.author, date),
      content: JSON.stringify(content, null, 2) + '\n',
      count: cards.length,
      excluded: own.length - cards.length,
    };
  }

  // Contenu brut du fichier, ou null si ce n'est pas un fichier de l'atelier.
  function parse(content) {
    var file;
    try {
      file = JSON.parse(content);
    } catch (error) {
      return null;
    }
    if (file === null || typeof file !== 'object' || file.format !== FORMAT
      || file.version !== VERSION || !Array.isArray(file.fiches)) {
      return null;
    }
    return file;
  }

  // Contenu relu pour l'atelier, ou null si le fichier ou une de ses fiches est abîmé.
  function read(content) {
    var file = parse(content);
    if (file === null) return null;
    var cards = file.fiches.map(store.toCard);
    if (cards.indexOf(null) >= 0) return null;
    return {
      author: typeof file.auteur === 'string' ? file.auteur : '',
      themes: Array.isArray(file.themes) ? file.themes.filter(store.isTheme) : [],
      cards: cards,
    };
  }

  // La phrase qui annonce `count` fiches, ou rien quand il n'y en a pas.
  function sentence(count, one, many) {
    if (count === 0) return '';
    return count === 1 ? one : many.replace('{n}', count);
  }

  function report(found, kept) {
    return [
      sentence(found, texts.home.foundOne, texts.home.foundMany),
      sentence(kept, texts.home.keptOne, texts.home.keptMany),
    ].filter(Boolean).join(' ');
  }

  // Ajoute les thèmes du fichier aux thèmes proposés. `renamed` associe l'identifiant d'un thème
  // du fichier à celui du thème de même nom déjà connu.
  function mergeThemes(state, themes) {
    var proposed = state.proposedThemes.slice();
    var renamed = new Map();
    themes.forEach(function (theme) {
      var known = store.findTheme(
        { appThemes: state.appThemes, proposedThemes: proposed }, theme.nom);
      if (known) renamed.set(theme.id, known.id);
      else if (!proposed.some(function (other) { return other.id === theme.id; })) {
        proposed.push({ id: theme.id, nom: theme.nom });
      }
    });
    return { proposed: proposed, renamed: renamed };
  }

  // Ce que la fiche contient, pour comparer deux versions : l'ordre des thèmes ne compte pas.
  function fingerprint(card) {
    var normalized = rules.normalizeFlashcard(card);
    if (normalized.themes) normalized.themes.sort();
    return JSON.stringify(normalized);
  }

  // Ajoute les fiches inconnues. Une fiche déjà ici garde sa version locale ; `kept` compte
  // celles dont le fichier proposait une version différente.
  function mergeCards(own, incoming, renamed) {
    var cards = own.slice();
    var kept = 0;
    incoming.forEach(function (card) {
      var themes = card.themes.map(function (id) { return renamed.get(id) || id; });
      var received = Object.assign({}, card, { themes: themes });
      var local = cards.find(function (other) { return other.id === card.id; });
      if (!local) cards.push(received);
      else if (fingerprint(local) !== fingerprint(received)) kept += 1;
    });
    return { cards: cards, kept: kept };
  }

  function resume(state, content) {
    var file = read(content);
    if (file === null) {
      return Object.assign({}, state, { message: texts.errors.file, success: false });
    }
    var themes = mergeThemes(state, file.themes);
    var merged = mergeCards(state.cards, file.cards, themes.renamed);
    return Object.assign({}, state, {
      author: state.author.trim() ? state.author : file.author,
      cards: merged.cards,
      proposedThemes: themes.proposed, screen: 'home', editing: null, confirm: null, errors: {},
      message: report(file.cards.length - merged.kept, merged.kept), success: true, send: null,
    });
  }

  return {
    fileName: fileName, buildFile: buildFile, parse: parse, fingerprint: fingerprint, resume: resume,
  };
});

// Codes d'accès : un code déchiffre le niveau, le token et la clé de signature qui lui correspondent.
// Utilisé par la page et par la commande qui crée les codes (codes.mjs). Aucun accès au navigateur ni au disque.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(globalThis.crypto);
  } else {
    root.AtelierAccess = factory(root.crypto);
  }
})(typeof window !== 'undefined' ? window : this, function (crypto) {
  // Volontairement lent : rend l'essai de tous les codes hors de portée.
  var ROUNDS = 600000;
  var FORMAT = 'bridgitte-proposition';
  var VERSION = 1;
  var SIGNATURE = { name: 'ECDSA', namedCurve: 'P-256' };

  function toBase64(bytes) {
    return btoa(String.fromCharCode.apply(null, new Uint8Array(bytes)));
  }

  function fromBase64(text) {
    return Uint8Array.from(atob(text), function (char) { return char.charCodeAt(0); });
  }

  // « Abeille, ÉCOLE » et « abeille-ecole » sont le même code.
  function normalizeCode(text) {
    return String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
      .split(/[^a-z]+/).filter(Boolean).join('-');
  }

  function deriveKey(code, access) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(normalizeCode(code)), 'PBKDF2', false, ['deriveKey'])
      .then(function (material) {
        return crypto.subtle.deriveKey(
          { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(access.sel), iterations: access.tours },
          material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      });
  }

  function createAccess(rounds) {
    return { sel: toBase64(crypto.getRandomValues(new Uint8Array(16))), tours: rounds || ROUNDS, niveaux: [] };
  }

  // Remplace l'entrée de ce niveau ; les autres sont gardées telles quelles.
  function withLevel(access, level, publicKey, encrypted) {
    var others = access.niveaux.filter(function (entry) { return entry.niveau !== level; });
    return Object.assign({}, access, {
      niveaux: others.concat(Object.assign({ niveau: level, clePublique: publicKey }, encrypted))
        .sort(function (a, b) { return a.niveau - b.niveau; }),
    });
  }

  function encrypt(access, code, secret) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return deriveKey(code, access).then(function (key) {
      return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(JSON.stringify(secret)));
    }).then(function (data) { return { iv: toBase64(iv), donnees: toBase64(data) }; });
  }

  // Donne un code à un niveau, avec une nouvelle clé de signature : l'ancien code ne vaut plus rien.
  function setLevel(access, level, code, token) {
    var publicKey;
    return crypto.subtle.generateKey(SIGNATURE, true, ['sign', 'verify']).then(function (pair) {
      return Promise.all([crypto.subtle.exportKey('jwk', pair.publicKey), crypto.subtle.exportKey('jwk', pair.privateKey)]);
    }).then(function (keys) {
      publicKey = keys[0];
      return encrypt(access, code, { token: token, cle: keys[1] });
    }).then(function (encrypted) { return withLevel(access, level, publicKey, encrypted); });
  }

  // Change le token en gardant le code et la clé de signature.
  function setToken(access, code, token) {
    return open(access, code).then(function (opened) {
      if (opened === null) throw new Error('Code inconnu.');
      var entry = access.niveaux.find(function (other) { return other.niveau === opened.level; });
      return encrypt(access, code, { token: token, cle: opened.key }).then(function (encrypted) {
        return withLevel(access, opened.level, entry.clePublique, encrypted);
      });
    });
  }

  // { level, token, key }, ou null si ce n'est le code d'aucun niveau.
  function open(access, code) {
    if (normalizeCode(code) === '') return Promise.resolve(null);
    return deriveKey(code, access).then(function (key) {
      return Promise.all(access.niveaux.map(function (entry) {
        return crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(entry.iv) }, key, fromBase64(entry.donnees))
          .then(function (data) {
            var secret = JSON.parse(new TextDecoder().decode(data));
            return { level: entry.niveau, token: secret.token, key: secret.cle };
          }, function () { return null; });
      }));
    }).then(function (results) { return results.find(Boolean) || null; });
  }

  function importKey(key, usage) {
    return crypto.subtle.importKey('jwk', key, SIGNATURE, false, [usage]);
  }

  function sign(key, text) {
    return importKey(key, 'sign').then(function (imported) {
      return crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, imported, new TextEncoder().encode(text));
    }).then(toBase64);
  }

  // Vrai si ce texte exact a été signé avec le code de ce niveau.
  function verify(access, level, text, signature) {
    var entry = access.niveaux.find(function (other) { return other.niveau === level; });
    if (!entry) return Promise.resolve(false);
    return verifyKey(entry.clePublique, text, signature);
  }

  function verifyKey(publicKey, text, signature) {
    return Promise.resolve().then(function () { return importKey(publicKey, 'verify'); }).then(function (imported) {
      return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, imported, fromBase64(signature),
        new TextEncoder().encode(text));
    }).catch(function () { return false; });
  }

  // Texte d'une demande : le message exact, son niveau et sa signature.
  function seal(text, level, signature) {
    return JSON.stringify({ format: FORMAT, version: VERSION, niveau: level, message: text, signature: signature });
  }

  // { level, message, signature, content }, ou null si ce n'est pas une demande de l'atelier. Ne vérifie pas la signature.
  function unseal(body) {
    try {
      var sealed = JSON.parse(body);
      if (sealed.format !== FORMAT || sealed.version !== VERSION || typeof sealed.message !== 'string'
        || typeof sealed.signature !== 'string') return null;
      var content = JSON.parse(sealed.message);
      if (content === null || typeof content !== 'object' || typeof content.id !== 'string') return null;
      return { level: sealed.niveau, message: sealed.message, signature: sealed.signature, content: content };
    } catch (error) {
      return null;
    }
  }

  // Le navigateur refuse le chiffrement sur une adresse non protégée (http).
  function isSupported() {
    return Boolean(crypto && crypto.subtle);
  }

  return {
    normalizeCode: normalizeCode, createAccess: createAccess, setLevel: setLevel, setToken: setToken, open: open,
    sign: sign, verify: verify, verifyKey: verifyKey, toBase64: toBase64, fromBase64: fromBase64, seal: seal, unseal: unseal,
    isSupported: isSupported,
  };
});

// Code enseignant : 6 mots qui déchiffrent la clé de signature d'une personne. Aucun accès au navigateur.
// En ligne, un enseignant : { id, marque, clePublique, iv, donnees, nom, code }.
//   marque : tirée du code, elle retrouve l'enseignant ; iv, donnees : sa clé de signature, chiffrée par le code ;
//   nom, code : { iv, donnees }, son prénom et son code, que seul le niveau 3 déchiffre. `code` manque aux plus anciens.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(globalThis.crypto, require('./access.js'));
  } else {
    root.AtelierTeacher = factory(root.crypto, root.AtelierAccess);
  }
})(typeof window !== 'undefined' ? window : this, function (crypto, access) {
  var WORD_COUNT = 6;
  // Volontairement lent, comme pour les codes d'accès.
  var ROUNDS = 600000;
  var SALT = 'bridgitte-enseignant-1';
  // Code d'une classe, dicté à des élèves : sans 0 et O, ni 1, I et L.
  var CLASS_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var CLASS_LENGTH = 8;
  // Plus léger que pour les autres codes : l'app le calcule sur un téléphone, et ce code n'ouvre que la liste des decks.
  // À reporter dans l'app avec le même sel si l'un des deux change.
  var CLASS_ROUNDS = 20000;
  var CLASS_SALT = 'bridgitte-classe-1';
  var SIGNATURE = { name: 'ECDSA', namedCurve: 'P-256' };

  function bytes(text) { return new TextEncoder().encode(text); }

  function hex(values) {
    return Array.from(values, function (byte) { return byte.toString(16).padStart(2, '0'); }).join('');
  }

  // `words` : une puissance de 2 mots, pour un tirage sans préférence.
  function draw(words) {
    return Array.from(crypto.getRandomValues(new Uint16Array(WORD_COUNT)), function (value) {
      return words[value % words.length];
    }).join('-');
  }

  // { key, mark } : la clé qui chiffre, et la marque publique.
  function derive(code, rounds) {
    return crypto.subtle.importKey('raw', bytes(access.normalizeCode(code)), 'PBKDF2', false, ['deriveBits']).then(function (material) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-512', salt: bytes(SALT), iterations: rounds || ROUNDS }, material, 512);
    }).then(function (bits) {
      var all = new Uint8Array(bits);
      return aesKey(all.slice(0, 32)).then(function (key) { return { key: key, mark: hex(all.slice(32, 44)) }; });
    });
  }

  function aesKey(raw) { return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); }

  function encrypt(key, value) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, bytes(JSON.stringify(value))).then(function (data) {
      return { iv: access.toBase64(iv), donnees: access.toBase64(data) };
    });
  }

  function decrypt(key, secret) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: access.fromBase64(secret.iv) }, key, access.fromBase64(secret.donnees))
      .then(function (data) { return JSON.parse(new TextDecoder().decode(data)); });
  }

  // Ce qui va avec un nouveau code : { marque, clePublique, iv, donnees }.
  // `secret` : celui de l'ancien code, pour que l'enseignant lise encore les noms de ses classes.
  function create(code, rounds, secret) {
    return Promise.all([derive(code, rounds), crypto.subtle.generateKey(SIGNATURE, true, ['sign', 'verify'])]).then(function (found) {
      return Promise.all([
        crypto.subtle.exportKey('jwk', found[1].publicKey), crypto.subtle.exportKey('jwk', found[1].privateKey),
      ]).then(function (keys) {
        var kept = secret || access.toBase64(crypto.getRandomValues(new Uint8Array(32)));
        return encrypt(found[0].key, { cle: keys[1], secret: kept }).then(function (secret) {
          return Object.assign({
            marque: found[0].mark, clePublique: { kty: keys[0].kty, crv: keys[0].crv, x: keys[0].x, y: keys[0].y },
          }, secret);
        });
      });
    });
  }

  // { id, key, secret }, ou null si ce code n'est celui d'aucun enseignant.
  function open(code, teachers, rounds) {
    if (access.normalizeCode(code) === '') return Promise.resolve(null);
    return derive(code, rounds).then(function (found) {
      var teacher = teachers.find(function (one) { return one.marque === found.mark; });
      if (!teacher) return null;
      return decrypt(found.key, teacher).then(function (data) {
        // Les plus anciens n'ont que la clé : leur secret en est tiré.
        return data.cle ? { id: teacher.id, key: data.cle, secret: data.secret } : { id: teacher.id, key: data, secret: 'cle:' + data.d };
      }, function () { return null; });
    });
  }

  // Clé des prénoms et des codes, tirée de la clé de signature du niveau 3 : elle ne change pas avec le token.
  function adminSecret(adminKey) {
    return crypto.subtle.digest('SHA-256', bytes('prenoms:' + adminKey.d)).then(aesKey);
  }

  function hide(text, adminKey) {
    return adminSecret(adminKey).then(function (key) { return encrypt(key, text); });
  }

  // Le texte, ou '' s'il est illisible (le code de niveau 3 a changé).
  function show(secret, adminKey) {
    return adminSecret(adminKey).then(function (key) { return decrypt(key, secret); })
      .then(function (text) { return typeof text === 'string' ? text : ''; }).catch(function () { return ''; });
  }

  function drawClassCode() {
    var letters = '';
    while (letters.length < CLASS_LENGTH) {
      var value = crypto.getRandomValues(new Uint8Array(1))[0];
      // 248 = 8 × 31 : au-delà, certaines lettres sortiraient plus souvent.
      if (value < 248) letters += CLASS_LETTERS[value % CLASS_LETTERS.length];
    }
    return letters.slice(0, 4) + '-' + letters.slice(4);
  }

  // Marque publique d'une classe. Majuscules, espaces et tirets ne comptent pas.
  function classMark(code) {
    var plain = String(code).toUpperCase().replace(/[^A-Z0-9]/g, '');
    return crypto.subtle.importKey('raw', bytes(plain), 'PBKDF2', false, ['deriveBits']).then(function (material) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(CLASS_SALT), iterations: CLASS_ROUNDS }, material, 96);
    }).then(function (bits) { return hex(new Uint8Array(bits)); });
  }

  function classKey(secret) { return crypto.subtle.digest('SHA-256', bytes('classes:' + secret)).then(aesKey); }

  // `names` : { nom, code } d'une classe.
  function hideClass(names, secret) { return classKey(secret).then(function (key) { return encrypt(key, names); }); }

  // { nom, code }, vides s'ils sont illisibles.
  function showClass(hidden, secret) {
    return classKey(secret).then(function (key) { return decrypt(key, hidden); })
      .then(function (names) { return { nom: String(names.nom || ''), code: String(names.code || '') }; })
      .catch(function () { return { nom: '', code: '' }; });
  }

  return {
    drawClassCode: drawClassCode, classMark: classMark, hideClass: hideClass, showClass: showClass, draw: draw, create: create, open: open, hide: hide, show: show,
  };
});

// Fiches de Bridgitte : lecture de la copie en ligne et recherche (logique pure).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./store.js'));
  } else {
    root.AtelierLibrary = factory(root.AtelierStore);
  }
})(typeof window !== 'undefined' ? window : this, function (store) {
  // Sans accents, majuscules, ligatures ni ponctuation : « Cœur ? » devient « coeur ».
  function plain(text) {
    return String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, ' ').trim();
  }

  // { themes, cards }, ou null si ce n'est pas la copie de la base. Une fiche abîmée est écartée.
  function parse(text) {
    var file;
    try {
      file = JSON.parse(text);
    } catch (error) {
      return null;
    }
    if (file === null || typeof file !== 'object' || file.format !== 'bridgitte-contenu' || file.version !== 1
      || !Array.isArray(file.themes) || !Array.isArray(file.fiches)) return null;
    return {
      themes: file.themes.filter(store.isTheme),
      cards: file.fiches.map(function (raw) {
        return store.toCard(raw);
      }).filter(Boolean),
    };
  }

  function searchable(card) {
    var texts = [card.titre || '', card.question, card.reponse, card.explication].concat(card.motsCles || []);
    card.mauvaisesReponses.forEach(function (wrong) { texts.push(wrong.texte, wrong.pourquoi); });
    return plain(texts.join(' '));
  }

  // Fiches qui contiennent tous les mots cherchés, du thème et du niveau choisis (vides : tous).
  function search(cards, filters) {
    var words = plain(filters.query).split(' ').filter(Boolean);
    return cards.filter(function (card) {
      if (filters.theme && card.themes.indexOf(filters.theme) < 0) return false;
      if (filters.level && card.difficulte !== filters.level) return false;
      var text = words.length > 0 ? searchable(card) : '';
      return words.every(function (word) { return text.indexOf(word) >= 0; });
    });
  }

  return { parse: parse, search: search, plain: plain };
});

// Propositions envoyées à l'administrateur : nouvelle fiche, changement ou suppression (logique pure).
// Une proposition : { id, kind, cardId, question, fiche, origine, sent, reason, date, status, number, reply, check, doubt }.
//   kind : ajout, changement, suppression ; status : toSend, pending, accepted, refused ;
//   fiche : ce qu'on propose ; sent : ce qui est vraiment parti ; number : numéro de la demande, une fois créée ;
//   passees : empreintes des versions de Bridgitte d'avant, que la copie en ligne peut encore montrer ;
//   corrected : acceptée avec des corrections ; adopted : la copie de « Mes fiches » les a déjà reçues ;
//   check : l'administrateur demande l'avis des autres avant de publier ; doubt : ce qu'il leur demande.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./content-rules.js'), require('./texts.js'), require('./store.js'),
      require('./exchange.js'), require('./library.js'));
  } else {
    root.AtelierProposals = factory(root.ContentRules, root.AtelierTexts, root.AtelierStore, root.AtelierExchange,
      root.AtelierLibrary);
  }
})(typeof window !== 'undefined' ? window : this, function (rules, texts, store, exchange, library) {
  var SIMILAR_RATIO = 0.8;
  var MAX_PAST = 5;
  var TITLES = { ajout: 'Nouvelle fiche', changement: 'Changement', suppression: 'Suppression' };

  // Comme store.update : un message ne reste que jusqu'à l'action suivante.
  function change(state, changes) {
    return Object.assign({}, state, { message: null, success: false }, changes);
  }

  function same(a, b) {
    return exchange.fingerprint(a) === exchange.fingerprint(b);
  }

  function isWaiting(proposal) {
    return proposal.status === 'toSend' || proposal.status === 'pending';
  }

  // Refusée d'office : elle ne partait pas de la version en ligne (raison écrite par appliquer.mjs).
  function wasOutdated(proposal) {
    return Boolean(proposal && proposal.status === 'refused' && /a changé entre-temps/.test(proposal.reply || ''));
  }

  // L'administrateur attend l'avis de quelqu'un d'autre : rien ne part directement pendant ce temps.
  function isChecking(proposal) {
    return Boolean(proposal && proposal.check && isWaiting(proposal));
  }

  // Partie avec d'autres : elle ne se modifie ni ne se retire seule avant la réponse.
  function isLocked(proposal) {
    return Boolean(proposal && proposal.lot && proposal.status === 'pending');
  }

  function ofCard(state, id) {
    return state.proposals.find(function (proposal) {
      return proposal.cardId === id && proposal.kind !== 'suppression';
    });
  }

  function removalOf(state, id) {
    return state.proposals.find(function (proposal) {
      return proposal.cardId === id && proposal.kind === 'suppression' && isWaiting(proposal);
    });
  }

  // Version de Bridgitte dont la fiche est partie, ou undefined pour une nouvelle fiche.
  function baseline(state, card) {
    var proposal = ofCard(state, card.id);
    return proposal && proposal.status === 'accepted' ? proposal.fiche : card.origine;
  }

  function isUnchanged(state, card) {
    var origin = baseline(state, card);
    return Boolean(origin) && same(card, origin);
  }

  // new, toSend, pending, modified (différente de ce qui a été proposé), accepted ou refused.
  function cardStep(state, card) {
    var proposal = ofCard(state, card.id);
    if (!proposal) return 'new';
    return same(proposal.fiche, card) ? proposal.status : 'modified';
  }

  // Ce qui peut partir, et les changements qui ne changent rien.
  function sendable(state) {
    var ready = state.cards.filter(function (card) {
      return store.cardStatus(card).complete && ['new', 'toSend', 'modified'].indexOf(cardStep(state, card)) >= 0
        && !isLocked(ofCard(state, card.id)) && !isChecking(ofCard(state, card.id));
    });
    return {
      cards: ready.filter(function (card) { return !isUnchanged(state, card); }),
      unchanged: ready.filter(function (card) { return isUnchanged(state, card); }),
      // Suppressions, et propositions dont la fiche n'est plus sur l'appareil.
      others: state.proposals.filter(function (proposal) {
        return proposal.status === 'toSend' && !proposal.check && isOther(state, proposal);
      }),
    };
  }

  function isOther(state, proposal) {
    return proposal.kind === 'suppression'
      || !state.cards.some(function (card) { return card.id === proposal.cardId; });
  }

  function others(state) {
    return state.proposals.filter(function (proposal) { return isOther(state, proposal); });
  }

  // Les fiches écrites avant le ticket 0025 ont le prénom dans leur identifiant, qui deviendrait public. Une fiche jamais
  // proposée peut encore en changer.
  function withoutNames(state, newId) {
    var renamed = new Set(sendable(state).cards.filter(function (card) {
      return !card.origine && !ofCard(state, card.id) && card.id.indexOf('fiche-') !== 0;
    }));
    if (renamed.size === 0) return state;
    return change(state, {
      cards: state.cards.map(function (card) {
        return renamed.has(card) ? Object.assign({}, card, { id: 'fiche-' + newId() }) : card;
      }),
    });
  }

  // La proposition à enregistrer pour cette fiche : la même demande si elle attend encore, sinon une nouvelle.
  function proposalFor(state, card, options) {
    var previous = ofCard(state, card.id);
    var origin = baseline(state, card);
    var snapshot = rules.normalizeFlashcard(card);
    var next = previous && isWaiting(previous)
      ? Object.assign({}, previous, { question: card.question, fiche: snapshot, status: 'toSend' })
      : {
        id: options.newId(), kind: origin ? 'changement' : 'ajout', cardId: card.id, question: card.question,
        fiche: snapshot, date: options.date, status: 'toSend', number: null,
      };
    if (origin) next.origine = rules.normalizeFlashcard(origin);
    if (previous && previous.status === 'accepted' && previous.origine) {
      next.passees = (previous.passees || []).concat(exchange.fingerprint(previous.origine)).slice(-MAX_PAST);
    }
    return next;
  }

  function withProposal(list, proposal) {
    var index = list.findIndex(function (other) { return other.cardId === proposal.cardId && other.kind !== 'suppression'; });
    return index < 0 ? list.concat(proposal) : list.map(function (other, i) { return i === index ? proposal : other; });
  }

  // Enregistre ce qui va partir avant tout envoi : une coupure ne perd rien et ne crée pas de doublon.
  function prepare(before, options) {
    var state = withoutNames(before, options.newId);
    return change(state, {
      proposals: sendable(state).cards.reduce(function (list, card) {
        return withProposal(list, proposalFor(state, card, options));
      }, state.proposals),
    });
  }

  // Une demande de vérification part seule, dès qu'elle est faite.
  function toSend(state) {
    return state.proposals.filter(function (proposal) { return proposal.status === 'toSend' && !proposal.check; });
  }

  function update(state, id, changes) {
    return change(state, {
      proposals: state.proposals.map(function (proposal) {
        return proposal.id === id ? Object.assign({}, proposal, changes) : proposal;
      }),
    });
  }

  function remove(state, id) {
    return change(state, {
      proposals: state.proposals.filter(function (proposal) { return proposal.id !== id; }),
    });
  }

  function markSent(state, id, number) {
    var proposal = state.proposals.find(function (other) { return other.id === id; });
    return proposal ? update(state, id, {
      status: 'pending', number: number, sent: proposal.lot ? proposal.sent : proposal.fiche,
    }) : state;
  }

  // Retient, avant l'envoi, dans quel lot chaque proposition part et avec quel contenu : si la réponse de GitHub se perd, on la retrouve.
  function setLot(state, ids, lot) {
    return change(state, {
      proposals: state.proposals.map(function (proposal) {
        return ids.indexOf(proposal.id) < 0 ? proposal : Object.assign({}, proposal, { lot: lot, sent: proposal.fiche });
      }),
    });
  }

  // Le lot n'est jamais arrivé : ses propositions repartent dans un autre.
  function forgetLot(state, lot) {
    return change(state, {
      proposals: state.proposals.map(function (proposal) {
        if (proposal.lot !== lot || proposal.status !== 'toSend') return proposal;
        var next = Object.assign({}, proposal);
        delete next.lot;
        delete next.sent;
        return next;
      }),
    });
  }

  // `answer` : { status, reply }, tel que lu par remote.js.
  function applyAnswer(state, id, answer) {
    var proposal = state.proposals.find(function (other) { return other.id === id; });
    if (!proposal || answer.status === 'pending') return state;
    if (answer.status === 'withdrawn') return remove(state, id);
    if (answer.status === 'missing' || answer.status === 'invalid') {
      return update(state, id, { status: 'toSend', number: null });
    }
    // La réponse porte sur ce qui est parti, pas sur ce qui a été modifié depuis.
    return update(state, id, Object.assign({
      status: answer.status, reply: answer.reply || '', fiche: proposal.sent || proposal.fiche,
    }, answer.corrected ? { corrected: true } : null));
  }

  // Le texte exact qui est signé.
  function message(state, proposal) {
    var card = proposal.fiche;
    var content = { id: proposal.id, type: proposal.kind, auteur: state.author.trim(), date: proposal.date };
    // L'administrateur modifie Bridgitte sans autre accord ; GitHub vérifie son niveau.
    if (state.access.level === 3 && !proposal.check) content.direct = true;
    if (proposal.check) content.verification = true;
    if (proposal.check && proposal.doubt) content.doute = proposal.doubt;
    if (proposal.kind === 'suppression') {
      content.origine = proposal.origine;
      content.motif = proposal.reason;
      return JSON.stringify(content);
    }
    content.fiche = card;
    if (proposal.origine) content.origine = proposal.origine;
    content.themes = state.proposedThemes.filter(function (theme) {
      return (card.themes || []).indexOf(theme.id) >= 0;
    }).map(function (theme) { return { id: theme.id, nom: theme.nom }; });
    return JSON.stringify(content);
  }

  function title(proposal) {
    var card = proposal.fiche || proposal.origine || {};
    return (TITLES[proposal.kind] + ' : ' + (card.titre || proposal.question).replace(/\s+/g, ' ').trim()).slice(0, 120);
  }

  // ---------------------------------------------- depuis une fiche de Bridgitte

  function withoutAuthor(state) {
    if (state.author.trim() !== '') return null;
    return change(state, { errors: { author: texts.errors.author } });
  }

  // Une copie où il reste quelque chose à envoyer ou en attente : ne pas l'écraser.
  function inProgress(state, own) {
    return ['accepted', 'refused'].indexOf(cardStep(state, own)) < 0 && !isUnchanged(state, own);
  }

  // Remplace la copie de cette fiche par la version de Bridgitte, et oublie sa proposition.
  function withCopy(state, card) {
    var copy = Object.assign(store.toCard(card), { origine: rules.normalizeFlashcard(card) });
    return change(state, {
      cards: state.cards.filter(function (other) { return other.id !== card.id; }).concat(copy),
      proposals: state.proposals.filter(function (proposal) { return proposal !== ofCard(state, card.id); }),
    });
  }

  // Reprend la copie en cours, sinon en fait une nouvelle à partir de la version de Bridgitte.
  function startChange(state, card) {
    var refused = withoutAuthor(state);
    if (refused) return refused;
    var own = state.cards.find(function (other) { return other.id === card.id; });
    var next = own && inProgress(state, own) ? state : withCopy(state, card);
    return store.update(Object.assign({}, next, { tab: 'mine' }), { type: 'editCard', id: card.id });
  }

  function startRemoval(state, card) {
    return withoutAuthor(state) || change(state, { screen: 'removal', errors: {}, removal: { id: card.id, reason: '' } });
  }

  function setReason(state, reason) {
    return change(state, { removal: Object.assign({}, state.removal, { reason: reason }), errors: {} });
  }

  function submitRemoval(state, card, options) {
    var reason = state.removal.reason.trim();
    if (reason === '') return change(state, { errors: { reason: texts.errors.reason } });
    if (removalOf(state, card.id)) return change(state, { screen: 'home', tab: 'mine' });
    return change(state, {
      screen: 'home', tab: 'mine', errors: {},
      proposals: state.proposals.concat({
        id: options.newId(), kind: 'suppression', cardId: card.id, question: card.question,
        origine: rules.normalizeFlashcard(card), reason: reason, date: options.date, status: 'toSend', number: null,
      }),
    });
  }

  // --------------------------------------------- vérification (administrateur)

  function official(state, id) {
    return state.library.cards.find(function (card) { return card.id === id; });
  }

  // Une fiche de « Mes fiches » : terminée, et ni déjà acceptée, ni déjà en route.
  function canCheck(state, card) {
    var proposal = ofCard(state, card.id);
    if (!store.cardStatus(card).complete || (proposal && proposal.lot && isWaiting(proposal))) return false;
    return ['new', 'modified', 'refused'].indexOf(cardStep(state, card)) >= 0;
  }

  // Ouvre la demande. Depuis une fiche de Bridgitte (écran « card »), sa version en ligne, sauf si une copie est en cours.
  function startCheck(state, id) {
    var own = state.cards.find(function (card) { return card.id === id; });
    var mine = Boolean(own) && (!official(state, id) || inProgress(state, own)
      || (state.screen !== 'card' && cardStep(state, own) === 'refused'));
    if (!mine && !official(state, id)) return state;
    var refused = mine ? null : withoutAuthor(state);
    if (refused) return refused;
    var proposal = mine && ofCard(state, id);
    return change(state, {
      screen: 'check', errors: {}, check: { id: id, mine: mine, doubt: isChecking(proposal) ? proposal.doubt || '' : '' },
    });
  }

  function checkedCard(state) {
    return state.check.mine ? state.cards.find(function (card) { return card.id === state.check.id; })
      : official(state, state.check.id);
  }

  function setDoubt(state, doubt) {
    return change(state, { check: Object.assign({}, state.check, { doubt: doubt }) });
  }

  // La copie de « Mes fiches » suit la réponse, même pour un simple doute.
  function submitCheck(before, options) {
    var card = checkedCard(before);
    if (!card || card.conflits) return change(before, { screen: 'home', tab: 'mine' });
    var index = before.cards.indexOf(card);
    var state = before.check.mine ? withoutNames(before, options.newId) : withCopy(before, card);
    var own = state.cards[before.check.mine ? index : state.cards.length - 1];
    var proposal = Object.assign(proposalFor(state, own, options), { check: true, doubt: before.check.doubt.trim() });
    return change(state, { screen: 'home', tab: 'mine', errors: {}, proposals: withProposal(state.proposals, proposal) });
  }

  // ------------------------------------------------------------ fiche proche

  function longWords(text) {
    return new Set(library.plain(text).split(' ').filter(function (word) { return word.length > 3; }));
  }

  function sameAnswer(a, b) {
    return a.reponse.trim() !== '' && rules.answerKey(a.reponse) === rules.answerKey(b.reponse);
  }

  // Ce qui distingue deux jeux : les cartes de chaque main (dans n'importe quel ordre) et les enchères. '' si ce n'est pas donné.
  function dealParts(card) {
    var deal = rules.normalizeFlashcard(card).jeu || {};
    var hands = Object.keys(deal.mains || {}).sort().map(function (seat) {
      return seat + Object.keys(deal.mains[seat]).sort().map(function (suit) {
        return suit + String(deal.mains[seat][suit]).split('').sort().join('');
      }).join('');
    });
    return [hands.join(' '), (deal.encheres || []).join(' ')];
  }

  // true ou false si les deux jeux se comparent, null s'il en manque un.
  function sameDeal(a, b) {
    var others = dealParts(b);
    var known = dealParts(a).map(function (part, i) { return part && others[i] ? part === others[i] : null; })
      .filter(function (same) { return same !== null; });
    return known.length === 0 ? null : known.every(Boolean);
  }

  // Beaucoup de fiches posent la même question : il faut aussi le même jeu, ou la même réponse si un jeu manque.
  // `done` : le jeu de cette fiche ne sera plus complété.
  function isTwin(card, other, done) {
    var same = sameDeal(card, other);
    if (same !== null) return same;
    if (!done && dealParts(other).some(Boolean)) return false;
    return sameAnswer(card, other);
  }

  // Fiche de Bridgitte qui ressemble le plus à celle-ci, ou undefined.
  function similar(state, card, done) {
    var words = longWords(card.question);
    if (words.size < 2) return undefined;
    var best;
    var bestRatio = 0;
    state.library.cards.forEach(function (other) {
      if (other.id === card.id) return;
      var otherWords = longWords(other.question);
      var common = Array.from(words).filter(function (word) { return otherWords.has(word); }).length;
      var ratio = common / Math.max(words.size, otherWords.size);
      if (ratio >= SIMILAR_RATIO && ratio > bestRatio && isTwin(card, other, done)) {
        best = other;
        bestRatio = ratio;
      }
    });
    return best;
  }

  return {
    isWaiting: isWaiting, wasOutdated: wasOutdated, cardStep: cardStep, isUnchanged: isUnchanged, ofCard: ofCard, removalOf: removalOf, others: others, sendable: sendable,
    prepare: prepare, toSend: toSend, markSent: markSent, applyAnswer: applyAnswer, remove: remove, isLocked: isLocked, setLot: setLot, forgetLot: forgetLot,
    message: message, title: title,
    startChange: startChange, startRemoval: startRemoval, setReason: setReason, submitRemoval: submitRemoval,
    canCheck: canCheck, isChecking: isChecking, startCheck: startCheck, checkedCard: checkedCard, setDoubt: setDoubt, submitCheck: submitCheck,
    similar: similar,
  };
});

// Garde les copies de « Mes fiches » à jour avec Bridgitte (logique pure).
// `origine` d'une fiche : la version de Bridgitte dont elle est partie. Si la version en ligne n'est plus celle-là, la fiche repart de la
// version en ligne avec les changements faits ici. Une partie changée des deux côtés va dans `conflits` et attend un choix :
//   { field, list } ; la fiche garde ce qui est écrit ici, `origine` a l'autre version, et `list` les mauvaises réponses à prendre à la place.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./content-rules.js'), require('./texts.js'), require('./store.js'), require('./exchange.js'),
      require('./proposals.js'));
  } else {
    root.AtelierMerge = factory(root.ContentRules, root.AtelierTexts, root.AtelierStore, root.AtelierExchange, root.AtelierProposals);
  }
})(typeof window !== 'undefined' ? window : this, function (rules, texts, store, exchange, proposals) {
  var WHOLE_FIELDS = ['titre', 'question', 'reponse', 'explication', 'difficulte', 'jeu'];
  var LIST_FIELDS = ['themes', 'motsCles'];

  function same(a, b) { return exchange.fingerprint(a) === exchange.fingerprint(b); }

  function equal(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  // La version en ligne, moins ce qui a été enlevé ici, plus ce qui a été ajouté ici.
  function mergeList(base, mine, theirs) {
    return theirs.filter(function (id) { return mine.indexOf(id) >= 0 || base.indexOf(id) < 0; })
      .concat(mine.filter(function (id) { return theirs.indexOf(id) < 0 && base.indexOf(id) < 0; }));
  }

  function byAnswer(list) {
    return new Map((list || []).map(function (wrong) { return [rules.answerKey(wrong.texte || ''), wrong]; }));
  }

  // { mine, theirs } : les deux listes possibles, égales si rien ne s'oppose.
  function mergeWrongAnswers(base, mine, theirs) {
    var before = byAnswer(base);
    var own = byAnswer(mine);
    var online = byAnswer(theirs);
    var result = { mine: [], theirs: [] };
    new Set(Array.from(online.keys()).concat(Array.from(own.keys()))).forEach(function (key) {
      var a = own.get(key);
      var b = online.get(key);
      var kept = equal(a, b) || equal(b, before.get(key)) ? [a, a] : equal(a, before.get(key)) ? [b, b] : [a, b];
      if (kept[0]) result.mine.push(kept[0]);
      if (kept[1]) result.theirs.push(kept[1]);
    });
    var fits = [result.mine, result.theirs].every(function (list) {
      return list.length > 0 && list.length <= rules.MAX_WRONG_ANSWERS;
    });
    return fits ? result : { mine: mine, theirs: theirs };
  }

  function boxes(list) {
    return list.map(function (wrong) { return { texte: wrong.texte || '', pourquoi: wrong.pourquoi || '' }; });
  }

  function setField(card, field, source) {
    if (source[field] === undefined) delete card[field];
    else card[field] = source[field];
  }

  // `base` : la version de départ, ou undefined si on ne la connaît pas.
  function mergeCard(base, card, online) {
    var before = base ? rules.normalizeFlashcard(base) : {};
    var mine = rules.normalizeFlashcard(card);
    var theirs = rules.normalizeFlashcard(online);
    var source = store.toCard(theirs);
    var waiting = (card.conflits || []).map(function (entry) { return entry.field; });
    var conflicts = [];
    var result = Object.assign({}, card, { origine: theirs });
    delete result.conflits;
    // mine, theirs ou both : le côté à garder.
    function side(field) {
      if (equal(mine[field], theirs[field])) return 'mine';
      if (!base || waiting.indexOf(field) >= 0) return 'both';
      if (equal(mine[field], before[field])) return 'theirs';
      return equal(theirs[field], before[field]) ? 'mine' : 'both';
    }
    WHOLE_FIELDS.forEach(function (field) {
      var kept = side(field);
      if (kept === 'theirs') setField(result, field, source);
      if (kept === 'both') conflicts.push({ field: field });
    });
    LIST_FIELDS.forEach(function (field) {
      var list = mergeList(before[field] || [], mine[field] || [], theirs[field] || []);
      if (list.length > 0 || field === 'themes') result[field] = list;
      else delete result[field];
    });
    var answers = side('mauvaisesReponses');
    if (answers === 'theirs') result.mauvaisesReponses = source.mauvaisesReponses;
    if (answers === 'both') {
      var lists = waiting.indexOf('mauvaisesReponses') >= 0 ? { mine: mine.mauvaisesReponses, theirs: theirs.mauvaisesReponses }
        : mergeWrongAnswers(before.mauvaisesReponses, mine.mauvaisesReponses, theirs.mauvaisesReponses);
      if (lists.mine.length > 0) result.mauvaisesReponses = boxes(lists.mine);
      if (!equal(lists.mine, lists.theirs)) conflicts.push({ field: 'mauvaisesReponses', list: boxes(lists.theirs) });
    }
    if (conflicts.length > 0) result.conflits = conflicts;
    return marked(result);
  }

  // Il reste des changements faits ici : à relire avant l'envoi.
  function marked(card) {
    var result = Object.assign({}, card);
    if (same(card, card.origine)) delete result.aRelire;
    else result.aRelire = true;
    return result;
  }

  // La copie en ligne montre encore une version d'avant ce qui vient d'être accepté.
  function isLate(proposal, online) {
    return Boolean(proposal.origine && same(proposal.origine, online))
      || (proposal.passees || []).indexOf(exchange.fingerprint(online)) >= 0;
  }

  // Met à jour les copies. Renvoie `state` lui-même si rien ne change.
  function sync(state) {
    if (state.library.status !== 'ready') return state;
    var online = new Map(state.library.cards.map(function (card) { return [card.id, card]; }));
    var settled = new Set();
    var adopted = new Map();
    var changed = false;
    var cards = state.cards.map(function (card) {
      var theirs = online.get(card.id);
      if (!theirs || (state.editing && !state.editing.correction && state.editing.id === card.id)) return card;
      var proposal = proposals.ofCard(state, card.id);
      if (proposal && proposals.isWaiting(proposal)) return card;
      var accepted = Boolean(proposal && proposal.status === 'accepted');
      if (proposals.wasOutdated(proposal)) settled.add(proposal);
      var base = accepted ? proposal.fiche : card.origine;
      if ((base && same(base, theirs)) || (accepted && isLate(proposal, theirs))) return card;
      changed = true;
      var next = mergeCard(base, card, theirs);
      // Corrigée en l'acceptant : la mention et le mot restent sous la fiche.
      if (accepted && proposal.corrected && !proposal.adopted) {
        adopted.set(proposal, Object.assign({}, proposal, { fiche: next.origine, adopted: true }));
        // Une nouvelle fiche acceptée n'est pas un changement.
        if (proposal.kind === 'ajout' && same(next, theirs)) delete next.origine;
      } else if (accepted) settled.add(proposal);
      return next;
    });
    if (!changed && settled.size === 0) return state;
    return Object.assign({}, state, {
      cards: cards,
      proposals: state.proposals.filter(function (proposal) { return !settled.has(proposal); })
        .map(function (proposal) { return adopted.get(proposal) || proposal; }),
    });
  }

  // ------------------------------------------------------------ choix

  function open(state, id) {
    return Object.assign({}, state, { screen: 'conflict', conflict: id, message: null, success: false });
  }

  function shownCard(state) {
    return state.cards.find(function (card) { return card.id === state.conflict; });
  }

  // Les deux versions d'une partie : { mine, theirs }, comme dans le fichier (undefined : rien).
  function versions(card, entry) {
    var mine = rules.normalizeFlashcard(card);
    var theirs = rules.normalizeFlashcard(entry.list ? Object.assign({}, card, { mauvaisesReponses: entry.list }) : card.origine);
    return { mine: mine[entry.field], theirs: theirs[entry.field] };
  }

  // `side` : mine (ce qui est écrit ici) ou theirs (Bridgitte).
  function choose(state, field, side) {
    var card = shownCard(state);
    var entry = card && (card.conflits || []).find(function (other) { return other.field === field; });
    if (!entry) return state;
    var next = Object.assign({}, card);
    if (side === 'theirs') setField(next, field, entry.list ? { mauvaisesReponses: entry.list } : store.toCard(card.origine));
    next.conflits = card.conflits.filter(function (other) { return other !== entry; });
    var done = next.conflits.length === 0;
    if (done) delete next.conflits;
    return Object.assign({}, state, {
      cards: state.cards.map(function (other) { return other === card ? marked(next) : other; }),
      screen: done ? 'home' : 'conflict', tab: done ? 'mine' : state.tab,
      message: done ? texts.merge.done : null, success: done,
    });
  }

  return { sync: sync, open: open, shownCard: shownCard, versions: versions, choose: choose };
});

// Envoi groupé : plusieurs modifications ou réponses dans une seule demande GitHub (ticket 0029).
// Un lot : { id, type: 'lot', auteur, date, demandes }. Chaque élément garde son identifiant et n'est appliqué qu'une fois.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./access.js'));
  } else {
    root.AtelierBatch = factory(root.AtelierAccess);
  }
})(typeof window !== 'undefined' ? window : this, function (access) {
  // GitHub refuse un texte de plus de 65 536 caractères.
  var MAX_LENGTH = 60000;

  function contentOf(author, date, items) {
    return { type: 'lot', auteur: author.trim() || 'Sans prénom', date: date, demandes: items };
  }

  function sizeOf(items) {
    return access.seal(JSON.stringify(items), 3, '').length + 400;
  }

  // Répartit les éléments en aussi peu de lots que possible, sans changer leur ordre.
  function split(items, limit) {
    var lots = [];
    items.forEach(function (item) {
      var last = lots[lots.length - 1];
      if (last && sizeOf(last.concat([item])) <= (limit || MAX_LENGTH)) last.push(item);
      else lots.push([item]);
    });
    return lots;
  }

  // Résultat d'un élément, d'après la réponse à la demande qui le contenait : { status, reply }.
  function resultFor(answer, id) {
    if (answer.status !== 'partial') return answer;
    var reasons;
    try {
      reasons = JSON.parse(answer.reply) || {};
    } catch (error) {
      return { status: 'refused', reply: '' };
    }
    return Object.prototype.hasOwnProperty.call(reasons, id) ? { status: 'refused', reply: String(reasons[id]) }
      : { status: 'accepted', reply: '' };
  }

  return { contentOf: contentOf, split: split, resultFor: resultFor };
});

// Demandes déposées sur GitHub (une « issue » par proposition). `fetch` est fourni : aucun accès direct au navigateur.
// Une erreur porte `kind` : offline (pas de connexion), denied (refus ou trop de demandes), failed.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./access.js'));
  } else {
    root.AtelierRemote = factory(root.AtelierAccess);
  }
})(typeof window !== 'undefined' ? window : this, function (access) {
  var REPOSITORY = 'https://api.github.com/repos/Gwathfauglith/bridgitte-propositions';
  var CONTENT = 'https://api.github.com/repos/Gwathfauglith/bridgitte-contenu';
  var REPORTS = 'https://api.github.com/repos/Gwathfauglith/bridgitte-signalements';
  var PAGE_SIZE = 100;
  var MAX_PAGES = 20;
  var LABELS = { acceptee: 'accepted', refusee: 'refused', 'non-valable': 'invalid', doublon: 'invalid', appliquee: 'accepted', renvoyee: 'refused', partielle: 'partial' };

  function failure(kind) {
    return Object.assign(new Error(kind), { kind: kind });
  }

  function statusOf(issue) {
    var label = (issue.labels || []).map(function (other) { return LABELS[other.name]; }).filter(Boolean)[0];
    if (issue.state !== 'closed') return 'pending';
    return label || 'withdrawn';
  }

  function connect(options) {
    function call(method, url, body, accept) {
      return options.fetch(url, {
        method: method, cache: 'no-store', body: body && JSON.stringify(body),
        headers: {
          Authorization: 'Bearer ' + options.token, Accept: accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
        },
      }).catch(function () { throw failure('offline'); }).then(function (response) {
        if (response.status === 404 || response.status === 410) throw failure('missing');
        if (response.status === 401 || response.status === 403 || response.status === 429) throw failure('denied');
        if (!response.ok) throw failure('failed');
        return accept ? response.text() : response.json();
      });
    }

    function request(method, path, body) { return call(method, REPOSITORY + path, body); }

    function answerOf(issue) {
      var status = statusOf(issue);
      function answer(reply) {
        var result = { status: status, reply: reply };
        if (status === 'accepted' && issue.labels.some(function (label) { return label.name === 'corrigee'; })) result.corrected = true;
        return result;
      }
      if (['accepted', 'refused', 'partial'].indexOf(status) < 0 || !issue.comments) return Promise.resolve(answer(''));
      return request('GET', '/issues/' + issue.number + '/comments?per_page=100').then(function (comments) {
        return answer(comments.length > 0 ? String(comments[comments.length - 1].body) : '');
      });
    }

    // Réponse à une demande : { status, reply }, et `corrected` si elle est acceptée avec des corrections.
    function read(number) {
      return request('GET', '/issues/' + number).then(answerOf, function (error) {
        if (error.kind === 'missing') return { status: 'missing', reply: '' };
        throw error;
      });
    }

    // Demande déjà créée pour cette proposition (la réponse de GitHub s'était perdue), ou null.
    function find(proposal, page) {
      var day = new Date(proposal.date + 'T00:00:00Z').getTime() - 86400000;
      return request('GET', '/issues?state=all&sort=created&direction=desc&per_page=' + PAGE_SIZE + '&page=' + page
        + '&since=' + new Date(day).toISOString()).then(function (issues) {
        var found = issues.find(function (issue) {
          var parsed = access.unseal(issue.body);
          return parsed && parsed.content.id === proposal.id && ['invalid', 'withdrawn'].indexOf(statusOf(issue)) < 0;
        });
        if (found) return found;
        return issues.length < PAGE_SIZE || page >= MAX_PAGES ? null : find(proposal, page + 1);
      });
    }

    function locate(proposal) {
      if (!proposal.number) return find(proposal, 1);
      return request('GET', '/issues/' + proposal.number).then(function (issue) {
        return ['invalid', 'withdrawn'].indexOf(statusOf(issue)) < 0 ? issue : null;
      }, function (error) {
        if (error.kind === 'missing') return find(proposal, 1);
        throw error;
      });
    }

    // Crée ou met à jour la demande : { number }, ou { answer } si elle a déjà reçu une réponse.
    function send(proposal, title, body) {
      return locate(proposal).then(function (issue) {
        if (!issue) return request('POST', '/issues', { title: title, body: body });
        if (statusOf(issue) !== 'pending') return answerOf(issue).then(function (answer) { return { answer: answer }; });
        return request('PATCH', '/issues/' + issue.number, { title: title, body: body });
      }).then(function (result) { return result.answer ? result : { number: result.number }; });
    }

    // Retire la demande : {}, ou { answer } si elle a déjà reçu une réponse.
    function withdraw(proposal) {
      return locate(proposal).then(function (issue) {
        if (!issue) return {};
        if (statusOf(issue) !== 'pending') return answerOf(issue).then(function (answer) { return { answer: answer }; });
        return request('PATCH', '/issues/' + issue.number, { state: 'closed', state_reason: 'not_planned' })
          .then(function () { return {}; });
      });
    }

    // Toutes les demandes ouvertes.
    function list(page) {
      var number = page || 1;
      return request('GET', '/issues?state=open&per_page=' + PAGE_SIZE + '&page=' + number).then(function (issues) {
        if (issues.length < PAGE_SIZE || number >= MAX_PAGES) return issues;
        return list(number + 1).then(function (others) { return issues.concat(others); });
      });
    }

    // Signalements des joueurs encore ouverts.
    function reports(page) {
      var number = page || 1;
      return call('GET', REPORTS + '/issues?state=open&per_page=' + PAGE_SIZE + '&page=' + number).then(function (issues) {
        if (issues.length < PAGE_SIZE || number >= MAX_PAGES) return issues;
        return reports(number + 1).then(function (others) { return issues.concat(others); });
      });
    }

    // Textes des signalements arrivés après le premier.
    function reportNotes(number) {
      return call('GET', REPORTS + '/issues/' + number + '/comments?per_page=' + PAGE_SIZE).then(function (comments) {
        return comments.map(function (comment) { return String(comment.body); });
      });
    }

    function closeReport(number, settled) {
      return call('PATCH', REPORTS + '/issues/' + number, { state: 'closed', state_reason: settled ? 'completed' : 'not_planned' });
    }

    // Texte de la copie en ligne à une version donnée (la dernière par défaut), sans attendre le cache du site.
    function content(commit) {
      return call('GET', CONTENT + '/contents/contenu.json?ref=' + (commit || 'main'), undefined, 'application/vnd.github.raw+json');
    }

    // Texte des decks en ligne, ou '' s'il n'y en a pas encore.
    function decks() {
      return call('GET', CONTENT + '/contents/decks.json?ref=main', undefined, 'application/vnd.github.raw+json').catch(function (error) {
        if (error.kind === 'missing') return '';
        throw error;
      });
    }

    function commits() { return call('GET', CONTENT + '/commits?per_page=' + PAGE_SIZE); }

    // Demande déjà créée, retrouvée par son identifiant, ou null.
    function locateByMark(mark) { return find(mark, 1); }

    return { reports: reports, reportNotes: reportNotes, closeReport: closeReport, read: read, send: send, find: locateByMark, withdraw: withdraw, list: list, content: content, decks: decks, commits: commits };
  }

  return { connect: connect, statusOf: statusOf };
});

// Relire les propositions, y répondre, et parcourir les versions de la base (logique pure).
// Une proposition à relire : { number, id, type, author, date, card, origin, reason, check, doubt, themes, signature }.
//   card : ce qui est proposé (la fiche à supprimer, pour une suppression) ; origin : version de Bridgitte d'où elle part ;
//   check : l'administrateur demande de vérifier ; doubt : ce qu'il se demande.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./content-rules.js'), require('./store.js'), require('./exchange.js'),
      require('./access.js'), require('./texts.js'));
  } else {
    root.AtelierReview = factory(root.ContentRules, root.AtelierStore, root.AtelierExchange, root.AtelierAccess, root.AtelierTexts);
  }
})(typeof window !== 'undefined' ? window : this, function (rules, store, exchange, access, texts) {
  var NEW_CARDS_LEVEL = 2;
  var ADMIN_LEVEL = 3;
  var FIELDS = ['titre', 'question', 'reponse', 'mauvaisesReponses', 'explication', 'difficulte', 'themes', 'motsCles', 'jeu'];

  function change(state, changes) {
    return Object.assign({}, state, { message: null, success: false }, changes);
  }

  function changeReview(state, changes) {
    return change(state, { review: Object.assign({}, state.review, changes) });
  }

  function canReview(state) { return state.access.level >= NEW_CARDS_LEVEL; }
  function isAdmin(state) { return state.access.level >= ADMIN_LEVEL; }

  function toItem(issue, level) {
    var request = access.unseal(issue.body);
    var content = request && request.content;
    if (!content || ['ajout', 'changement', 'suppression'].indexOf(content.type) < 0) return null;
    if (level < ADMIN_LEVEL && content.type !== 'ajout') return null;
    // Modification de l'administrateur : GitHub l'applique sans autre accord.
    if (content.direct === true && request.level === ADMIN_LEVEL) return null;
    var origin = content.origine ? store.toCard(content.origine) : null;
    var card = content.type === 'suppression' ? origin : store.toCard(content.fiche);
    if (!card || (content.type !== 'ajout' && !origin)) return null;
    return {
      number: issue.number, id: content.id, type: content.type, author: String(content.auteur || ''),
      date: String(content.date || ''), card: card, origin: origin, reason: String(content.motif || ''),
      check: content.verification === true, doubt: String(content.doute || ''),
      themes: Array.isArray(content.themes) ? content.themes.filter(store.isTheme) : [], signature: request.signature,
    };
  }

  // Les plus anciennes d'abord.
  function toItems(issues, level) {
    return issues.map(function (issue) { return toItem(issue, level); }).filter(Boolean)
      .sort(function (a, b) { return a.number - b.number; });
  }

  function shownItem(state) {
    return state.review.items.find(function (item) { return item.number === state.review.shown; });
  }

  // La fiche actuelle de Bridgitte, ou undefined.
  function currentCard(state, item) {
    return state.library.cards.find(function (card) { return card.id === item.card.id; });
  }

  // same, moved (la fiche a changé depuis), gone (elle n'y est plus) ou taken (elle y est déjà).
  function situation(state, item) {
    var current = currentCard(state, item);
    if (item.type === 'ajout') return current ? 'taken' : 'same';
    if (!current) return 'gone';
    return exchange.fingerprint(current) === exchange.fingerprint(item.origin) ? 'same' : 'moved';
  }

  // Un doute sur une fiche de Bridgitte, sans rien y changer.
  function isDoubt(item) {
    return item.check && item.type === 'changement' && exchange.fingerprint(item.card) === exchange.fingerprint(item.origin);
  }

  // Valider un simple doute quand la fiche a changé remettrait l'ancienne version.
  function canAccept(state, item) {
    var found = situation(state, item);
    return found === 'same' || (found === 'moved' && !isDoubt(item));
  }

  // Champs différents : [{ field, before, after }].
  function compare(before, after) {
    var a = rules.normalizeFlashcard(before);
    var b = rules.normalizeFlashcard(after);
    function key(field, card) {
      var value = card[field];
      return JSON.stringify(field === 'themes' && value ? value.slice().sort() : value);
    }
    return FIELDS.filter(function (field) { return key(field, a) !== key(field, b); })
      .map(function (field) { return { field: field, before: a[field], after: b[field] }; });
  }

  // ------------------------------------------------------------ corrections
  // Une correction : { number, signature, seen, card, themes }, gardée à part de « Mes fiches » jusqu'à l'envoi de la réponse.
  //   card : la fiche corrigée ; themes : les thèmes proposés par l'auteur ; signature et seen : comme pour une réponse notée.

  function correctionOf(state, item) {
    return state.corrections.find(function (correction) { return correction.number === item.number; });
  }

  function canCorrect(state, item) { return item.type !== 'suppression' && canAccept(state, item); }

  // Ouvre la proposition dans l'éditeur, ou reprend sa correction. La réponse déjà notée est à redonner.
  function correct(state) {
    var item = shownItem(state);
    if (!item || !canCorrect(state, item)) return state;
    var known = correctionOf(state, item);
    var next = change(state, {
      decisions: without(state, item.number),
      corrections: known ? state.corrections : state.corrections.concat({
        number: item.number, signature: item.signature, seen: seenCard(state, item), card: item.card, themes: item.themes,
      }),
    });
    var opened = store.open(next, item.card.id);
    return Object.assign({}, opened, { editing: Object.assign({}, opened.editing, { correction: item.number }) });
  }

  // Accepter, avec sa correction s'il y en a une : elle doit être complète.
  function canConfirm(state, item) {
    var correction = correctionOf(state, item);
    return canAccept(state, item) && (!correction || store.cardStatus(correction.card).complete);
  }

  // ------------------------------------------------------- réponses notées
  // Une réponse notée : { id, number, signature, accepted, word, seen, corrected }. Elle attend « Confirmer » sur l'appareil.
  //   id : identifiant de la demande à envoyer ; il ne change pas, pour qu'un renvoi ne compte pas deux fois ;
  //   corrected : elle part avec la correction ; signature : la proposition lue ; seen : empreinte de la fiche de Bridgitte affichée, ou null.

  function seenCard(state, item) {
    var current = currentCard(state, item);
    return current ? exchange.fingerprint(current) : null;
  }

  function decisionOf(state, item) {
    return state.decisions.find(function (decision) { return decision.number === item.number; });
  }

  function open(state, number) {
    var item = state.review.items.find(function (other) { return other.number === number; });
    var decision = item && decisionOf(state, item);
    return Object.assign(changeReview(state, { shown: number, word: decision ? decision.word : '' }), { screen: 'request' });
  }

  function backToList(state, decisions, number) {
    var returned = Object.assign({}, state.review.returned);
    delete returned[number];
    return Object.assign(changeReview(state, { shown: null, word: '', returned: returned }),
      { decisions: decisions, screen: 'home', tab: 'review' });
  }

  function without(state, number) {
    return state.decisions.filter(function (decision) { return decision.number !== number; });
  }

  function decide(state, accepted, id) {
    var item = shownItem(state);
    if (!item || (accepted && !canConfirm(state, item))) return state;
    var decision = {
      id: id, number: item.number, signature: item.signature, accepted: accepted, word: state.review.word.trim(), seen: seenCard(state, item),
    };
    if (accepted && correctionOf(state, item)) decision.corrected = true;
    return backToList(state, without(state, item.number).concat(decision), item.number);
  }

  function undecide(state) { return backToList(state, without(state, state.review.shown), state.review.shown); }

  // Oublie les réponses dont la proposition n'est plus là, ou dont la proposition ou la fiche a changé depuis la lecture.
  // De même pour les corrections ; `message` le dit si l'une est perdue.
  function settle(state) {
    function isCurrent(entry) {
      var item = state.review.items.find(function (other) { return other.number === entry.number; });
      return item && item.signature === entry.signature && seenCard(state, item) === entry.seen;
    }
    var corrections = state.corrections.filter(isCurrent);
    var next = change(state, { decisions: state.decisions.filter(isCurrent), corrections: corrections });
    if (corrections.length === state.corrections.length) return next;
    next.message = texts.review.correctionLost;
    return next.editing && !store.editedCard(next)
      ? Object.assign(next, { screen: 'home', tab: 'review', editing: null, confirm: null, errors: {} }) : next;
  }

  // Résultat d'une réponse envoyée. `reason` : pourquoi elle est rendue, ou null si elle est appliquée.
  function finish(state, number, reason) {
    var returned = Object.assign({}, state.review.returned);
    if (reason) returned[number] = reason;
    return Object.assign(changeReview(state, {
      returned: returned,
      items: reason ? state.review.items : state.review.items.filter(function (item) { return item.number !== number; }),
    }), {
      decisions: without(state, number),
      corrections: reason ? state.corrections : state.corrections.filter(function (correction) { return correction.number !== number; }),
    });
  }

  // Le texte signé d'une réponse, sans son identifiant.
  function answer(state, item, decision, date) {
    var content = {
      type: decision.accepted ? 'accord' : 'refus', auteur: state.author.trim() || 'Sans prénom', date: date,
      proposition: item.id, numero: item.number, signature: decision.signature, mot: decision.word, vue: decision.seen,
    };
    if (!decision.corrected) return content;
    var correction = correctionOf(state, item);
    content.fiche = rules.normalizeFlashcard(correction.card);
    content.themes = state.proposedThemes.concat(correction.themes).filter(function (theme) {
      return correction.card.themes.indexOf(theme.id) >= 0;
    }).map(function (theme) { return { id: theme.id, nom: theme.nom }; });
    return content;
  }

  function restoration(state, version, date) {
    return { type: 'retour', auteur: state.author.trim() || 'Sans prénom', date: date, version: version };
  }

  function themeRemoval(state, id, date) {
    return { type: 'retrait-theme', auteur: state.author.trim() || 'Sans prénom', date: date, theme: id };
  }

  // -------------------------------------------------------------- historique

  // Versions publiées, de la plus récente à la plus ancienne : [{ commit, version, date }].
  function toVersions(commits) {
    return commits.map(function (entry) {
      var found = /^Base: ([0-9a-f]{40})$/m.exec(entry.commit.message);
      return found && { commit: entry.sha, version: found[1], date: entry.commit.committer.date };
    }).filter(Boolean);
  }

  // Ce qui change de `older` à `newer` (contenus lus par library.parse).
  function difference(older, newer) {
    function byId(list) { return new Map(list.map(function (entry) { return [entry.id, entry]; })); }
    var before = byId(older.cards);
    var after = byId(newer.cards);
    var known = byId(older.themes);
    var kept = byId(newer.themes);
    return {
      added: newer.cards.filter(function (card) { return !before.has(card.id); }),
      changed: newer.cards.filter(function (card) {
        return before.has(card.id) && exchange.fingerprint(before.get(card.id)) !== exchange.fingerprint(card);
      }),
      removed: older.cards.filter(function (card) { return !after.has(card.id); }),
      themes: newer.themes.filter(function (theme) {
        return !known.has(theme.id) || known.get(theme.id).nom !== theme.nom;
      }),
      lostThemes: older.themes.filter(function (theme) { return !kept.has(theme.id); }),
    };
  }

  return {
    ADMIN_LEVEL: ADMIN_LEVEL, canReview: canReview, isAdmin: isAdmin, changeReview: changeReview, toItems: toItems, shownItem: shownItem,
    currentCard: currentCard, situation: situation, isDoubt: isDoubt, canAccept: canAccept, compare: compare, open: open, decisionOf: decisionOf,
    correctionOf: correctionOf, canCorrect: canCorrect, canConfirm: canConfirm, correct: correct, decide: decide, undecide: undecide, settle: settle, finish: finish, answer: answer, restoration: restoration, themeRemoval: themeRemoval,
    toVersions: toVersions, difference: difference,
  };
});

// Fiches signalées par les joueurs, lues dans le dépôt des signalements (ADR 0015) ; logique pure.
// Un élément : { ref, numbers, count, notes }.
//   ref : la fiche ; numbers : ses demandes ouvertes (deux envois au même instant peuvent en ouvrir deux) ; count : nombre de signalements ;
//   notes : [{ motif, mot, choix, date, app }], complètes une fois la fiche ouverte (`details` vrai).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./review.js'));
  } else {
    root.AtelierReports = factory(root.AtelierReview);
  }
})(typeof window !== 'undefined' ? window : this, function (review) {
  var REASONS = ['reponse', 'explication', 'faute', 'autre'];

  // Un signalement écrit par le relais, ou null.
  function parse(body) {
    var found = /^```json\n([\s\S]*)\n```$/.exec(String(body || '').replace(/\r\n/g, '\n').trim());
    var value;
    try {
      value = found && JSON.parse(found[1]);
    } catch (error) {
      return null;
    }
    if (!value || typeof value.fiche !== 'string' || REASONS.indexOf(value.motif) < 0) return null;
    function text(name) { return typeof value[name] === 'string' ? value[name] : ''; }
    return { id: text('id'), fiche: value.fiche, motif: value.motif, mot: text('mot'), choix: text('choix'), date: text('date'), app: text('app') };
  }

  // GitHub liste une demande avec quelques secondes de retard : un signalement renvoyé aussitôt peut être écrit deux fois.
  function known(notes, report) {
    return report.id !== '' && notes.some(function (note) { return note.id === report.id; });
  }

  // Une seule ligne par fiche ; les plus signalées d'abord, puis les plus anciennes.
  function toItems(issues) {
    var items = [];
    issues.slice().sort(function (a, b) { return a.number - b.number; }).forEach(function (issue) {
      var report = parse(issue.body);
      if (!report) return;
      var item = items.find(function (other) { return other.ref === report.fiche; });
      if (!item) {
        item = { ref: report.fiche, numbers: [], count: 0, notes: [], details: false };
        items.push(item);
      }
      item.numbers.push(issue.number);
      item.count += issue.comments || 0;
      if (known(item.notes, report)) return;
      item.count += 1;
      item.notes.push(report);
    });
    return items.sort(function (a, b) { return b.count - a.count || a.numbers[0] - b.numbers[0]; });
  }

  function change(state, changes) {
    return Object.assign({}, state, { reports: Object.assign({}, state.reports, changes) });
  }

  function shownItem(state) {
    return state.reports.items.find(function (item) { return item.ref === state.reports.shown; });
  }

  // « Modifier cette fiche » part de la fiche montrée : la même que dans « Fiches de Bridgitte ».
  function open(state, ref) {
    if (!review.canReview(state) || !state.reports.items.some(function (item) { return item.ref === ref; })) return state;
    return Object.assign(change(state, { shown: ref }), {
      screen: 'report', message: null, success: false, library: Object.assign({}, state.library, { shown: ref }),
    });
  }

  // `bodies` : tous les signalements après le premier, lus en ouvrant la fiche.
  function detail(state, ref, bodies) {
    return change(state, {
      items: state.reports.items.map(function (item) {
        if (item.ref !== ref || item.details) return item;
        var notes = item.notes.slice();
        bodies.map(parse).forEach(function (report) { if (report && !known(notes, report)) notes.push(report); });
        return Object.assign({}, item, { notes: notes, count: notes.length, details: true });
      }),
    });
  }

  // Réglé ou sans suite : la fiche quitte la liste.
  function close(state, ref) {
    return change(state, {
      shown: null, busy: false, items: state.reports.items.filter(function (item) { return item.ref !== ref; }),
    });
  }

  // Combien de fois chaque motif : [{ motif, count }], dans l'ordre de l'app.
  function tally(item) {
    return REASONS.map(function (reason) {
      return { motif: reason, count: item.notes.filter(function (note) { return note.motif === reason; }).length };
    }).filter(function (entry) { return entry.count > 0; });
  }

  return { parse: parse, toItems: toItems, change: change, shownItem: shownItem, open: open, detail: detail, close: close, tally: tally };
});

// Ce que decks et classes ont en commun : travail en cours sur l'appareil, envoi, réponse, conflit entre appareils (logique pure).
// Un élément propre à cet appareil :
//   { id, enseignant, …contenu, depuis, vu, status, [supprime, demande, date, number, reply] }
//   depuis : version en ligne d'où part le changement ; vu : cette version a été vue en ligne ;
//   status : draft (pas enregistré), toSend, pending, refused, accepted (pas encore publié).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AtelierDrafts = factory();
  }
})(typeof window !== 'undefined' ? window : this, function () {
  function assign(object, changes) { return Object.assign({}, object, changes); }

  // Un message ne reste affiché que jusqu'à l'action suivante.
  function clean(state, changes) { return assign(state, assign({ message: null, success: false, errors: {} }, changes)); }

  function setTeaching(state, changes) { return assign(state, { teaching: assign(state.teaching, changes) }); }

  function byId(list, id) { return list.find(function (item) { return item.id === id; }); }

  function isMine(state, item) { return state.teaching.me !== null && item.enseignant === state.teaching.me; }

  // En route : on ne peut plus le changer avant d'avoir la réponse.
  function isLocked(item) { return item.status === 'toSend' || item.status === 'pending' || item.supprime === true; }

  function byName(a, b) { return a.nom.localeCompare(b.nom, 'fr'); }

  // `options` :
  //   local : liste dans l'état ; online, shown : champs de `state.teaching` (copie en ligne, élément ouvert) ; screen, tab : où il s'affiche ;
  //   fields : ce qui fait son contenu, avec `nom` ; list : celui qui est une liste rangée ; max, tooMany : sa taille et le message au-delà ;
  //   known(state) : identifiants encore valables dans cette liste, ou null si on ne sait pas encore ;
  //   check(item) : erreurs par case ; chooseFirst : message quand il faut d'abord choisir une version.
  return function (options) {
    function onlineOf(state, id) { return byId(state.teaching[options.online], id); }

    function draftOf(state, id) { return byId(state[options.local], id); }

    function find(state, id) { return draftOf(state, id) || onlineOf(state, id); }

    function shown(state) { return find(state, state.teaching[options.shown]); }

    function withLocal(state, list) {
      var changes = {};
      changes[options.local] = list;
      return assign(state, changes);
    }

    // Un élément supprimé reste montré tant que la suppression n'est pas acceptée.
    function mine(state) {
      var local = state[options.local].filter(function (item) { return isMine(state, item); });
      return state.teaching[options.online].filter(function (item) { return isMine(state, item) && !byId(local, item.id); }).concat(local)
        .filter(function (item) { return !(item.supprime && item.status === 'accepted'); }).sort(byName);
    }

    // La liste rangée, sans ce qui n'existe plus.
    function valid(state, item) {
      var known = options.known(state);
      return known ? item[options.list].filter(function (id) { return known.has(id); }) : item[options.list];
    }

    function bodyOf(item) {
      var body = {};
      options.fields.forEach(function (field) { body[field] = item[field]; });
      return body;
    }

    function withList(list) {
      var changes = {};
      changes[options.list] = list;
      return changes;
    }

    // `next` null : l'oublie.
    function replace(state, id, next) {
      var all = state[options.local];
      return withLocal(state, (draftOf(state, id) ? all.map(function (item) { return item.id === id ? next : item; }) : all.concat(next)).filter(Boolean));
    }

    function patch(state, id, changes) { return replace(state, id, assign(draftOf(state, id), changes)); }

    // Change l'élément ouvert. Le premier changement en fait une copie de travail sur l'appareil.
    function change(state, make) {
      var item = shown(state);
      if (!item || !isMine(state, item) || isLocked(item)) return state;
      var local = Boolean(draftOf(state, item.id));
      var draft = assign(assign(bodyOf(item), withList(valid(state, item))), {
        id: item.id, enseignant: item.enseignant, status: 'draft', depuis: local ? item.depuis : item.version, vu: local ? item.vu : true,
      });
      return clean(replace(state, item.id, assign(draft, make(draft))));
    }

    function open(state, id) {
      var changes = {};
      changes[options.shown] = id;
      return clean(setTeaching(state, changes), { screen: options.screen });
    }

    function start(state, id, body) {
      if (state.teaching.me === null) return state;
      return open(replace(state, id, assign(body, { id: id, enseignant: state.teaching.me, depuis: 0, vu: false, status: 'draft' })), id);
    }

    // Un nouvel élément resté vide est oublié.
    function close(state) {
      return clean(withLocal(state, state[options.local].filter(function (item) {
        return item.depuis > 0 || item.status !== 'draft' || item.nom.trim() !== '' || item[options.list].length > 0;
      })), { screen: 'home', tab: options.tab, editing: null });
    }

    function rename(state, nom) { return change(state, function () { return { nom: nom }; }); }

    function add(state, ids) {
      var item = shown(state);
      var fresh = item ? ids.filter(function (id) { return item[options.list].indexOf(id) < 0; }) : [];
      if (item && valid(state, item).length + fresh.length > options.max) return clean(state, { message: options.tooMany });
      return change(state, function (draft) { return withList(draft[options.list].concat(fresh)); });
    }

    function remove(state, id) {
      return change(state, function (draft) { return withList(draft[options.list].filter(function (other) { return other !== id; })); });
    }

    // `place` : à partir de 1. Une place trop petite ou trop grande va au bout ; ce qui n'est pas un nombre ne change rien.
    function move(state, id, place) {
      if (!Number.isInteger(place)) return clean(state);
      return change(state, function (draft) {
        var list = draft[options.list].filter(function (other) { return other !== id; });
        if (list.length === draft[options.list].length) return {};
        list.splice(Math.min(Math.max(place, 1), list.length + 1) - 1, 0, id);
        return withList(list);
      });
    }

    // Changé ou supprimé ailleurs depuis le début de ce changement : 'changed', 'gone' ou null.
    function conflict(state, item) {
      if (!draftOf(state, item.id) || isLocked(item) || item.status === 'accepted') return null;
      var online = onlineOf(state, item.id);
      if (online) return online.version > item.depuis ? 'changed' : null;
      return item.vu && item.depuis > 0 && state.teaching.status === 'ready' ? 'gone' : null;
    }

    // `side` : 'mine' garde ce changement, 'online' prend ce qui est en ligne.
    function settleConflict(state, side) {
      var id = state.teaching[options.shown];
      var online = onlineOf(state, id);
      if (side === 'mine') return clean(patch(state, id, { depuis: online ? online.version : 0, vu: Boolean(online) }));
      var next = replace(state, id, null);
      return online ? clean(next) : close(next);
    }

    // `request` : { id, date } de la demande. Sans changement, revient seulement à la liste.
    function save(state, request) {
      var id = state.teaching[options.shown];
      var draft = draftOf(state, id);
      if (!draft || isLocked(draft) || draft.status === 'accepted') return close(state);
      if (conflict(state, draft)) return clean(state, { message: options.chooseFirst });
      var ready = assign(draft, assign(withList(valid(state, draft)), { nom: draft.nom.trim() }));
      var errors = options.check(ready);
      if (Object.keys(errors).length > 0) return clean(state, { errors: errors });
      if (ready[options.list].length > options.max) return clean(state, { message: options.tooMany });
      return close(replace(state, id, assign(ready, { status: 'toSend', demande: request.id, date: request.date, number: null, reply: '' })));
    }

    // Suppression d'un des miens. Jamais envoyé : il disparaît tout de suite.
    function erase(state, id, request) {
      var item = find(state, id);
      if (!item || !isMine(state, item) || isLocked(item)) return state;
      var online = onlineOf(state, id);
      if (!online && item.status !== 'accepted' && !(item.depuis > 0)) return close(replace(state, id, null));
      return close(replace(state, id, assign(bodyOf(item), {
        id: id, enseignant: item.enseignant, vu: true, supprime: true, status: 'toSend',
        depuis: online ? Math.max(online.version, item.depuis || 0) : item.depuis, demande: request.id, date: request.date, number: null,
      })));
    }

    function withStatus(status) {
      return function (state) { return state[options.local].filter(function (item) { return item.status === status && isMine(state, item); }); };
    }

    function markSent(state, id, number) { return patch(state, id, { status: 'pending', number: number }); }

    // Oublie ce qui est maintenant en ligne.
    function settle(state) {
      var kept = state[options.local].filter(function (item) {
        if (item.status !== 'accepted') return true;
        var online = onlineOf(state, item.id);
        return item.supprime ? Boolean(online) : !online || online.version < item.depuis;
      });
      return kept.length === state[options.local].length ? state : withLocal(state, kept);
    }

    function applyAnswer(state, id, answer) {
      var item = draftOf(state, id);
      if (!item || answer.status === 'pending') return state;
      if (answer.status === 'accepted') return settle(patch(state, id, { status: 'accepted', depuis: item.supprime ? item.depuis : item.depuis + 1, vu: false }));
      // Une suppression refusée : l'élément en ligne revient.
      if (item.supprime) return replace(state, id, null);
      if (answer.status === 'refused') return patch(state, id, { status: 'refused', reply: answer.reply, vu: true });
      // Demande perdue ou effacée : à enregistrer de nouveau.
      return patch(state, id, { status: 'draft' });
    }

    return {
      setTeaching: setTeaching, isMine: isMine, isLocked: isLocked, find: find, shown: shown, mine: mine, valid: valid, change: change,
      open: open, start: start, close: close, rename: rename, add: add, remove: remove, move: move, conflict: conflict,
      settleConflict: settleConflict, save: save, erase: erase, toSend: withStatus('toSend'), pending: withStatus('pending'),
      accepted: withStatus('accepted'), markSent: markSent, applyAnswer: applyAnswer, settle: settle,
    };
  };
});

// Mes decks et ceux des autres (logique pure, voir drafts.js). `state.teaching.online` : la copie en ligne.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./drafts.js'), require('./deck-rules.js'), require('./texts.js'));
  } else {
    root.AtelierDecks = factory(root.AtelierDrafts, root.AtelierDeckRules, root.AtelierTexts);
  }
})(typeof window !== 'undefined' ? window : this, function (drafts, rules, texts) {
  var t = texts.decks;
  var logic = drafts({
    local: 'decks', online: 'online', shown: 'shown', screen: 'deck', tab: 'decks', fields: ['nom', 'fiches'], list: 'fiches',
    max: rules.MAX_CARDS, tooMany: t.errors.tooMany, chooseFirst: t.chooseFirst,
    known: function (state) {
      return state.library.status === 'ready' ? new Set(state.library.cards.map(function (card) { return card.id; })) : null;
    },
    check: function (deck) {
      var errors = {};
      if (deck.nom === '') errors.deckName = t.errors.name;
      if (deck.nom.length > rules.MAX_NAME) errors.deckName = t.errors.longName;
      if (deck.fiches.length === 0) errors.deckCards = t.errors.cards;
      return errors;
    },
  });

  function others(state) {
    return state.teaching.online.filter(function (deck) { return !logic.isMine(state, deck); })
      .sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
  }

  function create(state, id) { return logic.start(state, id, { nom: '', fiches: [] }); }

  function copy(state, from, id) {
    var deck = logic.find(state, from);
    if (!deck) return state;
    var nom = t.copyOf.replace('{name}', function () { return deck.nom; }).slice(0, rules.MAX_NAME);
    return logic.start(state, id, { nom: nom, fiches: logic.valid(state, deck) });
  }

  // Texte signé par l'enseignant.
  function content(deck) {
    var signed = { demande: deck.demande, enseignant: deck.enseignant, deck: { id: deck.id, nom: deck.nom, fiches: deck.fiches }, depuis: deck.depuis };
    return JSON.stringify(deck.supprime ? Object.assign(signed, { supprime: true }) : signed);
  }

  // `fresh` : lu en ligne à l'instant, et non gardé d'une autre visite.
  function receive(state, found, fresh) {
    return logic.settle(logic.setTeaching(state, { teachers: found.teachers, online: found.decks, status: fresh ? 'ready' : 'kept' }));
  }

  return Object.assign({}, logic, { cardIds: logic.valid, others: others, create: create, copy: copy, content: content, receive: receive });
});

// Archive ZIP faite dans le navigateur, sans bibliothèque. Les noms et les textes sont en UTF-8.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AtelierZip = factory();
})(typeof window !== 'undefined' ? window : this, function () {
  var STORED = 0;
  var DEFLATED = 8;
  var UTF8_NAMES = 0x800;
  var FIRST_DATE = 0x21; // 1er janvier 1980 : le même contenu donne toujours le même fichier.

  var crcTable = [];
  for (var n = 0; n < 256; n += 1) {
    var value = n;
    for (var bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xEDB88320 ^ (value >>> 1) : value >>> 1;
    crcTable.push(value >>> 0);
  }

  function crc32(bytes) {
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i += 1) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  // Un navigateur ancien ne sait pas compresser : le fichier est seulement plus gros.
  function deflate(bytes) {
    var stream;
    try {
      stream = new CompressionStream('deflate-raw');
    } catch (error) {
      return Promise.resolve({ method: STORED, bytes: bytes });
    }
    return new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer().then(function (buffer) {
      return { method: DEFLATED, bytes: new Uint8Array(buffer) };
    });
  }

  // `fields` : [taille en octets, valeur], à la suite.
  function record(fields) {
    var view = new DataView(new ArrayBuffer(fields.reduce(function (sum, field) { return sum + field[0]; }, 0)));
    var at = 0;
    fields.forEach(function (field) {
      if (field[0] === 2) view.setUint16(at, field[1], true);
      else view.setUint32(at, field[1], true);
      at += field[0];
    });
    return new Uint8Array(view.buffer);
  }

  // `files` : { nom: texte }, dans l'ordre. Promesse de l'archive (Blob).
  function build(files, type) {
    var encoder = new TextEncoder();
    return Promise.all(Object.keys(files).map(function (name) {
      var content = encoder.encode(files[name]);
      return deflate(content).then(function (packed) {
        return { name: encoder.encode(name), packed: packed, size: content.length, crc: crc32(content) };
      });
    })).then(function (entries) {
      var body = [];
      var directory = [];
      var offset = 0;
      var directorySize = 0;
      entries.forEach(function (entry) {
        var common = [[2, 20], [2, UTF8_NAMES], [2, entry.packed.method], [2, 0], [2, FIRST_DATE], [4, entry.crc],
          [4, entry.packed.bytes.length], [4, entry.size], [2, entry.name.length], [2, 0]];
        var local = record([[4, 0x04034b50]].concat(common));
        var central = record([[4, 0x02014b50], [2, 20]].concat(common, [[2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]));
        body.push(local, entry.name, entry.packed.bytes);
        directory.push(central, entry.name);
        offset += local.length + entry.name.length + entry.packed.bytes.length;
        directorySize += central.length + entry.name.length;
      });
      var end = record([[4, 0x06054b50], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, directorySize], [4, offset], [2, 0]]);
      return new Blob(body.concat(directory, [end]), { type: type });
    });
  }

  return { build: build };
});

// Ce que contient chaque diapo d'un deck (logique pure). Le dessin est dans pptx.js. Longueurs en pouces, textes en points.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./content-rules.js'), require('./auction.js'), require('./deal-builder.js'), require('./play.js'),
      require('./seating.js'));
  } else {
    root.AtelierSlides = factory(root.ContentRules, root.AtelierAuction, root.AtelierDealBuilder, root.AtelierPlay, root.AtelierSeating);
  }
})(typeof window !== 'undefined' ? window : this, function (rules, auction, builder, play, seating) {
  var COLUMNS = auction.COLUMNS;
  // Ordre des jeux présentés en ligne.
  var HANDS = ['O', 'N', 'E', 'S'];
  // Tours d'enchères qui laissent la place de la réponse ; au-delà, elle va sur la diapo suivante.
  var MAX_ROUNDS = { text: 11, hand: 11, table: 8, tricks: 4 };
  // Au-delà, le tableau prend toute la hauteur, à droite.
  var SHORT_AUCTION = 4;
  var TRICKS_SHOWN = 6;
  var BOTTOM = 6.95;
  var GAP = 0.12;
  // Cadre de l'explication sur une diapo de réponse, à côté du rappel du jeu.
  var WHY_SIZES = [20, 18, 16, 14, 13, 12, 11, 10, 9, 8];
  var WHY_AREA = { width: 7.4, height: 4.25 };
  var WHY_WIDE = 12.1;

  // Ce qui annonce une enchère (« ouverture de 2 ♥ ») ou une seule carte (« le 10 ♥ ») plutôt qu'un nombre de cartes.
  var NOT_A_COUNT = /(?:^|[^\p{L}])(?:(?:ouvertures?|ouvre[sz]?|ouvrir|ouvert|enchères?|contrats?|manche|chelem|soutien|réponse|redemande)[ \u00a0](?:de|à)|dis|dit|dire|joue[rsz]?|le|la|du|au|ce|ton|son|mon)[ \u00a0]$/iu;

  // Texte montré : enchères remises en forme (« 5 ♥ ») et cartes en toutes lettres (« 5 cartes à ♥ »), pour ne pas les confondre.
  function display(text) {
    var parts = auction.splitBids(String(text));
    return parts.map(function (part, index) {
      if (typeof part !== 'string') return part.bid || rules.SUIT_SYMBOLS[part.suit];
      var next = parts[index + 1];
      var count = /^([^]*?)(\d+)[ \u00a0]$/.exec(part);
      if (!count || !next || typeof next === 'string' || next.bid || /\d$/.test(count[1])) return part;
      var number = Number(count[2]);
      var after = parts[index + 2];
      // « 2 ♥ – 3 ♥ » : une suite d'enchères. Seul, « 4 ♥ » peut être une enchère.
      var listed = (index > 0 && /^[ \u00a0]*[-–—][ \u00a0]*$/.test(count[1])) || (typeof after === 'string' && /^[ \u00a0]*[-–—]/.test(after));
      var alone = parts.length === 2 && count[1].trim() === '';
      if (number < 2 || number > rules.MAX_HAND_SIZE || listed || alone || NOT_A_COUNT.test(count[1])) return part;
      return count[1] + count[2] + '\u00a0cartes à\u00a0';
    }).join('');
  }

  // Lignes d'un texte dans un cadre. Largeur d'une lettre volontairement un peu forte : mieux vaut un texte plus petit que coupé.
  function lineCount(text, width, size, bold) {
    var perLine = Math.max(1, Math.floor((width - 0.5) / (size / 72 * (bold ? 0.54 : 0.5))));
    return display(text).split('\n').reduce(function (sum, line) { return sum + Math.max(1, Math.ceil(line.length / perLine)); }, 0);
  }

  // Hauteur d'une ligne, en tailles de lettre. Celle des symboles ♠ ♥ ♦ ♣ est plus grande.
  var LINE = 1.2;
  var SUIT_LINE = 1.33;

  function hasSuit(text) {
    return auction.splitBids(String(text)).some(function (part) { return typeof part === 'string' ? /[♠♥♦♣]/.test(part) : part.suit !== null; });
  }

  function textHeight(text, width, size, bold) {
    return lineCount(text, width, size, bold) * size / 72 * (hasSuit(text) ? SUIT_LINE : LINE) + 0.12;
  }

  // La plus grande taille qui tient, sinon null.
  function fitText(text, width, height, sizes, bold) {
    var found = sizes.find(function (size) { return textHeight(text, width, size, bold) <= height; });
    return found === undefined ? null : found;
  }

  // Cases du tableau : vides avant le donneur, « ? » pour l'enchère à trouver.
  function auctionCells(deal, asking) {
    if (deal.encheres.length === 0) return [];
    var cells = [];
    for (var i = Math.max(0, COLUMNS.indexOf(deal.donneur)); i > 0; i -= 1) cells.push('');
    cells = cells.concat(deal.encheres);
    if (asking && !auction.isAuctionOver(deal.encheres)) cells.push('?');
    while (cells.length % COLUMNS.length) cells.push('');
    return cells;
  }

  function layoutOf(deal) {
    if (play.playedCards(deal).length > 0) return 'tricks';
    var hands = rules.SEATS.filter(function (seat) { return deal.mains[seat].length > 0; }).length;
    return hands === 0 ? 'text' : hands === 1 ? 'hand' : 'table';
  }

  // Cadres de la réponse et de l'explication. `whySize` null : l'explication ne tient pas.
  function answerArea(card, layout, cells) {
    var dense = layout === 'table' || layout === 'tricks';
    var tall = !dense && cells.length / COLUMNS.length > SHORT_AUCTION;
    var width = tall ? 7.5 : 12.1;
    var top = dense ? 5.14 : layout === 'hand' || (cells.length > 0 && !tall) ? 4.35 : tall ? 1.75 : 2.3;
    var height = dense ? 0.62 : 0.85;
    var whyTop = top + height + GAP;
    var room = BOTTOM - whyTop;
    var why = 'Pourquoi ? ' + (card.explication || '');
    var size = fitText(why, width, room, dense ? [18, 16] : [20, 18, 16]);
    return {
      top: top, width: width, height: height, whyTop: whyTop, whySize: size, tallAuction: tall,
      whyHeight: size === null ? 0.6 : Math.min(room, Math.max(textHeight(why, width, size) + 0.28, dense ? 1.1 : 1.3)),
    };
  }

  function tricksOf(deal) {
    var tricks = play.analyse(deal).tricks.map(function (trick, index) {
      var first = trick.cards[0].seat;
      return {
        number: index + 1, first: first, winner: trick.winner, cards: trick.cards,
        next: trick.cards.length < play.TRICK_SIZE && first !== null ? play.seatAfter(first, trick.cards.length) : null,
      };
    });
    var cut = Math.max(0, tricks.length - TRICKS_SHOWN);
    return { all: tricks, earlier: tricks.slice(0, cut), shown: tricks.slice(cut) };
  }

  // Cartes montrées d'un joueur : sa main entière, sinon les seules cartes qu'il a jouées.
  function handsOf(deal, tricks) {
    var player = seating.playerOf(deal);
    var dummy = seating.dummyOf(deal);
    var order = builder.deck();
    return HANDS.map(function (seat) {
      var known = deal.mains[seat].length > 0;
      var played = [];
      tricks.all.forEach(function (trick) {
        trick.cards.forEach(function (one) { if (one.seat === seat) played.push(one.card); });
      });
      var cards = (known ? deal.mains[seat].slice() : played).sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
      return {
        seat: seat, known: known, cards: cards, role: seat === dummy ? 'dummy' : seat === player ? 'player' : null,
        points: seat === player && seating.canShowPoints(deal) ? builder.honorPoints(deal.mains[seat]) : null,
      };
    }).filter(function (hand) { return hand.cards.length > 0; });
  }

  // Une fiche donne une diapo : l'énoncé, puis la réponse au clic. Si tout ne tient pas, l'énoncé entier prend la première diapo et la
  // réponse la suivante, avec le rappel du jeu. Ni l'un ni l'autre n'est jamais coupé en deux : le texte rétrécit.
  function slidesOf(card, printed) {
    var deal = builder.fromAppDeal(card.jeu);
    var layout = layoutOf(deal);
    var cells = auctionCells(deal, layout !== 'tricks');
    var tricks = tricksOf(deal);
    var area = answerArea(card, layout, cells);
    var tooLong = cells.length / COLUMNS.length > MAX_ROUNDS[layout] || (Boolean(card.explication) && area.whySize === null);
    var common = {
      card: card, printed: printed, layout: layout, deal: deal, cells: cells, tricks: tricks, hands: handsOf(deal, tricks),
      // Points du joueur : dès l'énoncé si la fiche les montre, sinon avec la réponse.
      pointsAtStart: deal.points,
      contract: play.contractOf(deal.donneur, deal.encheres), played: play.playedCards(deal),
    };
    var question = Object.assign({ type: 'question', area: area, revealed: !printed && !tooLong, tooLong: tooLong }, common);
    if (printed || !tooLong) return [question];
    var width = layout === 'text' && cells.length === 0 ? WHY_WIDE : WHY_AREA.width;
    return [question, Object.assign({ type: 'answer', width: width }, common)];
  }

  // `options.printed` : à distribuer, sans la réponse.
  function build(cards, options) {
    return cards.reduce(function (all, card) { return all.concat(slidesOf(card, Boolean(options && options.printed))); }, []);
  }

  return {
    COLUMNS: COLUMNS, WHY_SIZES: WHY_SIZES, WHY_AREA: WHY_AREA, BOTTOM: BOTTOM, SUIT_LINE: SUIT_LINE,
    build: build, display: display, fitText: fitText, textHeight: textHeight,
  };
});

// Dessine les diapos de slides.js et fabrique les fichiers d'un .pptx (logique pure). Longueurs en pouces, textes en points.
// Le format est strict : après toute modification, ouvrir un vrai fichier dans PowerPoint.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./content-rules.js'), require('./auction.js'), require('./slides.js'), require('./texts.js'), require('./zip.js'));
  } else {
    root.AtelierPptx = factory(root.ContentRules, root.AtelierAuction, root.AtelierSlides, root.AtelierTexts, root.AtelierZip);
  }
})(typeof window !== 'undefined' ? window : this, function (rules, auction, slides, texts, zip) {
  var t = texts.slides;
  var MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  var HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  var NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
    + 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
    + 'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  var REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  var PART = 'application/vnd.openxmlformats-officedocument.presentationml.';
  var THEME_TYPE = 'application/vnd.openxmlformats-officedocument.theme+xml';
  var WIDTH = 13.333;
  var LEFT = 0.6;
  var FULL = 12.1;
  var TOP = 1.75;

  // Couleurs du fichier : les changer dans PowerPoint (Création > Variantes) recolore toutes les diapos.
  var PALETTE = {
    dk1: '000000', lt1: 'FFFFFF', dk2: '655D74', lt2: 'EBE5FB', accent1: '4E35AE', accent2: '3D2A8C', accent3: '2E7D32',
    accent4: 'C9BFE0', accent5: 'E1F3E2', accent6: 'D4719A', hlink: '4E35AE', folHlink: '655D74',
  };
  var INK = 'tx1';
  var SOFT = 'tx2';
  var PAPER = 'bg1';
  var PALE = 'bg2';
  var PURPLE = 'accent1';
  var MAT = 'accent2';
  var GREEN = 'accent3';
  var GREEN_PALE = 'accent5';
  var PINK = 'accent6';
  var RED = 'B3261E';
  var WINNER = 'FBD3E2';
  var HIDDEN_MAT = '8A7FA8';
  var FAN_SUITS = ['P', 'C', 'T', 'K']; // Rouges et noires alternées, comme dans une main tenue.

  // ------------------------------------------------------------- XML

  function emu(inches) { return Math.round(inches * 914400); }

  // Les caractères de contrôle rendraient le fichier illisible.
  function escape(text) {
    return String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function fill(color) {
    if (!color) return '<a:noFill/>';
    return '<a:solidFill>' + (/^[0-9A-F]{6}$/.test(color) ? '<a:srgbClr val="' + color + '"/>' : '<a:schemeClr val="' + color + '"/>') + '</a:solidFill>';
  }

  // Calibri n'a pas ♠ ♥ ♦ ♣ : PowerPoint prendrait les émojis de Windows, où ♠ et ♣ sont violets quelle que soit la couleur demandée.
  var SUIT_FONT = ['latin', 'ea', 'cs', 'sym'].map(function (kind) { return '<a:' + kind + ' typeface="Segoe UI Symbol"/>'; }).join('');

  // `style` : { size, bold, color }.
  function run(text, style) {
    var pieces = String(text).split(/([♠♥♦♣]+)/).filter(Boolean);
    return (pieces.length ? pieces : ['']).map(function (piece) { return runOf(piece, style); }).join('');
  }

  function runOf(text, style) {
    var s = style || {};
    return '<a:r><a:rPr lang="fr-FR"' + (s.size ? ' sz="' + s.size * 100 + '"' : '') + (s.bold ? ' b="1"' : '') + ' dirty="0">'
      + (s.color ? fill(s.color) : '') + (/[♠♥♦♣]/.test(text) ? SUIT_FONT : '') + '</a:rPr><a:t>' + escape(text) + '</a:t></a:r>';
  }

  function isRed(suit) { return suit === 'C' || suit === 'K'; }

  function suitColor(suit) { return isRed(suit) ? RED : INK; }

  var plain = slides.display;

  // ♥ et ♦ en rouge.
  function rich(text, style) {
    return plain(text).split('\n').map(function (line) {
      return line.split(/([♥♦])/).filter(Boolean).map(function (piece) {
        return run(piece, /[♥♦]/.test(piece) ? Object.assign({}, style, { color: RED }) : style);
      }).join('');
    }).join('<a:br><a:rPr lang="fr-FR"' + (style && style.size ? ' sz="' + style.size * 100 + '"' : '') + '/></a:br>');
  }

  // `options` : { align: 'l' | 'ctr' | 'r', tight }.
  function paragraph(runs, options) {
    var o = options || {};
    return '<a:p><a:pPr algn="' + (o.align || 'l') + '">' + (o.tight ? '<a:lnSpc><a:spcPct val="88000"/></a:lnSpc>' : '') + '</a:pPr>' + runs + '</a:p>';
  }

  function centered(runs) { return paragraph(runs, { align: 'ctr' }); }

  function cardText(card) { return card.slice(1) + rules.SUIT_SYMBOLS[card[0]]; }

  function frameXml(area) {
    return '<a:off x="' + emu(area[0]) + '" y="' + emu(area[1]) + '"/><a:ext cx="' + emu(area[2]) + '" cy="' + emu(area[3]) + '"/>';
  }

  // ------------------------------------------------------------- formes

  var SHADOW = '<a:effectLst><a:outerShdw blurRad="50800" dist="19050" dir="10800000" algn="r" rotWithShape="0">'
    + '<a:srgbClr val="000000"><a:alpha val="35000"/></a:srgbClr></a:outerShdw></a:effectLst>';

  // Une diapo en cours de dessin.
  function canvas() {
    var id = 1;
    var shapes = [];

    // `area` : [x, y, largeur, hauteur]. `o` : { fill, line, round, margin, top, turn, shadow }. Rend le numéro de la forme.
    function box(name, area, body, options) {
      var o = options || {};
      id += 1;
      shapes.push('<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="' + escape(name) + '"/><p:cNvSpPr' + (o.fill || o.line ? '' : ' txBox="1"') + '/><p:nvPr/></p:nvSpPr>'
        + '<p:spPr><a:xfrm' + (o.turn ? ' rot="' + Math.round(o.turn * 60000) + '"' : '') + '>' + frameXml(area) + '</a:xfrm>'
        + '<a:prstGeom prst="' + (o.round ? 'roundRect' : 'rect') + '"><a:avLst>' + (o.round ? '<a:gd name="adj" fmla="val ' + o.round + '"/>' : '')
        + '</a:avLst></a:prstGeom>' + fill(o.fill) + '<a:ln' + (o.line ? ' w="15875"' : '') + '>' + fill(o.line) + '</a:ln>' + (o.shadow ? SHADOW : '') + '</p:spPr>'
        + '<p:txBody>' + bodyProperties(o) + '<a:lstStyle/>' + (body || '<a:p><a:endParaRPr lang="fr-FR"/></a:p>') + '</p:txBody></p:sp>');
      return id;
    }

    function bodyProperties(o) {
      var margin = emu(o.margin === undefined ? 0.08 : o.margin);
      return '<a:bodyPr wrap="square" lIns="' + margin + '" rIns="' + margin + '" tIns="' + emu(0.04) + '" bIns="' + emu(0.04)
        + '" anchor="' + (o.top ? 't' : 'ctr') + '"><a:normAutofit/></a:bodyPr>';
    }

    // Élément repris du modèle (question, numéro), déplacé si `area` est donné.
    function placeholder(type, index, body, area) {
      id += 1;
      shapes.push('<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="' + type + '"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="' + type + '"'
        + (index ? ' idx="' + index + '"' : '') + '/></p:nvPr></p:nvSpPr>' + (area ? '<p:spPr><a:xfrm>' + frameXml(area) + '</a:xfrm></p:spPr>' : '<p:spPr/>')
        + '<p:txBody><a:bodyPr/><a:lstStyle/>' + body + '</p:txBody></p:sp>');
    }

    // Tableau d'enchères. `size` : taille des enchères ; `vulnerable` : voir seatColor.
    function auctionTable(cells, vulnerable, x, y, width, rowHeight, size) {
      var columns = slides.COLUMNS;
      var rows = [columns.map(function (seat) { return cell(run(rules.SEAT_NAMES[seat], { size: Math.min(14, size - 2), bold: true, color: PAPER }), seatColor(seat, vulnerable)); })];
      for (var i = 0; i < cells.length; i += columns.length) {
        rows.push(cells.slice(i, i + columns.length).map(function (bid) { return cell(bidRuns(bid, size, width / columns.length), PALE); }));
      }
      id += 1;
      shapes.push('<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="' + id + '" name="' + t.names.auction + '"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/>'
        + '</p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm>' + frameXml([x, y, width, rowHeight * rows.length]) + '</p:xfrm>'
        + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>'
        + columns.map(function () { return '<a:gridCol w="' + emu(width / columns.length) + '"/>'; }).join('') + '</a:tblGrid>'
        + rows.map(function (row) { return '<a:tr h="' + emu(rowHeight) + '">' + row.join('') + '</a:tr>'; }).join('')
        + '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>');
    }

    return { box: box, placeholder: placeholder, auctionTable: auctionTable, xml: function () { return shapes.join(''); } };
  }

  // Rouge si le joueur est vulnérable, vert sinon ; violet si la fiche ne le dit pas.
  function seatColor(seat, vulnerable) {
    if (!vulnerable) return MAT;
    return vulnerable === 'tous' || (vulnerable !== 'personne' && vulnerable.indexOf(seat) >= 0) ? RED : GREEN;
  }

  function bidRuns(bid, size, width) {
    if (bid === '') return '<a:endParaRPr lang="fr-FR" sz="1000"/>';
    if (bid === 'passe') return run(plain(bid), { size: size - 2, color: SOFT });
    // « Surcontre » est long : plus petit, il reste sur une ligne.
    return rich(bid, { size: /X/.test(bid) ? Math.min(13, size - 1, Math.floor(width * 13.5)) : size, bold: true, color: INK });
  }

  function cell(runs, color) {
    return '<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>' + centered(runs) + '</a:txBody><a:tcPr marL="18288" marR="18288" marT="9144" marB="9144" anchor="ctr">'
      + ['L', 'R', 'T', 'B'].map(function (side) { return '<a:ln' + side + ' w="19050">' + fill(PAPER) + '</a:ln' + side + '>'; }).join('') + fill(color) + '</a:tcPr></a:tc>';
  }

  // Enchères dans un cadre : lignes et lettres plus petites si elles sont longues, puis plusieurs tableaux côte à côte.
  // `smallest` : hauteur de la plus petite ligne permise.
  function drawAuction(draw, slide, area, size, smallest) {
    var cells = slide.cells;
    var columns = slides.COLUMNS.length;
    var rounds = cells.length / columns;
    var perTable = Math.max(1, Math.floor(area[3] / smallest + 0.001) - 1);
    var count = Math.ceil(rounds / perTable);
    var rows = Math.ceil(rounds / count);
    var gap = 0.2;
    var width = (area[2] - gap * (count - 1)) / count;
    var rowHeight = Math.min(0.48, area[3] / (rows + 1));
    for (var i = 0; i < count; i += 1) {
      draw.auctionTable(cells.slice(i * rows * columns, (i + 1) * rows * columns), slide.deal.vulnerabilite, area[0] + i * (width + gap), area[1], width, rowHeight,
        Math.min(size, Math.floor((rowHeight - 0.02) * 72 / slides.SUIT_LINE)));
    }
  }

  // ------------------------------------------------------------- question

  function drawTitle(draw, card, dense) {
    var area = dense ? [LEFT, 0.25, FULL, 1.08] : [LEFT, 0.35, FULL, 1.25];
    var sizes = [28, 24, 20, 18, 16, 14, 12];
    var size = slides.fitText(card.question, FULL, area[3], sizes, true) || sizes[sizes.length - 1];
    draw.placeholder('title', 0, '<a:p>' + rich(card.question, { size: size }) + '</a:p>', dense ? area : null);
  }

  function vulnerability(deal) {
    return deal.vulnerabilite ? t.vulnerable.replace('{who}', t.sides[deal.vulnerabilite]) : '';
  }

  // Points du joueur, à droite de son nom. Rend la forme à faire apparaître avec la réponse, s'il y en a une.
  function drawPoints(draw, slide, hand, area, size) {
    var shown = slide.pointsAtStart || slide.type === 'answer';
    if (hand.points === null || !(shown || slide.revealed)) return [];
    var id = draw.box(t.names.points, area, paragraph(run(t.points.replace('{n}', hand.points), { size: size, bold: true, color: PAPER }), { align: 'r' }), { margin: 0.05 });
    return shown ? [] : [id];
  }

  // Une seule main : des cartes en éventail sur un tapis.
  function drawFan(draw, slide, split) {
    var hand = slide.hands[0];
    var width = split ? 7.5 : 9.6;
    var x = split ? LEFT : (WIDTH - width) / 2;
    draw.box(t.names.mat, [x, TOP, width, 2.15], '', { fill: MAT, round: 8000 });
    var cards = [];
    FAN_SUITS.forEach(function (suit) { cards = cards.concat(hand.cards.filter(function (card) { return card[0] === suit; })); });
    var cardWidth = split ? 0.92 : 1;
    var step = Math.min(split ? 0.5 : 0.68, (width - 0.5 - cardWidth) / Math.max(1, cards.length - 1));
    var turn = split ? 1.1 : 0.9;
    var radius = step / (turn * Math.PI / 180);
    var first = x + (width - cardWidth - step * (cards.length - 1)) / 2;
    cards.forEach(function (card, index) {
      var angle = (index - (cards.length - 1) / 2) * turn;
      var drop = radius * (1 - Math.cos(angle * Math.PI / 180));
      var color = suitColor(card[0]);
      draw.box(cardText(card), [first + index * step, TOP + 0.5 + drop, cardWidth, 1.36],
        paragraph(run(card.slice(1), { size: 22, bold: true, color: color })) + paragraph(run(rules.SUIT_SYMBOLS[card[0]], { size: 22, color: color })),
        { fill: PAPER, round: 9000, margin: 0.07, top: true, turn: angle, shadow: true });
    });
    var caption = [t.handOf.replace('{ofSeat}', texts.deal.ofSeat[hand.seat]), vulnerability(slide.deal)];
    draw.box(t.names.seat, [x + 0.2, TOP + 0.06, width - 1.6, 0.4], paragraph(run(caption.filter(Boolean).join('  ·  '), { size: 14, bold: true, color: PAPER })), { margin: 0.02 });
    return drawPoints(draw, slide, hand, [x + width - 1.4, TOP + 0.06, 1.2, 0.4], 18);
  }

  // Un jeu écrit par couleur. Les cartes jouées sont en gris.
  function drawHand(draw, slide, hand, area, size) {
    var played = slide.played;
    var x = area[0];
    var y = area[1];
    var name = rules.SEAT_NAMES[hand.seat] + (hand.role ? ' (' + t.roles[hand.role] + ')' : '');
    draw.box(name, area, '', { fill: hand.known ? MAT : HIDDEN_MAT, round: 7000 });
    draw.box(t.names.seat, [x + 0.06, y + 0.02, area[2] - 0.12, 0.28], paragraph(run(name, { size: 14, bold: true, color: PAPER })
      + (hand.known ? '' : run(' ' + t.played, { size: 13, color: PAPER }))), { margin: 0.05 });
    draw.box(t.names.hand, [x + 0.05, y + 0.3, area[2] - 0.1, area[3] - 0.35], FAN_SUITS.map(function (suit) {
      var cards = hand.cards.filter(function (card) { return card[0] === suit; }).map(function (card) {
        var gone = played.indexOf(card) >= 0;
        return run(card.slice(1) + ' ', { size: size, bold: !gone, color: !gone ? INK : hand.known ? HIDDEN_MAT : SOFT });
      }).join('');
      return paragraph(run(rules.SUIT_SYMBOLS[suit] + '  ', { size: size, bold: true, color: suitColor(suit) })
        + (cards || run(hand.known ? '–' : ' ', { size: size, color: SOFT })), { tight: true });
    }).join(''), { fill: PAPER, round: 6000, margin: 0.1 });
    return drawPoints(draw, slide, hand, [x + area[2] - 0.8, y + 0.02, 0.76, 0.28], 14);
  }

  // Un pli comme à la table : quatre cartes en croix.
  function drawTrick(draw, trick, x, y, width, height) {
    var live = trick.cards.length < slides.COLUMNS.length;
    draw.box(t.trick.replace('{n}', trick.number), [x, y, width, height], '', { fill: live ? PURPLE : MAT, line: live ? PINK : null, round: 7000 });
    var starts = trick.first === null ? '' : ' · ' + (trick.number === 1 ? t.leads : t.starts).replace('{seat}', rules.SEAT_NAMES[trick.first]);
    draw.box(t.names.trick, [x + 0.04, y + 0.02, width - 0.08, 0.27], centered(run(t.trick.replace('{n}', trick.number), { size: 13, bold: true, color: PAPER })
      + run(starts, { size: 12, color: PAPER })), { margin: 0 });
    if (trick.first === null) return drawLooseTrick(draw, trick, x, y, width);
    var w = 0.62;
    var h = 0.33;
    var label = 0.19;
    var middle = x + width / 2 - w / 2;
    var top = y + 0.25 + label;
    var places = {
      N: { card: [middle, top], label: [middle, top - label, w, label] },
      O: { card: [x + 0.06 + label, top + h + 0.03], label: [x + 0.06, top + h + 0.03, label, h] },
      E: { card: [x + width - 0.06 - label - w, top + h + 0.03], label: [x + width - 0.06 - label, top + h + 0.03, label, h] },
      S: { card: [middle, top + 2 * h + 0.06], label: [middle, top + 3 * h + 0.06, w, label] },
    };
    rules.SEATS.forEach(function (seat) {
      var played = trick.cards.find(function (one) { return one.seat === seat; });
      draw.box(t.names.seat, places[seat].label, centered(run(seat, { size: 11, bold: true, color: PAPER })), { margin: 0 });
      if (!played && trick.next !== seat) return;
      var wins = trick.winner === seat;
      draw.box(played ? cardText(played.card) : t.names.toPlay, places[seat].card.concat([w, h]),
        centered(played ? run(cardText(played.card), { size: 17, bold: true, color: suitColor(played.card[0]) }) : run('?', { size: 17, bold: true, color: PURPLE })),
        { fill: wins ? WINNER : PAPER, line: wins ? PINK : null, round: 16000, margin: 0 });
    });
  }

  // On ne sait pas qui a joué quoi : les cartes à la suite.
  function drawLooseTrick(draw, trick, x, y, width) {
    var w = (width - 0.12) / slides.COLUMNS.length;
    trick.cards.forEach(function (one, index) {
      draw.box(cardText(one.card), [x + 0.06 + index * w + 0.01, y + 0.75, w - 0.02, 0.4],
        centered(run(cardText(one.card), { size: 14, bold: true, color: suitColor(one.card[0]) })), { fill: PAPER, round: 16000, margin: 0 });
    });
  }

  function contractRuns(slide) {
    var soft = { size: 16, color: SOFT };
    var strong = { size: 16, bold: true, color: INK };
    var parts = [];
    if (slide.contract) {
      parts.push(run(t.contract + ' ', { size: 16, bold: true, color: SOFT }) + rich(slide.contract.bid, { size: 18, bold: true, color: INK })
        + run(' ' + t.by.replace('{seat}', rules.SEAT_NAMES[slide.contract.declarer]), strong));
    }
    if (vulnerability(slide.deal)) parts.push(run(vulnerability(slide.deal), soft));
    var earlier = slide.tricks.earlier;
    if (earlier.length > 0) parts.push(run(earlierText(earlier), { size: 16, bold: true, color: PURPLE }));
    return parts.join(run('   ·   ', soft));
  }

  function earlierText(earlier) {
    var name = earlier.length === 1 ? t.trick.replace('{n}', 1) : t.earlier.replace('{n}', earlier.length);
    function won(side) { return earlier.filter(function (trick) { return trick.winner !== null && side.indexOf(trick.winner) >= 0; }).length; }
    if (won('NSEO') < earlier.length) return name + t.earlierHidden;
    return name + t.score.replace('{ns}', won('NS')).replace('{eo}', won('EO'));
  }

  // Plusieurs mains autour de la table, Nord en haut.
  function drawTable(draw, slide) {
    var w = 2.5;
    var h = 1.6;
    var y = 1.74;
    var bidding = slide.cells.length > 0;
    var sides = slide.hands.some(function (hand) { return hand.seat === 'O' || hand.seat === 'E'; });
    var width = (sides ? 3 * w + 0.24 : w) + (bidding ? 4.25 : 0);
    var x = LEFT + (FULL - width) / 2;
    var middle = x + (sides ? w + 0.12 : 0);
    var places = { N: [middle, y], O: [x, y + 0.85], E: [x + 2 * (w + 0.12), y + 0.85], S: [middle, y + h + 0.1] };
    var hidden = [];
    slide.hands.forEach(function (hand) { hidden = hidden.concat(drawHand(draw, slide, hand, places[hand.seat].concat([w, h]), 18)); });
    // Sans la réponse en dessous, les enchères prennent toute la hauteur.
    var short = slide.cells.length / slides.COLUMNS.length <= 4;
    if (bidding) drawAuction(draw, slide, [x + width - 3.75, y, 3.75, short ? 1.9 : slide.tooLong ? slides.BOTTOM - y : 3.3], 16, 0.235);
    return hidden;
  }

  // Les jeux en ligne, puis les derniers plis.
  function drawTricks(draw, slide) {
    var long = slide.cells.length / slides.COLUMNS.length > 4;
    var bidding = slide.cells.length > 0 && !long;
    var x = LEFT + (FULL - (slide.hands.length * 2.2 - 0.15 + (bidding ? 3.45 : 0))) / 2;
    var hidden = [];
    slide.hands.forEach(function (hand) {
      hidden = hidden.concat(drawHand(draw, slide, hand, [x, 1.74, 2.05, 1.42], 15));
      x += 2.2;
    });
    if (bidding) drawAuction(draw, slide, [x, 1.74, 3.3, 1.42], 16, 0.28);
    // Longues, elles vont sous les plis, à la place de la réponse.
    if (long) drawAuction(draw, slide, [LEFT, 5.14, FULL, slides.BOTTOM - 5.14], 16, 0.3);
    var width = 1.89;
    var gap = 0.152;
    var shown = slide.tricks.shown;
    x = LEFT + (FULL - shown.length * width - (shown.length - 1) * gap) / 2;
    shown.forEach(function (trick) {
      drawTrick(draw, trick, x, 3.28, width, 1.72);
      x += width + gap;
    });
    return hidden;
  }

  function drawAnswerBox(draw, card, area, largest) {
    var sizes = [28, 24, 22, 20, 18, 16, 14, 12].filter(function (one) { return one <= largest; });
    var size = slides.fitText(t.answer + ' ' + card.reponse, area[2], area[3], sizes, true) || 12;
    return draw.box(t.names.answer, area, paragraph(run(t.answer + ' ', { size: Math.min(size, largest - 2), bold: true, color: GREEN })
      + rich(card.reponse, { size: size, bold: true, color: INK })), { fill: GREEN_PALE, line: GREEN, round: 16667, margin: 0.25 });
  }

  function drawWhyBox(draw, text, area, size) {
    return draw.box(t.names.why, area, paragraph(run(t.why + ' ', { size: size, bold: true, color: PURPLE }) + rich(text, { size: size, color: INK })),
      { fill: PALE, round: 5000, margin: 0.25 });
  }

  // Réponse et explication, ensemble au même clic. Rend les formes à faire apparaître.
  function drawAnswer(draw, slide) {
    var area = slide.area;
    var card = slide.card;
    var dense = slide.layout === 'table' || slide.layout === 'tricks';
    var hidden = [drawAnswerBox(draw, card, [LEFT, area.top, area.width, area.height], dense ? 22 : 28)];
    if (card.explication) hidden.push(drawWhyBox(draw, card.explication, [LEFT, area.whyTop, area.width, area.whyHeight], area.whySize));
    return hidden;
  }

  function drawQuestion(draw, slide) {
    var dense = slide.layout === 'table' || slide.layout === 'tricks';
    var hidden = [];
    drawTitle(draw, slide.card, dense);
    if (dense) {
      var info = contractRuns(slide);
      if (info) draw.box(t.names.contract, [LEFT, 1.34, FULL, 0.36], paragraph(info), { margin: 0.02 });
      hidden = slide.layout === 'table' ? drawTable(draw, slide) : drawTricks(draw, slide);
    } else {
      var split = slide.cells.length > 0;
      if (slide.layout === 'hand') hidden = drawFan(draw, slide, split);
      if (split) {
        var tall = slide.area.tallAuction;
        var alone = slide.layout === 'text' && slide.tooLong;
        // Les enchères seules, sans réponse en dessous, ont toute la largeur.
        var area = alone && tall ? [LEFT + 1.8, TOP, FULL - 3.6, slides.BOTTOM - TOP]
          : [slide.layout === 'hand' || tall ? 8.4 : (WIDTH - 4.3) / 2, TOP, 4.3, tall ? slides.BOTTOM - TOP : 2.15];
        drawAuction(draw, slide, area, 18, 0.235);
      }
    }
    return slide.revealed ? drawAnswer(draw, slide).concat(hidden) : [];
  }

  // ------------------------------------------------------------- réponse sur sa propre diapo

  // Les jeux, puis les enchères ou les deux derniers plis : de quoi comprendre l'explication sans revenir en arrière.
  function drawReminder(draw, slide, area) {
    var gap = 0.12;
    var half = (area[2] - gap) / 2;
    var y = area[1];
    slide.hands.forEach(function (hand, index) {
      var alone = slide.hands.length === 1;
      drawHand(draw, slide, hand, [area[0] + (index % 2) * (half + gap), y + Math.floor(index / 2) * 1.54, alone ? area[2] : half, 1.42], 15);
    });
    y += Math.ceil(slide.hands.length / 2) * 1.54;
    if (slide.layout === 'tricks') {
      slide.tricks.shown.slice(-2).forEach(function (trick, index) { drawTrick(draw, trick, area[0] + index * (half + gap), y, half, 1.72); });
    } else if (slide.cells.length > 0) {
      drawAuction(draw, slide, [area[0], y, area[2], slides.BOTTOM - y], 16, 0.22);
    }
  }

  function drawAnswerSlide(draw, slide) {
    drawTitle(draw, slide.card, true);
    var info = contractRuns(slide);
    if (info) draw.box(t.names.contract, [LEFT, 1.34, FULL, 0.36], paragraph(info), { margin: 0.02 });
    var top = 1.78;
    drawAnswerBox(draw, slide.card, [LEFT, top, slide.width, 0.75], 24);
    var why = slide.card.explication;
    if (why) {
      var text = t.why + ' ' + why;
      var size = slides.fitText(text, slide.width, slides.WHY_AREA.height, slides.WHY_SIZES) || slides.WHY_SIZES[slides.WHY_SIZES.length - 1];
      drawWhyBox(draw, why, [LEFT, top + 0.87, slide.width, Math.min(slides.WHY_AREA.height, slides.textHeight(text, slide.width, size) + 0.28)], size);
    }
    if (slide.width < FULL) drawReminder(draw, slide, [LEFT + slide.width + 0.25, top, FULL - slide.width - 0.25]);
  }

  // ------------------------------------------------------------- une diapo et ses notes

  // Un clic fait apparaître toutes les formes de `ids` ensemble.
  function animation(ids) {
    if (ids.length === 0) return '';
    var next = 5;
    function node(attributes) { next += 1; return '<p:cTn id="' + (next - 1) + '" ' + attributes; }
    var effects = ids.map(function (id, index) {
      var target = '<p:tgtEl><p:spTgt spid="' + id + '"/></p:tgtEl>';
      return '<p:par>' + node('presetID="10" presetClass="entr" presetSubtype="0" fill="hold" nodeType="' + (index ? 'withEffect' : 'clickEffect') + '">')
        + '<p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:set><p:cBhvr>' + node('dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>')
        + target + '<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>'
        + '<p:animEffect transition="in" filter="fade"><p:cBhvr>' + node('dur="300"/>') + target + '</p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par>';
    }).join('');
    function step(evt, name) { return '<p:' + name + '><p:cond evt="' + evt + '" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:' + name + '>'; }
    return '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek">'
      + '<p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst><p:par><p:cTn id="3" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst>'
      + '<p:par><p:cTn id="4" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>' + effects + '</p:childTnLst></p:cTn></p:par>'
      + '</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn>' + step('onPrev', 'prevCondLst') + step('onNext', 'nextCondLst')
      + '</p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>';
  }

  // Aide-mémoire de l'enseignant : les plis non dessinés, la réponse, l'explication. Rien sur une diapo à imprimer.
  function notesOf(slide) {
    if (slide.type !== 'question' || slide.printed) return [' '];
    return slide.tricks.earlier.map(function (trick) {
      return t.trick.replace('{n}', trick.number) + ' : ' + trick.cards.map(function (one) {
        return (one.seat === null ? '' : rules.SEAT_NAMES[one.seat] + ' ') + cardText(one.card);
      }).join(', ') + (trick.winner === null ? '' : ' → ' + rules.SEAT_NAMES[trick.winner]);
    }).concat(t.answer + ' ' + plain(slide.card.reponse), slide.card.explication ? plain(slide.card.explication).split('\n') : []);
  }

  var GROUP = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
  var SAME_COLORS = '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>';
  var THUMBNAIL = '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Diapo"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr>';

  function numberField(number) {
    return '<a:p><a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="fr-FR"/><a:t>' + number + '</a:t></a:fld></a:p>';
  }

  // La diapo pousse la précédente vers la gauche. Pas de fondu : les jeux, au même endroit, se mélangeraient.
  var PUSH = '<p:transition spd="med"><p:push dir="l"/></p:transition>';

  function slideXml(slide, number) {
    var draw = canvas();
    var hidden = [];
    if (slide.type === 'answer') drawAnswerSlide(draw, slide);
    else hidden = drawQuestion(draw, slide);
    draw.placeholder('sldNum', 12, numberField(number));
    return HEAD + '<p:sld ' + NS + '><p:cSld><p:spTree>' + GROUP + draw.xml() + '</p:spTree></p:cSld>' + SAME_COLORS + (slide.printed ? '' : PUSH) + animation(hidden) + '</p:sld>';
  }

  function notesXml(slide) {
    return HEAD + '<p:notes ' + NS + '><p:cSld><p:spTree>' + GROUP + THUMBNAIL + '<p:spPr/></p:sp>'
      + '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/>'
      + '<p:txBody><a:bodyPr/><a:lstStyle/>' + notesOf(slide).map(function (line) { return '<a:p>' + run(line) + '</a:p>'; }).join('') + '</p:txBody></p:sp>'
      + '</p:spTree></p:cSld>' + SAME_COLORS + '</p:notes>';
  }

  // ------------------------------------------------------------- modèle commun

  function repeat(text, count) { return new Array(count + 1).join(text); }

  function themeXml() {
    var font = '<a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/>';
    var own = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
    return HEAD + '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Bridgitte"><a:themeElements><a:clrScheme name="Bridgitte">'
      + Object.keys(PALETTE).map(function (key) { return '<a:' + key + '><a:srgbClr val="' + PALETTE[key] + '"/></a:' + key + '>'; }).join('')
      + '</a:clrScheme><a:fontScheme name="Bridgitte"><a:majorFont>' + font + '</a:majorFont><a:minorFont>' + font + '</a:minorFont></a:fontScheme>'
      + '<a:fmtScheme name="Bridgitte"><a:fillStyleLst>' + repeat(own, 3) + '</a:fillStyleLst><a:lnStyleLst>' + repeat('<a:ln w="9525">' + own + '</a:ln>', 3)
      + '</a:lnStyleLst><a:effectStyleLst>' + repeat('<a:effectStyle><a:effectLst/></a:effectStyle>', 3) + '</a:effectStyleLst><a:bgFillStyleLst>' + repeat(own, 3)
      + '</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>';
  }

  function modelShape(type, index, area, style, body) {
    return '<p:sp><p:nvSpPr><p:cNvPr id="' + (index + 20) + '" name="' + type + '"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="' + type + '"'
      + (index ? ' idx="' + index + '"' : '') + '/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm>' + frameXml(area) + '</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>'
      + '<p:txBody><a:bodyPr anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle>' + style + '</a:lstStyle>' + body + '</p:txBody></p:sp>';
  }

  var MODEL = modelShape('title', 0, [LEFT, 0.35, FULL, 1.25], '<a:lvl1pPr algn="l"><a:defRPr sz="3200" b="1"/></a:lvl1pPr>', paragraph(run(t.names.question)))
    + modelShape('sldNum', 12, [11.7, 7.02, 1, 0.35], '<a:lvl1pPr algn="r"><a:defRPr sz="1200">' + fill(SOFT) + '</a:defRPr></a:lvl1pPr>', numberField(1));
  var BACKGROUND = '<p:bg><p:bgPr>' + fill(PAPER) + '<a:effectLst/></p:bgPr></p:bg>';
  var COLOR_MAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" '
    + 'accent6="accent6" hlink="hlink" folHlink="folHlink"/>';

  function masterXml() {
    function level(size, font, bold) {
      return '<a:lvl1pPr><a:defRPr sz="' + size + '"' + (bold ? ' b="1"' : '') + '>' + fill(INK) + '<a:latin typeface="' + font + '"/></a:defRPr></a:lvl1pPr>';
    }
    return HEAD + '<p:sldMaster ' + NS + '><p:cSld>' + BACKGROUND + '<p:spTree>' + GROUP + MODEL + '</p:spTree></p:cSld>' + COLOR_MAP
      + '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle>' + level(3200, '+mj-lt', true)
      + '</p:titleStyle><p:bodyStyle>' + level(1800, '+mn-lt') + '</p:bodyStyle><p:otherStyle>' + level(1800, '+mn-lt') + '</p:otherStyle></p:txStyles></p:sldMaster>';
  }

  function notesMasterXml() {
    return HEAD + '<p:notesMaster ' + NS + '><p:cSld>' + BACKGROUND + '<p:spTree>' + GROUP + THUMBNAIL + '<p:spPr><a:xfrm>' + frameXml([0.75, 1.25, 6, 3.375])
      + '</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:sp>' + modelShape('body', 1, [0.75, 4.8, 6, 3.9], '', paragraph(run('Notes')))
      + '</p:spTree></p:cSld>' + COLOR_MAP + '</p:notesMaster>';
  }

  function relations(list) {
    return HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + list.map(function (one, index) {
      return '<Relationship Id="rId' + (index + 1) + '" Type="' + REL + one[0] + '" Target="' + one[1] + '"/>';
    }).join('') + '</Relationships>';
  }

  // Les fichiers du .pptx : { chemin: texte }.
  function parts(list) {
    var files = { '[Content_Types].xml': '' };
    var types = [];
    function add(path, content, type) {
      files[path] = content;
      if (type) types.push('<Override PartName="/' + path + '" ContentType="' + type + '"/>');
    }
    var links = [['slideMaster', 'slideMasters/slideMaster1.xml'], ['notesMaster', 'notesMasters/notesMaster1.xml'], ['theme', 'theme/theme1.xml']];
    var before = links.length + 1;
    list.forEach(function (slide, index) { links.push(['slide', 'slides/slide' + (index + 1) + '.xml']); });
    add('_rels/.rels', relations([['officeDocument', 'ppt/presentation.xml']]));
    add('ppt/presentation.xml', HEAD + '<p:presentation ' + NS + '><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>'
      + '<p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>'
      + list.map(function (slide, index) { return '<p:sldId id="' + (256 + index) + '" r:id="rId' + (before + index) + '"/>'; }).join('')
      + '</p:sldIdLst><p:sldSz cx="' + emu(WIDTH) + '" cy="' + emu(7.5) + '"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>', PART + 'presentation.main+xml');
    add('ppt/_rels/presentation.xml.rels', relations(links));
    add('ppt/theme/theme1.xml', themeXml(), THEME_TYPE);
    add('ppt/theme/theme2.xml', themeXml(), THEME_TYPE);
    add('ppt/slideMasters/slideMaster1.xml', masterXml(), PART + 'slideMaster+xml');
    add('ppt/slideMasters/_rels/slideMaster1.xml.rels', relations([['slideLayout', '../slideLayouts/slideLayout1.xml'], ['theme', '../theme/theme1.xml']]));
    add('ppt/slideLayouts/slideLayout1.xml', HEAD + '<p:sldLayout ' + NS + ' preserve="1"><p:cSld name="' + t.names.question + '"><p:spTree>' + GROUP + MODEL
      + '</p:spTree></p:cSld>' + SAME_COLORS + '</p:sldLayout>', PART + 'slideLayout+xml');
    add('ppt/slideLayouts/_rels/slideLayout1.xml.rels', relations([['slideMaster', '../slideMasters/slideMaster1.xml']]));
    add('ppt/notesMasters/notesMaster1.xml', notesMasterXml(), PART + 'notesMaster+xml');
    add('ppt/notesMasters/_rels/notesMaster1.xml.rels', relations([['theme', '../theme/theme2.xml']]));
    list.forEach(function (slide, index) {
      var n = index + 1;
      add('ppt/slides/slide' + n + '.xml', slideXml(slide, n), PART + 'slide+xml');
      add('ppt/slides/_rels/slide' + n + '.xml.rels', relations([['slideLayout', '../slideLayouts/slideLayout1.xml'], ['notesSlide', '../notesSlides/notesSlide' + n + '.xml']]));
      add('ppt/notesSlides/notesSlide' + n + '.xml', notesXml(slide), PART + 'notesSlide+xml');
      add('ppt/notesSlides/_rels/notesSlide' + n + '.xml.rels', relations([['notesMaster', '../notesMasters/notesMaster1.xml'], ['slide', '../slides/slide' + n + '.xml']]));
    });
    files['[Content_Types].xml'] = HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + types.join('') + '</Types>';
    return files;
  }

  // Nom du deck, sans les signes refusés par Windows.
  function fileName(name, printed) {
    var clean = String(name).replace(/[\u0000-\u001f\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.+$/, '');
    return (clean || t.unnamedFile) + (printed ? t.printedFile : '') + '.pptx';
  }

  // Promesse de { name, content } : le fichier à enregistrer.
  function build(name, cards, options) {
    return zip.build(parts(slides.build(cards, options)), MIME).then(function (content) {
      return { name: fileName(name, Boolean(options && options.printed)), content: content };
    });
  }

  return { parts: parts, fileName: fileName, build: build };
});

// Mes classes (logique pure, voir drafts.js). `state.teaching.classes` : la copie en ligne.
// `nom` et `code` y sont '' tant qu'ils ne sont pas lus (`lu` faux), ou s'ils sont illisibles (`lu` vrai).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./drafts.js'), require('./deck-rules.js'), require('./texts.js'));
  } else {
    root.AtelierClasses = factory(root.AtelierDrafts, root.AtelierDeckRules, root.AtelierTexts);
  }
})(typeof window !== 'undefined' ? window : this, function (drafts, rules, texts) {
  var t = texts.classes;
  var logic = drafts({
    local: 'classes', online: 'classes', shown: 'shownClass', screen: 'class', tab: 'classes', fields: ['nom', 'code', 'decks'], list: 'decks',
    max: rules.MAX_CLASS_DECKS, tooMany: t.errors.tooMany, chooseFirst: texts.decks.chooseFirst,
    known: function (state) {
      return state.teaching.status === 'idle' ? null : new Set(state.teaching.online.map(function (deck) { return deck.id; }));
    },
    check: function (item) {
      var errors = {};
      if (item.nom === '') errors.className = t.errors.name;
      if (item.nom.length > rules.MAX_NAME) errors.className = texts.decks.errors.longName;
      if (item.code === '') errors.classCode = t.errors.code;
      return errors;
    },
  });

  function create(state, id, code) { return logic.start(state, id, { nom: '', code: code, decks: [] }); }

  function changeCode(state, code) { return logic.change(state, function () { return { code: code }; }); }

  // Texte signé par l'enseignant. `secret` : { marque, prive }, tirés du nom et du code, qui ne partent jamais en clair.
  function content(item, secret) {
    var signed = { demande: item.demande, enseignant: item.enseignant, classe: Object.assign({ id: item.id, decks: item.decks }, secret), depuis: item.depuis };
    return JSON.stringify(item.supprime ? Object.assign(signed, { supprime: true }) : signed);
  }

  // Garde les noms et codes déjà connus : ils ne disparaissent pas de l'écran à chaque lecture.
  function receive(state, found) {
    return logic.settle(logic.setTeaching(state, {
      classes: found.classes.map(function (item) {
        var known = state.teaching.classes.find(function (other) { return other.id === item.id && other.version === item.version && other.lu; })
          || state.classes.find(function (other) { return other.id === item.id && other.status === 'accepted' && other.depuis === item.version; });
        return Object.assign({}, item, { nom: known ? known.nom : '', code: known ? known.code : '', lu: Boolean(known) });
      }),
    }));
  }

  // `privates` : { version, nom, code } lus, par identifiant de classe.
  function reveal(state, privates) {
    return logic.setTeaching(state, {
      classes: state.teaching.classes.map(function (item) {
        var read = privates[item.id];
        return read && read.version === item.version ? Object.assign({}, item, { nom: read.nom, code: read.code, lu: true }) : item;
      }),
    });
  }

  function using(list, deckId) { return list.filter(function (item) { return !item.supprime && item.decks.indexOf(deckId) >= 0; }).length; }

  // Combien de mes classes utilisent ce deck.
  function countMine(state, deckId) { return using(logic.mine(state), deckId); }

  function countAll(state, deckId) { return using(state.teaching.classes, deckId); }

  function countOf(state, teacherId) { return state.teaching.classes.filter(function (item) { return item.enseignant === teacherId; }).length; }

  return Object.assign({}, logic, {
    deckIds: logic.valid, create: create, changeCode: changeCode, content: content, receive: receive, reveal: reveal,
    countMine: countMine, countAll: countAll, countOf: countOf,
  });
});

// Écrans des decks et des enseignants (logique pure). `h` : les aides communes de views.js.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./texts.js'), require('./decks.js'), require('./classes.js'), require('./deck-rules.js'), require('./library.js'), require('./review.js'));
  } else {
    root.AtelierDeckViews = factory(root.AtelierTexts, root.AtelierDecks, root.AtelierClasses, root.AtelierDeckRules, root.AtelierLibrary, root.AtelierReview);
  }
})(typeof window !== 'undefined' ? window : this, function (texts, decks, classes, rules, library, review) {
  var KINDS = { draft: 'reste', toSend: 'reste', refused: 'reste', accepted: 'ok', pending: 'neutre' };

  return function (h) {
    var t = texts.decks;
    var w = texts.teachers;

    function count(state, deck) {
      var n = decks.cardIds(state, deck).length;
      return n === 0 ? t.empty : n === 1 ? t.one : h.fill(t.many, { n: n });
    }

    function named(label, deck) { return { 'data-id': deck.id, 'aria-label': label + ' : ' + (deck.nom.trim() || t.unnamed) }; }

    function act(action, label, deck, style) {
      return h.button(action, h.esc(label), Object.assign({ class: 'btn ' + style }, named(label, deck)));
    }

    // Diaporama : inutile tant qu'aucune fiche n'est là.
    function slidesButton(state, deck) {
      return h.button('askSlides', h.esc(texts.slides.open), Object.assign({ class: 'btn petit', disabled: cardsOf(state, deck).length === 0 }, named(texts.slides.title, deck)));
    }

    function chips(state, deck) {
      if (!deck.status) return '';
      return (decks.conflict(state, deck) ? h.chip('reste', t.conflictChip) : '')
        + h.chip(KINDS[deck.status], deck.supprime ? t.removing : t.steps[deck.status]);
    }

    function reply(deck) {
      return deck.status === 'refused' && deck.reply ? '<p class="aide libre">' + h.esc(h.fill(texts.proposals.reply, { text: deck.reply })) + '</p>' : '';
    }

    function item(state, deck, actions) {
      var owner = state.teaching.names[deck.enseignant];
      return '<li class="fiche"><p class="enonce">' + h.esc(deck.nom.trim() || t.unnamed) + '</p><p class="ligne"><span class="aide">'
        + h.esc(count(state, deck) + (owner && !decks.isMine(state, deck) ? ' · ' + owner : '')) + '</span>' + chips(state, deck) + '</p>' + reply(deck)
        + '<div class="gestes">' + actions + '</div></li>';
    }

    function decksScreen(state) {
      var teacher = state.teaching.me !== null;
      var mine = decks.mine(state);
      return h.header(state.author, h.settingsButton()) + '<div class="corps">' + h.tabs(state) + h.storageWarning(state) + h.title(t.title)
        + (teacher ? '<p class="aide">' + h.esc(t.help) + '</p>'
          + '<ul class="liste">' + mine.map(function (deck) {
            return item(state, deck, (decks.isLocked(deck) ? act('openDeck', t.show, deck, 'petit') : act('openDeck', t.edit, deck, 'petit'))
              + (deck.status === 'toSend' ? act('resendDecks', t.resend, deck, 'petit') : '')
              + slidesButton(state, deck) + act('copyDeck', t.copy, deck, 'lien') + (decks.isLocked(deck) ? '' : act('askDeckRemoval', t.remove, deck, 'lien')));
          }).join('') + '</ul>' + h.button('newDeck', h.esc(t.create), { class: 'btn plein large' })
          : h.teacherNeeded(state, t.noCode))
        + (teacher || review.isAdmin(state) ? othersList(state, teacher) : '') + h.message(state) + '</div>';
    }

    function othersList(state, teacher) {
      var others = decks.others(state);
      return '<h2>' + h.esc(t.others) + '</h2>'
        + (others.length === 0 ? '<p class="aide">' + h.esc(state.teaching.status === 'idle' ? texts.access.checking : t.noOther) + '</p>'
          : '<ul class="liste">' + others.map(function (deck) {
            return item(state, deck, act('openDeck', t.show, deck, 'petit') + slidesButton(state, deck) + (teacher ? act('copyDeck', t.copy, deck, 'petit') : '')
              + (review.isAdmin(state) ? act('askDeckRemoval', t.remove, deck, 'lien') : ''));
          }).join('') + '</ul>');
    }

    function cardsOf(state, deck) {
      return decks.cardIds(state, deck).map(function (id) {
        return state.library.cards.find(function (card) { return card.id === id; });
      }).filter(Boolean);
    }

    function cardName(card) { return card.titre || card.question; }

    function cardLine(state, card, index, total, editable) {
      function tool(action, label, sign, disabled) {
        return h.button(action, sign, {
          class: 'btn petit carre', 'data-id': card.id, 'data-step': action === 'moveCard' ? (sign === '↑' ? -1 : 1) : null,
          disabled: disabled, title: label, 'aria-label': label + ' : ' + cardName(card),
        });
      }
      return '<li class="fiche">' + (editable
        ? '<div class="ligne entre"><div class="place-fiche"><input type="text" inputmode="numeric" autocomplete="off" data-action="placeCard"'
          + h.attributes({ 'data-id': card.id, value: index + 1, 'aria-label': h.fill(t.place, { name: cardName(card) }) }) + '></div>'
          + '<div class="gestes">' + tool('moveCard', t.up, '↑', index === 0) + tool('moveCard', t.down, '↓', index === total - 1)
          + tool('removeCard', t.takeOut, '✕', false) + '</div></div>'
        : '<p class="aide">' + (index + 1) + '</p>')
        + h.heading(card) + '<div class="ligne entre">' + (h.tags(state, card) || '<span></span>')
        + h.button('showCard', h.esc(texts.library.show), { class: 'btn lien', 'data-id': card.id, 'aria-label': texts.library.show + ' : ' + cardName(card) })
        + '</div></li>';
    }

    function conflictNotice(state, deck) {
      var kind = decks.conflict(state, deck);
      if (!kind) return '';
      return '<section class="bloc rappel" role="status"><p>' + h.esc(kind === 'gone' ? t.gone : t.changed) + '</p><div class="gestes">'
        + h.button('settleDeck', h.esc(t.keepMine), { class: 'btn petit', 'data-side': 'mine' })
        + h.button('settleDeck', h.esc(kind === 'gone' ? t.forget : t.takeOnline), { class: 'btn petit', 'data-side': 'online' }) + '</div></section>';
    }

    function deckScreen(state) {
      var deck = decks.find(state, state.teaching.shown);
      if (!deck) {
        return h.header('') + '<div class="corps">' + h.title(t.title) + '<p>' + h.esc(t.missing) + '</p></div>'
          + h.footer(state, h.button('closeDeck', h.esc(t.back), { class: 'btn large' }));
      }
      var editable = decks.isMine(state, deck) && !decks.isLocked(deck);
      var cards = cardsOf(state, deck);
      return h.header('') + '<div class="corps">' + h.title(editable ? (deck.depuis === 0 ? t.newTitle : t.editTitle) : deck.nom)
        + (editable ? (conflictNotice(state, deck) || reply(deck))
          + '<div class="case"><label for="deck-name">' + h.esc(t.name) + '</label><input type="text" id="deck-name" autocomplete="off" data-action="renameDeck"'
          + h.attributes(Object.assign({ value: deck.nom, placeholder: t.nameExample, maxlength: rules.MAX_NAME }, h.errorAttributes(state, 'deckName'))) + '>'
          + h.errorText(state, 'deckName') + '<p class="aide">' + h.esc(t.nameHelp) + '</p></div>'
          : decks.isLocked(deck) ? '<p class="ligne">' + chips(state, deck) + '</p>' : '')
        + '<h2>' + h.esc(count(state, deck)) + '</h2>' + (editable ? h.errorText(state, 'deckCards')
          + h.button('pickCards', h.esc(t.pick), { class: 'btn large' }) : '')
        + (state.library.status !== 'ready' ? '<p class="aide" role="status">' + h.esc(texts.library.loading) + '</p>' : '')
        + '<ol class="liste">' + cards.map(function (card, index) { return cardLine(state, card, index, cards.length, editable); }).join('') + '</ol></div>'
        + h.footer(state, h.button('closeDeck', h.esc(t.back), { class: 'btn' + (editable ? '' : ' large') })
          + (editable ? h.button('saveDeck', h.esc(t.save), { class: 'btn plein' }) : ''));
    }

    // Seule partie redessinée pendant la saisie de la recherche.
    function pickResults(state) {
      var l = texts.library;
      var deck = decks.find(state, state.teaching.shown);
      var inside = new Set(deck ? deck.fiches : []);
      var found = library.search(state.library.cards, state.library);
      var fresh = found.filter(function (card) { return !inside.has(card.id); });
      return '<p class="aide" role="status">' + h.esc(found.length === 0 ? l.none : found.length === 1 ? l.one : h.fill(l.many, { n: found.length })) + '</p>'
        + '<div class="gestes">' + (fresh.length > 1 ? h.button('addAllCards', h.esc(h.fill(t.addAll, { n: fresh.length })), { class: 'btn petit' }) : '')
        + (state.library.query.trim() || state.library.theme || state.library.level ? h.button('clearFilters', h.esc(l.clear), { class: 'btn lien' }) : '')
        + '</div><ul class="liste">' + found.map(function (card) {
          var chosen = inside.has(card.id);
          return '<li class="fiche">' + h.heading(card) + h.tags(state, card) + '<div class="gestes">'
            + h.choice('pickCard', h.esc(chosen ? t.inside : t.add), chosen, { class: 'choix etroit', 'data-id': card.id, 'aria-label': t.add + ' : ' + cardName(card) })
            + h.button('showCard', h.esc(l.show), { class: 'btn lien', 'data-id': card.id, 'aria-label': l.show + ' : ' + cardName(card) }) + '</div></li>';
        }).join('') + '</ul>';
    }

    function pickScreen(state) {
      var deck = decks.find(state, state.teaching.shown);
      return h.header(deck ? deck.nom : '') + '<div class="corps">' + h.title(t.pick) + h.libraryContent(state) + '</div>'
        + h.footer(state, h.button('donePicking', h.esc(t.done + (deck ? ' (' + decks.cardIds(state, deck).length + ')' : '')), { class: 'btn plein large' }));
    }

    // -------------------------------------------------------- enseignants

    function codeSettings(state) {
      var code = state.teaching.code;
      var checking = code.checking || state.teaching.waiting;
      return '<section class="bloc"><h2>' + h.esc(w.codeTitle) + '</h2>' + (state.teaching.me !== null
        ? '<p>' + h.esc(w.known) + '</p><p class="aide">' + h.esc(w.forgetHelp) + '</p>' + h.button('forgetTeacher', h.esc(texts.access.forget), { class: 'btn petit' })
        : '<p class="aide">' + h.esc(w.codeHelp) + '</p><label for="teacher-code">' + h.esc(w.code) + '</label><div class="ajout">'
          + '<input type="text" id="teacher-code" autocomplete="off" autocapitalize="none" spellcheck="false"'
          + h.attributes({ placeholder: texts.access.example, disabled: checking, 'aria-invalid': code.error ? 'true' : null,
            'aria-describedby': code.error ? 'erreur-enseignant' : null }) + '>'
          + h.button('enterTeacher', h.esc(checking ? texts.access.checking : w.enter), { class: 'btn', disabled: checking }) + '</div>'
          + (code.error ? '<p class="erreur" role="alert" id="erreur-enseignant">' + h.esc(code.error) + '</p>' : '')) + '</section>'
        + (review.isAdmin(state) ? '<section class="bloc"><h2>' + h.esc(w.title) + '</h2><p class="aide">' + h.esc(w.help) + '</p>'
          + h.button('openTeachers', h.esc(w.open), { class: 'btn petit' }) + '</section>' : '');
    }

    function issuedNotice(issued) {
      return '<section class="bloc rappel" role="status"><p>' + h.esc(h.fill(w.issued, { name: issued.name })) + '</p><p class="code">' + h.esc(issued.code)
        + '</p><p>' + h.esc(w.issuedHelp) + '</p><div class="gestes">' + h.button('copyCode', h.esc(w.copy), { class: 'btn petit', 'data-code': issued.code })
        + h.button('codeNoted', h.esc(w.noted), { class: 'btn petit' }) + '</div></section>';
    }

    function teachersScreen(state) {
      var s = state.teaching;
      var renaming = s.renaming && s.teachers.find(function (teacher) { return teacher.id === s.renaming; });
      function nameOf(teacher) { return s.names[teacher.id] || w.unreadable; }
      function tool(action, label, teacher, style) {
        return h.button(action, h.esc(label), { class: 'btn ' + style, 'data-id': teacher.id, disabled: s.busy, 'aria-label': label + ' : ' + nameOf(teacher) });
      }
      return h.header('') + '<div class="corps">' + h.title(w.title) + (s.busy ? '<p class="annonce" role="status">' + h.esc(w.busy) + '</p>' : '')
        + (s.issued ? issuedNotice(s.issued) : '')
        + '<div class="case"><label for="teacher-name">' + h.esc(renaming ? h.fill(w.rename, { name: nameOf(renaming) }) : w.name) + '</label><div class="ajout">'
        + '<input type="text" id="teacher-name" autocomplete="off" maxlength="60"' + h.attributes(Object.assign({ placeholder: w.nameExample, disabled: s.busy },
          h.errorAttributes(state, 'teacherName'))) + '>'
        + h.button('saveTeacher', h.esc(renaming ? w.saveName : w.create), { class: 'btn plein', disabled: s.busy }) + '</div>' + h.errorText(state, 'teacherName')
        + (renaming ? h.button('stopRenaming', h.esc(texts.confirm.cancel), { class: 'btn lien' }) : '') + '</div>'
        + (s.teachers.length === 0 ? '<p class="aide">' + h.esc(w.none) + '</p>' : '<ul class="liste">' + s.teachers.slice().sort(function (a, b) {
          return nameOf(a).localeCompare(nameOf(b), 'fr');
        }).map(function (teacher) {
          var shown = s.revealed && s.revealed.id === teacher.id ? s.revealed : null;
          var n = s.online.filter(function (deck) { return deck.enseignant === teacher.id; }).length;
          var groups = classes.countOf(state, teacher.id);
          return '<li class="fiche"><p class="enonce">' + h.esc(nameOf(teacher)) + '</p><p class="aide">'
            + h.esc(n === 0 ? w.noDeck : n === 1 ? w.oneDeck : h.fill(w.manyDecks, { n: n }))
            + (groups === 0 ? '' : ' · ' + h.esc(groups === 1 ? w.oneClass : h.fill(w.manyClasses, { n: groups }))) + '</p>'
            + (shown ? '<div role="status">' + (shown.code ? '<p class="code">' + h.esc(shown.code) + '</p>' : '<p class="aide">' + h.esc(w.noCode) + '</p>') + '</div>' : '')
            + '<div class="gestes">' + tool(shown ? 'hideCode' : 'showCode', shown ? (shown.code ? w.hideCode : w.close) : w.showCode, teacher, 'petit')
            + (shown && shown.code ? h.button('copyCode', h.esc(w.copy), { class: 'btn petit', 'data-code': shown.code }) : '')
            + tool('askNewCode', w.newCode, teacher, 'lien') + tool('renameTeacher', w.changeName, teacher, 'lien')
            + tool('askTeacherRemoval', w.remove, teacher, 'lien') + '</div></li>';
        }).join('') + '</ul>') + '</div>' + h.footer(state, h.button('openSettings', h.esc(texts.settings.back), { class: 'btn large' }));
    }

    // `confirm.classes` : combien de classes sont touchées.
    function confirmWording(confirm) {
      var c = texts.classes;
      var n = confirm.classes || 0;
      if (confirm.type === 'deck') {
        var used = n === 0 ? '' : ' ' + h.fill(confirm.mine ? (n === 1 ? c.usedMineOne : c.usedMineMany) : n === 1 ? c.usedOne : c.usedMany, { n: n });
        return { title: h.fill(t.confirmTitle, { name: confirm.nom }), text: t.confirmText + used, action: texts.confirm.remove };
      }
      if (confirm.type === 'teacherCode') return { title: h.fill(w.codeConfirm, { name: confirm.nom }), text: w.codeConfirmText + (n > 0 && confirm.lost ? ' ' + w.codeConfirmLost : ''), action: w.newCode };
      if (confirm.type === 'teacher') return { title: h.fill(w.removeConfirm, { name: confirm.nom }), text: w.removeConfirmText + (n === 0 ? '' : ' ' + (n === 1 ? w.loseClass : h.fill(w.loseClasses, { n: n }))), action: w.remove };
      return null;
    }

    return {
      decksScreen: decksScreen, deckScreen: deckScreen, pickScreen: pickScreen, pickResults: pickResults, codeSettings: codeSettings,
      teachersScreen: teachersScreen, confirmWording: confirmWording,
    };
  };
});

// Écrans des classes (logique pure). `h` : les aides communes de views.js.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./texts.js'), require('./decks.js'), require('./classes.js'), require('./deck-rules.js'));
  } else {
    root.AtelierClassViews = factory(root.AtelierTexts, root.AtelierDecks, root.AtelierClasses, root.AtelierDeckRules);
  }
})(typeof window !== 'undefined' ? window : this, function (texts, decks, classes, rules) {
  var KINDS = { draft: 'reste', toSend: 'reste', refused: 'reste', accepted: 'ok', pending: 'neutre' };

  return function (h) {
    var t = texts.classes;
    var d = texts.decks;

    // Une classe en ligne n'est pas lisible tout de suite, ou plus du tout.
    function nameOf(item) {
      if (item.nom.trim()) return item.nom;
      return item.status ? t.unnamed : item.lu ? t.unreadable : texts.access.checking;
    }

    function act(action, label, item, name, style, more) {
      return h.button(action, h.esc(label), Object.assign({ class: 'btn ' + style, 'data-id': item.id, 'aria-label': label + ' : ' + name }, more));
    }

    function count(n) { return n === 0 ? t.noDeck : n === 1 ? t.oneDeck : h.fill(t.manyDecks, { n: n }); }

    function cardCount(state, deck) {
      var n = decks.cardIds(state, deck).length;
      return n === 0 ? d.empty : n === 1 ? d.one : h.fill(d.many, { n: n });
    }

    function chips(state, item) {
      if (!item.status) return '';
      return (classes.conflict(state, item) ? h.chip('reste', d.conflictChip) : '') + h.chip(KINDS[item.status], item.supprime ? d.removing : t.steps[item.status]);
    }

    function reply(item) {
      return item.status === 'refused' && item.reply ? '<p class="aide libre">' + h.esc(h.fill(texts.proposals.reply, { text: item.reply })) + '</p>' : '';
    }

    function classesScreen(state) {
      var top = h.header(state.author, h.settingsButton()) + '<div class="corps">' + h.tabs(state) + h.storageWarning(state) + h.title(t.title);
      if (state.teaching.me === null) return top + h.teacherNeeded(state, t.noCode) + h.message(state) + '</div>';
      return top + '<p class="aide">' + h.esc(t.help) + '</p><ul class="liste">' + classes.mine(state).map(function (item) {
          var name = nameOf(item);
          var locked = classes.isLocked(item);
          return '<li class="fiche"><p class="enonce">' + h.esc(name) + '</p>' + (item.code ? '<p class="code">' + h.esc(item.code) + '</p>' : '')
            + '<p class="ligne"><span class="aide">' + h.esc(count(classes.deckIds(state, item).length)) + '</span>' + chips(state, item) + '</p>' + reply(item)
            + '<div class="gestes">' + act('openClass', locked ? d.show : d.edit, item, name, 'petit', { disabled: !item.status && !item.lu })
            + (item.status === 'toSend' ? act('resendDecks', d.resend, item, name, 'petit') : '')
            + (locked ? '' : act('askClassRemoval', d.remove, item, name, 'lien')) + '</div></li>';
        }).join('') + '</ul>' + h.button('newClass', h.esc(t.create), { class: 'btn plein large' }) + h.message(state) + '</div>';
    }

    function conflictNotice(state, item) {
      var kind = classes.conflict(state, item);
      if (!kind) return '';
      return '<section class="bloc rappel" role="status"><p>' + h.esc(kind === 'gone' ? t.gone : t.changed) + '</p><div class="gestes">'
        + h.button('settleClass', h.esc(d.keepMine), { class: 'btn petit', 'data-side': 'mine' })
        + h.button('settleClass', h.esc(kind === 'gone' ? d.forget : d.takeOnline), { class: 'btn petit', 'data-side': 'online' }) + '</div></section>';
    }

    function owner(state, deck) { return decks.isMine(state, deck) ? ' · ' + t.mine : ''; }

    function deckLine(state, deck, index, total, editable) {
      function tool(action, label, sign, step, disabled) {
        return h.button(action, sign, {
          class: 'btn petit carre', 'data-id': deck.id, 'data-step': step, disabled: disabled, title: label, 'aria-label': label + ' : ' + deck.nom,
        });
      }
      return '<li class="fiche">' + (editable
        ? '<div class="ligne entre"><div class="place-fiche"><input type="text" inputmode="numeric" autocomplete="off" data-action="placeDeck"'
          + h.attributes({ 'data-id': deck.id, value: index + 1, 'aria-label': h.fill(t.place, { name: deck.nom }) }) + '></div>'
          + '<div class="gestes">' + tool('moveDeck', d.up, '↑', -1, index === 0) + tool('moveDeck', d.down, '↓', 1, index === total - 1)
          + tool('removeDeck', t.takeOut, '✕', null, false) + '</div></div>'
        : '<p class="aide">' + (index + 1) + '</p>')
        + '<p class="enonce">' + h.esc(deck.nom) + '</p><p class="aide">' + h.esc(cardCount(state, deck) + owner(state, deck)) + '</p></li>';
    }

    function codeBlock(state, item, editable) {
      return '<section class="bloc"><h2>' + h.esc(t.code) + '</h2>' + (item.code ? '<p class="code grand">' + h.esc(item.code) + '</p>' : '')
        + '<p class="aide">' + h.esc(item.code ? t.codeHelp : t.lost) + '</p>' + h.errorText(state, 'classCode') + '<div class="gestes">'
        + (item.code ? h.button('copyCode', h.esc(t.copy), { class: 'btn petit', 'data-code': item.code }) : '')
        + (editable ? h.button('askClassCode', h.esc(t.changeCode), { class: 'btn ' + (item.code ? 'lien' : 'petit') }) : '') + '</div></section>';
    }

    // Les decks qui n'y sont pas encore : les miens d'abord.
    function toAdd(state, inside) {
      var left = state.teaching.online.filter(function (deck) { return inside.indexOf(deck.id) < 0; }).sort(function (a, b) {
        return decks.isMine(state, b) - decks.isMine(state, a) || a.nom.localeCompare(b.nom, 'fr');
      });
      return '<h2>' + h.esc(t.addDeck) + '</h2>' + (left.length === 0 ? '<p class="aide">' + h.esc(t.noOtherDeck) + '</p>'
        : '<ul class="liste">' + left.map(function (deck) {
          return '<li class="fiche"><p class="enonce">' + h.esc(deck.nom) + '</p><div class="ligne entre"><span class="aide">'
            + h.esc(cardCount(state, deck) + owner(state, deck)) + '</span>' + act('addDeck', t.add, deck, deck.nom, 'petit') + '</div></li>';
        }).join('') + '</ul>');
    }

    function classScreen(state) {
      var item = classes.shown(state);
      if (!item || !classes.isMine(state, item)) {
        return h.header('') + '<div class="corps">' + h.title(t.title) + '<p>' + h.esc(t.missing) + '</p></div>'
          + h.footer(state, h.button('closeClass', h.esc(d.back), { class: 'btn large' }));
      }
      var editable = !classes.isLocked(item);
      var inside = classes.deckIds(state, item);
      var shown = inside.map(function (id) { return state.teaching.online.find(function (deck) { return deck.id === id; }); }).filter(Boolean);
      return h.header('') + '<div class="corps">' + h.title(editable ? (item.depuis === 0 ? t.newTitle : t.editTitle) : nameOf(item))
        + (editable ? (conflictNotice(state, item) || reply(item))
          + '<div class="case"><label for="class-name">' + h.esc(t.name) + '</label><input type="text" id="class-name" autocomplete="off" data-action="renameClass"'
          + h.attributes(Object.assign({ value: item.nom, placeholder: t.nameExample, maxlength: rules.MAX_NAME }, h.errorAttributes(state, 'className'))) + '>'
          + h.errorText(state, 'className') + '<p class="aide">' + h.esc(t.nameHelp) + '</p></div>'
          : '<p class="ligne">' + chips(state, item) + '</p>')
        + codeBlock(state, item, editable)
        + '<h2>' + h.esc(t.decks) + '</h2><p class="aide">' + h.esc(inside.length === 0 ? t.noDeckYet : t.decksHelp) + '</p>'
        + '<ol class="liste">' + shown.map(function (deck, index) { return deckLine(state, deck, index, shown.length, editable); }).join('') + '</ol>'
        + (editable ? toAdd(state, inside) : '') + '</div>'
        + h.footer(state, h.button('closeClass', h.esc(d.back), { class: 'btn' + (editable ? '' : ' large') })
          + (editable ? h.button('saveClass', h.esc(t.save), { class: 'btn plein' }) : ''));
    }

    function confirmWording(confirm) {
      if (confirm.type === 'class') return { title: h.fill(t.confirmTitle, { name: confirm.nom }), text: t.confirmText, action: texts.confirm.remove };
      if (confirm.type === 'classCode') return { title: t.codeConfirm, text: t.codeConfirmText, action: t.changeCode };
      return null;
    }

    return { classesScreen: classesScreen, classScreen: classScreen, confirmWording: confirmWording };
  };
});

// Un rendu HTML par écran (logique pure). Tout texte saisi ou lu dans un fichier passe par esc().
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./content-rules.js'), require('./texts.js'),
      require('./auction.js'), require('./deal-builder.js'), require('./play.js'), require('./seating.js'),
      require('./store.js'), require('./exchange.js'), require('./appearance.js'),
      require('./library.js'), require('./proposals.js'),
      require('./review.js'), require('./merge.js'), require('./deck-views.js'), require('./class-views.js'), require('./reports.js'));
  } else {
    root.AtelierViews = factory(root.ContentRules, root.AtelierTexts, root.AtelierAuction,
      root.AtelierDealBuilder, root.AtelierPlay, root.AtelierSeating, root.AtelierStore, root.AtelierExchange,
      root.AtelierAppearance, root.AtelierLibrary,
      root.AtelierProposals, root.AtelierReview, root.AtelierMerge, root.AtelierDeckViews, root.AtelierClassViews, root.AtelierReports);
  }
})(typeof window !== 'undefined' ? window : this, function (rules, texts, auction, builder, play, seating, store, exchange, appearance, library, proposals, review, merge, deckViews, classViews, reports) {
  // Nombre de contrats affichés d'emblée (paliers 1 à 3).
  var LOW_CONTRACTS = 15;
  var ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' };

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (char) { return ENTITIES[char]; });
  }

  function fill(template, values) {
    return template.replace(/\{(\w+)\}/g, function (all, key) { return values[key]; });
  }

  function suitClass(suit) {
    return suit === 'C' || suit === 'K' ? ' rouge' : '';
  }

  function symbol(suit) {
    return '<span class="symbole' + suitClass(suit) + '">' + rules.SUIT_SYMBOLS[suit] + '</span>';
  }

  // Attributs : true -> présent sans valeur ; false, null ou undefined -> absent.
  function attributes(values) {
    return Object.keys(values).map(function (name) {
      var value = values[name];
      if (value === false || value === null || value === undefined) return '';
      return value === true ? ' ' + name : ' ' + name + '="' + esc(value) + '"';
    }).join('');
  }

  // `label` est du HTML déjà échappé.
  function button(action, label, values) {
    return '<button type="button"' + attributes(Object.assign({ 'data-action': action }, values))
      + '>' + label + '</button>';
  }

  function bridgitte(size) {
    return '<svg class="bridgitte" width="' + size + '" height="' + size + '" viewBox="0 0 100 100" role="img" aria-label="Bridgitte">'
      + '<ellipse cx="50" cy="97" rx="45" ry="25" fill="#6650c8"/><circle cx="50" cy="15" r="12" fill="#b8b8c4"/>'
      + '<circle cx="50" cy="46" r="33" fill="#b8b8c4"/><circle cx="50" cy="52" r="29" fill="#f5d0b0"/>'
      + '<circle cx="33" cy="62" r="5" fill="#ee90a8"/><circle cx="67" cy="62" r="5" fill="#ee90a8"/>'
      + '<g fill="none" stroke="#4a4458" stroke-width="2"><circle cx="39" cy="50" r="8"/><circle cx="61" cy="50" r="8"/>'
      + '<path d="M47 50h6"/><path d="M41 67q9 7 18 0" stroke-width="2.5" stroke-linecap="round"/></g>'
      + '<circle cx="39" cy="50" r="2.2" fill="#4a4458"/><circle cx="61" cy="50" r="2.2" fill="#4a4458"/>'
      + '<g stroke="#4a4458" fill="#fff"><rect x="65" y="66" width="19" height="27" rx="2" transform="rotate(-14 74 90)"/>'
      + '<rect x="70" y="66" width="19" height="27" rx="2" transform="rotate(9 79 90)"/></g>'
      + '<path d="M80 85l-6-6c-3-4 3-8 6-3 3-5 9-1 6 3z" fill="#b3261e"/></svg>';
  }

  function settingsButton() {
    return button('openSettings', '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
      + 'stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/>'
      + '<circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/></svg>',
    { class: 'reglages', 'aria-label': texts.settings.title, title: texts.settings.title });
  }

  // `extra` est du HTML, à droite de `aside`.
  function header(aside, extra) {
    return '<header class="tete">' + bridgitte(38) + '<strong>' + esc(texts.appName) + '</strong>'
      + '<span>' + esc(aside) + '</span>' + (extra || '') + '</header>';
  }

  function title(text) {
    return '<h1 tabindex="-1" data-title>' + esc(text) + '</h1>';
  }

  function storageWarning(state) {
    return state.storageAvailable ? ''
      : '<p class="alerte" role="status">' + esc(texts.storageWarning) + '</p>';
  }

  function message(state) {
    return '<div class="annonce" role="alert">'
      + (state.message
        ? '<p' + attributes({ class: state.success && 'ok' }) + '>' + esc(state.message) + '</p>' : '')
      + '</div>';
  }

  // Pied d'écran : le message éventuel, puis les boutons.
  function footer(state, buttons) {
    return '<footer class="pied">' + message(state) + '<div class="barre">' + buttons
      + '</div></footer>';
  }

  // Attributs d'une case fautive, reliée à son message.
  function errorAttributes(state, field) {
    var error = state.errors[field];
    return {
      'aria-invalid': error ? 'true' : null, 'aria-describedby': error ? 'erreur-' + field : null,
    };
  }

  // --------------------------------------------------------- code d'accès

  function accessForm(state) {
    var t = texts.access;
    var checking = state.access.status === 'checking';
    return '<div class="case"><label for="code">' + esc(t.code) + '</label>'
      + '<input type="text" id="code" autocomplete="off" autocapitalize="none" spellcheck="false"'
      + attributes({
        value: state.access.typed, placeholder: t.example, disabled: checking,
        'aria-invalid': state.access.error ? 'true' : null,
        'aria-describedby': state.access.error ? 'erreur-code' : null,
      }) + '>'
      + (state.access.error
        ? '<p class="erreur" role="alert" id="erreur-code">' + esc(state.access.error) + '</p>' : '')
      + '</div>'
      + button('enterCode', esc(checking ? t.checking : t.enter), { class: 'btn plein large', disabled: checking });
  }

  function lockScreen(state) {
    var access = state.access;
    // Code retenu en cours de vérification : pas de formulaire, qui ne ferait que clignoter.
    var waiting = access.status === 'checking' && access.typed === '';
    return '<div class="corps accueil">' + settingsButton() + bridgitte(150)
      + '<h1 class="titre-discret" tabindex="-1" data-title>' + esc(texts.appName) + '</h1>'
      + (waiting ? '<p class="aide" role="status">' + esc(texts.access.checking) + '</p>'
        : '<p class="bulle">' + esc(access.status === 'closed' ? texts.access.closed : texts.access.hello) + '</p>')
      + (waiting || access.status === 'closed' ? '' : accessForm(state)) + '</div>';
  }

  // ----------------------------------------------------------------- accueil

  // Pour une page réservée aux enseignants. Le code retenu par l'appareil met un instant à être vérifié.
  function teacherNeeded(state, text) {
    return state.teaching.waiting ? '<p class="aide" role="status">' + esc(texts.access.checking) + '</p>'
      : '<p class="aide">' + esc(text) + '</p>' + button('openSettings', esc(texts.teachers.toSettings), { class: 'btn plein large' });
  }

  function tabs(state) {
    var count = state.review.items.length + state.reports.items.length;
    return '<div class="rangee egale onglets' + (review.canReview(state) ? ' nombreux' : '') + '" role="group">'
      + choice('setTab', esc(texts.home.title), state.tab === 'mine', { 'data-tab': 'mine' })
      + choice('setTab', esc(texts.library.title), state.tab === 'library', { 'data-tab': 'library' })
      + (review.canReview(state)
        ? choice('setTab', esc(texts.review.title) + (count > 0 ? ' (' + count + ')' : ''), state.tab === 'review', { 'data-tab': 'review' })
        : '')
      + choice('setTab', esc(texts.decks.tab), state.tab === 'decks', { 'data-tab': 'decks' })
      + choice('setTab', esc(texts.classes.tab), state.tab === 'classes', { 'data-tab': 'classes' }) + '</div>';
  }

  function welcome(state) {
    return header(state.author, settingsButton()) + '<div class="corps accueil avec-tete">' + tabs(state)
      + storageWarning(state) + bridgitte(150)
      + '<h1 class="titre-discret" tabindex="-1" data-title>' + esc(texts.appName) + '</h1>'
      + '<p class="bulle">' + esc(texts.welcome.hello) + '</p>'
      + authorField(state)
      + button('newCard', esc(texts.welcome.create), { class: 'btn plein large' })
      + button('resume', esc(texts.welcome.resume), { class: 'btn lien' })
      + message(state) + '</div>';
  }

  function statusLabel(status) {
    if (status.complete) return texts.home.done;
    if (status.missing.length !== 1) return texts.home.todo;
    return fill(texts.home.missingOne, { what: texts.missing[status.missing[0]] });
  }

  // Nom d'une fiche dans une liste : son titre puis sa question en discret, ou sa question seule.
  function heading(card) {
    var question = richText(card.question.trim() || texts.home.untitled);
    var name = (card.titre || '').trim();
    return name ? '<p class="enonce">' + richText(name) + '</p><p class="aide libre">' + question + '</p>'
      : '<p class="enonce">' + question + '</p>';
  }

  // Élément de liste : le nom de la fiche, l'étiquette d'état, puis `details` et `actions` (du HTML).
  function cardEntry(card, status, details, actions) {
    return '<li class="fiche">' + heading(card)
      + '<p class="ligne"><span class="etat ' + (status.complete ? 'ok' : 'reste') + '">'
      + esc(statusLabel(status)) + '</span>' + details + '</p>' + actions + '</li>';
  }

  function chip(kind, label) {
    return '<span class="etat ' + kind + '">' + esc(label) + '</span>';
  }

  function replyLine(proposal) {
    return proposal && proposal.reply
      ? '<p class="aide libre">' + esc(fill(texts.proposals.reply, { text: proposal.reply })) + '</p>' : '';
  }

  var STEP_KINDS = { accepted: 'ok', refused: 'reste', toSend: 'reste' };

  function stepName(proposal, step) {
    return (proposal.check ? texts.check : texts.proposals).steps[step === 'accepted' && proposal.corrected ? 'corrected' : step];
  }

  // Où en est la proposition de cette fiche ; rien pour une fiche jamais proposée.
  function proposalChips(state, card, status) {
    var t = texts.proposals;
    var step = proposals.cardStep(state, card);
    var proposal = proposals.ofCard(state, card.id);
    // Un simple doute n'est pas un changement.
    var html = card.origine && !(proposal && proposal.check && proposals.isUnchanged(state, card)) ? chip('neutre', t.change) : '';
    if (!status.complete) return html;
    if (card.aRelire && ['new', 'modified'].indexOf(step) >= 0) html += chip('reste', texts.merge.chip);
    if (step === 'new') return html + (proposals.isUnchanged(state, card) ? chip('neutre', t.steps.unchanged) : card.aRelire ? '' : chip('reste', t.steps.ready));
    return html + chip(STEP_KINDS[step] || 'neutre', stepName(proposal, step));
  }

  function withdrawButton(proposal) {
    return proposal && !proposals.isLocked(proposal) && (proposal.status === 'pending' || proposal.status === 'toSend')
      ? button('withdraw', esc(proposal.check ? texts.check.withdraw : texts.proposals.withdraw), { class: 'btn lien', 'data-id': proposal.id }) : '';
  }

  // Une demande de vérification que la connexion a empêchée de partir.
  function resendButton(proposal) {
    return proposal && proposal.check && proposal.status === 'toSend'
      ? button('resendCheck', esc(texts.check.resend), { class: 'btn petit', 'data-id': proposal.id }) : '';
  }

  function cardItem(state, card) {
    var status = store.cardStatus(card);
    var proposal = proposals.ofCard(state, card.id);
    var actions = '<div class="gestes">'
      + (card.conflits ? button('openConflict', esc(texts.merge.open), { class: 'btn petit', 'data-id': card.id }) : '')
      + button('editCard', esc(status.complete ? texts.home.edit : texts.home.resumeEdit),
        { class: 'btn petit', 'data-id': card.id })
      + (review.isAdmin(state) && proposals.canCheck(state, card)
        ? button('askCheck', esc(texts.check.ask), { class: 'btn petit', 'data-id': card.id }) : '') + resendButton(proposal)
      + button('duplicateCard', esc(texts.home.duplicate), { class: 'btn lien', 'data-id': card.id })
      + button('askDelete', esc(texts.home.remove), { class: 'btn lien', 'data-id': card.id })
      + withdrawButton(proposal) + '</div>';
    return cardEntry(card, status, proposalChips(state, card, status),
      tags(state, card) + replyLine(proposal) + actions);
  }

  // Suppressions demandées, et propositions dont la fiche n'est plus sur l'appareil.
  function otherRequests(state) {
    var t = texts.proposals;
    var list = proposals.others(state);
    if (list.length === 0) return '';
    return '<h2>' + esc(t.others) + '</h2><ul class="liste">' + list.map(function (proposal) {
      var waiting = proposal.status === 'pending' || proposal.status === 'toSend';
      return '<li class="fiche">' + heading(proposal.fiche || proposal.origine) + '<p class="ligne">'
        + (proposal.kind === 'suppression' ? chip('neutre', t.removal) : '')
        + chip(STEP_KINDS[proposal.status] || 'neutre', stepName(proposal, proposal.status)) + '</p>'
        + (proposal.reason ? '<p class="aide libre">' + esc(fill(t.reason, { text: proposal.reason })) + '</p>' : '')
        + replyLine(proposal) + '<div class="gestes">'
        + (waiting ? resendButton(proposal) + withdrawButton(proposal)
          : button('forgetProposal', esc(t.forget), { class: 'btn lien', 'data-id': proposal.id })) + '</div></li>';
    }).join('') + '</ul>';
  }

  function countSummary(complete, incomplete) {
    var parts = [];
    if (complete === 1) parts.push(texts.home.completeOne);
    if (complete > 1) parts.push(fill(texts.home.completeMany, { n: complete }));
    if (incomplete > 0) parts.push(fill(texts.home.incomplete, { n: incomplete }));
    return parts.join(', ');
  }

  function myCards(state) {
    var complete = state.cards.filter(function (card) { return store.cardStatus(card).complete; }).length;
    var ready = proposals.sendable(state);
    var count = ready.cards.length + ready.others.length;
    return header(state.author, settingsButton()) + '<div class="corps">' + tabs(state) + storageWarning(state) + title(texts.home.title)
      + '<p class="aide">' + esc(countSummary(complete, state.cards.length - complete)) + '</p>'
      + '<ul class="liste">' + state.cards.map(function (card) { return cardItem(state, card); }).join('') + '</ul>'
      + (state.storageAvailable ? '<p class="aide centre">' + esc(texts.keptHere) + '</p>' : '')
      + button('resume', esc(texts.welcome.resume), { class: 'btn lien large' })
      + otherRequests(state) + '</div>'
      + footer(state, button('newCard', esc(texts.home.create), { class: 'btn' }) + button('openSend',
        esc(review.isAdmin(state) ? texts.admin.send : texts.home.send) + (count > 0 ? ' (' + count + ')' : ''), { class: 'btn plein' }));
  }

  // ---------------------------------------------------- fiches de Bridgitte

  function themeNames(state, card) {
    return state.appThemes.concat(state.proposedThemes).filter(function (theme) { return (card.themes || []).indexOf(theme.id) >= 0; })
      .map(function (theme) { return theme.nom; });
  }

  // Le niveau (un à trois points) puis les thèmes, chacun dans son étiquette.
  function tags(state, card) {
    var level = texts.classify.levels[card.difficulte - 1];
    var html = (level ? '<li class="niveau"><span class="pastilles" aria-hidden="true">' + texts.classify.levels.map(function (name, index) {
      return '<span' + (index < card.difficulte ? ' class="plein"' : '') + '></span>';
    }).join('') + '</span>' + esc(level) + '</li>' : '')
      + themeNames(state, card).map(function (name) { return '<li>' + esc(name) + '</li>'; }).join('');
    return html && '<ul class="etiquettes" aria-label="' + esc(texts.classify.tags) + '">' + html + '</ul>';
  }

  // Seule partie redessinée pendant la saisie de la recherche.
  function libraryResults(state) {
    var t = texts.library;
    var filters = state.library;
    var found = library.search(filters.cards, filters);
    var filtered = filters.query.trim() !== '' || filters.theme !== '' || filters.level !== 0;
    return '<p class="aide" role="status">'
      + esc(found.length === 0 ? t.none : found.length === 1 ? t.one : fill(t.many, { n: found.length })) + '</p>'
      + (filtered ? button('clearFilters', esc(t.clear), { class: 'btn lien' }) : '')
      + '<ul class="liste">' + found.map(function (card) {
        return '<li class="fiche">' + heading(card) + '<div class="ligne entre">'
          + (tags(state, card) || '<span></span>')
          + button('showCard', esc(t.show), { class: 'btn petit', 'data-id': card.id, 'aria-label': t.show + ' : ' + (card.titre || card.question) })
          + '</div></li>';
      }).join('') + '</ul>';
  }

  function select(field, label, any, options, value) {
    return '<div class="case"><label for="library-' + field + '">' + esc(label) + '</label>'
      + '<select id="library-' + field + '" data-action="filterLibrary" data-field="' + field + '">'
      + [{ value: field === 'level' ? 0 : '', label: any }].concat(options).map(function (option) {
        return '<option' + attributes({ value: String(option.value), selected: option.value === value }) + '>'
          + esc(option.label) + '</option>';
      }).join('') + '</select></div>';
  }

  // Les fiches trouvées, à consulter ou à mettre dans le deck ouvert.
  function results(state) { return state.screen === 'deckPick' ? teaching.pickResults(state) : libraryResults(state); }

  function libraryContent(state) {
    var t = texts.library;
    var filters = state.library;
    if (filters.status === 'loading') return '<p class="aide" role="status">' + esc(t.loading) + '</p>';
    if (filters.status === 'failed') {
      return '<p class="alerte" role="alert">' + esc(t.failed) + '</p>'
        + button('loadLibrary', esc(t.retry), { class: 'btn large' });
    }
    return '<div class="filtres"><div class="case"><label for="library-query">' + esc(t.search) + '</label>'
      + '<input type="text" id="library-query" autocomplete="off" data-action="filterLibrary" data-field="query"'
      + attributes({ value: filters.query, placeholder: t.searchExample }) + '></div>'
      + select('theme', t.theme, t.anyTheme, filters.themes.map(function (theme) {
        return { value: theme.id, label: theme.nom };
      }), filters.theme)
      + select('level', t.level, t.anyLevel, texts.classify.levels.map(function (name, index) {
        return { value: index + 1, label: name };
      }), filters.level)
      + '</div><div data-results>' + results(state) + '</div>';
  }

  function libraryScreen(state) {
    return header(state.author, settingsButton()) + '<div class="corps">' + tabs(state) + title(texts.library.title)
      + libraryContent(state) + '</div>';
  }

  function authorField(state) {
    return '<div class="case"><label for="author">' + esc(texts.welcome.name) + '</label>'
      + '<input type="text" id="author" autocomplete="given-name" data-action="setAuthor"'
      + attributes(Object.assign({ value: state.author, placeholder: texts.welcome.namePlaceholder },
        errorAttributes(state, 'author'))) + '>' + errorText(state, 'author') + '</div>';
  }

  function doubtButton(state, card) {
    var proposal = proposals.ofCard(state, card.id);
    return proposal && (proposal.status === 'pending' || proposal.status === 'toSend')
      ? '<p class="aide centre">' + esc(texts.check.waiting) + '</p>'
      : button('askCheck', esc(texts.check.doubt), { class: 'btn large', 'data-id': card.id });
  }

  // Le prénom n'est demandé ici qu'à qui n'a encore rien écrit.
  function cardProposals(state, card) {
    var t = texts.proposals;
    var admin = review.isAdmin(state) ? texts.admin : null;
    return '<div class="demandes">' + (state.askAuthor ? authorField(state) : '')
      + button('proposeChange', esc(admin ? admin.change : t.proposeChange), { class: 'btn large' })
      + (admin ? doubtButton(state, card) : '')
      + (proposals.removalOf(state, card.id) ? '<p class="aide centre">' + esc(admin ? admin.asked : t.alreadyAsked) + '</p>'
        : button('askRemoval', esc(admin ? admin.remove : t.proposeRemoval), { class: 'btn lien large' })) + '</div>';
  }

  function removalScreen(state) {
    var t = texts.proposals;
    var card = state.library.cards.find(function (other) { return other.id === state.removal.id; });
    return header(state.author) + '<div class="corps">' + title(t.removalTitle)
      + (card ? '<div class="bulle">' + heading(card) + '</div>' : '') + '<p class="aide">' + esc(review.isAdmin(state) ? texts.admin.removalHelp : t.removalHelp) + '</p>'
      + '<div class="case">' + textInput('reason', esc(t.why), state.removal.reason, Object.assign(
        { rows: 3, 'data-action': 'setReason', placeholder: t.whyExample }, errorAttributes(state, 'reason')))
      + errorText(state, 'reason') + '</div></div>'
      + footer(state, button('goHome', esc(texts.confirm.cancel), { class: 'btn' })
        + button('sendRemoval', esc(review.isAdmin(state) ? texts.admin.sendRemoval : t.sendRemoval), { class: 'btn plein' }));
  }

  function checkScreen(state) {
    var t = texts.check;
    var card = proposals.checkedCard(state);
    var known = card && state.library.cards.some(function (other) { return other.id === card.id; });
    return header(state.author) + '<div class="corps">' + title(t.title)
      + (card ? '<div class="bulle">' + heading(card) + '</div>' : '')
      + (known && state.check.mine ? '<p class="aide">' + esc(t.mine) + '</p>' : '')
      + '<p class="aide">' + esc(known ? t.changeHelp : t.newHelp) + '</p>'
      + '<div class="case"><label for="doubt">' + optionalLabel(t.what) + '</label>'
      + '<textarea' + attributes({ id: 'doubt', rows: 3, maxlength: 500, 'data-action': 'setDoubt', placeholder: t.example })
      + '>\n' + esc(state.check.doubt) + '</textarea></div></div>'
      + footer(state, button('goHome', esc(texts.confirm.cancel), { class: 'btn' }) + button('sendCheck', esc(t.send), { class: 'btn plein' }));
  }

  function cardScreen(state) {
    var t = texts.library;
    var card = state.library.cards.find(function (other) { return other.id === state.library.shown; });
    var keywords = card && card.motsCles || [];
    return header('') + '<div class="corps">' + title(t.card)
      + (card
        ? cardTitle(card) + tags(state, card) + cardContent(card)
          + (keywords.length > 0 ? '<p class="aide">' + esc(fill(t.keywords, { list: keywords.join(', ') })) + '</p>' : '')
        : '<p>' + esc(t.gone) + '</p>')
      + (card ? cardProposals(state, card) : '') + '</div>' + footer(state, button('closeCard', esc(t.back), { class: 'btn large' }));
  }

  // ----------------------------------------------------------------- étapes

  function progress(step) {
    return '<div class="avancement"><p>' + esc(fill(texts.nav.step, { n: step })) + '</p><ol class="etapes">'
      + texts.nav.steps.map(function (name, index) {
        var kind = index + 1 < step ? 'fait' : index + 1 === step ? 'ici' : '';
        return '<li class="' + kind + '"' + (kind === 'ici' ? ' aria-current="step"' : '') + '>'
          + esc(name) + '</li>';
      }).join('') + '</ol></div>';
  }

  function errorText(state, field) {
    return state.errors[field]
      ? '<p class="erreur" role="alert" id="erreur-' + field + '" data-error="' + field + '">'
        + esc(state.errors[field]) + '</p>'
      : '';
  }

  // Texte d'une fiche, échappé, avec ses enchères en badges et ses couleurs en symboles.
  function richText(text) {
    return auction.splitBids(text).map(function (part) {
      if (typeof part === 'string') return esc(part);
      if (!part.bid) return '<span class="couleur-texte">' + symbol(part.suit) + '</span>';
      return '<span class="enchere-texte">' + (part.suit ? part.level + '\u00a0' + symbol(part.suit) : esc(part.bid))
        + '</span>';
    }).join('');
  }

  // Rendu montré sous une case de saisie, vide s'il n'y a ni enchère, ni points, ni couleur.
  function livePreview(text) {
    var found = auction.splitBids(text).some(function (part) { return typeof part !== 'string'; });
    return found ? '<small>' + esc(texts.question.shown) + '</small> ' + richText(text) : '';
  }

  function cardTitle(card) {
    return card.titre ? '<h2>' + richText(card.titre) + '</h2>' : '';
  }

  // Une zone de saisie et son rendu en direct ; `values` complète les attributs de la zone.
  function textInput(id, label, value, values) {
    // Le saut de ligne initial est ignoré par le navigateur : il protège ceux de la saisie.
    return '<label for="' + id + '">' + label + '</label>'
      + '<textarea' + attributes(Object.assign({ id: id }, values)) + '>\n' + esc(value) + '</textarea>'
      + '<p class="rendu libre" data-live="' + id + '">' + livePreview(value) + '</p>';
  }

  function textArea(state, card, field, label, example, rows) {
    return '<div class="case">' + textInput(field, label, card[field], Object.assign(
      { rows: rows, 'data-action': 'setText', 'data-field': field, placeholder: example },
      errorAttributes(state, field))) + errorText(state, field) + '</div>';
  }

  function optionalLabel(label) {
    return esc(label) + ' <small>' + esc(texts.question.optional) + '</small>';
  }

  // Une mauvaise réponse et son « pourquoi ». `faulty` : la case à corriger.
  function wrongBlock(state, wrong, index, count, faulty) {
    var t = texts.question;
    function input(field, label, example, errors) {
      return textInput('wrong-' + index + '-' + field, label, wrong[field], Object.assign({
        rows: 2, 'data-action': 'setWrong', 'data-index': index, 'data-field': field,
        placeholder: example,
      }, errors));
    }
    return '<li class="mauvaise">'
      + input('texte', esc(fill(t.wrong, { n: index + 1 })), t.wrongExample,
        faulty ? errorAttributes(state, 'mauvaisesReponses') : {})
      + input('pourquoi', optionalLabel(t.wrongWhy), t.wrongWhyExample, {})
      + (count > 1
        ? button('removeWrong', esc(t.removeWrong), {
          class: 'btn lien retrait', 'data-index': index,
          'aria-label': fill(t.removeWrongLabel, { n: index + 1 }),
        }) : '')
      + '</li>';
  }

  function wrongAnswers(state, card) {
    var list = card.mauvaisesReponses;
    var issue = state.errors.mauvaisesReponses ? store.wrongAnswerIssue(card) : null;
    return '<div class="case"><ul>' + list.map(function (wrong, index) {
      return wrongBlock(state, wrong, index, list.length, issue !== null && issue.index === index);
    }).join('') + '</ul>' + errorText(state, 'mauvaisesReponses')
      + button('addWrong', esc(texts.question.addWrong),
        { class: 'btn petit', disabled: list.length >= rules.MAX_WRONG_ANSWERS })
      + '<p class="aide melange">' + esc(texts.question.shuffled) + '</p></div>';
  }

  // Seule partie redessinée pendant la saisie de la question et de la réponse.
  function similarNotice(state, card, done) {
    var other = proposals.similar(state, card, done);
    return other ? '<p class="alerte">' + esc(texts.proposals.similar) + '<br>' + richText(other.titre || other.question)
      + '<br>' + esc(texts.proposals.similarAnswer) + ' ' + richText(other.reponse) + '</p>' : '';
  }

  function titleField(state, card) {
    var t = texts.question;
    var value = card.titre || '';
    var errors = errorAttributes(state, 'titre');
    errors['aria-describedby'] = ['titre-aide', errors['aria-describedby']].filter(Boolean).join(' ');
    return '<div class="case"><label for="titre">' + optionalLabel(t.cardTitle) + '</label>'
      + '<input type="text" id="titre" autocomplete="off" data-action="setText" data-field="titre"'
      + attributes(Object.assign({ value: value, maxlength: rules.MAX_TITLE_LENGTH, placeholder: t.cardTitleExample }, errors)) + '>'
      + '<p class="rendu libre" data-live="titre">' + livePreview(value) + '</p>'
      + '<p class="aide" id="titre-aide">' + esc(t.cardTitleHelp) + '</p>' + errorText(state, 'titre') + '</div>';
  }

  function questionStep(state, card) {
    var t = texts.question;
    return title(t.title) + '<p class="aide">' + esc(t.help) + '</p>'
      + '<p class="aide">' + esc(t.bidHelp) + '</p>'
      + titleField(state, card)
      + textArea(state, card, 'question', esc(t.question), t.questionExample, 4)
      + textArea(state, card, 'reponse', esc(t.answer), t.answerExample, 2)
      + '<div data-similar role="status">' + similarNotice(state, card) + '</div>'
      + wrongAnswers(state, card)
      + textArea(state, card, 'explication', optionalLabel(t.why), t.whyExample, 4);
  }

  function choice(action, label, chosen, values) {
    return button(action, label, Object.assign({ class: 'choix', 'aria-pressed': String(chosen) }, values));
  }

  // Rien à supprimer : pas de bouton.
  function themesButton(state, style) {
    return state.proposedThemes.length > 0 || review.isAdmin(state)
      ? button('openThemes', esc(texts.themes.open), { class: style }) : '';
  }

  function classifyStep(state, card) {
    var t = texts.classify;
    var levels = t.levels.map(function (label, index) {
      return choice('setDifficulty', esc(label), card.difficulte === index + 1, { 'data-value': index + 1 });
    }).join('');
    var themes = state.appThemes.concat(store.newThemes(state)).map(function (theme) {
      return choice('toggleTheme', esc(theme.nom), card.themes.indexOf(theme.id) >= 0,
        { 'data-id': theme.id });
    }).join('');
    return title(t.title)
      + '<h2>' + esc(t.level) + '</h2><div class="rangee">' + levels + '</div>' + errorText(state, 'difficulte')
      + '<h2>' + esc(t.themes) + ' <small>' + esc(texts.question.optional) + '</small></h2>'
      + '<div class="rangee">' + themes + '</div>'
      + '<div class="case"><label for="theme-name">' + esc(t.newTheme) + '</label><div class="ajout">'
      + '<input type="text" id="theme-name"' + attributes({ placeholder: t.newThemeExample }) + '>'
      + button('proposeTheme', esc(t.addTheme), { class: 'btn' }) + '</div></div>'
      + themesButton(state, 'btn lien');
  }

  // ----------------------------------------------------------------- le jeu

  function cardName(card) {
    var rank = card.slice(1);
    return fill(texts.deal.of, {
      rank: texts.deal.ranks[rank] || rank, suit: texts.deal.suits[card[0]],
    });
  }

  function cardShort(card) {
    return esc(card.slice(1)) + (rules.SUIT_SYMBOLS[card[0]] ? symbol(card[0]) : '');
  }

  // Les 52 cartes, une grille par couleur ; `describe` donne les attributs de chaque carte.
  function cardGrid(action, describe) {
    return rules.SUITS.map(function (suit) {
      return '<div class="couleur' + suitClass(suit) + '"><span class="enseigne" aria-hidden="true">'
        + rules.SUIT_SYMBOLS[suit] + '</span>'
        + rules.RANKS.map(function (rank) {
          var card = suit + rank;
          return button(action, rank, Object.assign({ class: 'carte', 'data-card': card }, describe(card)));
        }).join('') + '</div>';
    }).join('');
  }

  function handPoints(cards) {
    var honors = builder.honorPoints(cards);
    return { honors: honors, total: builder.totalPoints(cards) };
  }

  // « Qui répond ? », dès qu'une carte est posée. Le mort, qui ne joue pas, n'est pas proposé.
  function playerChoice(deal) {
    if (rules.SEATS.every(function (seat) { return deal.mains[seat].length === 0; })) return '';
    var dummy = seating.dummyOf(deal);
    var player = seating.playerOf(deal);
    var guessed = player !== null && player !== deal.joueur;
    var places = rules.SEATS.filter(function (seat) { return seat !== dummy; }).map(function (seat) {
      return choice('setPlayer', esc(rules.SEAT_NAMES[seat]), seat === player, { 'data-value': seat });
    }).join('');
    return '<h2>' + esc(texts.deal.player) + '</h2><div class="rangee">' + places + '</div>'
      + (guessed ? '<p class="aide">' + esc(texts.deal.guessed) + '</p>' : '')
      + pointsSwitch(deal, player);
  }

  function pointsSwitch(deal, player) {
    var t = texts.deal;
    var possible = seating.canShowPoints(deal);
    return button('togglePoints', '<span>' + esc(t.showPoints) + '</span><span class="glissiere" aria-hidden="true"></span>', {
      class: 'interrupteur', role: 'switch', 'aria-checked': String(deal.points && possible), disabled: !possible,
    }) + (possible ? '' : '<p class="aide">'
      + esc(player === null ? t.pointsNoPlayer : fill(t.pointsMissing, { ofSeat: t.ofSeat[player] })) + '</p>');
  }

  // Le déclarant n'est pas en Sud : propose de tourner la table.
  function turnNotice(deal) {
    if (!seating.needsTurning(deal)) return '';
    return '<div class="bloc rappel"><p>' + esc(texts.deal.turnTableWhy) + '</p>'
      + button('turnTable', esc(texts.deal.turnTable), { class: 'btn plein' }) + '</div>';
  }

  // Après un tour de table : les textes qui nomment une place, à relire.
  function textsToCheck(state, card) {
    var t = texts.deal;
    var turned = state.editing.turned;
    var named = turned ? seating.textsNamingSeats(card) : [];
    if (named.length === 0) return '';
    var moves = rules.SEATS.map(function (seat) {
      return fill(t.seatMoved, { from: rules.SEAT_NAMES[seat], to: rules.SEAT_NAMES[play.seatAfter(seat, turned)] });
    }).join(', ');
    return '<div class="bloc rappel"><p><strong>' + esc(t.checkTexts) + '</strong></p>'
      + '<p>' + esc(moves) + '.</p><ul>' + named.map(function (entry) {
        return '<li>' + esc(fill(t.textNames[entry.field], { n: entry.index + 1 })) + ' : « ' + esc(entry.text) + ' »</li>';
      }).join('') + '</ul>' + button('seatsChecked', esc(t.textsChecked), { class: 'btn' }) + '</div>';
  }

  function handsPart(state, deal) {
    var current = state.editing.seat;
    var seats = rules.SEATS.map(function (seat) {
      var cards = deal.mains[seat];
      var seatPoints = handPoints(cards);
      var detail = cards.length === 0
        ? '<small>' + esc(texts.deal.empty) + '</small>'
        : '<small>' + cards.length + ' / ' + rules.MAX_HAND_SIZE + '</small> <small class="points">'
          + esc(fill(texts.deal.points, { count: seatPoints.honors }))
          + '<span class="si-place">' + esc(fill(texts.deal.totalPoints, { total: seatPoints.total }))
          + '</span></small>';
      return choice('setSeat', esc(rules.SEAT_NAMES[seat]) + detail, seat === current, { 'data-seat': seat });
    }).join('');
    var points = handPoints(deal.mains[current]);
    return '<div class="joueurs"><div class="rangee egale">' + seats + '</div>'
      + '<p class="total" role="status">' + esc(fill(points.honors > 1 ? texts.deal.honorPoints : texts.deal.honorPoint,
        { seat: rules.SEAT_NAMES[current], count: points.honors, total: points.total })) + '</p></div>'
      + builder.shortHands(deal).map(function (seat) {
        var left = rules.MAX_HAND_SIZE - deal.mains[seat].length;
        return '<p class="erreur" role="status">' + esc(fill(left === 1 ? texts.deal.shortOne : texts.deal.shortMany,
          { n: left, ofSeat: texts.deal.ofSeat[seat] })) + '</p>';
      }).join('')
      + '<p class="aide">' + esc(fill(texts.deal.touch, { ofSeat: texts.deal.ofSeat[current] })) + '</p>'
      + cardGrid('toggleCard', function (card) {
        var owner = builder.ownerOf(deal, card);
        var other = owner !== null && owner !== current;
        return {
          'aria-pressed': String(owner === current),
          'aria-label': other
            ? fill(texts.deal.heldBy, { card: cardName(card), seat: rules.SEAT_NAMES[owner] })
            : cardName(card),
          disabled: other,
        };
      }) + playerChoice(deal);
  }

  function bidHtml(bid) {
    if (bid === 'passe') return esc(texts.deal.pass);
    if (bid === 'X') return esc(texts.deal.double);
    if (bid === 'XX') return esc(texts.deal.redouble);
    var suit = bid.slice(1);
    return esc(bid[0]) + '\u00a0' + (rules.SUIT_SYMBOLS[suit] ? symbol(suit) : esc(suit));
  }

  function auctionTable(deal) {
    var head = '<tr>' + auction.COLUMNS.map(function (seat) {
      return '<th scope="col">' + esc(rules.SEAT_NAMES[seat]) + '</th>';
    }).join('') + '</tr>';
    var cells = [];
    for (var i = 0; i < auction.COLUMNS.indexOf(deal.donneur); i += 1) cells.push('<td></td>');
    deal.encheres.forEach(function (bid) {
      cells.push('<td>' + bidHtml(bid) + '</td>');
    });
    if (!auction.isAuctionOver(deal.encheres)) cells.push('<td class="tour">?</td>');
    var rows = '';
    while (cells.length > 0) {
      var row = cells.splice(0, 4);
      while (row.length < 4) row.push('<td></td>');
      rows += '<tr>' + row.join('') + '</tr>';
    }
    return '<table class="encheres">' + head + rows + '</table>';
  }

  function turnText(deal) {
    if (!deal.donneur) return '<p class="aide">' + esc(texts.deal.chooseDealer) + '</p>';
    if (auction.isAuctionOver(deal.encheres)) return '<p class="aide">' + esc(texts.deal.over) + '</p>';
    var seat = deal.donneur;
    deal.encheres.forEach(function () { seat = auction.nextSeat(seat); });
    return '<p class="aide">' + esc(texts.deal.turnBefore) + ' <strong>' + esc(rules.SEAT_NAMES[seat])
      + '</strong> ' + esc(texts.deal.turnAfter) + '</p>';
  }

  // Donneur et vulnérabilité.
  function dealSettings(deal) {
    var t = texts.deal;
    var dealers = auction.COLUMNS.map(function (seat) {
      return choice('setDealer', esc(rules.SEAT_NAMES[seat]), deal.donneur === seat, { 'data-value': seat });
    }).join('');
    var vulnerabilities = Object.keys(t.vulnerabilities).map(function (value) {
      return choice('setVulnerability', esc(t.vulnerabilities[value]), deal.vulnerabilite === value,
        { 'data-value': value });
    }).join('');
    return '<h2>' + esc(t.dealer) + '</h2><div class="rangee egale">' + dealers + '</div>'
      + '<h2>' + esc(t.vulnerability) + '</h2><div class="rangee">' + vulnerabilities + '</div>';
  }

  // Les boutons d'enchère ; les contrats de 4 à 7 sont repliés.
  function biddingBox(deal) {
    var t = texts.deal;
    var allowed = auction.allowedBids(deal.donneur, deal.encheres);
    function bidButtons(bids) {
      return bids.map(function (bid) {
        var suit = bid.slice(1);
        return button('bid', bidHtml(bid), {
          class: 'choix', 'data-bid': bid, disabled: allowed.indexOf(bid) < 0,
          'aria-label': t.suits[suit] ? bid[0] + ' ' + t.suits[suit] : null,
        });
      }).join('');
    }
    return '<div class="contrats">' + bidButtons(auction.CONTRACTS.slice(0, LOW_CONTRACTS)) + '</div>'
      + '<details data-keep="contrats"><summary>' + esc(t.highBids) + '</summary><div class="contrats">'
      + bidButtons(auction.CONTRACTS.slice(LOW_CONTRACTS)) + '</div></details>'
      + '<div class="contrats trois">' + bidButtons(['passe', 'X', 'XX']) + '</div>';
  }

  function auctionPart(deal) {
    var t = texts.deal;
    return dealSettings(deal)
      + '<h2>' + esc(t.parts.auction) + '</h2>' + auctionTable(deal) + turnText(deal) + turnNotice(deal)
      + biddingBox(deal)
      + button('undoBid', esc(t.undoBid), { class: 'btn lien large', disabled: deal.encheres.length === 0 });
  }

  function playedLines(deal) {
    var lines = '';
    if (deal.entame) lines += '<p><strong>' + esc(texts.deal.lead) + '</strong> : ' + cardShort(deal.entame) + '</p>';
    if (deal.cartesJouees.length > 0) {
      lines += '<p><strong>' + esc(texts.deal.then) + '</strong> : '
        + deal.cartesJouees.map(cardShort).join(' ') + '</p>';
    }
    return lines;
  }

  // Les quatre places d'un pli ; la place suivante est marquée si `turn` est donné.
  function trickRow(trick, turn) {
    var cells = texts.deal.positions.map(function (position, index) {
      var entry = trick.cards[index];
      var first = trick.cards[0] ? trick.cards[0].seat : turn;
      var seat = first ? rules.SEATS[(rules.SEATS.indexOf(first) + index) % play.TRICK_SIZE] : null;
      var next = turn !== undefined && index === trick.cards.length;
      var marks = (next ? ' tour' : '') + (entry && entry.issue ? ' douteuse' : '')
        + (entry && seat !== null && seat === trick.winner ? ' gagne' : '');
      return '<li class="place' + marks + '"><small>' + esc(seat ? rules.SEAT_NAMES[seat] : position)
        + '</small> <strong>' + (entry ? cardShort(entry.card) : next ? '?' : '') + '</strong></li>';
    }).join('');
    return '<ol class="pli">' + cells + '</ol>';
  }

  function trickIssues(trick) {
    return trick.cards.filter(function (entry) { return entry.issue !== null; }).map(function (entry) {
      return '<p class="signal">' + fill(esc(texts.deal.issues[entry.issue.type]), {
        card: cardShort(entry.card),
        seat: esc(rules.SEAT_NAMES[entry.seat]),
        ofSeat: esc(texts.deal.ofSeat[entry.seat]),
        ofOwner: esc(texts.deal.ofSeat[entry.issue.owner]),
      }) + '</p>';
    }).join('');
  }

  function trickTitle(number, trick) {
    return '<strong>' + esc(fill(texts.deal.trick, { number: number })) + '</strong>'
      + (trick.winner ? ' : ' + esc(fill(texts.deal.wonBy, { seat: rules.SEAT_NAMES[trick.winner] })) : '');
  }

  // Le pli en cours, qui reste visible pendant qu'on touche les cartes.
  function currentTrick(current, number, turn, last) {
    var who = turn === null
      ? esc(texts.deal.unknownTurn)
      : esc(texts.deal.turnBefore) + ' <strong>' + esc(rules.SEAT_NAMES[turn]) + '</strong> '
        + esc(texts.deal.playTurnAfter);
    return '<div class="pli-titre"><p>' + trickTitle(number, current) + '</p>'
      + button('undoPlay', esc(texts.deal.undoPlay),
        { class: 'btn lien', disabled: number === 1 && current.cards.length === 0 }) + '</div>'
      + trickRow(current, turn)
      + '<div role="status"><p>' + who + '</p>' + trickIssues(current.cards.length > 0 ? current : last) + '</div>';
  }

  function finishedTricks(tricks) {
    if (tricks.length === 0) return '';
    return '<h2>' + esc(texts.deal.tricksDone) + '</h2><ol class="plis">'
      + tricks.map(function (trick, index) {
        return '<li class="bloc"><p>' + trickTitle(index + 1, trick) + '</p>' + trickRow(trick)
          + trickIssues(trick) + '</li>';
      }).join('') + '</ol>';
  }

  // Les cartes à jouer ; une carte grisée dit pourquoi.
  function playGrid(deal, turn) {
    var played = play.playedCards(deal);
    var playable = play.playable(deal);
    var ofSeat = turn && texts.deal.ofSeat[turn];
    return cardGrid('playCard', function (card) {
      var owner = builder.ownerOf(deal, card);
      var off = playable.indexOf(card) < 0;
      var label = '{card}';
      if (played.indexOf(card) >= 0) label = texts.deal.played;
      else if (off) label = owner === null ? texts.deal.notInHand : texts.deal.heldBy;
      else if (turn && owner === turn) label = texts.deal.ownCard;
      return {
        class: !off && turn && owner === turn ? 'carte sienne' : 'carte',
        'aria-label': fill(label, { card: cardName(card), ofSeat: ofSeat, seat: rules.SEAT_NAMES[owner] }),
        disabled: off,
      };
    });
  }

  function playPart(deal) {
    var analysis = play.analyse(deal);
    var empty = { cards: [], winner: null };
    var done = analysis.tricks.filter(function (trick) { return trick.cards.length === play.TRICK_SIZE; });
    var current = analysis.tricks[done.length] || empty;
    var all = done.length === rules.MAX_HAND_SIZE;
    return '<p class="aide">' + esc(texts.deal.playHelp) + '</p>'
      + '<div class="joueurs">' + (all
        ? '<p>' + esc(texts.deal.allPlayed) + '</p>' + button('undoPlay', esc(texts.deal.undoPlay), { class: 'btn lien' })
        : currentTrick(current, done.length + 1, analysis.turn, done[done.length - 1] || empty)) + '</div>'
      + playGrid(deal, analysis.turn)
      + finishedTricks(done);
  }

  function dealStep(state, card) {
    var deal = builder.fromAppDeal(card.jeu);
    var part = state.editing.part;
    var tabs = Object.keys(texts.deal.parts).map(function (name) {
      return choice('setPart', esc(texts.deal.parts[name]), name === part, { 'data-part': name });
    }).join('');
    var content = part === 'auction' ? auctionPart(deal)
      : turnNotice(deal) + (part === 'play' ? playPart(deal) : handsPart(state, deal));
    return title(texts.deal.title) + '<p class="aide">' + esc(texts.deal.optional) + '</p>'
      + '<div class="rangee egale onglets">' + tabs + '</div>' + content;
  }

  // ----------------------------------------------------------------- aperçu

  // `points` : points HL à montrer, ou null.
  function handBlock(seat, cards, isPlayer, points) {
    var full = cards.length === rules.MAX_HAND_SIZE;
    var rows = rules.SUITS.map(function (suit) {
      var ranks = rules.RANKS.filter(function (rank) { return cards.indexOf(suit + rank) >= 0; });
      if (ranks.length === 0 && !full) return '';
      return '<p>' + symbol(suit) + ' ' + esc(ranks.join(' ') || '—') + '</p>';
    }).join('');
    return '<div class="bloc"><strong>' + esc(fill(texts.preview.hand, { ofSeat: texts.deal.ofSeat[seat] }))
      + '</strong>' + (isPlayer ? ' <span class="etat repond">' + esc(texts.preview.answers) + '</span>' : '')
      + (points === null ? '' : ' <strong>' + esc(fill(texts.preview.points, { total: points })) + '</strong>') + rows + '</div>';
  }

  function dealPreview(jeu) {
    if (!jeu) return '';
    var deal = builder.fromAppDeal(jeu);
    var context = [];
    if (deal.donneur) {
      context.push(fill(texts.preview.dealer, { seat: rules.SEAT_NAMES[deal.donneur] || deal.donneur }));
    }
    if (deal.vulnerabilite) {
      context.push(fill(texts.preview.vulnerability,
        { value: texts.deal.vulnerabilities[deal.vulnerabilite] || deal.vulnerabilite }));
    }
    var html = context.length > 0 ? '<p class="aide">' + esc(context.join(' · ')) + '</p>' : '';
    var player = seating.playerOf(deal);
    rules.SEATS.forEach(function (seat) {
      var cards = deal.mains[seat];
      if (cards.length > 0) html += handBlock(seat, cards, seat === player, seat === player ? seating.shownPoints(deal) : null);
    });
    if (deal.encheres.length > 0) {
      var bids = deal.encheres.map(bidHtml);
      if (!auction.isAuctionOver(deal.encheres)) bids.push('?');
      html += '<div class="bloc"><p><strong>' + esc(texts.preview.auction) + '</strong> : '
        + bids.join(', ') + '</p></div>';
    }
    var played = playedLines(deal);
    if (played) html += '<div class="bloc">' + played + '</div>';
    return html;
  }

  // Une réponse telle que corrigée : un signe et des mots, pas seulement une couleur.
  function answerItem(kind, label, sign, text, why) {
    return '<li class="proposition" data-answer="' + kind + '"><p class="verdict">'
      + '<span aria-hidden="true">' + sign + '</span> ' + esc(label) + '</p>'
      + '<p class="libre fort">' + richText(text) + '</p>'
      + (why ? '<p class="libre">' + richText(why) + '</p>' : '') + '</li>';
  }

  function correction(card) {
    var t = texts.preview;
    var wrong = rules.normalizeFlashcard(card).mauvaisesReponses
      .filter(function (answer) { return answer.texte.trim() !== ''; });
    return '<ul>' + answerItem('juste', t.right, '✓', card.reponse)
      + wrong.map(function (answer) {
        return answerItem('faux', t.wrong, '✗', answer.texte, answer.pourquoi);
      }).join('') + '</ul>'
      + (card.explication
        ? '<div class="reponse"><p><strong>' + esc(t.why) + '</strong></p><p class="libre">'
          + richText(card.explication) + '</p></div>'
        : '');
  }

  // La fiche comme la verront les joueurs, puis sa correction.
  function cardContent(card) {
    var t = texts.preview;
    return '<div class="dialogue">' + bridgitte(62) + '<p class="bulle libre">' + richText(card.question) + '</p></div>'
      + dealPreview(card.jeu)
      + '<p class="aide">' + esc(t.correction) + '</p>'
      + (rules.normalizeFlashcard(card).mauvaisesReponses.length > rules.SHOWN_WRONG_ANSWERS
        ? '<p class="aide">' + esc(t.drawn) + '</p>' : '')
      + correction(card);
  }

  function previewStep(state, card) {
    return title(texts.preview.title) + '<p class="aide">' + esc(texts.preview.help) + '</p>' + similarNotice(state, card, true) + cardContent(card);
  }

  var STEPS = [dealStep, questionStep, classifyStep, previewStep];

  function editor(state) {
    var step = state.editing.step;
    var card = store.editedCard(state);
    var correcting = Boolean(state.editing.correction);
    return header(state.storageAvailable ? texts.saved : texts.notSaved) + progress(step)
      + '<div class="corps">' + storageWarning(state)
      + (correcting ? '<p class="aide">' + esc(fill(texts.review.correcting, { name: authorOf(review.shownItem(state)) })) + '</p>' : '')
      + textsToCheck(state, card)
      + STEPS[step - 1](state, card) + '</div>'
      + footer(state,
        button('previous', esc(step > 1 ? texts.nav.previous : correcting ? texts.review.backToRequest : texts.nav.home), { class: 'btn' })
        + (step === STEPS.length
          ? button('finish', esc(texts.nav.finish), { class: 'btn plein' })
          : button('next', esc(texts.nav.next), { class: 'btn plein' })));
  }

  // ------------------------------------------------------------------ envoi

  function nothingToSend(state) {
    var entries = state.cards.map(function (card) {
      return cardEntry(card, store.cardStatus(card), '', '');
    }).join('');
    return title(texts.send.nothingTitle) + '<p class="aide">' + esc(texts.send.nothing) + '</p>'
      + '<ul class="liste">' + entries + '</ul>';
  }

  function fileFallback(state) {
    var file = exchange.buildFile(state, state.send.date);
    if (file.count === 0) return '';
    var t = texts.send;
    return '<details><summary>' + esc(texts.proposals.file) + '</summary>'
      + (state.send.canShare ? button('share', esc(t.share), { class: 'btn large' }) : '')
      + button('download', esc(t.download), { class: 'btn large' })
      + '<p class="aide nom-fichier">' + esc(fill(t.fileName, { name: file.name })) + '</p></details>';
  }

  function plural(count, one, many) {
    return count === 1 ? one : fill(many, { n: count });
  }

  function sendingText(words, step) { return step.total === 1 ? words.sendingOne : fill(words.sending, step); }

  function readyToPropose(state, ready) {
    var t = texts.proposals;
    var words = review.isAdmin(state) ? texts.admin : t;
    var count = ready.cards.length + ready.others.length;
    var left = state.cards.filter(function (card) { return !store.cardStatus(card).complete; }).length;
    var name = state.author.trim();
    return bridgitte(130) + title(name ? fill(texts.send.thanks, { name: name }) : texts.send.thanksAnonymous)
      + '<p class="aide">' + esc(plural(count, words.readyOne, words.readyMany))
      + (left > 0 ? '<br>' + esc(plural(left, texts.send.leftOne, texts.send.leftMany)) : '')
      + (ready.unchanged.length > 0 ? '<br>' + esc(plural(ready.unchanged.length, t.unchangedOne, t.unchangedMany)) : '')
      + '</p><p class="aide">' + esc(words.help) + '</p>'
      + (review.isAdmin(state) ? '<p class="aide">' + esc(texts.check.hint) + '</p>' : '')
      + button('propose', esc(state.sending ? sendingText(t, state.sending) : words.send),
        { class: 'btn plein large', disabled: Boolean(state.sending) });
  }

  // Rien ne peut partir : tout est déjà parti, rien n'est changé, ou rien n'est terminé.
  function nothingToPropose(state, ready) {
    var t = texts.proposals;
    var complete = state.cards.some(function (card) { return store.cardStatus(card).complete; });
    if (!complete) return nothingToSend(state);
    return bridgitte(130) + title(t.nothingTitle) + '<p class="aide">'
      + esc(ready.unchanged.length > 0 ? plural(ready.unchanged.length, t.unchangedOne, t.unchangedMany) : t.allSent) + '</p>';
  }

  function sendScreen(state) {
    var ready = proposals.sendable(state);
    var some = ready.cards.length + ready.others.length > 0;
    return header(state.author) + '<div class="corps centre">' + storageWarning(state)
      + (some ? readyToPropose(state, ready) : nothingToPropose(state, ready)) + fileFallback(state) + '</div>'
      + footer(state, button('goHome', esc(texts.nav.home), { class: 'btn large' }));
  }

  // ---------------------------------------------------------------- à valider

  function dayOf(iso) {
    var found = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    return found ? found[3] + '/' + found[2] + '/' + found[1] : iso;
  }

  function authorOf(item) { return (item && item.author) || texts.review.someone; }

  function byLine(item) {
    return '<p class="aide">' + esc(fill(texts.review.by, { name: authorOf(item), date: dayOf(item.date) })) + '</p>';
  }

  function failedNotice(text, action) {
    return '<p class="alerte" role="alert">' + esc(text) + '</p>' + button(action, esc(texts.library.retry), { class: 'btn large' });
  }

  // Un simple doute n'est pas un changement : l'étiquette « Changement » tromperait.
  function requestChips(item) {
    return (review.isDoubt(item) ? '' : chip('neutre', texts.review.types[item.type])) + (item.check ? chip('reste', texts.check.chip) : '');
  }

  function notedName(item, decision) {
    if (decision.corrected) return texts.review.noted.corrected;
    if (review.isDoubt(item)) return decision.accepted ? texts.check.good : texts.check.bad;
    return decision.accepted ? texts.review.noted.yes : texts.review.noted.no;
  }

  // ------------------------------------------------------ fiches signalées

  function reportCount(item) { return item.count === 1 ? texts.reports.one : fill(texts.reports.many, { n: item.count }); }

  function reportedCard(state, item) { return state.library.cards.find(function (card) { return card.id === item.ref; }); }

  function reportChips(item) { return '<p class="ligne">' + chip('reste', texts.reports.chip) + chip('neutre', reportCount(item)) + '</p>'; }

  // Au-dessus des propositions. Illisibles, elles n'empêchent pas de relire le reste.
  function reportList(state) {
    var t = texts.reports;
    if (state.reports.status === 'failed') return '<p class="alerte">' + esc(t.failed) + '</p>';
    if (state.reports.items.length === 0) return '';
    return '<h2>' + esc(t.title) + '</h2><ul class="liste">' + state.reports.items.map(function (item) {
      var card = reportedCard(state, item);
      return '<li class="fiche">' + (card ? heading(card) : '<p class="enonce">' + esc(t.gone) + '</p>') + reportChips(item)
        + '<div class="gestes">' + button('showReport', esc(texts.review.read), { class: 'btn petit', 'data-ref': item.ref }) + '</div></li>';
    }).join('') + '</ul>' + (state.review.items.length > 0 ? '<h2>' + esc(texts.review.proposed) + '</h2>' : '');
  }

  function reportContent(state, item) {
    var t = texts.reports;
    var card = reportedCard(state, item);
    var said = item.notes.filter(function (note) { return note.mot !== '' || note.choix !== ''; });
    return reportChips(item) + '<ul>' + reports.tally(item).map(function (entry) {
      return '<li>' + esc(fill(t.tally, { reason: t.reasons[entry.motif], n: entry.count })) + '</li>';
    }).join('') + '</ul>'
      + '<h2>' + esc(t.words) + '</h2>' + (said.length === 0 ? '<p class="aide">' + esc(t.noWords) + '</p>' : '<ul class="liste">' + said.map(function (note) {
        return '<li class="fiche"><p><strong>' + esc(t.reasons[note.motif]) + '</strong></p>'
          + (note.mot ? '<p class="libre">' + esc(note.mot) + '</p>' : '')
          + (note.choix ? '<p class="libre">' + esc(t.chosen).replace('{text}', function () { return richText(note.choix); }) + '</p>' : '')
          + '<p class="aide">' + esc(fill(t.when, { date: dayOf(note.date), app: note.app })) + '</p></li>';
      }).join('') + '</ul>')
      + (item.details || item.notes.length >= item.count ? '' : '<p class="aide" role="status">' + esc(t.reading) + '</p>')
      + (card ? '<h2>' + esc(texts.library.card) + '</h2>' + cardTitle(card) + tags(state, card) + cardContent(card)
        + '<div class="demandes">' + (state.askAuthor ? authorField(state) : '')
        + button('proposeChange', esc(review.isAdmin(state) ? texts.admin.change : texts.proposals.proposeChange), { class: 'btn large' }) + '</div>'
        : '<p class="alerte">' + esc(t.gone) + '</p>')
      + '<p class="aide">' + esc(t.help) + '</p><div class="barre">'
      + button('dismissReport', esc(t.dismiss), { class: 'btn', disabled: state.reports.busy })
      + button('settleReport', esc(t.settle), { class: 'btn plein', disabled: state.reports.busy }) + '</div>';
  }

  function reportScreen(state) {
    var item = reports.shownItem(state);
    return header('') + '<div class="corps">' + title(texts.reports.screen)
      + (item ? reportContent(state, item) : '<p>' + esc(texts.review.gone) + '</p>') + '</div>'
      + footer(state, button('closeRequest', esc(texts.review.back), { class: 'btn large' }));
  }

  function reviewList(state) {
    var t = texts.review;
    var status = state.review.status;
    if (status === 'failed') return failedNotice(t.failed, 'loadReview');
    if (status !== 'ready') return '<p class="aide" role="status">' + esc(t.loading) + '</p>';
    return reportList(state) + (state.review.items.length === 0 ? (state.reports.items.length > 0 ? '' : '<p class="aide">' + esc(t.none) + '</p>')
      : '<ul class="liste">' + state.review.items.map(function (item) {
        var decision = review.decisionOf(state, item);
        var reason = state.review.returned[item.number];
        return '<li class="fiche">' + heading(item.card) + '<p class="ligne">'
          + requestChips(item)
          + (decision ? chip(decision.accepted ? 'ok' : 'reste', notedName(item, decision)) : '') + '</p>' + byLine(item)
          + (decision && decision.word ? '<p class="aide libre">' + esc(fill(t.wordNoted, { text: decision.word })) + '</p>' : '')
          + (reason ? '<p class="alerte">' + esc(reason) + '</p>' : '')
          + '<div class="gestes">' + button('showRequest', esc(decision ? t.change : t.read), {
            class: 'btn petit', 'data-number': item.number, disabled: state.review.busy,
          }) + '</div></li>';
      }).join('') + '</ul>') + button('loadReview', esc(t.refresh), { class: 'btn lien large' });
  }

  function reviewFooter(state) {
    var t = texts.review;
    var count = state.decisions.length;
    var progress = state.review.sending ? sendingText(t, state.review.sending) : t.busy;
    if (state.review.busy) return footer(state, '<p class="aide centre" role="status">' + esc(progress) + '</p>');
    if (state.review.status !== 'ready' || count === 0) return state.message ? footer(state, '') : '';
    return footer(state, button('confirmAnswers', esc(fill(t.confirm, { n: count })), { class: 'btn plein', 'aria-describedby': 'confirmer-aide' }));
  }

  function reviewScreen(state) {
    return header(state.author, settingsButton()) + '<div class="corps">' + tabs(state) + title(texts.review.title)
      + reviewList(state) + (state.decisions.length > 0 && !state.review.busy
        ? '<p class="aide centre" id="confirmer-aide">' + esc(texts.review.confirmHelp) + '</p>' : '') + '</div>' + reviewFooter(state);
  }

  function fieldValue(state, item, field, value) {
    if (value === undefined || value === '') return '<p class="aide">' + esc(texts.review.empty) + '</p>';
    if (field === 'jeu') return dealPreview(value);
    if (field === 'mauvaisesReponses') {
      return '<ul>' + value.map(function (wrong) {
        return answerItem('faux', texts.preview.wrong, '✗', wrong.texte, wrong.pourquoi);
      }).join('') + '</ul>';
    }
    if (field === 'difficulte') return '<p>' + esc(texts.classify.levels[value - 1]) + '</p>';
    if (field === 'motsCles') return '<p>' + esc(value.join(', ')) + '</p>';
    if (field === 'themes') {
      return '<p>' + esc(value.map(function (id) {
        var theme = state.library.themes.concat(item.themes, state.proposedThemes).find(function (other) { return other.id === id; });
        return theme ? theme.nom : id;
      }).join(', ')) + '</p>';
    }
    return '<p class="libre">' + richText(value) + '</p>';
  }

  function comparison(state, item, current, card, name) {
    var t = texts.review;
    var changes = review.compare(current, card);
    if (changes.length === 0) return '<p class="aide">' + esc(t.nothing) + '</p>';
    return '<h2>' + esc(name) + '</h2>' + changes.map(function (entry) {
      return '<section class="bloc comparaison" data-changed="' + entry.field + '"><h3>' + esc(t.fields[entry.field]) + '</h3>'
        + '<div class="avant"><p class="repere">' + esc(t.before) + '</p>' + fieldValue(state, item, entry.field, entry.before) + '</div>'
        + '<div class="apres"><p class="repere">' + esc(t.after) + '</p>' + fieldValue(state, item, entry.field, entry.after) + '</div></section>';
    }).join('');
  }

  // Une partie changée ici et dans Bridgitte : la personne garde l'une des deux versions.
  function conflictScreen(state) {
    var t = texts.merge;
    var card = merge.shownCard(state);
    var entries = (card && card.conflits) || [];
    return header(texts.home.title) + '<div class="corps">' + title(t.title) + (entries.length === 0 ? '<p>' + esc(t.gone) + '</p>'
      : heading(card) + '<p class="aide">' + esc(t.help) + '</p>' + entries.map(function (entry) {
        var found = merge.versions(card, entry);
        var name = texts.review.fields[entry.field];
        function version(side, style, label, action) {
          return '<div class="' + style + '"><p class="repere">' + esc(label) + '</p>' + fieldValue(state, { themes: [] }, entry.field, found[side])
            + button('chooseVersion', esc(action), {
              class: 'btn petit', 'data-field': entry.field, 'data-side': side, 'aria-label': action + ' : ' + name,
            }) + '</div>';
        }
        return '<section class="bloc comparaison"><h3>' + esc(name) + '</h3>' + version('theirs', 'avant', t.theirs, t.keepTheirs)
          + version('mine', 'apres', t.mine, t.keepMine) + '</section>';
      }).join('')) + '</div>' + footer(state, button('goHome', esc(texts.settings.back), { class: 'btn large' }));
  }

  // Ce que la personne a corrigé, puis la fiche qui sera acceptée.
  function correctionContent(state, item, card) {
    var t = texts.review;
    var status = store.cardStatus(card);
    return comparison(state, item, item.card, card, t.corrections)
      + (status.complete ? '' : '<p class="alerte">' + esc(fill(t.unfinished, { what: statusLabel(status) })) + '</p>')
      + '<details data-keep="whole"><summary>' + esc(t.corrected) + '</summary>' + cardTitle(card) + cardContent(card) + '</details>';
  }

  function correctionButtons(state, item, correction) {
    var t = texts.review;
    return review.canCorrect(state, item)
      ? button('correct', esc(correction ? t.correctAgain : t.correct), { class: 'btn large' })
        + (correction ? button('askDropCorrection', esc(t.drop), { class: 'btn lien large', 'data-number': item.number }) : '') : '';
  }

  function requestContent(state, item) {
    var t = texts.review;
    var correction = review.correctionOf(state, item);
    var situation = review.situation(state, item);
    var doubt = review.isDoubt(item);
    var current = review.currentCard(state, item);
    var warning = { taken: t.taken, gone: t.missing, moved: item.type === 'suppression' ? t.movedRemoval : doubt ? texts.check.moved : t.moved }[situation];
    var newThemes = item.themes.filter(function (theme) {
      return !state.library.themes.some(function (other) { return other.id === theme.id; });
    });
    return '<p class="ligne">' + requestChips(item) + '</p>' + byLine(item)
      + (item.doubt ? '<p class="bulle libre">' + esc(fill(texts.check.question, { text: item.doubt })) + '</p>' : '')
      + (doubt ? '<p class="aide">' + esc(texts.check.nothing) + '</p>' : '')
      + (item.reason ? '<p class="bulle libre">' + esc(fill(texts.proposals.reason, { text: item.reason })) + '</p>' : '')
      + (warning ? '<p class="alerte">' + esc(warning) + '</p>' : '')
      + newThemes.map(function (theme) {
        return '<p class="aide">' + esc(fill(t.newTheme, { name: theme.nom })) + '</p>';
      }).join('')
      + (correction ? correctionContent(state, item, correction.card) : item.type === 'changement' && current && !doubt
        ? comparison(state, item, current, item.card, t.changes) + '<details data-keep="whole"><summary>' + esc(t.whole) + '</summary>' + cardContent(item.card) + '</details>'
        : cardTitle(item.card) + tags(state, item.card) + cardContent(item.type === 'suppression' && current ? current : item.card))
      + correctionButtons(state, item, correction)
      + '<div class="case"><label for="review-word">' + optionalLabel(fill(t.word, { name: item.author || t.someone })) + '</label>'
      + '<textarea' + attributes({ id: 'review-word', rows: 2, 'data-action': 'setWord', placeholder: t.wordExample })
      + '>\n' + esc(state.review.word) + '</textarea></div>'
      + '<div class="barre">' + button('refuse', esc(doubt ? texts.check.bad : t.refuse), { class: 'btn' })
      + button('accept', esc(correction ? t.acceptCorrected : doubt ? texts.check.good : t.accept), {
        class: 'btn plein', disabled: !review.canConfirm(state, item),
      }) + '</div>' + (review.decisionOf(state, item) ? button('undecide', esc(t.undo), { class: 'btn lien large' }) : '');
  }

  function requestScreen(state) {
    var item = review.shownItem(state);
    return header('') + '<div class="corps">' + title(texts.review.title)
      + (item ? requestContent(state, item) : '<p>' + esc(texts.review.gone) + '</p>') + '</div>'
      + footer(state, button('closeRequest', esc(texts.review.back), { class: 'btn large' }));
  }

  // --------------------------------------------------------------- historique

  function versionItem(state, entry, index) {
    var t = texts.history;
    function lines(list, template, name) {
      return list.map(function (one) {
        return '<li>' + fill(esc(template), { text: name === 'nom' ? esc(one.nom) : richText(one.titre || one.question) }) + '</li>';
      }).join('');
    }
    var found = entry.difference;
    var html = found ? lines(found.added, t.added) + lines(found.changed, t.changed) + lines(found.removed, t.removed)
      + lines(found.themes, t.theme, 'nom') + lines(found.lostThemes, t.lostTheme, 'nom') : '';
    var date = new Date(entry.date).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
    return '<li class="fiche"><h2>' + esc(date) + '</h2>' + (html ? '<ul class="versions">' + html + '</ul>' : '<p class="aide">' + esc(t.nothing) + '</p>')
      + (index === 0 ? '<p class="ligne">' + chip('ok', t.current) + '</p>'
        : button('askRestore', esc(t.restore), {
          class: 'btn petit', 'data-version': entry.version, 'data-date': date, disabled: state.review.busy,
        })) + '</li>';
  }

  function historyScreen(state) {
    var t = texts.history;
    var status = state.history.status;
    var content = status === 'failed' ? failedNotice(t.failed, 'openHistory')
      : status !== 'ready' ? '<p class="aide" role="status">' + esc(t.loading) + '</p>'
        : '<ul class="liste">' + state.history.versions.map(function (entry, index) { return versionItem(state, entry, index); }).join('') + '</ul>'
          + (state.history.more ? button('moreHistory', esc(t.more), { class: 'btn large' }) : '');
    return header('') + '<div class="corps">' + title(t.title) + '<p class="aide">' + esc(t.help) + '</p>'
      + (state.review.busy ? '<p class="annonce" role="status">' + esc(texts.review.busy) + '</p>' : '') + content + '</div>'
      + footer(state, button('openSettings', esc(texts.settings.title), { class: 'btn' })
        + button('goHome', esc(texts.settings.back), { class: 'btn' }));
  }

  // -------------------------------------------------------------- paramètres

  function adminSettings() {
    var t = texts.history;
    return '<section class="bloc"><h2>' + esc(t.title) + '</h2><p class="aide">' + esc(t.help) + '</p><div class="gestes">'
      + button('openHistory', esc(t.open), { class: 'btn petit' }) + button('downloadBase', esc(t.download), { class: 'btn petit' })
      + '</div></section>';
  }


  // Supprimer un thème ajouté par erreur : les siens, et ceux de Bridgitte pour l'administrateur.
  function themesScreen(state) {
    var t = texts.themes;
    function list(name, themes, count) {
      if (themes.length === 0) return '';
      return '<h2>' + esc(name) + '</h2><ul class="liste">' + themes.map(function (theme) {
        var n = count(theme.id);
        return '<li class="fiche ligne entre"><span><strong>' + esc(theme.nom) + '</strong><br><span class="aide">'
          + esc(n === 0 ? t.unused : n === 1 ? t.usedOne : fill(t.usedMany, { n: n })) + '</span></span>'
          + button('askThemeRemoval', esc(t.remove), {
            class: 'btn petit', 'data-id': theme.id, disabled: state.review.busy, 'aria-label': t.remove + ' : ' + theme.nom,
          }) + '</li>';
      }).join('') + '</ul>';
    }
    return header('') + '<div class="corps">' + title(t.title)
      + (state.review.busy ? '<p class="annonce" role="status">' + esc(texts.review.busy) + '</p>' : '')
      + list(t.mine, state.proposedThemes, function (id) { return store.countTheme(state.cards, id); })
      + (review.isAdmin(state) ? list(t.online, state.library.themes, function (id) { return store.countTheme(state.library.cards, id); }) : '')
      + (state.proposedThemes.length === 0 && !review.isAdmin(state) ? '<p>' + esc(t.none) + '</p>' : '') + '</div>'
      + footer(state, button('closeThemes', esc(texts.settings.back), { class: 'btn large' }));
  }

  function themesSettings(state) {
    var open = state.access.status === 'open' && themesButton(state, 'btn petit');
    return open ? '<section class="bloc"><h2>' + esc(texts.themes.title) + '</h2><p class="aide">' + esc(texts.themes.help) + '</p>' + open + '</section>' : '';
  }

  function accessSettings(state) {
    var t = texts.access;
    return '<section class="bloc"><h2>' + esc(t.title) + '</h2><p>' + esc(fill(t.level, { n: state.access.level })) + '</p>'
      + '<p class="aide">' + esc(t.forgetHelp) + '</p>' + button('forgetCode', esc(t.forget), { class: 'btn petit' }) + '</section>';
  }

  function settingsScreen(state) {
    var t = texts.settings;
    return header('') + '<div class="corps">' + title(t.title)
      + '<section class="bloc"><h2 id="apparence">' + esc(t.appearance) + '</h2>'
      + '<div class="rangee egale" role="group" aria-labelledby="apparence">'
      + appearance.CHOICES.map(function (value) {
        return choice('setAppearance', esc(t.choices[value]), state.appearance === value, { 'data-value': value });
      }).join('') + '</div>'
      + (state.appearance === 'device' ? '<p class="aide">' + esc(t.deviceHelp) + '</p>' : '')
      + '</section>' + themesSettings(state) + (review.isAdmin(state) ? adminSettings() : '') 
      + (state.access.level ? teaching.codeSettings(state) + accessSettings(state) : '')
      + '<p class="aide">' + esc(t.copyright) + '</p></div>'
      + footer(state, button('goHome', esc(t.back), { class: 'btn large' }));
  }

  // ---------------------------------------------------------- confirmations

  function confirmWording(confirm) {
    var t = texts.confirm;
    var own = teaching.confirmWording(confirm) || classroom.confirmWording(confirm);
    if (own) return own;
    if (confirm.type === 'delete') return { title: t.removeTitle, text: t.removeText, action: t.remove };
    if (confirm.type === 'correction') return { title: texts.review.dropTitle, text: texts.review.dropText, action: texts.review.dropAction };
    if (confirm.type === 'restore') {
      return { title: t.restoreTitle, text: fill(t.restoreText, { date: confirm.date }), action: t.restore };
    }
    if (confirm.type === 'theme') {
      var n = confirm.count;
      return {
        title: fill(texts.themes.confirmTitle, { name: confirm.nom }), action: t.remove,
        text: (n === 0 ? texts.themes.loseNone : n === 1 ? texts.themes.loseOne : fill(texts.themes.loseMany, { n: n }))
          + (confirm.online ? ' ' + texts.themes.everyone : ''),
      };
    }
    if (confirm.value === null) return { title: t.noDealerTitle, text: t.dealerText, action: t.noDealer };
    return { title: t.dealerTitle, text: t.dealerText, action: t.dealer };
  }

  // Choisir entre un diaporama à projeter et un à imprimer.
  function slidesDialog() {
    var t = texts.slides;
    return '<div class="voile"><div class="dialogue-confirmation" role="dialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text">'
      + '<h2 id="confirm-title">' + esc(t.title) + '</h2><p id="confirm-text">' + esc(t.help) + '</p>'
      + '<div class="choix-diapos">' + button('makeSlides', esc(t.screen) + '<small>' + esc(t.screenHelp) + '</small>', { class: 'btn plein large', 'data-kind': 'screen' })
      + button('makeSlides', esc(t.paper) + '<small>' + esc(t.paperHelp) + '</small>', { class: 'btn large', 'data-kind': 'paper' })
      + button('cancel', esc(texts.confirm.cancel), { class: 'btn lien' }) + '</div></div></div>';
  }

  function dialog(confirm) {
    if (confirm.type === 'slides') return slidesDialog();
    var wording = confirmWording(confirm);
    return '<div class="voile"><div class="dialogue-confirmation" role="alertdialog" aria-modal="true" '
      + 'aria-labelledby="confirm-title" aria-describedby="confirm-text">'
      + '<h2 id="confirm-title">' + esc(wording.title) + '</h2>'
      + '<p id="confirm-text">' + esc(wording.text) + '</p>'
      + '<div class="barre">' + button('cancel', esc(texts.confirm.cancel), { class: 'btn' })
      + button('confirm', esc(wording.action), { class: 'btn plein' })
      + '</div></div></div>';
  }

  var helpers = {
    esc: esc, fill: fill, attributes: attributes, button: button, choice: choice, chip: chip, heading: heading, tags: tags, title: title,
    header: header, footer: footer, tabs: tabs, teacherNeeded: teacherNeeded, message: message, settingsButton: settingsButton, storageWarning: storageWarning,
    errorAttributes: errorAttributes, errorText: errorText, libraryContent: libraryContent,
  };
  var teaching = deckViews(helpers);
  var classroom = classViews(helpers);

  function screen(state) {
    if (state.screen === 'settings') return settingsScreen(state);
    if (state.access.status !== 'open') return lockScreen(state);
    if (state.screen === 'edit') return editor(state);
    if (state.screen === 'send') return sendScreen(state);
    if (state.screen === 'card') return cardScreen(state);
    if (state.screen === 'removal') return removalScreen(state);
    if (state.screen === 'check') return checkScreen(state);
    if (state.screen === 'themes') return themesScreen(state);
    if (state.screen === 'conflict') return conflictScreen(state);
    if (state.screen === 'request') return requestScreen(state);
    if (state.screen === 'report' && review.canReview(state)) return reportScreen(state);
    if (state.screen === 'history') return historyScreen(state);
    if (state.screen === 'deck') return teaching.deckScreen(state);
    if (state.screen === 'class') return classroom.classScreen(state);
    if (state.screen === 'deckPick') return teaching.pickScreen(state);
    if (state.screen === 'teachers' && review.isAdmin(state)) return teaching.teachersScreen(state);
    if (state.tab === 'classes') return classroom.classesScreen(state);
    if (state.tab === 'decks') return teaching.decksScreen(state);
    if (state.tab === 'review' && review.canReview(state)) return reviewScreen(state);
    if (state.tab === 'library') return libraryScreen(state);
    return store.isFirstVisit(state) ? welcome(state) : myCards(state);
  }

  function render(state) {
    // Tant qu'une confirmation est ouverte, le reste de la page ne répond pas.
    return '<div class="ecran"' + (state.confirm ? ' inert' : '') + '>' + screen(state) + '</div>'
      + (state.confirm ? dialog(state.confirm) : '');
  }

  return { similarNotice: similarNotice, render: render, livePreview: livePreview, results: results };
});

// Seul module qui touche au navigateur : événements, sauvegarde, partage et fichiers.
(function () {
  if (typeof document === 'undefined') return;

  var store = window.AtelierStore;
  var exchange = window.AtelierExchange;
  var views = window.AtelierViews;
  var texts = window.AtelierTexts;
  var appearance = window.AtelierAppearance;
  var STORAGE_KEY = 'atelier-bridgitte';
  // À part des fiches : ce choix ne concerne que cet appareil. Lue aussi par index.html.
  var APPEARANCE_KEY = 'atelier-bridgitte-apparence';
  // Le code écrit sur cet appareil. Il est revérifié à chaque ouverture : un code changé cesse de marcher.
  var CODE_KEY = 'atelier-bridgitte-code';
  // Dernière copie des fiches de Bridgitte, pour les consulter sans connexion.
  var LIBRARY_KEY = 'atelier-bridgitte-contenu';
  var LIBRARY_URL = 'https://gwathfauglith.github.io/bridgitte-contenu/contenu.json';
  var access = window.AtelierAccess;
  var library = window.AtelierLibrary;
  var proposals = window.AtelierProposals;
  var review = window.AtelierReview;
  var reports = window.AtelierReports;
  var batch = window.AtelierBatch;
  var merge = window.AtelierMerge;
  var decks = window.AtelierDecks;
  var classes = window.AtelierClasses;
  var teacher = window.AtelierTeacher;
  // Dernière copie des decks, et le code enseignant tapé sur cet appareil.
  var DECKS_KEY = 'atelier-bridgitte-decks';
  var TEACHER_KEY = 'atelier-bridgitte-enseignant';
  // Écrits à la main et gardés quand l'écran se redessine.
  var TYPED = ['theme-name', 'teacher-code', 'teacher-name'];
  var deviceIsDark = window.matchMedia('(prefers-color-scheme: dark)');

  var app = document.getElementById('app');
  var filePicker = document.getElementById('resume-file');
  var state;
  // Élément qui a ouvert la confirmation, pour lui rendre le focus.
  var opener = null;
  // Où l'on en était dans la liste avant d'ouvrir une fiche.
  var listScroll = 0;
  // { level, token, key } du code entré. Jamais dans l'état : il ne doit pas être sauvegardé.
  var session = null;
  // Un seul échange à la fois avec les propositions en ligne.
  var busy = false;
  // Retours à une version partis sans nouvelles : un renvoi garde le même identifiant. Clé : le texte de la demande.
  var restorations = new Map();
  // Copies en ligne déjà lues pour l'historique, par version.
  var contents = new Map();
  // { id, key, publicKey } de l'enseignant. Comme `session`, jamais dans l'état.
  var teacherSession = null;
  // Un seul envoi de decks à la fois ; `decksTries` : lectures faites depuis le dernier enregistrement.
  var decksBusy = false;
  var decksTries = 0;
  // Codes et prénoms partis sans nouvelles : un renvoi reprend la même demande.
  var attempts = new Map();
  var HISTORY_STEP = 10;
  var POLL_DELAY = 5000;
  var POLL_TRIES = 36;

  function load() {
    var saved = null;
    var available = true;
    try {
      saved = window.localStorage.getItem(STORAGE_KEY);
      window.localStorage.setItem(STORAGE_KEY + '-essai', '1');
      window.localStorage.removeItem(STORAGE_KEY + '-essai');
    } catch (error) {
      available = false;
    }
    state = store.restore(saved, {
      appThemes: window.AtelierThemes, access: { status: 'checking', level: null, error: null, typed: '' },
    });
    if (!available) state = store.update(state, { type: 'storageUnavailable' });
    state = store.update(state, { type: 'setAppearance', value: savedAppearance() });
  }

  function savedAppearance() {
    return appearance.restore(read(APPEARANCE_KEY));
  }

  function read(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  // `value` null efface. Refusé par le navigateur : ce sera à refaire à la prochaine visite.
  function write(key, value) {
    try {
      if (value === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, value);
    } catch (error) { /* rien à faire */ }
  }

  function applyTheme() {
    document.documentElement.dataset.theme = appearance.themeOf(state.appearance, deviceIsDark.matches);
  }

  function setAppearance(value) {
    dispatch({ type: 'setAppearance', value: value });
    applyTheme();
    write(APPEARANCE_KEY, value);
  }

  // Renvoie false quand la sauvegarde vient de devenir impossible.
  function save() {
    if (!state.storageAvailable) return true;
    try {
      window.localStorage.setItem(STORAGE_KEY, store.serialize(state));
      return true;
    } catch (error) {
      state = store.update(state, { type: 'storageUnavailable' });
      return false;
    }
  }

  // ----------------------------------------------------------------- dessin

  function screenKey(value) {
    if (value.screen === 'edit') return 'edit-' + value.editing.id + '-' + value.editing.step;
    if (value.access.status !== 'open' && value.screen !== 'settings') return 'access';
    if (value.screen === 'deck') return 'deck-' + value.teaching.shown;
    if (value.screen === 'class') return 'class-' + value.teaching.shownClass;
    if (value.screen === 'home' && value.tab !== 'mine') return value.tab;
    if (value.screen === 'home') return store.isFirstVisit(value) ? 'welcome' : 'home';
    return value.screen;
  }

  function describe(element) {
    if (!element || !app.contains(element)) return null;
    return {
      id: element.id,
      data: JSON.stringify(element.dataset),
      start: element.selectionStart,
      end: element.selectionEnd,
    };
  }

  function findEquivalent(mark) {
    return Array.prototype.find.call(app.querySelectorAll('button, input, select, textarea, summary'),
      function (element) {
        if (mark.id) return element.id === mark.id;
        return mark.data !== '{}' && JSON.stringify(element.dataset) === mark.data;
      });
  }

  function focusTitle() {
    var title = app.querySelector('[data-title]');
    if (title) title.focus({ preventScroll: true });
  }

  function restoreFocus(mark) {
    if (!mark) return;
    var target = findEquivalent(mark);
    if (!target || target.disabled) {
      focusTitle();
      return;
    }
    target.focus({ preventScroll: true });
    if (typeof mark.start === 'number' && target.setSelectionRange) {
      target.setSelectionRange(mark.start, mark.end);
    }
  }

  function draw(previous) {
    var changed = !previous || screenKey(previous) !== screenKey(state);
    var focused = describe(document.activeElement);
    var scroll = window.scrollY;
    var opened = Array.prototype.map.call(app.querySelectorAll('details[data-keep][open]'),
      function (details) { return details.dataset.keep; });
    var typed = TYPED.map(function (id) { return (document.getElementById(id) || { value: '' }).value; });

    app.innerHTML = views.render(state);

    if (changed) {
      window.scrollTo(0, 0);
      if (previous) focusTitle();
      return;
    }
    opened.forEach(function (name) {
      var details = app.querySelector('details[data-keep="' + name + '"]');
      if (details) details.open = true;
    });
    TYPED.forEach(function (id, index) {
      var input = document.getElementById(id);
      if (input) input.value = typed[index];
    });
    window.scrollTo(0, scroll);

    if (state.confirm) {
      if (!previous.confirm) opener = focused;
      app.querySelector('[data-action="cancel"]').focus({ preventScroll: true });
    } else {
      restoreFocus(previous.confirm ? opener : focused);
    }
  }

  function commit(next) {
    var previous = state;
    state = next;
    // Les copies suivent Bridgitte dès que l'une d'elles peut avoir changé : nouvelles fiches, réponse reçue, fiche quittée.
    if (next.library.cards !== previous.library.cards || next.proposals !== previous.proposals
      || (previous.editing && !next.editing)) state = merge.sync(next);
    save();
    draw(previous);
  }

  function dispatch(action) {
    commit(store.update(state, action));
  }

  // Après un refus, place le curseur dans la première case fautive.
  function focusError() {
    var input = app.querySelector('[aria-invalid="true"]');
    if (!input) return;
    input.focus({ preventScroll: true });
    input.scrollIntoView({ block: 'center' });
  }

  // ---------------------------------------------------------- code d'accès

  // `typed` : le code vient d'être écrit ; sinon, c'est celui que l'appareil a retenu.
  function enter(code, typed) {
    if (!window.AtelierAcces || !access.isSupported()) {
      dispatch({ type: 'accessRefused', closed: true });
      return;
    }
    if (!access.normalizeCode(code || '')) {
      dispatch({ type: 'accessRefused', error: typed ? texts.access.empty : null });
      if (typed) focusError();
      return;
    }
    dispatch({ type: 'accessChecking', typed: typed ? code : '' });
    access.open(window.AtelierAcces, code).then(function (opened) {
      if (opened === null) {
        dispatch({ type: 'accessRefused', error: texts.access.wrong, typed: typed ? code : '' });
        focusError();
        return;
      }
      if (typed) write(CODE_KEY, code);
      session = opened;
      dispatch({ type: 'accessOpened', level: opened.level });
      loadLibrary();
      refreshAnswers();
      loadReview();
      loadDecks();
    });
  }

  // -------------------------------------------------- fiches de Bridgitte

  function useLibrary(text) {
    var content = text && library.parse(text);
    if (content) quietly(store.update(state, { type: 'libraryLoaded', themes: content.themes, cards: content.cards }));
    return Boolean(content);
  }

  // Montre d'abord la dernière copie, puis la remplace si elle a changé.
  function loadLibrary() {
    var kept = read(LIBRARY_KEY);
    if (!useLibrary(kept)) dispatch({ type: 'libraryLoading' });
    window.fetch(LIBRARY_URL, { cache: 'no-cache' }).then(function (response) {
      if (!response.ok) throw new Error(String(response.status));
      return response.text();
    }).then(function (text) {
      if (text === kept) return;
      if (!useLibrary(text)) throw new Error('contenu inconnu');
      write(LIBRARY_KEY, text);
    }).catch(function () { dispatch({ type: 'libraryFailed' }); });
  }

  // ---------------------------------------------------------- propositions

  function remote() {
    return window.AtelierRemote.connect({
      token: session.token, fetch: function (url, options) { return window.fetch(url, options); },
    });
  }

  function newId() {
    return Array.from(window.crypto.getRandomValues(new Uint8Array(12)), function (byte) {
      return byte.toString(16).padStart(2, '0');
    }).join('');
  }

  function problem(error) {
    return texts.proposals[error.kind] || texts.proposals.failed;
  }

  function wait() { return new Promise(function (resolve) { window.setTimeout(resolve, POLL_DELAY); }); }

  function sendOne(proposal) {
    var text = proposals.message(state, proposal);
    return access.sign(session.key, text).then(function (signature) {
      return remote().send(proposal, proposals.title(proposal), access.seal(text, session.level, signature));
    }).then(function (result) {
      commit(result.answer ? proposals.applyAnswer(state, proposal.id, result.answer)
        : proposals.markSent(state, proposal.id, result.number));
    });
  }

  function step(n, total) { dispatch({ type: 'sendingStep', step: { n: n, total: total } }); }

  // Fait `send` pour chaque élément, l'un après l'autre. S'arrête au premier problème : le reste attend sur l'appareil.
  function oneByOne(list, send) {
    return list.reduce(function (previous, item, index) {
      return previous.then(function () { return send(item, index); });
    }, Promise.resolve());
  }

  // Demande de vérification : elle part seule, après ce qui est en cours.
  function sendCheck(id) {
    if (!session) return;
    if (busy) {
      window.setTimeout(function () { sendCheck(id); }, 300);
      return;
    }
    var proposal = state.proposals.find(function (other) { return other.id === id && other.status === 'toSend'; });
    if (!proposal) return;
    busy = true;
    sendOne(proposal).then(function () { finishSending(texts.check.sent, true); }, function (error) {
      finishSending(problem(error) + ' ' + texts.proposals.left, false);
    });
  }

  function sendAll() {
    if (busy || !session) return;
    busy = true;
    step(1, 1);
    var marked = toReread();
    // La version la plus récente de Bridgitte d'abord : ce qui part ne doit pas être refusé pour une ancienne copie.
    refreshLibrary().then(function () {
      var changed = Array.from(toReread()).some(function (id) { return !marked.has(id); });
      if (!changed) {
        sendPrepared();
        return;
      }
      dispatch({ type: 'goHome' });
      finishSending(texts.merge.stopped, false);
    });
  }

  // Fiches où des changements viennent d'être remis sur une autre version, ou qui attendent un choix.
  function toReread() {
    return new Set(state.cards.filter(function (card) { return card.aRelire || card.conflits; }).map(function (card) { return card.id; }));
  }

  function sendPrepared() {
    commit(proposals.prepare(state, { newId: newId, date: today() }));
    var waiting = proposals.toSend(state);
    (review.isAdmin(state) ? sendTogether() : oneByOne(waiting, function (proposal, index) {
      step(index + 1, waiting.length);
      return sendOne(proposal);
    })).then(function () {
      finishSending(plural(waiting.length, sentWords().sentOne, sentWords().sentMany), true);
      if (review.isAdmin(state)) followDirect(waiting.map(function (proposal) { return proposal.id; }));
    }, function (error) {
      finishSending(problem(error) + ' ' + texts.proposals.left, false);
    });
  }

  // Un lot dont la réponse s'est perdue : le retrouve, ou l'oublie s'il n'est jamais arrivé.
  function recoverLot(lot) {
    var mine = proposals.toSend(state).filter(function (proposal) { return proposal.lot === lot; });
    return remote().find({ id: lot, date: mine[0].date }).then(function (issue) {
      if (!issue) return commit(proposals.forgetLot(state, lot));
      mine.forEach(function (proposal) { commit(proposals.markSent(state, proposal.id, issue.number)); });
    });
  }

  // Modifications de l'administrateur : toutes dans une seule demande.
  function sendTogether() {
    var lots = Array.from(new Set(proposals.toSend(state).map(function (proposal) { return proposal.lot; }).filter(Boolean)));
    step(1, 1);
    return oneByOne(lots, recoverLot).then(function () {
      // Une proposition déjà en ligne se met à jour seule.
      return oneByOne(proposals.toSend(state).filter(function (proposal) { return proposal.number; }), sendOne);
    }).then(function () {
      var fresh = proposals.toSend(state);
      var parts = batch.split(fresh.map(function (proposal) { return JSON.parse(proposals.message(state, proposal)); }));
      return oneByOne(parts, function (items, index) {
        var id = newId();
        var ids = items.map(function (item) { return item.id; });
        var first = fresh.find(function (proposal) { return proposal.id === ids[0]; });
        step(index + 1, parts.length);
        commit(proposals.setLot(state, ids, id));
        return submit(id, batch.contentOf(state.author, today(), items), items.length === 1 ? proposals.title(first) : items.length + ' modifications')
          .then(function (result) {
            ids.forEach(function (one) { commit(proposals.markSent(state, one, result.number)); });
          });
      });
    });
  }

  function sentWords() { return review.isAdmin(state) ? texts.admin : texts.proposals; }

  // Modifications de l'administrateur : attend que GitHub les ait appliquées, puis relit Bridgitte.
  function followDirect(ids, tries) {
    var count = tries || 0;
    var mine = state.proposals.filter(function (proposal) { return ids.indexOf(proposal.id) >= 0; });
    var waiting = mine.some(function (proposal) { return proposal.status === 'pending'; });
    if (waiting && count < POLL_TRIES) {
      wait().then(refreshAnswers).then(function () { followDirect(ids, count + 1); });
      return;
    }
    if (waiting) return;
    followPublication(POLL_TRIES);
    // Refusée pour une ancienne copie : merge.js l'a remise dans les fiches à envoyer.
    if (mine.length < ids.length) {
      dispatch({ type: 'notifyProblem', message: texts.merge.stopped });
      return;
    }
    var refused = mine.some(function (proposal) { return proposal.status === 'refused'; });
    dispatch({ type: refused ? 'notifyProblem' : 'notifySuccess', message: refused ? texts.admin.refused : texts.admin.done });
  }

  function finishSending(message, success) {
    busy = false;
    dispatch({ type: 'sendingStep', step: null });
    if (success && state.screen === 'send') dispatch({ type: 'goHome' });
    dispatch({ type: success ? 'notifySuccess' : 'notifyProblem', message: message });
  }

  // Demande la réponse des propositions en attente. Sans connexion, on garde ce qu'on sait.
  function refreshAnswers() {
    if (busy || !session) return Promise.resolve();
    var waiting = state.proposals.filter(function (proposal) { return proposal.status === 'pending'; });
    if (waiting.length === 0) return Promise.resolve();
    busy = true;
    var source = remote();
    // Une seule lecture pour les propositions parties ensemble.
    var answers = new Map();
    return oneByOne(waiting, function (proposal) {
      if (!answers.has(proposal.number)) answers.set(proposal.number, source.read(proposal.number));
      return answers.get(proposal.number).then(function (answer) {
        var next = proposals.applyAnswer(state, proposal.id, batch.resultFor(answer, proposal.id));
        if (next !== state) commit(next);
      });
    }).catch(function () { /* à la prochaine ouverture */ }).then(function () { busy = false; });
  }

  function withdraw(id) {
    var proposal = state.proposals.find(function (other) { return other.id === id; });
    if (busy || !session || !proposal) return;
    busy = true;
    (proposal.lot ? recoverLot(proposal.lot).then(function () {
      return state.proposals.some(function (other) { return other.id === id && other.status === 'pending'; }) ? { answer: { status: 'pending' } } : {};
    }) : remote().withdraw(proposal)).then(function (result) {
      busy = false;
      commit(result.answer ? proposals.applyAnswer(state, id, result.answer) : proposals.remove(state, id));
      if (result.answer) dispatch({ type: 'notifyProblem', message: texts.proposals.answered });
      else dispatch({ type: 'notifySuccess', message: texts.proposals.withdrawn });
    }, function (error) {
      busy = false;
      dispatch({ type: 'notifyProblem', message: problem(error) });
    });
  }

  function shownCard(id) {
    return state.library.cards.find(function (card) { return card.id === id; });
  }

  // -------------------------------------------------- relire, historique

  // Dernière version de Bridgitte, sans attendre le cache du site. Sans connexion, on garde ce qu'on a.
  function refreshLibrary() {
    if (!session) return Promise.resolve();
    return remote().content().then(function (text) {
      if (text !== read(LIBRARY_KEY) && useLibrary(text)) write(LIBRARY_KEY, text);
    }).catch(function () { /* la copie du site suffit */ });
  }

  // Un changement accepté met encore un moment à être publié : relit Bridgitte jusqu'à ce qu'elle change.
  function followPublication(tries) {
    var before = read(LIBRARY_KEY);
    wait().then(refreshLibrary).then(function () {
      if (read(LIBRARY_KEY) === before) {
        if (tries > 1) followPublication(tries - 1);
      } else if (state.screen === 'history') loadHistory(state.history.versions.length);
    });
  }

  // Une réponse reçue plus tard ne doit pas effacer le message affiché.
  function quietly(next) { commit(Object.assign({}, next, { message: state.message, success: state.success })); }

  function setReview(changes) { quietly(review.changeReview(state, changes)); }

  // Une panne des signalements ne gêne pas les propositions.
  function loadReports() {
    if (!session || !review.canReview(state) || state.reports.busy) return;
    remote().reports().then(function (issues) {
      // Ouverte entre-temps : ses détails seraient perdus.
      if (session && state.screen !== 'report') quietly(reports.change(state, { status: 'ready', items: reports.toItems(issues) }));
    }, function () {
      if (session && state.screen !== 'report') quietly(reports.change(state, { status: 'failed', items: [] }));
    });
  }

  function showReport(ref) {
    commit(reports.open(state, ref));
    var item = reports.shownItem(state);
    if (!item || item.details) return;
    Promise.all(item.numbers.map(function (number) { return remote().reportNotes(number); })).then(function (bodies) {
      quietly(reports.detail(state, ref, [].concat.apply([], bodies)));
    }, function (error) { dispatch({ type: 'notifyProblem', message: problem(error) }); });
  }

  // `settled` : réglé ; sinon, sans suite.
  function closeReport(settled) {
    var item = reports.shownItem(state);
    if (!item || state.reports.busy || !session) return;
    quietly(reports.change(state, { busy: true }));
    oneByOne(item.numbers, function (number) { return remote().closeReport(number, settled); }).then(function () {
      commit(reports.close(state, item.ref));
      if (state.screen === 'report') dispatch({ type: 'setTab', tab: 'review' });
      dispatch({ type: 'notifySuccess', message: texts.reports.settled });
    }, function (error) {
      quietly(reports.change(state, { busy: false }));
      dispatch({ type: 'notifyProblem', message: problem(error) });
    });
  }

  function loadReview() {
    loadReports();
    if (!session || !review.canReview(state)) return Promise.resolve();
    if (state.review.busy) return Promise.resolve();
    if (state.review.status !== 'ready') setReview({ status: 'loading' });
    return Promise.all([remote().list(), refreshLibrary()]).then(function (results) {
      if (state.review.busy) return;
      setReview({ status: 'ready', items: review.toItems(results[0], state.access.level) });
      var settled = review.settle(state);
      quietly(settled);
      if (settled.message) dispatch({ type: 'notifyProblem', message: settled.message });
    }, function () { setReview({ status: 'failed' }); });
  }

  // Signe et envoie une demande : { number }, ou { answer } si elle a déjà reçu une réponse.
  function submit(id, content, title) {
    var text = JSON.stringify(Object.assign({ id: id }, content));
    return access.sign(session.key, text).then(function (signature) {
      return remote().send({ id: id, date: content.date, number: null }, title, access.seal(text, session.level, signature));
    });
  }

  // Envoie une demande. Donne une fonction qui attend son résultat : { status, reply }.
  function post(id, content, title) {
    function follow(number, tries) {
      return remote().read(number).then(function (result) {
        if (result.status !== 'pending' || tries >= POLL_TRIES) return result;
        return wait().then(function () { return follow(number, tries + 1); });
      });
    }
    return submit(id, content, title).then(function (result) {
      return function () { return result.answer ? Promise.resolve(result.answer) : follow(result.number, 0); };
    });
  }

  // Retour à une version. `done` : message si c'est appliqué.
  function askAndTell(content, title, done) {
    if (state.review.busy || !session) return;
    setReview({ busy: true });
    var key = JSON.stringify(content);
    if (!restorations.has(key)) restorations.set(key, newId());
    post(restorations.get(key), content, title).then(function (follow) { return follow(); }).then(function (result) {
      if (result.status !== 'pending') restorations.delete(key);
      setReview({ busy: false });
      if (result.status === 'accepted') followPublication(POLL_TRIES);
      if (result.status === 'accepted') return { type: 'notifySuccess', message: done };
      return { type: 'notifyProblem', message: result.status === 'pending' ? texts.review.slow : result.reply || texts.proposals.failed };
    }, function (error) {
      setReview({ busy: false });
      return { type: 'notifyProblem', message: problem(error) };
    }).then(function (notice) {
      return loadReview().then(function () { dispatch(notice); });
    });
  }

  // Répond, puis redonne le focus à la proposition dans la liste.
  function note(next) {
    var number = state.review.shown;
    commit(next);
    var button = app.querySelector('[data-action="showRequest"][data-number="' + number + '"]');
    if (button) button.focus();
  }

  function plural(count, one, many) { return count === 1 ? one : many.replace('{n}', count); }

  // Envoie toutes les réponses notées, puis attend leurs résultats. S'arrête au premier problème : le reste est gardé.
  function confirmAnswers() {
    if (state.review.busy || !session) return;
    var t = texts.review;
    var list = state.decisions.map(function (decision) {
      return { decision: decision, item: state.review.items.find(function (item) { return item.number === decision.number; }) };
    }).filter(function (entry) { return entry.item; });
    var results = [];
    setReview({ busy: true, returned: {} });
    // Chaque réponse garde son identifiant : renvoyée après une coupure, elle ne compte pas deux fois.
    var lots = batch.split(list.map(function (entry) {
      return Object.assign({ id: entry.decision.id }, review.answer(state, entry.item, entry.decision, today()));
    })).map(function (items) {
      return { items: items, entries: list.filter(function (entry) { return items.some(function (item) { return item.id === entry.decision.id; }); }) };
    });
    oneByOne(lots, function (lot, index) {
      setReview({ sending: { n: index + 1, total: lots.length } });
      var title = lot.items.length > 1 ? lot.items.length + ' réponses' : lot.items[0].type === 'accord' ? 'Accord' : 'Refus';
      return post(newId(), batch.contentOf(state.author, today(), lot.items), title).then(function (follow) { lot.follow = follow; });
    }).then(function () { return null; }, function (error) { return error; }).then(function (failure) {
      setReview({ sending: null });
      // Les résultats de ce qui est parti, même si la suite a échoué.
      return oneByOne(lots.filter(function (lot) { return lot.follow; }), function (lot) {
        return lot.follow().then(function (answer) {
          lot.entries.forEach(function (entry) {
            var result = batch.resultFor(answer, entry.decision.id);
            results.push(result.status);
            if (result.status === 'pending') return;
            var applied = result.status === 'accepted';
            quietly(review.finish(state, entry.item.number, applied ? null : result.reply || texts.proposals.failed));
            if (applied && entry.decision.accepted) results.published = true;
          });
        });
      }).then(function () { return failure; }, function (error) { return error; });
    }).then(function (failure) {
      function count(status) { return results.filter(function (other) { return other === status; }).length; }
      var applied = count('accepted');
      var returned = results.length - applied - count('pending');
      var parts = [];
      if (applied > 0) parts.push(plural(applied, t.doneOne, t.doneMany));
      if (returned > 0) parts.push(plural(returned, t.returnedOne, t.returnedMany));
      if (count('pending') > 0) parts.push(t.slow);
      if (failure) parts.push(problem(failure), t.kept);
      setReview({ busy: false });
      if (results.published) followPublication(POLL_TRIES);
      dispatch({ type: applied === list.length ? 'notifySuccess' : 'notifyProblem', message: parts.join(' ') });
      if (returned > 0) refreshLibrary();
    });
  }

  function contentOf(commitId) {
    if (contents.has(commitId)) return Promise.resolve(contents.get(commitId));
    return remote().content(commitId).then(function (text) {
      contents.set(commitId, library.parse(text));
      return contents.get(commitId);
    });
  }

  function loadHistory(count) {
    var shown = Math.max(count || 0, HISTORY_STEP);
    var versions;
    remote().commits().then(function (commits) {
      versions = review.toVersions(commits);
      return Promise.all(versions.slice(0, shown + 1).map(function (entry) { return contentOf(entry.commit); }));
    }).then(function (found) {
      quietly(store.update(state, { type: 'historyChanged', changes: {
        status: 'ready', more: versions.length > shown,
        versions: versions.slice(0, shown).map(function (entry, index) {
          var both = found[index] && found[index + 1];
          return { version: entry.version, date: entry.date, difference: both ? review.difference(found[index + 1], found[index]) : null };
        }),
      } }));
    }).catch(function () { quietly(store.update(state, { type: 'historyChanged', changes: { status: 'failed' } })); });
  }

  // ------------------------------------------------- decks et enseignants

  function setTeaching(changes) { quietly(decks.setTeaching(state, changes)); }

  function useDecks(text, fresh) {
    var found = text ? window.AtelierDeckRules.parse(text) : { teachers: [], decks: [], classes: [] };
    if (!found) return;
    quietly(classes.receive(decks.receive(state, found, fresh), found));
    readClasses();
    if (!review.isAdmin(state)) return;
    Promise.all(found.teachers.map(function (one) { return teacher.show(one.nom, session.key); })).then(function (names) {
      setTeaching({ names: Object.fromEntries(names.map(function (name, index) { return [found.teachers[index].id, name]; })) });
    });
  }

  // Lit le nom et le code de mes classes.
  function readClasses() {
    if (!teacherSession) return Promise.resolve();
    var mine = state.teaching.classes.filter(function (item) { return classes.isMine(state, item) && !item.lu; });
    return Promise.all(mine.map(function (item) { return teacher.showClass(item.prive, teacherSession.secret); })).then(function (found) {
      quietly(classes.reveal(state, Object.fromEntries(found.map(function (names, index) {
        return [mine[index].id, Object.assign({ version: mine[index].version }, names)];
      }))));
    });
  }

  function publicKeyOf(id) {
    var found = state.teaching.teachers.find(function (one) { return one.id === id; });
    return found ? JSON.stringify(found.clePublique) : null;
  }

  // Relit les decks et les fiches ensemble. Une erreur n'efface rien.
  function refreshDecks() {
    return Promise.all([remote().decks(), refreshLibrary()]).then(function (results) {
      write(DECKS_KEY, results[0]);
      useDecks(results[0], true);
      if (teacherSession && publicKeyOf(teacherSession.id) !== teacherSession.publicKey) leaveTeacher(texts.teachers.changed);
    });
  }

  function enterKeptCode() {
    var code = read(TEACHER_KEY);
    return code && session && !teacherSession ? enterTeacher(code, false) : Promise.resolve();
  }

  function loadDecks() {
    var kept = read(DECKS_KEY);
    if (kept) useDecks(kept, false);
    setTeaching({ waiting: Boolean(read(TEACHER_KEY)) });
    // D'abord avec la copie gardée, sans attendre le réseau ; puis, si besoin, avec la liste à jour.
    (kept ? enterKeptCode() : Promise.resolve()).then(refreshDecks).catch(function () { /* la copie gardée suffit */ })
      .then(enterKeptCode).catch(function () { /* code à retaper */ }).then(function () {
        setTeaching({ waiting: false });
        runDecks();
      });
  }

  // `error` : pourquoi le code ne marche plus, ou null si la personne l'oublie d'elle-même.
  function leaveTeacher(error) {
    write(TEACHER_KEY, null);
    teacherSession = null;
    quietly(decks.setTeaching(state, { me: null, waiting: false, code: { checking: false, error: error } }));
    if (error) dispatch({ type: 'notifyProblem', message: error });
  }

  // `typed` : le code vient d'être écrit ; sinon, c'est celui que l'appareil a retenu.
  function enterTeacher(code, typed) {
    function refuse(error) {
      setTeaching({ code: { checking: false, error: error } });
      if (typed) focusError();
    }
    if (!access.normalizeCode(code)) {
      refuse(texts.teachers.empty);
      return Promise.resolve();
    }
    setTeaching({ code: { checking: true, error: null } });
    var known;
    // Un code tout neuf n'est pas forcément dans la copie gardée.
    return (typed ? refreshDecks().catch(function () { /* on essaie avec ce qu'on a */ }) : Promise.resolve()).then(function () {
      known = state.teaching.teachers;
      return teacher.open(code, known);
    }).then(function (opened) {
      // La liste a pu changer pendant la vérification : ce code n'est peut-être plus le bon.
      if (opened && publicKeyOf(opened.id) !== JSON.stringify(known.find(function (one) { return one.id === opened.id; }).clePublique)) {
        return enterTeacher(code, typed);
      }
      if (opened === null) {
        if (typed) refuse(state.teaching.status === 'ready' ? texts.teachers.wrong : texts.teachers.unread);
        else if (state.teaching.status === 'ready') leaveTeacher(texts.teachers.changed);
        else setTeaching({ code: { checking: false, error: null } });
        return;
      }
      teacherSession = { id: opened.id, key: opened.key, secret: opened.secret, publicKey: publicKeyOf(opened.id) };
      if (typed) write(TEACHER_KEY, code);
      setTeaching({ me: opened.id, code: { checking: false, error: null } });
      readClasses();
      if (typed) dispatch({ type: 'notifySuccess', message: texts.teachers.welcome });
    });
  }

  // Decks puis classes : une classe peut utiliser un deck envoyé juste avant.
  // `content` : promesse du texte à signer.
  var SENT = [
    { logic: decks, type: 'deck', title: 'Deck', words: texts.decks, content: function (deck) { return Promise.resolve(decks.content(deck)); } },
    { logic: classes, type: 'classe', title: 'Classe', words: texts.classes, content: function (item) {
      if (item.supprime) return Promise.resolve(classes.content(item));
      return Promise.all([teacher.classMark(item.code), teacher.hideClass({ nom: item.nom, code: item.code }, teacherSession.secret)]).then(function (made) {
        return classes.content(item, { marque: made[0], prive: made[1] });
      });
    } },
  ];

  function countSent(steps) {
    return SENT.reduce(function (sum, kind) {
      return sum + steps.reduce(function (n, step) { return n + kind.logic[step](state).length; }, 0);
    }, 0);
  }

  function sendItem(kind, item) {
    return kind.content(item).then(function (signed) {
      return access.sign(teacherSession.key, signed).then(function (proof) {
        return submit(item.demande, { type: kind.type, date: item.date, contenu: signed, preuve: proof }, kind.title);
      });
    }).then(function (result) {
      quietly(kind.logic.markSent(state, item.id, result.number || null));
      if (result.answer) tellItem(kind, item, result.answer);
    });
  }

  function tellItem(kind, item, answer) {
    if (answer.status === 'pending') return;
    commit(kind.logic.applyAnswer(state, item.id, answer));
    var accepted = answer.status === 'accepted';
    dispatch({
      type: accepted ? 'notifySuccess' : 'notifyProblem',
      message: accepted ? (item.supprime ? kind.words.removed : kind.words.saved) : answer.reply || texts.proposals.failed,
    });
  }

  // Envoie les decks et les classes prêts, puis suit leur réponse et leur publication.
  function runDecks() {
    decksTries = 0;
    if (decksBusy) return;
    decksBusy = true;
    decksRound().then(function () { decksBusy = false; }, function (error) {
      decksBusy = false;
      var left = SENT.find(function (kind) { return kind.logic.toSend(state).length > 0; });
      if (session && left) dispatch({ type: 'notifyProblem', message: problem(error) + ' ' + left.words.left });
    });
  }

  function decksRound() {
    if (!session || !teacherSession) return Promise.resolve();
    return oneByOne(SENT, function (kind) {
      return oneByOne(kind.logic.toSend(state), function (item) { return sendItem(kind, item); });
    }).then(function () {
      return oneByOne(SENT, function (kind) {
        return oneByOne(kind.logic.pending(state), function (item) {
          return remote().read(item.number).then(function (answer) { tellItem(kind, item, answer); });
        });
      });
    }).then(function () {
      if (countSent(['accepted']) > 0) return refreshDecks();
    }).then(function () {
      if (countSent(['toSend', 'pending', 'accepted']) === 0 || decksTries >= POLL_TRIES) return;
      decksTries += 1;
      return wait().then(decksRound);
    });
  }

  // Enregistre le deck ou la classe ouverts.
  function saveShown(kind) {
    commit(kind.logic.save(state, { id: newId(), date: today() }));
    if (Object.keys(state.errors).length > 0) focusError();
    if (kind.logic.toSend(state).length === 0) return;
    dispatch({ type: 'notifySuccess', message: kind.words.sending });
    runDecks();
  }

  function eraseMine(kind, id) {
    commit(kind.logic.erase(state, id, { id: newId(), date: today() }));
    runDecks();
  }

  // Demande de l'administrateur : vrai si elle est appliquée. `isOnline` : la copie en ligne en tient compte.
  function manage(key, prepare, title, isOnline) {
    if (state.teaching.busy || !session) return Promise.resolve(false);
    setTeaching({ busy: true });
    return Promise.resolve(attempts.get(key) || prepare()).then(function (attempt) {
      attempts.set(key, attempt);
      return post(attempt.id, Object.assign({ date: attempt.date }, attempt.content), title);
    }).then(function (follow) { return follow(); }).then(function (result) {
      setTeaching({ busy: false });
      if (result.status === 'pending') {
        dispatch({ type: 'notifyProblem', message: texts.review.slow });
        return false;
      }
      var attempt = attempts.get(key);
      attempts.delete(key);
      if (result.status !== 'accepted') {
        dispatch({ type: 'notifyProblem', message: result.reply || texts.proposals.failed });
        return false;
      }
      followDecks(isOnline, POLL_TRIES);
      return attempt;
    }).catch(function (error) {
      setTeaching({ busy: false });
      dispatch({ type: 'notifyProblem', message: problem(error) });
      return false;
    });
  }

  function followDecks(isOnline, tries) {
    if (!session) return;
    refreshDecks().catch(function () { /* au prochain essai */ }).then(function () {
      if (!isOnline() && tries > 1) wait().then(function () { followDecks(isOnline, tries - 1); });
    });
  }

  function attempt(content, more) { return Object.assign({ id: newId(), date: today(), content: content }, more); }

  // Le secret actuel de quelqu'un, pour que son nouveau code lise encore ses classes. Rien si son code n'a pas été gardé.
  function secretOf(id) {
    var found = state.teaching.teachers.find(function (one) { return one.id === id; });
    if (!found) return Promise.resolve(undefined);
    return teacher.show(found.code, session.key).then(function (code) { return code ? teacher.open(code, [found]) : null; })
      .then(function (opened) { return opened ? opened.secret : undefined; });
  }

  // Nouvel enseignant (`id` null) ou nouveau code pour quelqu'un.
  function giveCode(id, name) {
    var mark;
    return manage((id || 'nouveau') + ':' + name, function () {
      var code = teacher.draw(window.AtelierWords);
      return secretOf(id).then(function (secret) {
        return Promise.all([teacher.create(code, undefined, secret), teacher.hide(code, session.key), id ? null : teacher.hide(name, session.key)]);
      }).then(function (made) {
        var record = Object.assign({ id: id || newId() }, made[0], { code: made[1] }, made[2] ? { nom: made[2] } : {});
        return attempt({ type: 'enseignant', enseignant: record }, { code: code });
      });
    }, 'Enseignant', function () { return state.teaching.teachers.some(function (one) { return one.marque === mark; }); }).then(function (done) {
      if (!done) return false;
      mark = done.content.enseignant.marque;
      setTeaching({ issued: { name: name, code: done.code }, revealed: null });
      window.scrollTo(0, 0);
      return true;
    });
  }

  function saveTeacher() {
    var input = app.querySelector('#teacher-name');
    var name = input.value.trim();
    var id = state.teaching.renaming;
    if (name === '') {
      dispatch({ type: 'setErrors', errors: { teacherName: texts.teachers.nameNeeded } });
      focusError();
      return;
    }
    dispatch({ type: 'setErrors', errors: {} });
    function clear() {
      var box = app.querySelector('#teacher-name');
      if (box) box.value = '';
    }
    if (!id) {
      giveCode(null, name).then(function (done) { if (done) clear(); });
      return;
    }
    manage('prenom:' + id + ':' + name, function () {
      return teacher.hide(name, session.key).then(function (hidden) { return attempt({ type: 'enseignant', enseignant: { id: id, nom: hidden } }); });
    }, 'Enseignant', function () { return state.teaching.names[id] === name; }).then(function (done) {
      if (!done) return;
      clear();
      setTeaching({ renaming: null });
      dispatch({ type: 'notifySuccess', message: texts.teachers.renamed });
    });
  }

  function removeOnline(type, field, id, done) {
    var content = { type: type };
    content[field] = id;
    var list = field === 'deck' ? 'online' : 'teachers';
    manage(type + ':' + id, function () { return attempt(content); }, field === 'deck' ? 'Deck' : 'Enseignant', function () {
      return !state.teaching[list].some(function (one) { return one.id === id; });
    }).then(function (applied) { if (applied) dispatch({ type: 'notifySuccess', message: done }); });
  }

  // Confirmations des decks et des enseignants. Faux si `asked` est autre chose.
  function confirmTeaching(asked) {
    if (['deck', 'class', 'classCode', 'teacher', 'teacherCode'].indexOf(asked.type) < 0) return false;
    dispatch({ type: 'cancel' });
    if (asked.type === 'teacherCode') giveCode(asked.id, asked.nom);
    else if (asked.type === 'teacher') removeOnline('retrait-enseignant', 'enseignant', asked.id, texts.teachers.removed);
    else if (asked.type === 'class') eraseMine(SENT[1], asked.id);
    else if (asked.type === 'classCode') changeClassCode();
    else if (!asked.mine) removeOnline('retrait-deck', 'deck', asked.id, texts.decks.removed);
    else eraseMine(SENT[0], asked.id);
    return true;
  }

  function changeClassCode() {
    commit(classes.changeCode(state, teacher.drawClassCode()));
    focusOn('[data-action="askClassCode"]');
  }

  function askTeacher(type) {
    return function (data) {
      var found = state.teaching.teachers.find(function (one) { return one.id === data.id; });
      dispatch({ type: 'ask', confirm: {
        type: type, id: data.id, nom: state.teaching.names[data.id] || texts.teachers.unreadable,
        classes: classes.countOf(state, data.id), lost: !found || !found.code,
      } });
    };
  }

  function focusOn(selector) {
    var target = app.querySelector(selector);
    if (target) target.focus();
  }

  // Montre le code d'un enseignant dans sa ligne ; '' s'il n'a pas été gardé ou n'est plus lisible.
  function showCode(id) {
    var found = state.teaching.teachers.find(function (one) { return one.id === id; });
    if (!found || !session) return;
    teacher.show(found.code, session.key).then(function (code) {
      setTeaching({ revealed: { id: id, code: code } });
      focusOn('[data-action="hideCode"]');
    });
  }

  function copyCode(data) {
    function failed() { dispatch({ type: 'notifyProblem', message: texts.teachers.notCopied }); }
    if (!window.navigator.clipboard) {
      failed();
      return;
    }
    window.navigator.clipboard.writeText(data.code).then(function () {
      dispatch({ type: 'notifySuccess', message: texts.teachers.copied });
    }, failed);
  }

  // ----------------------------------------------------------------- envoi

  function today() {
    var now = new Date();
    function two(value) { return String(value).padStart(2, '0'); }
    return now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate());
  }

  function random() {
    return window.crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
  }

  function asFile(file) {
    return new File([file.content], file.name, { type: 'text/plain' });
  }

  function canShare() {
    try {
      return typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
        && navigator.canShare({ files: [asFile({ content: 'essai', name: 'essai.txt' })] });
    } catch (error) {
      return false;
    }
  }

  function saveFile(file) {
    var url = URL.createObjectURL(file.content instanceof Blob ? file.content : new Blob([file.content], { type: 'text/plain;charset=utf-8' }));
    var link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Laisse au navigateur le temps de lire le fichier.
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  function download() {
    var file = exchange.buildFile(state, state.send.date);
    saveFile(file);
    dispatch({ type: 'notifySuccess', message: texts.send.downloaded.replace('{name}', file.name) });
  }

  // Diaporama d'un deck, fabriqué sur l'appareil : rien n'est envoyé.
  function makeSlides(id, printed) {
    var t = texts.slides;
    var deck = decks.find(state, id);
    dispatch({ type: 'cancel' });
    if (!deck) return;
    var cards = deck.fiches.map(function (one) {
      return state.library.cards.find(function (card) { return card.id === one; });
    }).filter(Boolean);
    var lost = deck.fiches.length - cards.length;
    dispatch({ type: 'notifySuccess', message: t.making });
    Promise.resolve().then(function () { return window.AtelierPptx.build(deck.nom, cards, { printed: printed }); }).then(function (file) {
      saveFile(file);
      dispatch({ type: 'notifySuccess', message: (lost > 0 ? t.doneSome.replace('{n}', lost) : t.done).replace('{name}', function () { return file.name; }) });
    }).catch(function () { dispatch({ type: 'notifyProblem', message: t.failed }); });
  }

  function downloadBase() {
    var name = 'fiches-de-bridgitte-' + today() + '.json';
    refreshLibrary().then(function () {
      saveFile({ name: name, content: read(LIBRARY_KEY) || '' });
      dispatch({ type: 'notifySuccess', message: texts.history.downloaded.replace('{name}', name) });
    });
  }

  function share() {
    var file = exchange.buildFile(state, state.send.date);
    var failed = function (error) {
      // La personne a refermé le menu de partage : ce n'est pas une erreur.
      if (!error || error.name !== 'AbortError') download();
    };
    try {
      navigator.share({ files: [asFile(file)] }).catch(failed);
    } catch (error) {
      failed(error);
    }
  }

  // ------------------------------------------------------------- événements

  var clicks = {
    newCard: function () {
      dispatch({ type: 'newCard', random: random });
      focusError();
    },
    next: function () {
      dispatch({ type: 'next' });
      focusError();
    },
    editCard: function (data) { dispatch({ type: 'editCard', id: data.id }); },
    duplicateCard: function (data) { dispatch({ type: 'duplicateCard', id: data.id, random: random }); },
    openConflict: function (data) { commit(merge.open(state, data.id)); },
    chooseVersion: function (data) { commit(merge.choose(state, data.field, data.side)); },
    askThemeRemoval: function (data) { dispatch({ type: 'askThemeRemoval', id: data.id }); },
    askDelete: function (data) { dispatch({ type: 'askDelete', id: data.id }); },
    setAppearance: function (data) { setAppearance(data.value); },
    openSend: function () { dispatch({ type: 'openSend', date: today(), canShare: canShare() }); },
    setDifficulty: function (data) { dispatch({ type: 'setDifficulty', value: Number(data.value) }); },
    toggleTheme: function (data) { dispatch({ type: 'toggleTheme', id: data.id }); },
    proposeTheme: function () {
      var input = app.querySelector('#theme-name');
      var name = input.value;
      input.value = '';
      dispatch({ type: 'proposeTheme', name: name });
    },
    setPart: function (data) { dispatch({ type: 'setPart', part: data.part }); },
    setSeat: function (data) { dispatch({ type: 'setSeat', seat: data.seat }); },
    toggleCard: function (data) { dispatch({ type: 'toggleCard', card: data.card }); },
    playCard: function (data) { dispatch({ type: 'playCard', card: data.card }); },
    setDealer: function (data) { dispatch({ type: 'setDealer', value: data.value }); },
    setVulnerability: function (data) { dispatch({ type: 'setVulnerability', value: data.value }); },
    setPlayer: function (data) { dispatch({ type: 'setPlayer', value: data.value }); },
    togglePoints: function () { dispatch({ type: 'togglePoints' }); },
    bid: function (data) { dispatch({ type: 'bid', bid: data.bid }); },
    turnTable: function () {
      dispatch({ type: 'turnTable' });
      // Le rappel des textes à relire est en haut de la page.
      if (app.querySelector('[data-action="seatsChecked"]')) window.scrollTo(0, 0);
    },
    addWrong: function () {
      dispatch({ type: 'addWrong' });
      var boxes = app.querySelectorAll('[data-action="setWrong"][data-field="texte"]');
      boxes[boxes.length - 1].focus();
    },
    removeWrong: function (data) { dispatch({ type: 'removeWrong', index: Number(data.index) }); },
    enterCode: function () { enter(app.querySelector('#code').value, true); },
    forgetCode: function () {
      write(CODE_KEY, null);
      session = null;
      teacherSession = null;
      setTeaching({ me: null, waiting: false, names: {}, issued: null, revealed: null });
      dispatch({ type: 'accessRefused' });
    },
    setTab: function (data) {
      dispatch({ type: 'setTab', tab: data.tab });
      if (data.tab === 'mine') refreshAnswers();
      if (data.tab === 'review') loadReview();
      if (data.tab === 'decks' || data.tab === 'classes') refreshDecks().catch(function () { /* on garde ce qu'on a */ }).then(runDecks);
    },
    loadReview: loadReview,
    showRequest: function (data) {
      commit(review.open(state, Number(data.number)));
    },
    showReport: function (data) { showReport(data.ref); },
    settleReport: function () { closeReport(true); },
    dismissReport: function () { closeReport(false); },
    closeRequest: function () { dispatch({ type: 'setTab', tab: 'review' }); },
    correct: function () { commit(review.correct(state)); },
    askDropCorrection: function (data) { dispatch({ type: 'ask', confirm: { type: 'correction', number: Number(data.number) } }); },
    accept: function () { note(review.decide(state, true, newId())); },
    refuse: function () { note(review.decide(state, false, newId())); },
    undecide: function () { note(review.undecide(state)); },
    confirmAnswers: confirmAnswers,
    openHistory: function () {
      dispatch({ type: 'openHistory' });
      loadHistory(state.history.versions.length);
    },
    moreHistory: function () { loadHistory(state.history.versions.length + HISTORY_STEP); },
    askRestore: function (data) { dispatch({ type: 'askRestore', version: data.version, date: data.date }); },
    downloadBase: downloadBase,
    newDeck: function () {
      commit(decks.create(state, newId()));
      focusOn('#deck-name');
    },
    openDeck: function (data) { commit(decks.open(state, data.id)); },
    copyDeck: function (data) {
      commit(decks.copy(state, data.id, newId()));
      focusOn('#deck-name');
    },
    closeDeck: function () { commit(decks.close(state)); },
    saveDeck: function () { saveShown(SENT[0]); },
    resendDecks: runDecks,
    askSlides: function (data) { dispatch({ type: 'ask', confirm: { type: 'slides', id: data.id } }); },
    makeSlides: function (data) { makeSlides(state.confirm.id, data.kind === 'paper'); },
    settleDeck: function (data) { commit(decks.settleConflict(state, data.side)); },
    askDeckRemoval: function (data) {
      var deck = decks.find(state, data.id);
      if (!deck) return;
      var mine = decks.isMine(state, deck);
      dispatch({ type: 'ask', confirm: {
        type: 'deck', id: deck.id, nom: deck.nom.trim() || texts.decks.unnamed, mine: mine, classes: (mine ? classes.countMine : classes.countAll)(state, deck.id),
      } });
    },
    newClass: function () {
      commit(classes.create(state, newId(), teacher.drawClassCode()));
      focusOn('#class-name');
    },
    openClass: function (data) { commit(classes.open(state, data.id)); },
    closeClass: function () { commit(classes.close(state)); },
    saveClass: function () { saveShown(SENT[1]); },
    settleClass: function (data) { commit(classes.settleConflict(state, data.side)); },
    askClassRemoval: function (data) {
      var item = classes.find(state, data.id);
      if (item) dispatch({ type: 'ask', confirm: { type: 'class', id: item.id, nom: item.nom.trim() || texts.classes.unnamed } });
    },
    askClassCode: function () {
      var item = classes.shown(state);
      // Un code que personne n'a encore reçu se change sans question.
      if (!item || !item.code || item.depuis === 0) changeClassCode();
      else dispatch({ type: 'ask', confirm: { type: 'classCode' } });
    },
    addDeck: function (data) {
      commit(classes.add(state, [data.id]));
      focusOn('[data-action="placeDeck"][data-id="' + data.id + '"]');
    },
    removeDeck: function (data) {
      commit(classes.remove(state, data.id));
      focusOn('[data-action="addDeck"][data-id="' + data.id + '"]');
    },
    moveDeck: function (data) {
      var place = classes.deckIds(state, classes.shown(state)).indexOf(data.id) + 1;
      commit(classes.move(state, data.id, place + Number(data.step)));
      if (!document.activeElement || document.activeElement.dataset.id !== data.id) focusOn('[data-action="placeDeck"][data-id="' + data.id + '"]');
    },
    moveCard: function (data) {
      var place = decks.cardIds(state, decks.find(state, state.teaching.shown)).indexOf(data.id) + 1;
      commit(decks.move(state, data.id, place + Number(data.step)));
      // Arrivée au bout, le bouton ne répond plus : on reste sur la même fiche.
      if (!document.activeElement || document.activeElement.dataset.id !== data.id) focusOn('[data-action="placeCard"][data-id="' + data.id + '"]');
    },
    removeCard: function (data) { commit(decks.remove(state, data.id)); },
    pickCard: function (data) {
      var deck = decks.find(state, state.teaching.shown);
      commit(deck && deck.fiches.indexOf(data.id) >= 0 ? decks.remove(state, data.id) : decks.add(state, [data.id]));
    },
    addAllCards: function () {
      commit(decks.add(state, library.search(state.library.cards, state.library).map(function (card) { return card.id; })));
    },
    enterTeacher: function () { enterTeacher(app.querySelector('#teacher-code').value, true); },
    forgetTeacher: function () { leaveTeacher(null); },
    openTeachers: function () {
      dispatch({ type: 'openTeachers' });
      refreshDecks().catch(function () { /* on garde ce qu'on a */ });
    },
    saveTeacher: saveTeacher,
    renameTeacher: function (data) {
      setTeaching({ renaming: data.id });
      focusOn('#teacher-name');
    },
    stopRenaming: function () { setTeaching({ renaming: null }); },
    askNewCode: askTeacher('teacherCode'),
    askTeacherRemoval: askTeacher('teacher'),
    showCode: function (data) { showCode(data.id); },
    hideCode: function (data) {
      setTeaching({ revealed: null });
      focusOn('[data-action="showCode"][data-id="' + data.id + '"]');
    },
    copyCode: copyCode,
    codeNoted: function () { setTeaching({ issued: null }); },
    confirm: function () {
      var asked = state.confirm;
      if (confirmTeaching(asked)) return;
      if (asked.type !== 'restore' && !asked.online) {
        dispatch({ type: 'confirm' });
        return;
      }
      dispatch({ type: 'cancel' });
      if (asked.type === 'theme') {
        askAndTell(review.themeRemoval(state, asked.id, today()), 'Suppression d’un thème', texts.themes.done);
        return;
      }
      askAndTell(review.restoration(state, asked.version, today()), 'Retour', texts.history.restored);
    },
    propose: sendAll,
    withdraw: function (data) { withdraw(data.id); },
    forgetProposal: function (data) { commit(proposals.remove(state, data.id)); },
    proposeChange: function () {
      commit(proposals.startChange(state, shownCard(state.library.shown)));
      focusError();
    },
    askRemoval: function () {
      commit(proposals.startRemoval(state, shownCard(state.library.shown)));
      if (state.screen === 'removal') app.querySelector('#reason').focus();
      else focusError();
    },
    sendRemoval: function () {
      commit(proposals.submitRemoval(state, shownCard(state.removal.id), { newId: newId, date: today() }));
      if (state.screen === 'removal') focusError();
      else sendAll();
    },
    askCheck: function (data) {
      commit(proposals.startCheck(state, data.id));
      if (state.screen === 'check') app.querySelector('#doubt').focus();
      else focusError();
    },
    sendCheck: function () {
      var before = state.proposals;
      commit(proposals.submitCheck(state, { newId: newId, date: today() }));
      state.proposals.filter(function (proposal) { return before.indexOf(proposal) < 0; })
        .forEach(function (proposal) { sendCheck(proposal.id); });
    },
    resendCheck: function (data) { sendCheck(data.id); },
    loadLibrary: loadLibrary,
    clearFilters: function () {
      dispatch({ type: 'clearFilters' });
      app.querySelector('#library-query').focus();
    },
    showCard: function (data) {
      listScroll = window.scrollY;
      dispatch({ type: 'showCard', id: data.id });
    },
    closeCard: function () {
      var id = state.library.shown;
      dispatch({ type: 'closeCard' });
      window.scrollTo(0, listScroll);
      var button = Array.prototype.find.call(app.querySelectorAll('[data-action="showCard"]'),
        function (other) { return other.dataset.id === id; });
      if (button) button.focus({ preventScroll: true });
    },
    resume: function () { filePicker.click(); },
    share: share,
    download: download,
  };
  ['goHome', 'openSettings', 'previous', 'finish', 'cancel', 'undoBid', 'undoPlay', 'seatsChecked', 'openThemes', 'closeThemes',
    'pickCards', 'donePicking']
    .forEach(function (type) {
      clicks[type] = function () { dispatch({ type: type }); };
    });

  app.addEventListener('click', function (event) {
    var button = event.target.closest('button[data-action]');
    if (button && !button.disabled) clicks[button.dataset.action](button.dataset);
  });

  function clearError(field) {
    var error = app.querySelector('[data-error="' + field + '"]');
    if (error) error.remove();
    // La case signalée n'est pas forcément celle où l'on écrit.
    app.querySelectorAll('[aria-describedby="erreur-' + field + '"]').forEach(function (marked) {
      marked.removeAttribute('aria-invalid');
      marked.removeAttribute('aria-describedby');
    });
  }

  // La saisie ne redessine pas l'écran, pour ne pas perdre le curseur.
  app.addEventListener('input', function (event) {
    var target = event.target;
    var action = target.dataset.action;
    if (action === 'filterLibrary') {
      state = store.update(state, { type: action, field: target.dataset.field, value: target.value });
      app.querySelector('[data-results]').innerHTML = views.results(state);
      return;
    }
    if (action === 'renameDeck' || action === 'renameClass') {
      state = (action === 'renameDeck' ? decks : classes).rename(state, target.value);
      clearError(action === 'renameDeck' ? 'deckName' : 'className');
      if (!save()) draw(state);
      return;
    }
    if (action === 'setWord') {
      state = review.changeReview(state, { word: target.value });
      return;
    }
    if (action === 'setDoubt') {
      state = proposals.setDoubt(state, target.value);
      return;
    }
    if (action === 'setReason') {
      state = proposals.setReason(state, target.value);
      clearError('reason');
      return;
    }
    if (action !== 'setText' && action !== 'setAuthor' && action !== 'setWrong') return;
    var field = target.dataset.field;
    state = store.update(state, {
      type: action, index: Number(target.dataset.index), field: field, value: target.value,
    });
    var live = field && app.querySelector('[data-live="' + target.id + '"]');
    if (live) live.innerHTML = views.livePreview(target.value);
    var errorField = action === 'setWrong' ? 'mauvaisesReponses' : field || 'author';
    clearError(errorField);
    if (field === 'question' || field === 'reponse') {
      app.querySelector('[data-similar]').innerHTML = views.similarNotice(state,
        store.editedCard(state));
    }
    if (!save()) draw(state);
  });

  // Une place tapée ne compte qu'une fois la saisie terminée.
  app.addEventListener('change', function (event) {
    var logic = { placeCard: decks, placeDeck: classes }[event.target.dataset.action];
    if (!logic) return;
    var place = event.target.value.trim();
    commit(logic.move(state, event.target.dataset.id, /^\d+$/.test(place) ? Number(place) : NaN));
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && state.confirm) dispatch({ type: 'cancel' });
    if (event.key !== 'Enter' || event.isComposing) return;
    if (event.target.id === 'code') clicks.enterCode();
    if (event.target.id === 'author' && state.screen === 'home') clicks.newCard();
    if (event.target.id === 'theme-name') clicks.proposeTheme();
    if (event.target.id === 'teacher-code') clicks.enterTeacher();
    if (event.target.id === 'teacher-name') clicks.saveTeacher();
  });

  filePicker.addEventListener('change', function () {
    var file = filePicker.files[0];
    if (!file) return;
    var reader = new FileReader();
    var use = function (content) {
      // Le même fichier doit pouvoir être choisi à nouveau.
      filePicker.value = '';
      commit(exchange.resume(state, content));
    };
    reader.onload = function () { use(String(reader.result)); };
    reader.onerror = function () { use(''); };
    reader.readAsText(file);
  });

  // Un autre onglet a enregistré : on reprend ses fiches sans réenregistrer.
  window.addEventListener('storage', function (event) {
    var previous = state;
    if (event.key === APPEARANCE_KEY) {
      state = store.update(state, { type: 'setAppearance', value: appearance.restore(event.newValue) });
      applyTheme();
      draw(previous);
      return;
    }
    if (event.key !== STORAGE_KEY) return;
    state = store.syncFromStorage(state, event.newValue);
    if (state !== previous) draw(previous);
  });

  // Absent des anciens Safari : l'atelier suivra l'appareil à la prochaine ouverture.
  if (deviceIsDark.addEventListener) deviceIsDark.addEventListener('change', applyTheme);

  load();
  applyTheme();
  draw(null);
  enter(read(CODE_KEY), false);
})();
