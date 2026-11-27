import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calculerAvis } from '../calcul/calculer.ts';
import { euros } from '../calcul/formater.ts';
import { REFERENTIEL_PAR_DEFAUT as REF } from '../calcul/referentielParDefaut.ts';
import type { AvisDraft } from '../calcul/types.ts';
import {
  arrondiMillier,
  donneesDocument,
  lieuEtablissement,
  rsacAffichable,
  type EntreeDocument,
} from './document.ts';

const actif = (v: Record<string, unknown>) => ({ active: true, ...v });
const TIRET = '\u2014';

// Exemple de référence « maison » de REGLES_DE_CALCUL.md → 361 200 €.
const DRAFT_MAISON: AvisDraft = {
  type: 'maison',
  surfaceHabitable: 120,
  prixM2: 3200,
  surfaceMedianeQuartier: 90,
  dpe: 'E',
  tendanceCran: 'equilibre',
  tendancePourcentage: 0,
  lignes: {
    veranda: actif({ surface: 12 }),
    annexe: actif({ surface: 20 }),
    vue: actif({ pourcentage: 0.1 }),
    orientationSud: actif({}),
    rafraichissement: actif({ surface: 40, coutM2: 250 }),
    sansGarage: actif({}),
  },
};

const resultat = calculerAvis(DRAFT_MAISON, REF);

const ENTREE: EntreeDocument = {
  type: 'maison',
  client: { nom: 'M. et Mme Dupont', telephone: '06 12 34 56 78', email: 'famille.dupont@email.fr' },
  bien: { adresse: '12 rue des Ormes', codePostal: '85100', ville: "Les Sables-d'Olonne" },
  surfaceHabitable: 120,
  prixM2: 3200,
  dpe: 'E',
  tendanceCran: 'equilibre',
  etabliLe: '2026-08-23T10:00:00+02:00',
  travaux: null,
  valeurRetenue: resultat.valeurRetenue,
  valeurIntrinseque: resultat.valeurIntrinseque,
  conseiller: {
    nomComplet: 'Camille Moreau',
    telephone: '06 45 78 90 12',
    email: 'camille.moreau@youlive.fr',
    siren: '894 512 336',
  },
};

describe('donneesDocument — document client (ecran 8)', () => {
  const doc = donneesDocument(ENTREE);

  it('sur-titre et titre stricts', () => {
    assert.equal(doc.surTitre, 'DOCUMENT REMIS AU CLIENT');
    assert.equal(doc.titre, 'Avis de valeur');
  });

  it('date d etablissement en clair, avec le lieu de la maquette', () => {
    assert.equal(doc.etabliLe, "Établi le 23 août 2026 aux Sables-d'Olonne");
    assert.equal(doc.signature, "Fait aux Sables-d'Olonne, le 23/08/2026");
  });

  it('établi dans la ville du conseiller quand elle est connue', () => {
    const autre = donneesDocument({
      ...ENTREE,
      conseiller: { ...ENTREE.conseiller, ville: 'Nantes' },
    });
    assert.equal(autre.etabliLe, 'Établi le 23 août 2026 à Nantes');
    assert.equal(autre.signature, 'Fait à Nantes, le 23/08/2026');
  });
});

describe('lieuEtablissement', () => {
  it('contracte le et les, garde la et l', () => {
    assert.equal(lieuEtablissement('Nantes'), 'à Nantes');
    assert.equal(lieuEtablissement('Le Conquet'), 'au Conquet');
    assert.equal(lieuEtablissement("Les Sables-d'Olonne"), "aux Sables-d'Olonne");
    assert.equal(lieuEtablissement('LES PONTS-DE-CÉ'), 'aux PONTS-DE-CÉ');
    assert.equal(lieuEtablissement('La Roche-Maurice'), 'à La Roche-Maurice');
    assert.equal(lieuEtablissement("L'Île-d'Yeu"), "à L'Île-d'Yeu");
    // Un nom qui commence par « Le » sans être un article.
    assert.equal(lieuEtablissement('Leers'), 'à Leers');
  });

  it('sans ville, le lieu de l agence', () => {
    for (const v of [null, undefined, '', '   ']) {
      assert.equal(lieuEtablissement(v), "aux Sables-d'Olonne");
    }
    assert.equal(lieuEtablissement('  Saint-Jean-de-Monts '), 'à Saint-Jean-de-Monts');
  });
});

