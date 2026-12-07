// Fases lunares pelo modelo de Meeus; os instantes são aproximações em UTC.
function luasCheiasDoMes(ano, mes) {
  const rad = graus => graus * Math.PI / 180;
  const seno = graus => Math.sin(rad(graus));
  const inicio = new Date(ano, mes, 1);
  const fim = new Date(ano, mes + 1, 1);
  const kInicial = Math.floor((ano + mes / 12 - 2000) * 12.3685) - 2;
  const resultado = [];

  for (let n = kInicial; n <= kInicial + 5; n++) {
    const k = n + 0.5;
    const t = k / 1236.85;
    const e = 1 - 0.002516 * t - 0.0000074 * t * t;
    const m = 2.5534 + 29.10535670 * k - 0.0000014 * t * t;
    const ml = 201.5643 + 385.81693528 * k + 0.0107582 * t * t + 0.00001238 * t ** 3;
    const f = 160.7108 + 390.67050284 * k - 0.0016118 * t * t - 0.00000227 * t ** 3;
    const omega = 124.7746 - 1.56375588 * k + 0.0020672 * t * t;
    let jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * t * t - 0.000000150 * t ** 3 + 0.00000000073 * t ** 4;
    jde += -0.40614 * seno(ml) + 0.17302 * e * seno(m) + 0.01614 * seno(2 * ml)
      + 0.01043 * seno(2 * f) + 0.00734 * e * seno(ml - m) - 0.00515 * e * seno(ml + m)
      + 0.00209 * e * e * seno(2 * m) - 0.00111 * seno(ml - 2 * f) - 0.00057 * seno(ml + 2 * f)
      + 0.00056 * e * seno(2 * ml + m) - 0.00042 * seno(3 * ml) + 0.00042 * e * seno(m + 2 * f)
      + 0.00038 * e * seno(m - 2 * f) - 0.00024 * e * seno(2 * ml - m) - 0.00017 * seno(omega)
      - 0.00007 * seno(ml + 2 * m) + 0.00004 * seno(2 * ml - 2 * f) + 0.00004 * seno(3 * m)
      + 0.00003 * seno(ml + m - 2 * f) + 0.00003 * seno(2 * ml + 2 * f)
      - 0.00003 * seno(ml + m + 2 * f) + 0.00003 * seno(ml - m + 2 * f)
      - 0.00002 * seno(ml - m - 2 * f) - 0.00002 * seno(3 * ml + m) + 0.00002 * seno(4 * ml);
    // TT–UTC aproximado para os anos disponíveis no calendário.
    const y = 2000 + k / 12.3685;
    const deltaT = y < 2005 ? 64 : 62.92 + 0.32217 * (y - 2000) + 0.005589 * (y - 2000) ** 2;
    const instante = new Date((jde - 2440587.5) * 86400000 - deltaT * 1000);
    if (instante >= inicio && instante < fim) resultado.push(instante);
  }
  return resultado;
}
