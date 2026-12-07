// Exportado para a rotina diária, que aceita automaticamente só correspondências exatas.
// Grafias seguem os arquivos anuais: "Dia de Chocar Ovos: X", "Segundas Max: X", "Hora do Holofote: X".
export const nomes={
 'Into the Wild':'Natureza Selvagem','Dynamax Trails':'Trilhas Dinamax','Twilight Wishes':'Chamados do Crepúsculo',
 'Hatch Day':'Dia de Chocar Ovos','December Community Day':'Dia da Comunidade',
 'Pokémon GO Wild Area 2026: Global':'Área Selvagem GO 2026: Global'
};
export function traduzirTitulo(titulo,aliases={}) {
 const mapa={...nomes,...aliases};const chave=Object.keys(mapa).find(k=>k.toLowerCase()===titulo.toLowerCase());
 if(chave)return mapa[chave];
 titulo=titulo.replace(/\bSuper Mega Raid Day\b/gi,'Dia de Super Megarreides')
  .replace(/\bMega Raid Day\b/gi,'Dia de Megarreides')
  .replace(/^(.+?)\s+Raid Day$/i,(_,pokemon)=>`Dia de Reides: ${pokemon}`)
  .replace(/\bRaid Day\b/gi,'Dia de Reides')
  // Recapitulação de dezembro: só "Dia da Comunidade" (com ou sem o ano da fonte).
  .replace(/^December Community Day(?: \d{4})?$/i,'Dia da Comunidade')
  .replace(/^(.+?)\s+Community Day Classic(?: \d{4})?$/i,'Dia da Comunidade Clássico: $1')
  .replace(/^(.+?)\s+Community Day(?: \d{4})?$/i,'Dia da Comunidade: $1')
  .replace(/^(.+?)\s+Spotlight Hour$/i,'Hora do Holofote: $1')
  .replace(/^(?:Dynamax\s+)?(.+?)\s+during Max Monday$/i,'Segundas Max: $1')
  .replace(/^(.+?)\s+Hatch Day$/i,'Dia de Chocar Ovos: $1')
  .replace(/^(.+?)\s+Research Day$/i,'Dia de Pesquisa: $1');
 return titulo.replace(/\[Canceled\]/gi,'[Cancelado]').replace(/\bSuper Mega Raid Day\b/gi,'Dia de Super Megarreides').replace(/\bCommunity Day Classic\b/gi,'Dia da Comunidade Clássico').replace(/\bCommunity Day\b/gi,'Dia da Comunidade').replace(/\bSpotlight Hour\b/gi,'Hora do Holofote').replace(/\bRaid Hour\b/gi,'Hora Lendária').replace(/\bMax Monday\b/gi,'Segundas Max').replace(/\bHatch Day\b/gi,'Dia de Chocar Ovos').replace(/\bResearch Day\b/gi,'Dia de Pesquisa').replace(/\bTimed Research\b/gi,'Pesquisa Temporária').replace(/\bSpecial Research\b/gi,'Pesquisa Especial').replace(/\bDecember\b/gi,'Dezembro').replace(/\bNovember\b/gi,'Novembro').replace(/\bOctober\b/gi,'Outubro').replace(/,?\s+and\s+/g,' e ');
}
