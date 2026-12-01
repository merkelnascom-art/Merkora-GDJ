-- First domain-specific tariff expansion: online and multiplayer games.
-- Prices are administrator-editable base prices in XOF; no customer price is trusted.
insert into public.pctd_tariff_rules
(rule_key,label,description,capability_id,domain_ids,module_ids,billing_mode,unit_price_xof,unit_label,complexity_multipliers,status,version)
values
('GAME-001','Salle de jeu','Création de l’espace principal, accès et configuration des salles.','game.lobby',array['game'],array['game_lobby'],'fixed',15000,'module','{"simple":0.8,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb,'active',1),
('GAME-002','Règles du jeu','Définition et paramétrage des règles, objectifs et conditions de victoire.','game.rules',array['game'],array['game_rules'],'fixed',20000,'module','{"simple":0.8,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb,'active',1),
('GAME-003','Sessions joueurs','Gestion des sessions, invitations et participation des joueurs.','game.player_sessions',array['game'],array['player_sessions'],'fixed',25000,'module','{"simple":0.8,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb,'active',1),
('GAME-004','Scores et progression','Calcul des scores, niveaux, historique et progression.','game.scoring',array['game'],array['score_progression'],'fixed',20000,'module','{"simple":0.8,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb,'active',1),
('GAME-005','Salle d’attente et parties','Création, recherche, attente et organisation des parties.','game.matchmaking',array['game'],array['game_lobby'],'fixed',20000,'module','{"simple":0.8,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb,'active',1),
('GAME-006','Règles et moteur de jeu','États, tours, conditions, calculs et résolution des actions.','game.engine',array['game'],array['game_rules_engine'],'fixed',45000,'module','{"simple":0.8,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb,'active',1),
('GAME-007','Comptes et sessions joueurs','Identité, profils, authentification et sessions des joueurs.','game.player_sessions',array['game'],array['player_sessions'],'fixed',25000,'module','{"simple":0.8,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb,'active',1),
('GAME-008','Classements et tournois','Classements, compétitions, saisons et tableaux de résultats.','game.leaderboards',array['game'],array['leaderboards'],'fixed',30000,'module','{"simple":0.8,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb,'active',1),
('GAME-009','Chat et communication de jeu','Messagerie et communication entre joueurs dans les espaces de jeu.','game.chat',array['game'],array['game_chat'],'fixed',20000,'module','{"simple":0.8,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb,'active',1),
('GAME-010','Modération et anti-triche','Outils de modération, signalement et contrôles anti-triche.','game.moderation',array['game'],array['game_moderation'],'fixed',35000,'module','{"simple":0.8,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb,'active',1),
('GAME-011','Récompenses et badges','Récompenses, succès, badges et objectifs secondaires.','game.rewards',array['game'],array['game_rewards'],'fixed',20000,'module','{"simple":0.8,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb,'active',1),
('GAME-012','Paiements et achats intégrés','Achats, crédits et paiements intégrés au jeu.','game.payments',array['game'],array['game_payments'],'fixed',35000,'module','{"simple":0.8,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb,'active',1)
on conflict (rule_key) do nothing;
