// Constantes PÚBLICAS (podem ir para o navegador).

export const REGIAO = {
  nome: 'Mato Grosso do Sul',
  centro: [-54.6, -20.6] as [number, number], // [lng, lat]
  zoomInicial: 5.6,
  // Caixa aceita para pedidos: MS com ~1° de folga (divisas com GO, MT, SP, PR, Paraguai e Bolívia).
  limites: { latMin: -26, latMax: -16, lngMin: -60, lngMax: -49 },
  // Retângulo que envolve o MS (aprox. -58,2 a -50,9 de longitude; -24,1 a -17,1 de latitude).
  enquadramento: [[-58.25, -24.15], [-50.85, -17.1]] as [[number, number], [number, number]],
  // Até onde o mapa deixa arrastar: o estado e um pouco dos vizinhos, para dar contexto.
  arrasteMaximo: [[-63.5, -28.5], [-45.5, -12.5]] as [[number, number], [number, number]],
};

export const TIPOS_AJUDA = {
  resgate: { rotulo: 'Resgate', descricao: 'Pessoas ilhadas ou em perigo' },
  agua: { rotulo: 'Água', descricao: 'Água potável' },
  comida: { rotulo: 'Comida', descricao: 'Alimentos' },
  abrigo: { rotulo: 'Abrigo', descricao: 'Lugar para ficar' },
  remedio: { rotulo: 'Remédio', descricao: 'Remédio ou atendimento' },
  barco: { rotulo: 'Barco', descricao: 'Transporte pela água' },
  outro: { rotulo: 'Outro', descricao: 'Outra necessidade' },
} as const;
export type TipoAjuda = keyof typeof TIPOS_AJUDA;
export const LISTA_TIPOS = Object.keys(TIPOS_AJUDA) as TipoAjuda[];

export const VULNERAVEIS = ['Criança', 'Bebê', 'Idoso', 'Gestante', 'Pessoa com deficiência', 'Doente / acamado', 'Precisa de remédio contínuo'] as const;

export const FONTES_OFICIAIS = {
  defesa_civil: 'Defesa Civil',
  prefeitura: 'Prefeitura',
  governo_estado: 'Governo do Estado',
  bombeiros: 'Corpo de Bombeiros',
  prf_rodovias: 'PRF / Rodovias',
  agua_energia: 'Água / Energia',
} as const;
export type FonteOficial = keyof typeof FONTES_OFICIAIS;

export const STATUS_PEDIDO = {
  aberto: 'Esperando ajuda',
  em_atendimento: 'Alguém está indo',
  aguardando_confirmacao: 'Entregue — falta confirmar',
  concluido: 'Concluído',
  expirado: 'Expirado',
  cancelado: 'Cancelado',
  removido: 'Removido pela moderação',
} as const;
export type StatusPedido = keyof typeof STATUS_PEDIDO;

// 79 municípios de MS (lista para padronizar o filtro; "outra" é aceita).
export const CIDADES_MS = [
  'Água Clara', 'Alcinópolis', 'Amambai', 'Anastácio', 'Anaurilândia', 'Angélica', 'Antônio João',
  'Aparecida do Taboado', 'Aquidauana', 'Aral Moreira', 'Bandeirantes', 'Bataguassu', 'Batayporã',
  'Bela Vista', 'Bodoquena', 'Bonito', 'Brasilândia', 'Caarapó', 'Camapuã', 'Campo Grande', 'Caracol',
  'Cassilândia', 'Chapadão do Sul', 'Corguinho', 'Coronel Sapucaia', 'Corumbá', 'Costa Rica', 'Coxim',
  'Deodápolis', 'Dois Irmãos do Buriti', 'Douradina', 'Dourados', 'Eldorado', 'Fátima do Sul',
  'Figueirão', 'Glória de Dourados', 'Guia Lopes da Laguna', 'Iguatemi', 'Inocência', 'Itaporã',
  'Itaquiraí', 'Ivinhema', 'Japorã', 'Jaraguari', 'Jardim', 'Jateí', 'Juti', 'Ladário', 'Laguna Carapã',
  'Maracaju', 'Miranda', 'Mundo Novo', 'Naviraí', 'Nioaque', 'Nova Alvorada do Sul', 'Nova Andradina',
  'Novo Horizonte do Sul', 'Paraíso das Águas', 'Paranaíba', 'Paranhos', 'Pedro Gomes', 'Ponta Porã',
  'Porto Murtinho', 'Ribas do Rio Pardo', 'Rio Brilhante', 'Rio Negro', 'Rio Verde de Mato Grosso',
  'Rochedo', 'Santa Rita do Pardo', 'São Gabriel do Oeste', 'Selvíria', 'Sete Quedas', 'Sidrolândia',
  'Sonora', 'Tacuru', 'Taquarussu', 'Terenos', 'Três Lagoas', 'Vicentina',
];

export const EMERGENCIA = { bombeiros: '193', defesaCivil: '199', samu: '192', policia: '190' };
