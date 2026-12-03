// Educational bulk-material model. Units: kg, m, s; flows displayed as t/h.
// It accounts for transport and residence time, not particle breakage or mill torque.
export const PLANT = {
  feedCapacityKg: 8000, productCapacityKg: 5000, millCapacityKg: 600,
  initialFeedKg: 4800, initialProductKg: 700, residenceSeconds: 18,
  feedLengthM: 6.68, productLengthM: 4.94, elevatorLengthM: 4.6,
} as const

export type PlantSettings = { feedEnabled: boolean; productEnabled: boolean; feedRateTph: number; waterEnabled: boolean; aspirationEnabled: boolean; returnPct: number }
export const DEFAULT_PLANT_SETTINGS: PlantSettings = { feedEnabled: true, productEnabled: true, feedRateTph: 36, waterEnabled: false, aspirationEnabled: false, returnPct: 0 }
export type PlantAction = 'refill' | 'ship' | 'refillWater'
export type PlantTelemetry = {
  timeS: number; settings: PlantSettings
  feedMassKg: number; productMassKg: number; millMassKg: number
  feedLevelPct: number; productLevelPct: number
  feedLow: boolean; feedHigh: boolean; productHigh: boolean; productLow: boolean
  feedFlowTph: number; millFlowTph: number; productFlowTph: number
  feedSpeedMs: number; productSpeedMs: number; elevatorSpeedMs: number
  feedCurrentA: number; productCurrentA: number; elevatorCurrentA: number
  feedTempC: number; elevatorTempC: number; elevatorRotation: boolean
  feedBeltKg: number[]; productBeltKg: number[]; elevatorKg: number[]
  feedDistanceM: number; productDistanceM: number; elevatorDistanceM: number
  feedReason: string; productReason: string; highLevelTrip: boolean
  addedKg: number; shippedKg: number; totalMassKg: number
  waterLevelPct: number; waterFlowM3h: number; aspirationRunning: boolean; airFlowM3h: number; returnFlowTph: number
}

export function validatePlantSettings(value: PlantSettings): string | null {
  if (!value || typeof value.feedEnabled !== 'boolean' || typeof value.productEnabled !== 'boolean') return 'Ожидаются состояния приводов.'
  if (!Number.isFinite(value.feedRateTph) || value.feedRateTph < 0 || value.feedRateTph > 60) return 'Подача: от 0 до 60 т/ч.'
  if (typeof value.waterEnabled !== 'boolean' || typeof value.aspirationEnabled !== 'boolean') return 'Проверьте команды воды и аспирации.'
  if (!Number.isFinite(value.returnPct) || value.returnPct < 0 || value.returnPct > 80) return 'Возврат: от 0 до 80 %.'
  return null
}

type Belt = { cells: number[]; length: number; speed: number; distance: number }
const sum = (a: number[]) => a.reduce((total, x) => total + x, 0)
const approach = (value: number, target: number, dt: number, tau = 0.7) => target + (value - target) * Math.exp(-dt / tau)

