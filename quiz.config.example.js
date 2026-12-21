// MODELO PÚBLICO — copie para `quiz.config.js` e edite as perguntas.
// O arquivo real `quiz.config.js` NÃO deve ser commitado: ele contém o gabarito.
//
// Depois de editar, aplique no Supabase com:
//   cp quiz.config.example.js quiz.config.js   (primeira vez)
//   npm run seed
//
// Estrutura de cada pergunta:
//   id             identificador único (texto)
//   pista          texto da pista/pergunta
//   alternativas   exatamente 4 textos
//   correta        índice da alternativa certa (0 a 3)
//   tempoSegundos  opcional; se faltar, usa tempoPadraoSegundos

module.exports = {
  titulo: "Quiz da Família",
  subtitulo: "Quem será a pessoa misteriosa?",
  tempoPadraoSegundos: 20,
  pontuacao: {
    base: 1000,
    bonusVelocidadeMax: 500,
    bonusSequencia: 100
  },
  revelacao: {
    nome: "A PESSOA MISTERIOSA!",
    frase: "Troque esta frase pela revelação de verdade antes de jogar."
  },
  perguntas: [
    {
      id: "exemplo-1",
      pista: "Pista de exemplo: troque este texto por uma pista de verdade.",
      alternativas: [
        "Resposta de exemplo A",
        "Resposta de exemplo B",
        "Resposta de exemplo C",
        "Resposta de exemplo D"
      ],
      correta: 0,
      tempoSegundos: 20
    },
    {
      id: "exemplo-2",
      pista: "Outra pista de exemplo. Você pode adicionar ou remover perguntas livremente.",
      alternativas: [
        "Opção 1",
        "Opção 2",
        "Opção 3",
        "Opção 4"
      ],
      correta: 2,
      tempoSegundos: 20
    }
  ]
};
