// Pesos de cada campo na avaliação (mantidos do cálculo original)
const PESOS_AVALIACAO = {
  xp: 0.00002,
  iv100: 1,
  stardust: 0.00010,
  traje: 1,
  insignia: 1,
  regionais: 1,
  lendario: 5,
  shiny: 10,
  mitico: 5,
  exclusivo: 1.2,
  efeito: 1.2,
  espaco_pokemon: 0.076,
  espaco_itens: 0.076,
};
const BONUS_CONTA_2016 = 1.5;

// Converte o texto digitado em um inteiro >= 0.
// Com milhar = true (campos de texto) aceita separador de milhar pt-BR ("5.000.000"),
// en ("5,000,000") ou espaços ("5 000 000"). Campos type="number" já chegam sem
// separadores e usam milhar = false, para "1.5" não virar 15.
// Campo vazio vale 0; negativos, decimais e textos inválidos retornam NaN.
function converterQuantidade(texto, milhar = true) {
  const limpo = String(texto ?? '').trim().replace(/[\s ]/g, '');
  if (limpo === '') return 0;
  if (/^\d+$/.test(limpo)) return Number(limpo);
  if (milhar && (/^\d{1,3}(\.\d{3})+$/.test(limpo) || /^\d{1,3}(,\d{3})+$/.test(limpo))) {
    return Number(limpo.replace(/[.,]/g, ''));
  }
  return NaN;
}

function calcularValor(campos) {
  let valor = campos.conta2016 ? BONUS_CONTA_2016 : 0;
  for (const [nome, peso] of Object.entries(PESOS_AVALIACAO)) {
    valor += (campos[nome] || 0) * peso;
  }
  return valor;
}

function formatarValor(valor) {
  return "R$ " + valor.toFixed(2);
}

function avaliar() {
  const f = document.getElementById("formulario");
  const resultado = document.getElementById("resultado");
  const campos = { conta2016: f.conta2016.checked };
  let primeiroInvalido = null;

  for (const nome of Object.keys(PESOS_AVALIACAO)) {
    const input = f[nome];
    // badInput: texto não numérico em type="number" chega como "" e não pode virar 0
    const numero = input.validity?.badInput ? NaN : converterQuantidade(input.value, input.type !== 'number');
    const invalido = Number.isNaN(numero);
    input.setAttribute('aria-invalid', String(invalido));
    if (invalido && !primeiroInvalido) primeiroInvalido = input;
    campos[nome] = numero;
  }

  if (primeiroInvalido) {
    const rotulo = document.querySelector(`label[for="${primeiroInvalido.id}"]`);
    const nomeCampo = rotulo ? rotulo.textContent.trim().replace(/:$/, '') : primeiroInvalido.name;
    resultado.textContent = `Valor inválido em "${nomeCampo}": use apenas números inteiros maiores ou iguais a zero.`;
    resultado.classList.add('erro');
    primeiroInvalido.focus();
    return;
  }

  resultado.textContent = formatarValor(calcularValor(campos));
  resultado.classList.remove('erro');
}

const formularioAvaliacao = document.getElementById("formulario");
if (formularioAvaliacao) {
  formularioAvaliacao.addEventListener("submit", evento => {
    evento.preventDefault();
    avaliar();
  });
}
