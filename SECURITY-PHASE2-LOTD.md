# Lot D — Preview uniquement

Exécuter security_step_up.sql sur la base ciblée. Ajouter REQUIRE_STEP_UP=true et STEP_UP_SECRET (64 caractères hexadécimaux aléatoires, secret distinct par environnement). Garder REQUIRE_MFA=true et REQUIRE_DEVICE_APPROVAL=true. Redéployer Preview.

Protection des mutations utilisateurs, appareils, sites et affectations. Les lectures restent inchangées. Aucun DELETE de site n'existe dans cette version : la désactivation est protégée. Aucun écran de paramètres sensibles distinct n'a été identifié. Le code MFA est demandé via une boîte native, sans changement des styles existants. Le premier facteur TOTP vérifié est sélectionné. Autorisation de cinq minutes liée au compte, session et navigateur approuvé. Les contrôles de rôle existants restent obligatoires.

Tests : compilation, annulation, code incorrect, code valide, expiration après cinq minutes, appel API direct sans cookie (403 STEP_UP_REQUIRED), nouvelle session, révocation, rôle directeur, affectations et modification de site. Vérifier les événements step_up_failed et step_up_verified et les alertes d'échec. Ne pas révoquer le navigateur principal. Désactiver le compte de test après vérification. Pas de fusion main avant validation.

Limites : pas de limitation supplémentaire des tentatives dans ce lot (Supabase applique ses propres limites); audit RLS et contournements via accès direct Supabase à vérifier séparément. Pas de garantie de livraison des alertes. Le cookie autorise plusieurs opérations pendant cinq minutes, pas une autorisation par opération.
