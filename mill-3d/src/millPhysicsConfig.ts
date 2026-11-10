// Demonstration scale: one scene unit is treated as one metre by the solver.
// Media are enlarged for readability; contact parameters are not calibrated to a plant.
export const MEDIA = {
  count: 320,
  radius: 0.11,
  density: 7800,
  gravity: 9.81,
  innerRadius: 0.974,
  halfLength: 2.0725,
  lifterRadius: 0.94,
  lifterHalfSize: 0.045,
  lifterHalfLength: 1.975,
  lifterCount: 12,
  timestep: 1 / 120,
  maxFrameDelta: 0.1,
} as const

export type PhysicsStatus = 'loading' | 'ready' | 'error'

export type DriveProfile = {
  startSeconds: number
  stopSeconds: number
}

// Demonstration settings, not calibrated to a particular mill.
export const DEFAULT_DRIVE_PROFILE: DriveProfile = { startSeconds: 10, stopSeconds: 25 }

export function validateDriveProfile(profile: DriveProfile): string | null {
  if (!profile || !Number.isFinite(profile.startSeconds) || !Number.isFinite(profile.stopSeconds)) return 'Введите числовые значения времени.'
  if (profile.startSeconds < 1 || profile.startSeconds > 120) return 'Время разгона: от 1 до 120 с.'
  if (profile.stopSeconds < 1 || profile.stopSeconds > 120) return 'Время торможения: от 1 до 120 с.'
  return null
}

export type MillSetup = {
  diameterMm: number
  count: number
  emptyMillMassKg: number
  rotatingMassKg: number
  maxDrumTorqueNm: number
}

export const DEFAULT_SETUP: MillSetup = {
  diameterMm: MEDIA.radius * 2000,
  count: MEDIA.count,
  emptyMillMassKg: 30000,
  rotatingMassKg: 12000,
  maxDrumTorqueNm: 80000,
}

export const DRIVE = {
  gearRatio: 24,
  efficiency: 0.9,
  pitchRadius: 1.3,
  bearingSpan: 6.2,
  outerDrumRadius: 1.08,
  maxBalls: 500,
  minDiameterMm: 80,
  maxDiameterMm: 260,
  maxSolidFraction: 0.30,
} as const

// Illustrative three-phase motor parameters; they are not nameplate values.
export const MOTOR = { voltageV: 400, powerFactor: 0.85, efficiency: 0.92, idleCurrentA: 15, ambientC: 25 } as const

export type MillTelemetry = {
  rpm: number
  angleDeg: number
  commandRpm: number
  torqueNm: number
  loadTorqueNm: number
  tangentialForceN: number
  motorTorqueNm: number
  motorPowerKw: number
  motorElectricalKw: number
  motorCurrentA: number
  motorTempC: number
  gearboxTempC: number
  vibrationMmS: number
  runningSeconds: number
  oilPressureBar: number
  oilTempC: number
  lubricationPumpOn: boolean
  lubricationReady: boolean
  brakePowerKw: number
  leftBearingN: number
  rightBearingN: number
  inertiaKgM2: number
  limited: boolean
  brakeHeld: boolean
}

export function setupSummary(setup: MillSetup) {
  const radius = setup.diameterMm / 2000
  const ballVolume = 4 / 3 * Math.PI * radius ** 3
  const ballMassKg = ballVolume * MEDIA.density
  const mediaMassKg = ballMassKg * setup.count
  const chamberVolume = Math.PI * MEDIA.innerRadius ** 2 * MEDIA.halfLength * 2
  return {
    radius, ballMassKg, mediaMassKg,
    totalMassKg: setup.emptyMillMassKg + mediaMassKg,
    weightN: (setup.emptyMillMassKg + mediaMassKg) * MEDIA.gravity,
    solidPercent: setup.count * ballVolume / chamberVolume * 100,
    dryInertia: setup.rotatingMassKg * (DRIVE.outerDrumRadius ** 2 + MEDIA.innerRadius ** 2) / 2,
  }
}

// A shared packing rule drives the UI limits and actual initial sphere locations.
// Lower layers are filled first; every candidate is outside the lifter tips.
export function packingSites(diameterMm: number): [number, number, number][] {
  if (!Number.isFinite(diameterMm) || diameterMm < DRIVE.minDiameterMm || diameterMm > DRIVE.maxDiameterMm) return []
  const r = diameterMm / 2000
  const spacing = 2 * r + 0.006
  const safeRadius = MEDIA.lifterRadius - MEDIA.lifterHalfSize - r - 0.006
  const nx = Math.floor(2 * (MEDIA.halfLength - r - 0.01) / spacing) + 1
  const n = Math.floor(2 * safeRadius / spacing) + 1
  const volume = Math.PI * MEDIA.innerRadius ** 2 * 2 * MEDIA.halfLength
  const limit = Math.min(DRIVE.maxBalls, Math.floor(DRIVE.maxSolidFraction * volume / (4 / 3 * Math.PI * r ** 3)))
  const sites: [number, number, number][] = []
  const axial = Array.from({ length: nx }, (_, i) => (i - (nx - 1) / 2) * spacing)
    .sort((a, b) => Math.abs(a) - Math.abs(b) || a - b)
  for (let layer = 0; layer < n && sites.length < limit; layer++) {
    const y = (layer - (n - 1) / 2) * spacing
    for (let column = 0; column < n && sites.length < limit; column++) {
      const z = (column - (n - 1) / 2) * spacing
      if (Math.hypot(y, z) > safeRadius) continue
      for (const x of axial) {
        if (sites.length >= limit) break
        sites.push([x, y, z])
      }
    }
  }
  return sites
}

export function validateSetup(setup: MillSetup): string | null {
  if (!Object.values(setup).every(Number.isFinite)) return 'Введите числовые значения.'
  if (setup.diameterMm < 80 || setup.diameterMm > 260) return 'Диаметр должен быть от 80 до 260 мм.'
  const capacity = packingSites(setup.diameterMm).length
  if (!Number.isInteger(setup.count) || setup.count < 0 || setup.count > capacity) return 'Для этого диаметра допустимо от 0 до ' + capacity + ' шаров.'
  if (setup.emptyMillMassKg < 1000 || setup.emptyMillMassKg > 100000) return 'Масса пустой мельницы: от 1 до 100 т.'
  if (setup.rotatingMassKg < 500 || setup.rotatingMassKg > setup.emptyMillMassKg) return 'Вращающаяся часть должна весить от 0,5 т до массы пустой мельницы.'
  if (setup.maxDrumTorqueNm < 1000 || setup.maxDrumTorqueNm > 250000) return 'Предел момента: от 1 до 250 кН·м.'
  return null
}
