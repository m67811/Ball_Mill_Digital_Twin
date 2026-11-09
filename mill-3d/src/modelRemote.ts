import type { MillSetup, MillTelemetry } from './millPhysicsConfig'

export type RemoteModelState = {
  ready: boolean
  connected: boolean
  lastWrite: number | null
  lastError: string | null
  targetRpm: number
  setup: MillSetup
  radius: number
  angleRad: number
  telemetry: MillTelemetry
  positions: number[]
}
