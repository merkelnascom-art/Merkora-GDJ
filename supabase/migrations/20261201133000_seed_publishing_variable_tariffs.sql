-- Reference example for compositional book pricing: base + pages + title pages.
-- Quantities for variable rules must be explicitly supplied by the client flow.
insert into public.pctd_tariff_rules
(rule_key,label,description,capability_id,domain_ids,module_ids,billing_mode,unit_price_xof,unit_label,complexity_multipliers,status,version)
values
('PUB-001','Livre A','Tarif de base de conception et préparation d’un livre de type A.','publishing.book.base',array['culture-arts','medias','web-presence'],array['book'],'fixed',10000,'livre','{"simple":1,"standard":1,"complex":1.35,"very_complex":1.75}'::jsonb,'active',1),
('PUB-002','Page','Tarif unitaire appliqué à chaque page du livre.','publishing.book.page',array['culture-arts','medias','web-presence'],array['book_page'],'variable',5,'page','{"simple":1,"standard":1,"complex":1,"very_complex":1}'::jsonb,'active',1),
('PUB-003','Page de titre','Tarif unitaire appliqué à chaque page de titre.','publishing.book.title_page',array['culture-arts','medias','web-presence'],array['book_title_page'],'variable',100,'page de titre','{"simple":1,"standard":1,"complex":1,"very_complex":1}'::jsonb,'active',1)
on conflict (rule_key) do nothing;
