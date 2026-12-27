package na.bes.driver

import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

data class V3(val x: Float, val y: Float, val z: Float) {
    operator fun plus(o: V3) = V3(x + o.x, y + o.y, z + o.z)
    operator fun minus(o: V3) = V3(x - o.x, y - o.y, z - o.z)
    operator fun times(k: Float) = V3(x * k, y * k, z * k)
    infix fun dot(o: V3) = x * o.x + y * o.y + z * o.z
    infix fun cross(o: V3) = V3(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x)
    val len get() = sqrt(this dot this)
}

enum class Kind(val id: String) { IMPACT("impact"), ROLLOVER("rollover"), BRAKE("brake"), TURN("turn"), BUMP("bump") }
data class Felt(val kind: Kind, val g: Float, val dvKmh: Float = 0f)

/**
 * Finds hard movements of the bus with the sensors of a phone in a holder.
 *
 * It follows the same idea as firmware/tracker/src/crash.h: a pothole pushes mostly upwards and is short, a crash takes
 * a lot of speed out of the bus sideways or forwards. A phone is harder than a tracker, because it can fall, be picked up or swing.
 * So a jolt alone is never enough. We also want to see that the bus was moving and then stands still.
 *
 *  - accelerometer: how strong, and in which direction
 *  - gyroscope:     how the phone turned. It keeps "up" correct during the jolt, shows sharp turns, and shows that someone holds the phone
 *  - GPS speed:     was the bus moving, and did it stop
 *
 * The limits are starting values. They must be tuned with recorded trips. The answer of the driver always comes before an alarm.
 * No Android code in here, so it is tested on a computer. Time is in seconds, acceleration in g, turning in radians per second.
 */
class CrashDetector(private val rangeG: Float = 8f, private val hasGyro: Boolean = true) {
    private val dvImpact = 5.5f          // m/s changed within 150 ms (about 20 km/h)
    private val dvClipped = 3.5f         // the same, when the sensor was at its limit: the real change was bigger than we can measure
    private val dvBlind = 9f             // the same, when there is no GPS to confirm it. A phone that falls from a holder reaches about 5
    private val peakImpact = min(4f, rangeG * .8f) // some phones cannot measure more than 4 g
    private val moving = 15f             // km/h before
    private val stopped = 10f            // km/h after
    private val confirm = 12.0           // seconds to come to a stop

    private var g = V3(0f, 0f, 0f)       // where gravity pulls, in the phone's own directions
    private var holder: V3? = null       // the same while the phone sits in its holder
    private var warm = 0f
    private var last = -1.0
    private var lastGyro = -1.0
    private var spin = 0f                // how fast the phone turns
    private var side = 0f                // sideways force from turning, in g
    private var slow = 0f

    private class Sample(val t: Double, val h: V3, val dt: Float, val size: Float)
    private val window = ArrayDeque<Sample>()
    private val speeds = ArrayDeque<Pair<Double, Float>>()

    private var lightSince = -1.0; private var fellAt = -99.0; private var joltAt = -99.0
    private var clippedAt = -99.0
    private var hitAt = -1.0; private var hitG = 0f; private var hitDv = 0f; private var hitSpeed = 0f; private var hitFell = false; private var hitBlind = false
    private var tiltAt = -1.0; private var tiltSpeed = 0f; private var tiltDone = false
    private var brakeAt = -1.0; private var turnAt = -1.0; private var spinAt = -99.0
    private var quietUntil = 0.0; private var styleUntil = 0.0; private var bumpUntil = 0.0

    fun onSpeed(t: Double, kmh: Float) {
        speeds.addLast(t to kmh); while (speeds.isNotEmpty() && t - speeds.first().first > 90) speeds.removeFirst()
    }

    private fun speed(t: Double) = speeds.lastOrNull()?.takeIf { t - it.first < 5 }?.second
    private fun before(t: Double, back: Double) = speeds.filter { t - it.first in 0.0..back }.maxOfOrNull { it.second } ?: 0f

    /** Nobody brakes like this to pick up a phone. */
    private fun abrupt(from: Double, was: Float) = speeds.any { it.first - from in .0..4.0 && it.second < was - min(25f, was * .7f) }

    fun onGyro(t: Double, w: V3) {
        val dt = if (lastGyro < 0) 0f else (t - lastGyro).toFloat().coerceIn(0f, .1f); lastGyro = t; spin = w.len
        if (spin > 1.5f) spinAt = t
        if (warm < 1f) return
        g -= (w cross g) * dt // the phone turned, so "down" is now somewhere else for it
        val v = (speed(t) ?: 0f) / 3.6f; val yaw = abs(w dot g) / max(g.len, .3f)
        side += (yaw * v / 9.81f - side) * part(dt, .3f)
    }

    private fun part(dt: Float, seconds: Float) = 1 - exp(-dt / seconds)