export function createPlantProcess() {
  let settings = { ...DEFAULT_PLANT_SETTINGS }
  let feedKg: number = PLANT.initialFeedKg, productKg: number = PLANT.initialProductKg, millKg = 0
  let timeS = 0, addedKg = 0, shippedKg = 0, highLevelTrip = false
  let feedFlow = 0, millFlow = 0, productFlow = 0, feedTempC = 25, elevatorTempC = 25
  let waterM3 = 8, waterFlowM3h = 0, returnFlow = 0
  let feedReason = 'Ожидание мельницы', productReason = 'Ожидание материала'
  const feed: Belt = { cells: Array(24).fill(0), length: PLANT.feedLengthM, speed: 0, distance: 0 }
  const product: Belt = { cells: Array(18).fill(0), length: PLANT.productLengthM, speed: 0, distance: 0 }
  const elevator: Belt = { cells: Array(16).fill(0), length: PLANT.elevatorLengthM, speed: 0, distance: 0 }
  const capacity = (belt: Belt) => 35 * belt.length / belt.cells.length
  // Conservative finite-volume transport. Downstream space limits every transfer.
  function move(belt: Belt, dt: number, outletRoom: number) {
    const fraction = Math.min(1, belt.speed * dt / (belt.length / belt.cells.length))
    const last = belt.cells.length - 1
    const out = Math.min(belt.cells[last] * fraction, Math.max(0, outletRoom))
    belt.cells[last] -= out
    for (let i = last - 1; i >= 0; i--) {
      const mass = Math.min(belt.cells[i] * fraction, Math.max(0, capacity(belt) - belt.cells[i + 1]))
      belt.cells[i] -= mass; belt.cells[i + 1] += mass
    }
    belt.distance += belt.speed * dt
    return out
  }
  function step(dt: number, rpm: number, motorOn: boolean, available: boolean) {
    timeS += dt
    if (productKg >= PLANT.productCapacityKg * 0.95) highLevelTrip = true
    if (productKg <= PLANT.productCapacityKg * 0.9) highLevelTrip = false
    const hasMaterial = sum(product.cells) + sum(elevator.cells) > 0.01 || (rpm > 0.1 && millKg > 0.01)
    const outputRun = available && settings.productEnabled && productKg < PLANT.productCapacityKg - 0.001 && (motorOn || hasMaterial)
    const feedRun = available && motorOn && rpm >= 2 && settings.feedEnabled && settings.productEnabled && !highLevelTrip && feedKg > 0.001 && millKg < PLANT.millCapacityKg * 0.95
    feedReason = !available ? 'Нет свежих данных мельницы' : !settings.feedEnabled ? 'Подача отключена'
      : !settings.productEnabled ? 'Блокировка: разгрузка отключена' : highLevelTrip ? 'Блокировка: высокий уровень продукта'
        : feedKg <= 0.001 ? 'Бункер сырья пуст' : !motorOn || rpm < 2 ? 'Ожидание мельницы ≥ 2 об/мин'
          : millKg >= PLANT.millCapacityKg * 0.95 ? 'Блокировка: накопление в мельнице' : settings.feedRateTph === 0 ? 'Задание подачи 0 т/ч' : 'Подача материала'
    productReason = !available ? 'Нет свежих данных мельницы' : !settings.productEnabled ? 'Разгрузка отключена'
      : productKg >= PLANT.productCapacityKg - 0.001 ? 'Бункер продукта заполнен' : outputRun ? 'Транспорт работает' : 'Ожидание материала'
    feed.speed = approach(feed.speed, feedRun && settings.feedRateTph > 0 ? 0.9 : 0, dt)
    product.speed = approach(product.speed, outputRun ? 1 : 0, dt)
    elevator.speed = approach(elevator.speed, outputRun ? 0.8 : 0, dt)
    for (const belt of [feed, product, elevator]) if (belt.speed < 0.0001) belt.speed = 0
    // Classifier divides elevator discharge; both destinations limit the transfer.
    const fraction = settings.returnPct / 100
    const productRoom = (PLANT.productCapacityKg - productKg) / (1 - fraction)
    const returnRoom = fraction > 0 ? (PLANT.millCapacityKg - millKg) / fraction : Infinity
    const classified = move(elevator, dt, Math.min(productRoom, returnRoom))
    const recycled = classified * fraction
    const toSilo = classified - recycled
    millKg += recycled; productKg += toSilo
    returnFlow = approach(returnFlow, recycled / dt * 3.6, dt, 0.6)
    const waterRun = settings.waterEnabled && waterM3 > 0
    const waterUsed = Math.min(waterM3, waterRun ? 2 / 3600 * dt : 0)
    waterM3 -= waterUsed
    waterFlowM3h = waterUsed / dt * 3600
    const toElevator = move(product, dt, capacity(elevator) - elevator.cells[0])
    elevator.cells[0] += toElevator
    const toProduct = available && settings.productEnabled && rpm > 0.1
      ? Math.min(millKg, millKg / PLANT.residenceSeconds * Math.min(2, rpm / 12) * dt, Math.max(0, capacity(product) - product.cells[0])) : 0
    millKg -= toProduct; product.cells[0] += toProduct
    const toMill = move(feed, dt, PLANT.millCapacityKg - millKg)
    millKg += toMill
    const fromFeed = feedRun ? Math.min(feedKg, settings.feedRateTph / 3.6 * dt,
      feed.speed * 22 * dt, Math.max(0, capacity(feed) - feed.cells[0])) : 0
    feedKg -= fromFeed; feed.cells[0] += fromFeed
    feedFlow = approach(feedFlow, fromFeed / dt * 3.6, dt, 0.6)
    millFlow = approach(millFlow, toProduct / dt * 3.6, dt, 0.6)
    productFlow = approach(productFlow, toSilo / dt * 3.6, dt, 0.6)
    feedTempC = approach(feedTempC, 25 + current(feed, 4, 0.11) ** 2 * 0.12, dt, 160)
    elevatorTempC = approach(elevatorTempC, 25 + current(elevator, 6, 0.14) ** 2 * 0.1, dt, 200)
  }
  function current(belt: Belt, idle: number, factor: number) {
    return belt.speed > 0.001 ? idle * belt.speed + sum(belt.cells) * factor : 0
  }
  return {
    advance(seconds: number, rpm: number, motorOn: boolean, available = true) {
      if (!Number.isFinite(seconds) || seconds <= 0 || !Number.isFinite(rpm)) return
      // Frozen inputs freeze bulk transport too; never invent flow during a link loss.
      if (!available) {
        feed.speed = product.speed = elevator.speed = 0
        feedFlow = millFlow = productFlow = 0
        waterFlowM3h = returnFlow = 0
        feedReason = productReason = 'Нет свежих данных мельницы'
        return
      }
      let remaining = Math.min(seconds, 60)
      while (remaining > 1e-9) { const dt = Math.min(0.05, remaining); step(dt, Math.abs(rpm), motorOn, available); remaining -= dt }
    },
    configure(next: Partial<PlantSettings>) {
      if (!next || typeof next !== 'object' || Array.isArray(next)) throw new Error('Ожидаются настройки цеха.')
      const merged = { ...settings, ...next }
      const error = validatePlantSettings(merged)
      if (error) throw new Error(error)
      settings = merged
    },
    action(action: PlantAction) {
      if (action === 'refill') { const mass = Math.min(2000, PLANT.feedCapacityKg - feedKg); feedKg += mass; addedKg += mass }
      else if (action === 'ship') { const mass = Math.min(2000, productKg); productKg -= mass; shippedKg += mass }
      else if (action === 'refillWater') waterM3 = 10
      else throw new Error('Неизвестное действие цеха.')
    },
    telemetry(): PlantTelemetry {
      return {
        timeS, settings: { ...settings }, feedMassKg: feedKg, productMassKg: productKg, millMassKg: millKg,
        feedLevelPct: feedKg / PLANT.feedCapacityKg * 100, productLevelPct: productKg / PLANT.productCapacityKg * 100,
        feedLow: feedKg <= PLANT.feedCapacityKg * 0.1, feedHigh: feedKg >= PLANT.feedCapacityKg * 0.9,
        productLow: productKg <= PLANT.productCapacityKg * 0.1, productHigh: productKg >= PLANT.productCapacityKg * 0.95,
        feedFlowTph: feedFlow, millFlowTph: millFlow, productFlowTph: productFlow,
        feedSpeedMs: feed.speed, productSpeedMs: product.speed, elevatorSpeedMs: elevator.speed,
        feedCurrentA: current(feed, 4, 0.11), productCurrentA: current(product, 4, 0.1), elevatorCurrentA: current(elevator, 6, 0.14),
        feedTempC, elevatorTempC, elevatorRotation: elevator.speed > 0.05,
        feedBeltKg: [...feed.cells], productBeltKg: [...product.cells], elevatorKg: [...elevator.cells],
        feedDistanceM: feed.distance, productDistanceM: product.distance, elevatorDistanceM: elevator.distance,
        feedReason, productReason, highLevelTrip, addedKg, shippedKg,
        waterLevelPct: waterM3 * 10, waterFlowM3h, aspirationRunning: settings.aspirationEnabled && feedReason !== 'Нет свежих данных мельницы',
        airFlowM3h: settings.aspirationEnabled && feedReason !== 'Нет свежих данных мельницы' ? 5000 : 0, returnFlowTph: returnFlow,
        totalMassKg: feedKg + productKg + millKg + sum(feed.cells) + sum(product.cells) + sum(elevator.cells),
      }
    },
  }
}
