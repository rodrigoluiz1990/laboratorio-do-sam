export function diasDoMes(ano,mes) {
 const quantidade=new Date(ano,mes+1,0).getDate();
 return Array.from({length:quantidade},(_,i)=>`${ano}-${String(mes+1).padStart(2,'0')}-${String(i+1).padStart(2,'0')}`);
}
export function apareceNoDia(evento,dia) {
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(evento?.inicio||''))return false;
 const inicio=evento.inicio.slice(0,10),fim=(evento.fim||evento.inicio).slice(0,10);
 return inicio<=dia&&fim>=dia;
}
export function destaque({acao,decisao,tipo}) {
 if(decisao==='ignorar')return 'ignorado';
 if(acao==='remover')return 'excluido';
 if(acao==='substituir')return 'alterado';
 return tipo==='pendencia'?'pendencia':'novo';
}

// Mesma apresentação dos horários usada no calendário público (dados.js).
export function horarioDoEvento(evento,dia) {
 const inicio=evento.inicio?.slice(0,10),fim=evento.fim?.slice(0,10);
 const de=evento.inicio?.slice(11,16),ate=evento.fim?.slice(11,16);
 if(inicio===fim)return de&&ate?`(${de} – ${ate})`:'';
 if(dia===inicio&&de)return `(Início: ${de})`;
 if(dia===fim&&ate)return `(Termina: ${ate})`;
 return '';
}

export function imagemDaProposta(atual,fonte) {
 return fonte?.img || atual?.img || '';
}