describe('donneesDocument — suite', () => {
  const doc = donneesDocument(ENTREE);

  it('valeur intrinsèque retenue = valeur figee, arrondie au millier', () => {
    // L'accord avec calculerAvis tient toujours, à l'arrondi de présentation près.
    assert.equal(doc.valeurRetenue, euros(arrondiMillier(resultat.valeurRetenue)));
    // L'exemple de référence vaut 361 200 € ; le document en imprime 361 000 €.
    assert.equal(resultat.valeurRetenue, 361_200);
    assert.equal(doc.valeurRetenue, '361 000 €');
  });

  it('caracteristiques dans l ordre de la maquette', () => {
    assert.deepEqual(
      doc.caracteristiques.map((c) => c.libelle),
      [
        'Surface habitable',
        'Prix au m² médian du quartier',
        'Diagnostic de performance énergétique',
        'Tendance du marché local',
      ],
    );
    assert.equal(doc.caracteristiques[0].valeur, '120 m²');
    assert.equal(doc.caracteristiques[1].valeur, '3 200 €');
    assert.equal(doc.caracteristiques[2].dpe, 'E');
    assert.equal(doc.caracteristiques[3].valeur, 'Marché équilibré');
  });

  it('bloc conseiller : telephone, email, RSAC verbatim', () => {
    assert.equal(doc.conseiller.nom, 'Camille Moreau');
    assert.deepEqual(doc.conseiller.contact, [
      '06 45 78 90 12',
      'camille.moreau@youlive.fr',
      'RSAC 894 512 336',
    ]);
  });

  it('mention juridique et ligne legale reprises telles quelles', () => {
    assert.match(doc.mentionJuridique, /ne peut être assimilé à une expertise/);
    assert.match(doc.ligneLegale, /RCS La Roche-sur-Yon 902 345 678/);
    assert.match(doc.ligneLegale, /Carte professionnelle CPI 8501 2022 000 000 123/);
  });

  it('bien : titre selon le type, adresse sur deux lignes', () => {
    assert.equal(doc.bien.titre, "Maison d'habitation");
    assert.deepEqual(doc.bien.lignes, ['12 rue des Ormes', "85100 Les Sables-d'Olonne"]);
    assert.equal(donneesDocument({ ...ENTREE, type: 'appartement' }).bien.titre, 'Appartement');
  });

  it('valeurs absentes : « — », jamais « 0 € »', () => {
    const vide = donneesDocument({
      ...ENTREE,
      surfaceHabitable: null,
      prixM2: null,
      dpe: null,
      valeurRetenue: null,
      client: { nom: null, telephone: null, email: null },
    });
    assert.equal(vide.caracteristiques[0].valeur, '—');
    assert.equal(vide.caracteristiques[1].valeur, '—');
    assert.equal(vide.caracteristiques[2].dpe, null);
    assert.equal(vide.valeurRetenue, '—');
    assert.equal(vide.demandeur.nom, 'Demandeur non renseigné');
    assert.deepEqual(vide.demandeur.contact, []);
  });
});

describe('arrondiMillier — valeur du document client au millier le plus proche', () => {
  it('arrondit vers le haut a partir de la moitie', () => {
    assert.equal(arrondiMillier(355_626), 356_000);
    assert.equal(arrondiMillier(355_500), 356_000);
  });

  it('arrondit vers le bas en deca', () => {
    assert.equal(arrondiMillier(355_499), 355_000);
    assert.equal(arrondiMillier(361_200), 361_000);
  });

  it('laisse un multiple de mille inchange', () => {
    assert.equal(arrondiMillier(356_000), 356_000);
  });

  it('propage l absence de valeur, jamais 0', () => {
    assert.equal(arrondiMillier(null), null);
    assert.equal(arrondiMillier(undefined), null);
    assert.equal(euros(arrondiMillier(null)), TIRET);
  });

  it('le document imprime le tiret quand la valeur est absente', () => {
    assert.equal(donneesDocument({ ...ENTREE, valeurRetenue: null }).valeurRetenue, TIRET);
  });
});

describe('donneesDocument — nature des travaux complementaires', () => {
  it('imprime le texte, trime', () => {
    const doc = donneesDocument({
      ...ENTREE,
      travaux: '  Réfection toiture, ravalement de façade  ',
    });
    assert.deepEqual(doc.travaux, {
      libelle: 'Travaux complémentaires',
      texte: 'Réfection toiture, ravalement de façade',
    });
  });

  it('aucun bloc quand le texte est absent', () => {
    assert.equal(donneesDocument(ENTREE).travaux, null);
  });

  it('aucun bloc quand le texte ne contient que des espaces', () => {
    assert.equal(donneesDocument({ ...ENTREE, travaux: '   ' }).travaux, null);
  });
});

describe('rsacAffichable — utilisateurs.siren, texte libre', () => {
  it('garde une valeur exploitable telle quelle, espaces compris', () => {
    assert.equal(rsacAffichable('894 512 336'), '894 512 336');
    assert.equal(rsacAffichable('988219028 '), '988219028');
    assert.equal(
      rsacAffichable('903839264 La Roche sur Yon'),
      '903839264 La Roche sur Yon',
    );
  });

  it('écarte les valeurs qui ne sont pas des identifiants', () => {
    assert.equal(rsacAffichable('0'), null);
    assert.equal(rsacAffichable('1'), null);
    assert.equal(rsacAffichable('   '), null);
    assert.equal(rsacAffichable(null), null);
    assert.equal(rsacAffichable(undefined), null);
  });
});
