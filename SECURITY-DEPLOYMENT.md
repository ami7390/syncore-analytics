# Syncore Analytics - lot 1 securite

Ce correctif est **progressif**. Il ne constitue PAS la securite maximale complete.

## Controle de compatibilite

L'archive fournie contient encore une page d'analyse publique (`app/page.tsx`) et un layout avec menu public. Ne pas remplacer ces fichiers dans la version privee de production avec les versions de l'archive. Le correctif contient seulement les fichiers ciblant l'authentification et les API d'audit.

## Etapes

1. Deployer sur une branche Preview avec `REQUIRE_MFA` absent ou `false`.
2. Tester login, audit manuel, audit quotidien, rapports, et compte owner.
3. Connecte comme owner, ouvrir `/mfa` et configurer un TOTP; verifier la connexion MFA sur Preview.
4. Tester une deconnexion/reconnexion puis activer `REQUIRE_MFA=true` **sur Preview seulement**.
5. Verifier qu'une session `aal1` ne peut acceder a aucune page/API utilisant `getAccess`, et qu'une session `aal2` fonctionne.
6. Faire auditer les routes qui n'utilisent pas `getAccess`, le controle d'affectation par site et la RLS Supabase avant production.

ATTENTION : Les sessions qui ne sont pas `aal2` seront refusees par `getAccess` quand `REQUIRE_MFA=true`. Ne pas activer en Production avant l'enrolement et la procedure de recuperation du owner.

Ce lot ne comprend PAS encore approbation d'appareil, notifications, limitation de connexion distribuee, recovery MFA, journal complet, ni RLS revue. Ces fonctions necessitent un modele de donnees et une configuration de notification fiables. Ne pas considerer l'application comme pleinement securisee sur la base de ce seul lot.
