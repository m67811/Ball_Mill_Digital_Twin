import type { DriveProfile, MillSetup, MillTelemetry } from './millPhysicsConfig'

export type RemoteModelState = {
  ready: boolean
  connected: boolean
  lastWrite: number | null
  lastError: string | null
  targetRpm: number
  driveProfile: DriveProfile
  setup: MillSetup
  radius: number
  angleRad: number
  telemetry: MillTelemetry
  plcControl: { enabled: boolean; valid: boolean; error?: string | null; pumpOn?: boolean; speedEnabled?: boolean; targetRpm?: number | null }
  positions: number[]
}
