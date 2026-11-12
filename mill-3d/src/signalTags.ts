// Educational identifiers for the digital twin; they do not configure PLC addresses.
export const tags = {
  rpm: 'ST-201', targetRpm: 'SP-201', angle: 'AT-201', bearingTemp: 'TT-203',
  motorCurrentA: 'IT-201', motorElectricalKw: 'WT-201', motorPowerKw: 'WT-202',
  motorTempC: 'TT-201', gearboxTempC: 'TT-202', vibrationMmS: 'VT-201',
  oilPressureBar: 'PT-201', oilTempC: 'TT-204', motorTorqueNm: 'CALC-M201',
  brakePowerKw: 'CALC-P203', torqueNm: 'CALC-M202', tangentialForceN: 'CALC-F201',
  loadTorqueNm: 'CALC-M203', leftBearingN: 'CALC-F202', rightBearingN: 'CALC-F203',
  mediaMass: 'CALC-W201', mediaVolume: 'CALC-V201', runningTime: 'CALC-H201', ballMass: 'CALC-W205',
  rotatingMass: 'CALC-W202', totalMass: 'CALC-W203', totalWeight: 'CALC-F204',
  mediaConfiguration: 'CFG-201', motorReady: 'RDY-201', motorRun: 'RUN-201',
  startCommand: 'CMD-201-START', stopCommand: 'CMD-201-STOP', pumpRun: 'RUN-202',
  lubricationReady: 'PS-201', pumpCommand: 'CMD-202', speedControl: 'MODE-201',
} as const

export const plcSignalTags: Record<string, string> = {
  'DB100.DBD0': tags.bearingTemp, 'DB100.DBX4.0': tags.motorReady,
  'DB100.DBX4.1': tags.startCommand, 'DB100.DBX4.2': tags.stopCommand,
  'DB100.DBD6': tags.rpm, 'DB100.DBD10': tags.angle, 'DB101.DBX0.0': tags.motorRun,
  'DB102.DBD0': 'SCHEMA-102', 'DB102.DBD4': tags.motorCurrentA,
  'DB102.DBD8': tags.motorElectricalKw, 'DB102.DBD12': tags.motorPowerKw,
  'DB102.DBD16': tags.motorTempC, 'DB102.DBD20': tags.gearboxTempC,
  'DB102.DBD24': tags.vibrationMmS, 'DB102.DBD28': tags.mediaMass,
  'DB102.DBD32': tags.mediaVolume, 'DB102.DBD36': tags.runningTime,
  'DB102.DBD40': 'CNT-102', 'DB102.DBD44': tags.oilPressureBar,
  'DB102.DBD48': tags.oilTempC, 'DB102.DBD52': tags.pumpRun,
  'DB102.DBD56': tags.lubricationReady, 'DB103.DBD0': 'SCHEMA-103',
  'DB103.DBX4.0': tags.pumpCommand, 'DB103.DBX4.1': tags.speedControl,
  'DB103.DBD8': tags.targetRpm,
}
