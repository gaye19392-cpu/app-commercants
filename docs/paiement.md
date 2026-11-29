# Paiement en ligne avec PayDunya (Wave, Orange Money, Free Money, carte)

Le code est prêt. Il reste à ouvrir le compte PayDunya et à coller les clés dans Render.

## Ce que le paiement couvre

| Où | Dans les versions des stores | Dans l'APK hors store |
|---|---|---|
| **Marketplace** (produits physiques) | ✅ autorisé | ✅ |
| **Abonnement premium** (service numérique) | ❌ Google Play et Apple imposent leur propre paiement | ✅ |

Le vendeur choisit, pour chaque annonce, « à la livraison » et/ou « en ligne ». L'acheteur choisit au moment de commander.

## Étape 1 : ouvrir le compte PayDunya

1. Créez un compte **Business** sur [paydunya.com](https://paydunya.com) et faites valider l'entreprise (pièce d'identité, NINEA, RCCM, compte bancaire ou mobile money pour recevoir l'argent).
2. Dans le tableau de bord PayDunya : **Intégrez notre API** → **Configurer une nouvelle application**. Nom : « Mon Commerce ». Activez les moyens de paiement voulus : Wave, Orange Money, Free Money, carte.
3. Activez le **mode test** (sandbox) : PayDunya affiche 3 clés de test : **Clé principale** (MasterKey), **Clé privée** (commence par `test_private_`) et **Token**.

## Étape 2 : ajouter les tables dans Supabase

Supabase → **SQL Editor** → **New query**, collez le contenu de `supabase/migration_0005_paiements.sql`, puis **Run**. La table `online_payments` apparaît.

## Étape 3 : coller les clés dans Render (jamais dans le chat)

Service `mon-commerce-api` → **Environment** → **Edit** :

| Variable | Valeur |
|---|---|
| `PAYDUNYA_MASTER_KEY` | Clé principale |
| `PAYDUNYA_PRIVATE_KEY` | Clé privée (`test_private_…` pour commencer) |
| `PAYDUNYA_TOKEN` | Token |
| `PAYDUNYA_MODE` | `test` |

Puis **Save, rebuild and deploy**. Vérification : dans l'application, Marketplace › Publier : la case « Paiement en ligne » devient cochable.

## Étape 4 : tester en mode test

1. Compte 1 : publiez une annonce en cochant « Paiement en ligne ».
2. Compte 2 : **Acheter** → « Payer en ligne » → **Confirmer**. La page PayDunya s'ouvre : utilisez un des comptes clients de test proposés par PayDunya en mode sandbox.
3. Revenez dans l'application : Marketplace › Mes commandes. La commande passe de « En attente de paiement » à « En attente » avec « payé en ligne ».
4. Compte 1 : Mes ventes : la commande apparaît (le vendeur ne voit une commande payée en ligne qu'une fois le paiement reçu).

## Étape 5 : passer en vrai (production)

Quand PayDunya a validé le compte : remplacez les 3 clés par les clés **live**, mettez `PAYDUNYA_MODE` à `live`, puis **Save, rebuild and deploy**.

## Comment c'est sécurisé

- Les clés ne sont que dans Render ; l'application ne les connaît pas.
- L'application ouvre la page de paiement PayDunya : aucune donnée de carte ni code Wave ne passe par nos serveurs.
- Un paiement n'est jamais cru sur parole : la notification de PayDunya (IPN, adresse `…/api/v1/payments/paydunya/ipn`) est vérifiée par son hash (SHA-512 de la clé principale), puis le serveur redemande l'état et le montant à PayDunya. Un montant différent est refusé.
- Notifications reçues plusieurs fois : sans effet (une seule activation du premium, une seule commande payée).

## ⚠️ À clarifier avec PayDunya avant d'activer le marketplace en ligne

Avec ce fonctionnement, l'argent des acheteurs arrive sur **votre** compte PayDunya, puis vous reversez la part de chaque vendeur. Encaisser pour le compte d'autres commerçants peut demander un cadre particulier. Demandez à PayDunya leur offre **« Paiement et Redistribution »**, qui envoie automatiquement la part de chaque vendeur, et vérifiez les conditions légales. En attendant, le paiement à la livraison reste disponible et ne pose pas cette question.
