import RAPIER from '@dimforge/rapier3d-compat'
import type { RigidBody } from '@dimforge/rapier3d-compat'
import { DEFAULT_DRIVE_PROFILE, DEFAULT_SETUP, DRIVE, MEDIA, MOTOR, packingSites, setupSummary, validateSetup } from './millPhysicsConfig.ts'
import type { DriveProfile, MillSetup, MillTelemetry } from './millPhysicsConfig.ts'

let initialization: Promise<void> | undefined
const rotationX = (angle: number) => ({ x: Math.sin(angle / 2), y: 0, z: 0, w: Math.cos(angle / 2) })

/** Rigid spheres in a complete, torque-driven rotating vessel.
 * The visual cutaway never removes a physical collider.
 * Media reactions act on the dynamic drum. Ore breakage and fluid forces are omitted.
 */
export class GrindingSimulation {
  readonly world: RAPIER.World
  readonly rotor: RigidBody
  readonly balls: RigidBody[] = []
  readonly previousPositions: Float32Array
  readonly positions: Float32Array
  readonly setup: MillSetup
  readonly summary: ReturnType<typeof setupSummary>
  readonly radius: number
  rpm = 0
  commandRpm = 0
  angle = 0
  previousAngle = 0
  private accumulator = 0
  private disposed = false
  private integral = 0
  private brakeHeld = true
  private driveTorque = 0
  private filteredTorque = 0
  private filteredLoad = 0
  private filteredPower = 0
  private filteredBrakePower = 0
  private motorTempC: number = MOTOR.ambientC
  private gearboxTempC: number = MOTOR.ambientC
  private vibrationMmS = 0
  private runningSeconds = 0
  private motorEnergized = false
  private oilPressureBar = 0
  private oilTempC: number = MOTOR.ambientC
  private lubricationPumpOn = false
  private limitedTime = 0
  private inertia = 0
  private leftBearing = 0
  private rightBearing = 0
  private stopping = false
  private brakingRateRpmPerSecond = 0

  constructor(setup: MillSetup = DEFAULT_SETUP) {
    const invalid = validateSetup(setup)
    if (invalid) throw new Error(invalid)
    this.setup = { ...setup }
    this.summary = setupSummary(setup)
    this.radius = this.summary.radius
    this.positions = new Float32Array(setup.count * 3)
    this.previousPositions = new Float32Array(setup.count * 3)
    this.world = new RAPIER.World({ x: 0, y: -MEDIA.gravity, z: 0 })
    this.world.timestep = MEDIA.timestep
    this.world.numSolverIterations = 6
    this.world.integrationParameters.contact_natural_frequency = 180
    this.world.integrationParameters.normalizedAllowedLinearError = 0.0002
    this.world.maxCcdSubsteps = 2
    this.rotor = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .lockTranslations().enabledRotations(false, false, false).setCanSleep(false)
      .setAdditionalMassProperties(setup.rotatingMassKg, { x: 0, y: 0, z: 0 },
        { x: this.summary.dryInertia, y: this.summary.dryInertia, z: this.summary.dryInertia },
        { x: 0, y: 0, z: 0, w: 1 }))

