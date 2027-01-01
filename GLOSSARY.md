# Patrimo

Personal wealth tracking: what one person owns, where it is held, and what it gained or lost over a chosen period.
Terms are given as shown in the French interface, followed by their name in the code.

## Where the money is

**Compte** (`Envelope`):
A place that holds money or investments under one tax regime: PEA, compte-titres, assurance vie, livret.
_Avoid_: enveloppe, poche, portefeuille

**Support** (`Etf`, instrument):
One thing held inside a compte: an ETF, a fund, a gold product, a private equity fund.
_Avoid_: actif, ligne, titre

**Type d'actif**:
The nature of what is held, whatever the compte: actions, obligations, or et matières premières, fonds euros, private equity, livrets, espèces, immobilier, crypto.
_Avoid_: classe, catégorie, famille, poche

**Espèces**:
Money sitting in a PEA or a compte-titres that is not invested. An assurance vie has none: its uninvested money is its fonds euros.
_Avoid_: cash, liquidités

## What happens to it

**Opération** (`Transaction`):
A dated event on a compte: achat, vente, versement, retrait, intérêts, dividende.
_Avoid_: mouvement, transaction

**Versement**:
Money brought into a compte from outside. It raises the patrimoine but is never a plus-value.
_Avoid_: dépôt, apport

**Virement** (`transfer`):
Money moved from one compte to another in a single gesture. It is recorded as a retrait on one side and a versement on the other, and the two are deleted together.
_Avoid_: transfert

**Opération régulière** (`RegularSeries`):
An achat, a versement or intérêts that came back three months in a row, on the same compte and for the same support. Patrimo asks once whether to prepare it; it is never recorded before the user confirms it.
_Avoid_: opération programmée, DCA, abonnement

**Plafond**:
The most a compte may receive by law. On a PEA it counts every versement since the opening, and retraits give no room back; on a livret it is compared with the balance. The PEA and the PEA-PME share a common one.
_Avoid_: limite, maximum

**Valorisation**:
A dated price typed by hand for a support that has no market quote.
_Avoid_: cours manuel, mise à jour

## What is measured

**Patrimoine**:
The value of all comptes, espèces included and liabilities not deducted.
_Avoid_: patrimoine net, encours

**Plus-value** (`gain`, `variation`):
What investments earned over the chosen period, intérêts and dividendes included, versements and retraits excluded. It is called moins-value when negative.
_Avoid_: gain, performance, évolution, variation

**Pourcentage de plus-value**:
The plus-value compared with the money placed on average over the period, so a versement weighs only for the days it worked. Absent when nearly all the money arrived at the very end.
_Avoid_: rendement, performance

**Plus-value depuis l'ouverture**:
The plus-value of a compte over its whole life: its value, plus retraits, minus versements.
_Avoid_: gain total, plus-value totale

**Plus-value latente** (`pnl`):
Current value of a support still held, minus what it cost to buy. It does not depend on the chosen period, and leaves out intérêts and dividendes.
_Avoid_: gain, bénéfice

**Répartition**:
The share of new money the user wants for each compte, then for each support inside it. Each level adds up to 100 %. It is the user's own choice, never a recommendation, and following it never means selling.
_Avoid_: allocation, cible, stratégie

**Part de plus-value**:
What the plus-value weighs in the value of a compte. A retrait from a PEA or an assurance vie holds the same share, and only that share is taxed; the rest is versements coming back.
_Avoid_: prorata, quote-part

**Abattement**:
The plus-value that income tax ignores each year on assurances vie older than 8 years. It does not carry over to the next year, and it does not reduce the prélèvements sociaux.
_Avoid_: exonération, franchise

**Après impôt**:
What would remain of a compte if it were fully withdrawn today, as an estimate.
_Avoid_: net, valeur nette

## What the user is asked

**À faire**:
The few things that need a gesture now: a missing information, opérations régulières to confirm, what is left to invest this month, a tax deadline, a plafond nearly reached, an outdated valorisation, the yearly interest of a livret or fonds euros to record, a livret balance to check. Nothing in it is only news, and each one can be put off with « Plus tard ».
_Avoid_: alerte, notification, rappel
