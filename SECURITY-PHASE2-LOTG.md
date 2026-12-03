# Lot G — RLS et sécurisation des API

## Déploiement Preview

1. Extraire le ZIP à la racine de `feat/enterprise-security`. Le correctif est basé sur le commit `8eee0f3804550879e0abe4703afeda99fafc0e5e`.
2. Dans le **SQL Editor de Supabase Preview**, exécuter le `security_rls_api.sql` de cette archive après les migrations de base et les scripts de sécurité déjà utilisés. Le script est transactionnel et peut être rejoué. Si le SQL d’une archive précédente du lot G a déjà été appliqué, signaler cette situation avant de continuer.
3. Déployer le code sur Vercel Preview et vérifier **Ready**. Vérifier que la configuration Supabase publique et la clé serveur de Preview visent le projet Supabase de test. Garder les protections des lots précédents activées.
4. Tester le compte principal en lecture. Utiliser des comptes et des projets de test pour vérifier les affectations.

## Périmètre

- La migration retire les privilèges directs des rôles `anon` et `authenticated` sur les tables et colonnes répertoriées. La connexion conserve la lecture de la seule appartenance de l’utilisateur, limitée aux colonnes `user_id`, `role` et `active` sous RLS.
- Les affectations sont remplacées dans une transaction. Les listes de sites des rôles non owner omettent les identifiants des autres administrateurs.
- Les écritures d’administration et du journal contrôlent l’origine de la requête. Les opérations déjà soumises au step-up conservent ce contrôle.
- Le contrôle des objets créés directement dans le projet Supabase se fait sur Preview.

## Validation

| Contrôle Preview | Résultat attendu |
| --- | --- |
| Connexion avec le compte principal et ouverture de Sessions | Le MFA et le contrôle d’appareil restent utilisables. |
| Assigner un seul des deux sites de test à un administrateur | Sa liste de projets contient le site affecté. |
| Modifier puis retirer une affectation avec l’owner | Le step-up s’applique. Le projet disparaît ensuite de la liste de l’administrateur concerné. |
| Ouvrir le journal avec les différents rôles | L’owner peut consulter et modifier le journal. Les autres rôles reçoivent un refus. |

Pour contrôler en lecture seule les privilèges effectifs des tables publiques sur Preview, exécuter la requête suivante. Comparer les résultats avec la liste des tables du lot.

```sql
select c.relname as objet, c.relrowsecurity as rls,
       has_any_column_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES') as colonnes_anon,
       has_any_column_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES') as colonnes_authenticated,
       has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') as table_anon,
       has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') as table_authenticated
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
order by c.relname;
```

Les tables couvertes doivent afficher `rls = true` et les quatre colonnes de privilèges à `false`, avec `colonnes_authenticated = true` pour la lecture limitée de `admin_users`. Examiner séparément les objets supplémentaires, les vues et les fonctions exposées qui ont été créés hors dépôt. Garder la fusion avec `main` en attente de la validation Preview des lots F et G.
