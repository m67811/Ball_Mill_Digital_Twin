import type { MillTelemetry } from './millPhysicsConfig'
import { tags } from './signalTags'

export type ChartMetric = 'rpm' | 'motorPowerKw' | 'motorElectricalKw' | 'motorCurrentA' | 'motorTempC' | 'gearboxTempC' | 'vibrationMmS' | 'oilPressureBar' | 'oilTempC' | 'motorTorqueNm' | 'brakePowerKw' | 'torqueNm' | 'tangentialForceN' | 'loadTorqueNm'

export const chartSignalTags: Record<ChartMetric, string> = {
  rpm: tags.rpm, motorPowerKw: tags.motorPowerKw, motorElectricalKw: tags.motorElectricalKw,
  motorCurrentA: tags.motorCurrentA, motorTempC: tags.motorTempC, gearboxTempC: tags.gearboxTempC,
  vibrationMmS: tags.vibrationMmS, oilPressureBar: tags.oilPressureBar, oilTempC: tags.oilTempC,
  motorTorqueNm: tags.motorTorqueNm, brakePowerKw: tags.brakePowerKw, torqueNm: tags.torqueNm,
  tangentialForceN: tags.tangentialForceN, loadTorqueNm: tags.loadTorqueNm,
}

export const chartMetrics: Record<ChartMetric, { title: string; unit: string; field: keyof MillTelemetry; scale: number }> = {
  rpm: { title: 'Скорость барабана', unit: 'об/мин', field: 'rpm', scale: 1 },
  motorPowerKw: { title: 'Мощность на валу', unit: 'кВт', field: 'motorPowerKw', scale: 1 },
  motorElectricalKw: { title: 'Потребляемая мощность', unit: 'кВт', field: 'motorElectricalKw', scale: 1 },
  motorCurrentA: { title: 'Ток двигателя', unit: 'А', field: 'motorCurrentA', scale: 1 },
  motorTempC: { title: 'Температура двигателя', unit: '°C', field: 'motorTempC', scale: 1 },
  gearboxTempC: { title: 'Температура редуктора', unit: '°C', field: 'gearboxTempC', scale: 1 },
  vibrationMmS: { title: 'Учебная вибрация', unit: 'мм/с', field: 'vibrationMmS', scale: 1 },
  oilPressureBar: { title: 'Давление масла', unit: 'бар', field: 'oilPressureBar', scale: 1 },
  oilTempC: { title: 'Температура масла', unit: '°C', field: 'oilTempC', scale: 1 },
  motorTorqueNm: { title: 'Момент двигателя', unit: 'Н·м', field: 'motorTorqueNm', scale: 1 },
  brakePowerKw: { title: 'Мощность торможения', unit: 'кВт', field: 'brakePowerKw', scale: 1 },
  torqueNm: { title: 'Момент барабана', unit: 'кН·м', field: 'torqueNm', scale: 0.001 },
  tangentialForceN: { title: 'Окружная сила', unit: 'кН', field: 'tangentialForceN', scale: 0.001 },
  loadTorqueNm: { title: 'Момент сопротивления', unit: 'кН·м', field: 'loadTorqueNm', scale: 0.001 },
}