    const wallSegments = 64
    const vertices: number[] = []
    const triangles: number[] = []
    // A single continuous inside surface avoids artificial edges between wall boxes.
    for (let i = 0; i < wallSegments; i++) {
      const a = i * Math.PI * 2 / wallSegments
      for (const side of [-1, 1]) vertices.push(side * (MEDIA.halfLength + 0.04),
        MEDIA.innerRadius * Math.cos(a), MEDIA.innerRadius * Math.sin(a))
      const next = (i + 1) % wallSegments
      triangles.push(i * 2, i * 2 + 1, next * 2, i * 2 + 1, next * 2 + 1, next * 2)
    }
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(vertices),
      new Uint32Array(triangles), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
      .setDensity(0).setFriction(0.65).setRestitution(0.12).setContactSkin(Math.min(0.01, this.radius * 0.08)), this.rotor)
    for (let i = 0; i < MEDIA.lifterCount; i++) {
      const a = i * Math.PI * 2 / MEDIA.lifterCount
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(MEDIA.lifterHalfLength, MEDIA.lifterHalfSize, MEDIA.lifterHalfSize)
          .setTranslation(0, MEDIA.lifterRadius * Math.cos(a), MEDIA.lifterRadius * Math.sin(a))
          .setRotation(rotationX(a)).setDensity(0).setFriction(0.7).setRestitution(0.12), this.rotor,
      )
    }
    // End liners plus the media-retaining grates are approximated by closed end planes.
    for (const side of [-1, 1]) {
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.05, 1.08, 1.08)
          .setTranslation(side * (MEDIA.halfLength + 0.05), 0, 0)
          .setDensity(0).setFriction(0.5).setRestitution(0.12), this.rotor,
      )
    }

    for (const [x, y, z] of packingSites(setup.diameterMm).slice(0, setup.count)) {
          const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(x, y, z).setLinearDamping(0.025).setAngularDamping(0.18)
            .setCcdEnabled(true).setCanSleep(true))
          this.world.createCollider(RAPIER.ColliderDesc.ball(this.radius)
            .setDensity(MEDIA.density).setFriction(0.4).setRestitution(0.2).setContactSkin(0.002), body)
          const index = this.balls.length * 3
          this.positions.set([x, y, z], index)
          this.balls.push(body)
    }
    if (this.balls.length !== setup.count) {
      this.world.free()
      throw new Error('Unable to place the requested grinding charge without initial overlap.')
    }
    this.previousPositions.set(this.positions)
    this.updateMassMetrics()
  }

  private updateMassMetrics() {
    const mass = this.summary.ballMassKg
    this.inertia = this.summary.dryInertia
    this.leftBearing = this.setup.rotatingMassKg * MEDIA.gravity / 2
    this.rightBearing = this.leftBearing
    for (let i = 0; i < this.balls.length; i++) {
      const x = this.positions[i * 3], y = this.positions[i * 3 + 1], z = this.positions[i * 3 + 2]
      this.inertia += mass * (y * y + z * z + 0.4 * this.radius ** 2)
      this.leftBearing += mass * MEDIA.gravity * (0.5 - x / DRIVE.bearingSpan)
      this.rightBearing += mass * MEDIA.gravity * (0.5 + x / DRIVE.bearingSpan)
    }
  }

  telemetry(): MillTelemetry {
    const ratio = this.filteredPower >= 0 ? DRIVE.gearRatio * DRIVE.efficiency : DRIVE.gearRatio / DRIVE.efficiency
    // Approximate active power and current; idle current is treated as reactive.
    const motorElectricalKw = this.motorEnergized ? Math.max(0, this.filteredPower) / MOTOR.efficiency + 1 : 0
    const activeCurrent = motorElectricalKw * 1000 / (Math.sqrt(3) * MOTOR.voltageV)
    const reactiveCurrent = activeCurrent * Math.tan(Math.acos(MOTOR.powerFactor))
    const motorCurrentA = this.motorEnergized ? Math.hypot(activeCurrent, reactiveCurrent + MOTOR.idleCurrentA) : 0
    return {
      rpm: this.rpm, angleDeg: ((this.angle * 180 / Math.PI) % 360 + 360) % 360,
      commandRpm: this.commandRpm, torqueNm: this.filteredTorque,
      loadTorqueNm: this.filteredLoad, tangentialForceN: this.filteredTorque / DRIVE.pitchRadius,
      motorTorqueNm: this.brakeHeld ? 0 : this.filteredTorque / ratio,
      motorPowerKw: this.filteredPower, brakePowerKw: this.filteredBrakePower,
      motorElectricalKw, motorCurrentA, motorTempC: this.motorTempC,
      gearboxTempC: this.gearboxTempC, vibrationMmS: this.vibrationMmS, runningSeconds: this.runningSeconds,
      oilPressureBar: this.oilPressureBar, oilTempC: this.oilTempC,
      lubricationPumpOn: this.lubricationPumpOn, lubricationReady: this.oilPressureBar >= 1.5,
      leftBearingN: this.leftBearing, rightBearingN: this.rightBearing,
      inertiaKgM2: this.inertia, limited: this.limitedTime > 0.35, brakeHeld: this.brakeHeld,
    }
  }

  get interpolation() { return this.accumulator / MEDIA.timestep }
  get renderAngle() { return this.previousAngle + (this.angle - this.previousAngle) * this.interpolation }

  // Seed the background model from the last values already present in DB100.
  initializeMotion(speedRpm: number, angleDeg: number) {
    const angle = angleDeg * Math.PI / 180
    this.angle = angle
    this.previousAngle = angle
    this.rotor.setRotation(rotationX(angle), true)
    if (speedRpm > 0.001) {
      this.rotor.setEnabledRotations(true, false, false, true)
      this.rotor.setAngvel({ x: speedRpm * Math.PI * 2 / 60, y: 0, z: 0 }, true)
      this.rpm = speedRpm
      this.commandRpm = speedRpm
      this.brakeHeld = false
    }
  }

  advance(delta: number, running: boolean, targetRpm: number, profile: DriveProfile = DEFAULT_DRIVE_PROFILE, pumpOn = false) {
    if (this.disposed) return
    this.motorEnergized = running
    this.lubricationPumpOn = pumpOn
    if (!running && !this.brakeHeld && !this.stopping) {
      // Capture measured speed once, including when restoring a moving PLC state.
      this.commandRpm = this.rpm
      this.brakingRateRpmPerSecond = Math.abs(this.rpm) / profile.stopSeconds
      this.integral = 0
      this.stopping = true
    }
    if (running) this.stopping = false
    this.accumulator += Math.min(Math.max(delta, 0), MEDIA.maxFrameDelta)
    const target = running ? Math.max(0, Math.min(targetRpm, 30)) : 0
    while (this.accumulator + 1e-10 >= MEDIA.timestep) {
      this.previousPositions.set(this.positions)
      this.previousAngle = this.angle
      const oldCommand = this.commandRpm
      const rampRate = running ? Math.max(target, 1) / profile.startSeconds : this.brakingRateRpmPerSecond
      this.commandRpm += Math.sign(target - this.commandRpm) * Math.min(Math.abs(target - this.commandRpm), rampRate * MEDIA.timestep)
      if (running && this.brakeHeld) {
        this.rotor.setEnabledRotations(true, false, false, true)
        this.brakeHeld = false
        this.integral = 0
      }
      const omegaBefore = this.rotor.angvel().x
      const friction = this.brakeHeld ? 0 :
        0.004 * (this.setup.rotatingMassKg + this.summary.mediaMassKg) * MEDIA.gravity * 0.35 * Math.tanh(omegaBefore / 0.05) + 120 * omegaBefore
      this.rotor.resetTorques(true)
      this.driveTorque = 0
      if (!this.brakeHeld) {
        const error = this.commandRpm * Math.PI * 2 / 60 - omegaBefore
        const feedforward = this.inertia * (this.commandRpm - oldCommand) * Math.PI * 2 / 60 / MEDIA.timestep
        const kp = this.inertia * 4, ki = this.inertia * 3
        const demand = feedforward + kp * error + ki * this.integral + friction
        // Service braking is sized to hold the maximum gravitational media moment.
        const limit = running ? this.setup.maxDrumTorqueNm : Math.max(this.setup.maxDrumTorqueNm, this.summary.mediaMassKg * MEDIA.gravity * MEDIA.innerRadius)
        this.driveTorque = Math.max(-limit, Math.min(limit, demand))
        if (!running) {
          // A controlled drive may supply torque to prevent the charge from stopping too quickly.
          // Motoring torque remains limited by the drive; the service brake has its own limit.
          if (this.driveTorque * omegaBefore > 0) {
            this.driveTorque = Math.sign(this.driveTorque) * Math.min(Math.abs(this.driveTorque), this.setup.maxDrumTorqueNm)
          }
          if (Math.abs(demand - this.driveTorque) < 1e-6 || (demand - this.driveTorque) * error < 0) this.integral += error * MEDIA.timestep
        } else if (Math.abs(demand) < limit || demand * error < 0) this.integral += error * MEDIA.timestep
        this.limitedTime = running && Math.abs(demand) >= limit && Math.abs(error) > 0.08 ? this.limitedTime + MEDIA.timestep : 0
        this.rotor.addTorque({ x: this.driveTorque - friction, y: 0, z: 0 }, true)
      }
      this.world.step()
      const omega = this.rotor.angvel().x
      this.rpm = omega * 60 / (Math.PI * 2)
      const loadTorque = this.brakeHeld ? 0 : this.driveTorque - friction - this.summary.dryInertia * (omega - omegaBefore) / MEDIA.timestep
      const smoothing = 1 - Math.exp(-MEDIA.timestep / 0.3)
      this.filteredTorque += smoothing * (this.driveTorque - this.filteredTorque)
      this.filteredLoad += smoothing * (loadTorque - this.filteredLoad)
      const power = this.driveTorque * omega / 1000
      const motorPower = running || power > 0 ? (power >= 0 ? power / DRIVE.efficiency : power * DRIVE.efficiency) : 0
      this.filteredPower += smoothing * (motorPower - this.filteredPower)
      this.filteredBrakePower += smoothing * ((running ? 0 : Math.max(0, -power)) - this.filteredBrakePower)
      // First-order illustrative heating/cooling; vibration is a synthetic trend,
      // not a measurement or a bearing-defect diagnostic.
      if (running) this.runningSeconds += MEDIA.timestep
      const load = running ? Math.min(2, Math.abs(this.filteredTorque) / this.setup.maxDrumTorqueNm) : 0
      const motorTarget = MOTOR.ambientC + (running ? 8 + 70 * load * load : 0)
      const gearboxTarget = MOTOR.ambientC + Math.min(50, Math.abs(this.rpm) * 1.1 + 12 * load)
      this.motorTempC += (motorTarget - this.motorTempC) * (1 - Math.exp(-MEDIA.timestep / 240))
      this.gearboxTempC += (gearboxTarget - this.gearboxTempC) * (1 - Math.exp(-MEDIA.timestep / 360))
      const vibrationTarget = Math.min(8, Math.abs(this.rpm) / 30 * (1 + this.summary.solidPercent / 20))
      this.vibrationMmS += (vibrationTarget - this.vibrationMmS) * (1 - Math.exp(-MEDIA.timestep / 2))
      this.oilPressureBar += ((pumpOn ? 2.5 : 0) - this.oilPressureBar) * (1 - Math.exp(-MEDIA.timestep / (pumpOn ? 3 : 5)))
      const oilTarget = MOTOR.ambientC + (pumpOn ? 3 : 0) + Math.abs(this.rpm) * 0.5
      this.oilTempC += (oilTarget - this.oilTempC) * (1 - Math.exp(-MEDIA.timestep / 360))
      if (!running && (Math.abs(this.rpm) < 0.05 || omegaBefore * omega < 0)) {
        this.rotor.setAngvel({ x: 0, y: 0, z: 0 }, true)
        this.rotor.setEnabledRotations(false, false, false, true)
        this.brakeHeld = true
        this.integral = 0
        this.commandRpm = 0
        this.rpm = 0
        this.stopping = false
      }
      const attitude = this.rotor.rotation()
      const measuredAngle = 2 * Math.atan2(attitude.x, attitude.w)
      this.angle += Math.atan2(Math.sin(measuredAngle - this.angle), Math.cos(measuredAngle - this.angle))
      for (let i = 0; i < this.balls.length; i++) {
        const p = this.balls[i].translation()
        this.positions[i * 3] = p.x
        this.positions[i * 3 + 1] = p.y
        this.positions[i * 3 + 2] = p.z
      }
      this.updateMassMetrics()
      this.accumulator = Math.max(0, this.accumulator - MEDIA.timestep)
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.world.free()
  }
}

export async function createGrindingSimulation(setup: MillSetup = DEFAULT_SETUP) {
  initialization ??= RAPIER.init()
  await initialization
  return new GrindingSimulation(setup)
}
