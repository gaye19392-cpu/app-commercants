# Paiement en ligne avec PayTech (Wave, Orange Money, Free Money, carte)

Le code est prêt pour **PayTech** (paytech.sn). PayDunya reste possible : il n'est utilisé que si les clés PayTech sont absentes.

**Coût PayTech** (affiché à l'inscription) : 10 000 F de frais d'inscription, puis **2 % TTC** par paiement mobile money et **3 % HT** par carte.

## Ce que le paiement couvre

| Où | Versions des stores | APK hors store |
|---|---|---|
| **Marketplace** (produits physiques) | ✅ autorisé | ✅ |
| **Abonnement premium** (service numérique) | ❌ Google Play et Apple imposent leur propre paiement | ✅ |

## Étape 1 : récupérer les clés API PayTech

1. Connectez-vous sur **paytech.sn**.
2. Menu de gauche : **Paramètres**, puis **API**.
3. Notez la **clé API** (API_KEY) et la **clé secrète** (API_SECRET). Si besoin, régénérez-les.

Le mode **test** est utilisable tout de suite. ⚠️ En test, PayTech débite réellement **100 à 150 F** sur le compte Wave ou Orange Money utilisé, quel que soit le prix affiché.

## Étape 2 : ajouter la table dans Supabase

Supabase → **SQL Editor** → **New query**, collez le contenu de `supabase/migration_0005_paiements.sql`, puis **Run**.

## Étape 3 : coller les clés dans Render (jamais dans le chat)

Service `mon-commerce-api` → **Environment** → **Edit** :

| Variable | Valeur |
|---|---|
| `PAYTECH_API_KEY` | la clé API |
| `PAYTECH_API_SECRET` | la clé secrète |
| `PAYTECH_ENV` | `test` |

Puis **Save, rebuild and deploy**. Vérification : dans l'application, Marketplace › Publier, la case « Paiement en ligne » devient cochable.

## Étape 4 : tester

1. Compte 1 : publiez une annonce en cochant « Paiement en ligne » (prix 1 000 F par exemple).
2. Compte 2 : **Acheter** → « Payer en ligne » → **Confirmer**. La page PayTech s'ouvre : payez avec Wave ou Orange Money (100 à 150 F débités en mode test).
3. Revenez dans l'application : Marketplace › Mes commandes. La commande passe de « En attente de paiement » à « En attente » avec « payé en ligne ».
4. Compte 1 : Mes ventes, la commande apparaît.

## Étape 5 : passer en production

Envoyez un e-mail à **contact@paytech.sn** avec pour objet « Activation Compte PayTech » (procédure indiquée dans leur documentation). Une fois activé : `PAYTECH_ENV` = `prod` dans Render, puis **Save, rebuild and deploy**.

## Comment c'est sécurisé

- Les clés ne sont que dans Render ; l'application ne les connaît pas.
- Le client paie sur la page PayTech : aucune donnée de carte ni code Wave ou Orange Money ne passe par nos serveurs.
- Chaque notification de PayTech (adresse `…/api/v1/payments/paytech/ipn`) est vérifiée par sa signature HMAC-SHA256 faite avec votre clé secrète. Une notification falsifiée est refusée.
- En production, le montant payé doit être exactement le montant attendu, sinon le paiement est refusé.
- Une notification reçue plusieurs fois n'a d'effet qu'une seule fois.

## ⚠️ Marketplace : l'argent des acheteurs

L'argent des acheteurs arrive sur **votre** compte PayTech, et vous devez reverser leur part aux vendeurs. PayTech propose une API de **transfert** (envoi vers un numéro Wave ou Orange Money) qui pourra automatiser ce reversement. Encaisser pour le compte d'autres commerçants peut demander un cadre particulier : vérifiez-le avec PayTech avant d'activer le paiement en ligne sur le marketplace. Le paiement à la livraison n'est pas concerné.
