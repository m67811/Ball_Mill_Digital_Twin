import type { MillTelemetry } from './millPhysicsConfig.ts'

// Demonstration thresholds only, not equipment ratings or protection settings.
export function modelAdvisories(value: MillTelemetry, motorRunning: boolean): string[] {
  const result: string[] = []
  if (motorRunning && !value.lubricationReady) result.push('Недостаточное давление смазки')
  if (value.motorCurrentA >= 200) result.push('Повышенный ток двигателя')
  if (value.motorTempC >= 80) result.push('Повышенная температура двигателя')
  if (value.gearboxTempC >= 70) result.push('Повышенная температура редуктора')
  if (value.vibrationMmS >= 4) result.push('Повышенная условная вибрация')
  return result
}
