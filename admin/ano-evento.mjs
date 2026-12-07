export function anoDoEvento(evento,preferido){
 const inicio=Number(evento?.inicio?.match(/^(\d{4})-/)?.[1]);
 const fim=Number(evento?.fim?.match(/^(\d{4})-/)?.[1]);
 if(!inicio||!fim||fim<inicio)return Number(preferido);
 return Number(preferido)>=inicio&&Number(preferido)<=fim?Number(preferido):inicio;
}
// Links e imagens HTTP(S) seguem a forma canônica do URL (apóstrofo codificado). Caminhos de Assets ficam como estão.
export function normalizarUrl(valor){
 if(typeof valor!=='string'||/^(?:\.\.\/)?Assets\//.test(valor))return valor;
 try{const u=new URL(valor);if(['http:','https:'].includes(u.protocol))return u.href.replace(/'/g,'%27');}catch{}
 return valor;
}
export const hojeSaoPaulo=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
// Anos alcançados pela janela da consulta. anosPermitidos, se existir, apenas restringe.
export function anosDaJanela(config,hoje=hojeSaoPaulo()){
 const base=Date.parse(hoje+'T12:00:00Z');if(!Number.isFinite(base))throw new Error('Data de consulta inválida');
 const dia=86400000,de=new Date(base-(config.diasPassados||0)*dia).getUTCFullYear(),ate=new Date(base+(config.diasFuturos||0)*dia).getUTCFullYear();
 const anos=[];for(let a=de;a<=ate;a++)anos.push(a);
 return Array.isArray(config.anosPermitidos)?anos.filter(a=>config.anosPermitidos.includes(a)):anos;
}
// Revisão manual: lista explícita (anosPermitidos) ou anos da janela, mais anosRevisao.
export function anosDaRevisao(config,hoje=hojeSaoPaulo()){
 const base=Array.isArray(config.anosPermitidos)?config.anosPermitidos:anosDaJanela(config,hoje);
 return [...new Set([...base,...(config.anosRevisao||[])])].sort((a,b)=>a-b);
}
