# Lot F — Sécurisation avancée des sessions

## Installation sur Vercel Preview

1. Appliquer l’archive à la racine de `feat/enterprise-security`, sur la base du commit `b3069b5df54dc8e582eab7a5641c4b529a5a8bc4`.
2. Vérifier que Vercel Preview utilise un projet Supabase distinct de Production. Les variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` et `SUPABASE_SERVICE_ROLE_KEY` de Preview doivent viser ce même projet. Garder les secrets des lots précédents et leurs destinataires d’alertes propres à chaque environnement.
3. Dans le SQL Editor de Supabase Preview, exécuter `security_sessions.sql` après les migrations de base et les scripts `security_devices.sql` et `security_events.sql`. Le script peut être rejoué. Les RPC sont réservées au rôle serveur.
4. Activer `REQUIRE_ADVANCED_SESSIONS=true` pour Preview. Conserver les protections MFA, appareils, step-up, limitation des tentatives et alertes utilisées en Preview. Redéployer. La première visite demande une nouvelle connexion. Les appareils déjà approuvés restent reconnus si leur cookie est encore présent sur ce domaine.
5. Tester avec une URL Preview stable, deux navigateurs approuvés et des comptes de test. Laisser le Lot F désactivé en Production pendant la validation.

## Comportement

Une session est enregistrée après le contrôle du mot de passe et du compte. L’accès métier exige ensuite les contrôles MFA et appareil configurés. Les 8 heures sont comptées à partir de la connexion. Les interactions sur les pages privées prolongent le délai d’inactivité de 30 minutes, avec un envoi au plus par minute par onglet. Les vérifications automatiques et le rafraîchissement des jetons ne prolongent pas ce délai. Une page privée visible vérifie périodiquement la session et revient à la connexion si elle est refusée.

Le menu **Sessions** est accessible depuis les espaces Administration et Direction. Il affiche les sessions actives du compte, permet de révoquer un autre navigateur et de déconnecter tous les navigateurs du compte dans l’environnement courant. **Se déconnecter** ferme la session du navigateur courant lorsque le Lot F est activé. La désactivation du compte et le retrait d’un appareil invalident les sessions concernées dans la transaction de la modification.

Les événements `session_started`, `session_expired` et `session_ended` sont enregistrés dans `security_events`. Une expiration est journalisée lorsque le serveur la constate. Les révocations manuelles distantes et globales utilisent Telegram et Email via le mécanisme du lot C. La désactivation d’un compte et le retrait d’un appareil depuis l’administration continuent à déclencher les alertes `user_updated` et `device_decision`. Les changements directs en base déclenchent le journal SQL des sessions.

Le verrouillage des sessions est appliqué aux pages et API Syncore Analytics. Les jetons Supabase ne sont pas exposés au JavaScript par les cookies de session du Lot F. La révocation distante repose sur le registre applicatif. Les accès directs aux API Supabase et leurs politiques RLS font partie du lot G.

## Validation Preview

- Vérifier les trois rôles, le MFA, l’approbation d’un navigateur et le step-up des mutations déjà protégées. Vérifier aussi les refus du lot E.
- Ouvrir deux sessions du même compte et vérifier qu’elles sont distinctes dans **Sessions**. Révoquer la seconde et vérifier sa déconnexion à la prochaine requête, y compris en rechargeant une URL privée. Vérifier que la première reste utilisable.
- Vérifier **Se déconnecter**, puis **Déconnecter toutes mes sessions**. Tester le second bouton également avec un directeur. Vérifier que les autres comptes restent connectés.
- Sur un compte de test, désactiver puis réactiver le compte. Révoquer un appareil de test et vérifier que ses anciennes sessions restent inutilisables après une nouvelle approbation.
- Attendre les 30 minutes sans interaction, puis vérifier qu’une action exige une reconnexion. Garder une autre session active pour vérifier la durée maximale de 8 heures. Pour accélérer un test de seuil, antidater uniquement la ligne de test dans `public.security_sessions` sur Preview.
- Vérifier les attributs `HttpOnly`, `Secure` et `SameSite` dans le navigateur. Vérifier les lignes du journal et la réception des alertes distantes et globales sur les deux canaux. Espacer ces deux tests d’une minute pour tenir compte de la temporisation du lot C.
- Contrôler les rapports et les intégrations GA4, GSC, Clarity et Lighthouse sur Preview avant la validation de la phase. Garder la branche séparée de `main`.

En cas de retour arrière sur Preview, remettre `REQUIRE_ADVANCED_SESSIONS=false` et redéployer. Conserver le registre et les journaux pour le diagnostic. Supprimer les anciens cookies de connexion du navigateur de test avant de vérifier le retour arrière.
