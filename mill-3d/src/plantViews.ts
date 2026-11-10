export type PlantView = 'overview' | 'feed' | 'mill' | 'product'

export const plantViews: Record<PlantView, {
  number: string; title: string; subtitle: string; description: string
  position: [number, number, number]; target: [number, number, number]
}> = {
  overview: {
    number: '00', title: 'Весь цех', subtitle: 'Технологическая линия',
    description: 'Движение сырья, транспорт и датчики. Выберите участок для подробного осмотра.',
    position: [17, 15, 25], target: [0, 1.8, -1],
  },
  feed: {
    number: '01', title: 'Подача', subtitle: 'Бункер → конвейер',
    description: 'Накопительный бункер, дозирующий питатель и ленточный конвейер к загрузочному шнеку.',
    position: [13, 8, 10], target: [7, 2.3, 0],
  },
  mill: {
    number: '02', title: 'Мельница', subtitle: 'Измельчение',
    description: 'Барабан, мелющие шары и привод. Здесь доступны разрез, физика и показания модели.',
    position: [7.6, 5.6, 10.2], target: [-0.9, 1.55, 0.45],
  },
  product: {
    number: '03', title: 'Выгрузка', subtitle: 'Элеватор → бункер',
    description: 'Разгрузочный лоток, отводящий конвейер, ковшовый элеватор и бункер готового продукта.',
    position: [-16, 9, 9], target: [-8, 2.3, -2],
  },
}
