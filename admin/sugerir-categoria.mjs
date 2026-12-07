const normalizar=texto=>String(texto||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const regras=[
 ['community_day',/\bcommunity day\b|\bdia (?:da comunidade|comunitario)\b/],
 ['raid_mega_super',/\bsuper mega raid\b|\bsuper megarreides?\b/],
 ['raid_hour',/\braid hour\b|\bhora (?:lendaria|de reides?|de raids?)\b/],
 ['raid_shadow',/\bshadow raids?\b|\b(?:reides?|raids?) sombros[ao]s?\b/],
 ['raid_mega',/\bmega raids?\b|\bmegarreides?\b/],
 ['max_monday',/\bmax monday\b|\bsegundas? max\b/],
 ['gigantamax',/\bgigantamax\b|\bgigamax\b/],
 ['dynamax',/\bdynamax\b|\bdinamax\b/],
 ['spotlights',/\bspotlight hour\b|\bhora do holofote\b/],
 ['go_pass',/\bgo pass\b|\bpasse go\b/],
 ['research',/\bresearch (?:day|breakthrough)\b|\b(?:timed|special) research\b|\bdia de pesquisa\b|\bpesquisa (?:temporaria|especial)\b/],
 ['raid',/\braid day\b|\bdia de (?:reides|raids)\b/]
];
function identificar(texto){
 const normalizado=normalizar(texto),encontradas=regras.filter(([,regex])=>regex.test(normalizado)).map(([c])=>c);
 // Uma expressão específica pode conter a expressão genérica.
 const especificas=encontradas.filter(c=>!(c==='raid'&&encontradas.some(x=>x.startsWith('raid_')))&&!(c==='dynamax'&&encontradas.includes('max_monday'))&&!(c==='raid_mega'&&encontradas.includes('raid_mega_super')));
 return especificas.length===1?especificas[0]:'';
}
export function sugerirCategoria(item){
 if(item.categoria&&item.categoria!=='events')return item.categoria;
 const evento=item.evento||{};
 const titulo=identificar([evento.titulo,evento.titulo_alt,item.titulo,item.tituloFonte].filter(Boolean).join(' '));
 if(titulo)return titulo;
 return identificar([evento.descricao,item.descricao,item.description].filter(Boolean).join(' '))||item.categoria||'';
}