    fun onAccel(t: Double, a: V3): Felt? {
        val dt = if (last < 0) 0f else (t - last).toFloat().coerceIn(0f, .1f); last = t; val n = a.len
        if (warm < 1f) { g = if (warm == 0f) a else g + (a - g) * .1f; warm += max(dt, .001f); return null }
        g += (a - g) * part(dt, if (abs(n - 1) < .3f) 2.5f else 25f) // believe the accelerometer slowly, and hardly at all during jolts
        val up = g * (1 / max(g.len, .3f)); val m = a - g; val v = m dot up; val h = m - up * v

        window.addLast(Sample(t, h, dt, h.len)); while (t - window.first().t > .15) window.removeFirst()
        var sum = V3(0f, 0f, 0f); var peak = 0f; for (s in window) { sum += s.h * s.dt; peak = max(peak, s.size) }
        val dv = sum.len * 9.81f
        if (m.len > 2f) joltAt = t
        if (max(abs(a.x), max(abs(a.y), abs(a.z))) > rangeG * .95f) clippedAt = t
        if (n < .35f) { if (lightSince < 0) lightSince = t; if (t - lightSince > .12) fellAt = t } else lightSince = -1.0 // nothing holds the phone: it is falling

        return tipped(t, up) ?: impact(t, dv, peak) ?: style(t, dt, h, v)
    }

    private fun impact(t: Double, dv: Float, peak: Float): Felt? {
        if (hitAt < 0 && t >= quietUntil && dv >= (if (t - clippedAt < .15) dvClipped else dvImpact) && peak >= peakImpact) {
            val now = speed(t); val had = before(t, if (now == null) 60.0 else 3.0)
            if (had >= moving || now == null && speeds.isEmpty() && dv >= dvBlind && t - fellAt > 1) { hitAt = t; hitG = peak; hitDv = dv; hitSpeed = had; hitFell = t - fellAt < 1; hitBlind = speeds.isEmpty() }
        }
        if (hitAt < 0) return null
        if (t - hitAt < .3) { hitG = max(hitG, peak); hitDv = max(hitDv, dv) }
        val since = t - hitAt; val after = speeds.lastOrNull()?.takeIf { it.first > hitAt + .5 }?.second
        val lostGps = after == null && since > 6
        val stop = after != null && after < stopped && since > 1.5
        return when {
            (stop || lostGps) && (!hitFell || abrupt(hitAt, hitSpeed)) || hitBlind && since > 3 -> { quietUntil = t + 30; done(Felt(Kind.IMPACT, hitG, hitDv * 3.6f)) }
            since > confirm -> { quietUntil = t + 5; val b = hitG; hitAt = -1.0; if (hitFell) null else Felt(Kind.BUMP, b) } // drove on: a hard knock, not a crash
            else -> null
        }
    }
    private fun done(f: Felt): Felt { hitAt = -1.0; tiltAt = -1.0; tiltDone = true; return f }

    /** The bus lies on its side: tipped while moving, with a jolt, and then standing still. A driver who takes the phone out of its holder does not look like that. */
    private fun tipped(t: Double, up: V3): Felt? {
        val home = holder ?: up.also { holder = it }
        val tilt = acos((up dot home).coerceIn(-1f, 1f)) * 57.29578f
        if (tilt < 60) { if (tilt < 45) { val k = .0005f; val n = home + (up - home) * k; holder = n * (1 / n.len) }; tiltAt = -1.0; if (tilt < 30) tiltDone = false; return null }
        if (tiltAt < 0) { tiltAt = t; tiltSpeed = if (speed(t) == null) before(t, 60.0) else before(t, 3.0) }
        val since = t - tiltAt; val v = speed(t)
        if (!tiltDone && since > 1.5 && since < 15 && tiltSpeed >= moving && t - joltAt < 6 + since && joltAt > tiltAt - 5 && (v == null || v < stopped) && (abs(fellAt - tiltAt) > 2 || abrupt(tiltAt, tiltSpeed))) return done(Felt(Kind.ROLLOVER, max(hitG, 2f)))
        if (since > 20) { holder = up; tiltAt = -1.0; tiltDone = false } // the phone was put back in another way
        return null
    }

    private fun style(t: Double, dt: Float, h: V3, v: Float): Felt? {
        slow += (h.len - slow) * part(dt, .25f)
        val kmh = speed(t) ?: 0f; val inHand = t - spinAt < 2 // a bus cannot turn this fast, so someone is holding the phone
        val turning = hasGyro && side > .4f && kmh > 30 && !inHand
        turnAt = if (turning) (if (turnAt < 0) t else turnAt) else -1.0
        brakeAt = if (slow > .45f && kmh > 20 && side < .3f && !inHand) (if (brakeAt < 0) t else brakeAt) else -1.0
        if (t >= styleUntil && turnAt >= 0 && t - turnAt > .7) { styleUntil = t + 8; return Felt(Kind.TURN, side) }
        if (t >= styleUntil && brakeAt >= 0 && t - brakeAt > .6) { styleUntil = t + 8; return Felt(Kind.BRAKE, slow) }
        if (abs(v) > 3f && t >= bumpUntil && !inHand && t - fellAt > 2 && kmh > stopped) { bumpUntil = t + 10; return Felt(Kind.BUMP, abs(v)) }
        return null
    }
}
