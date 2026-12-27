package na.bes.driver

import java.util.Random
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Made-up movements. They show that the logic does what we mean, not that the limits are right for a real bus. */
class CrashDetectorTest {
    private val none = { _: Double -> V3(0f, 0f, 0f) }
    private fun pulse(t: Double, at: Double, len: Double, g: Float) = if (t in at..(at + len)) (g * sin(PI * (t - at) / len)).toFloat() else 0f

    /** x is forward, y is left, z is up, in the bus. turn is the turning speed of the phone, in the phone's own directions. */
    private fun drive(
        secs: Double, move: (Double) -> V3 = none, speed: (Double) -> Float?, turn: (Double) -> V3 = none,
        hz: Int = 200, range: Float = 8f, gyro: Boolean = true, free: (Double) -> Boolean = { false }, holder: Float = 35f, seed: Long = 7,
    ): Map<Kind, Int> {
        val d = CrashDetector(range, gyro); val rnd = Random(seed); val out = mutableMapOf<Kind, Int>(); val dt = 1.0 / hz
        // the phone leans in its holder; ex, ey and ez are the directions of the bus as the phone sees them
        val a = holder / 57.29578f; var ex = V3(cos(a), 0f, sin(a)); var ey = V3(0f, 1f, 0f); var ez = V3(-sin(a), 0f, cos(a)); var t = 0.0; var s = 0
        while (t < secs) {
            val w = turn(t); val step = w * dt.toFloat()
            fun r(v: V3): V3 { val n = v - (step cross v); return n * (1 / n.len) }
            ex = r(ex); ey = r(ey); ez = r(ez)
            if (gyro) d.onGyro(t, w + V3(noise(rnd, .02f), noise(rnd, .02f), noise(rnd, .02f)))
            val m = move(t); val grav = if (free(t)) 0f else 1f; val p = ex * m.x + ey * m.y + ez * (m.z + grav)
            fun cut(v: Float) = (v + noise(rnd, .1f)).coerceIn(-range, range)
            if (t >= s) { val v = speed(t); if (v != null) d.onSpeed(t, v); s++ }
            d.onAccel(t, V3(cut(p.x), cut(p.y), cut(p.z)))?.let { out[it.kind] = (out[it.kind] ?: 0) + 1 }
            t += dt
        }
        return out
    }
    private fun noise(r: Random, k: Float) = (r.nextGaussian() * k).toFloat()
    private fun at(v: Float): (Double) -> Float? = { v }
    private fun stopAt(t0: Double, v: Float, secs: Double = 1.5): (Double) -> Float? = { t -> if (t < t0) v else max(0f, (v * (1 - (t - t0) / secs)).toFloat()) }
    private fun Map<Kind, Int>.alarms() = (this[Kind.IMPACT] ?: 0) + (this[Kind.ROLLOVER] ?: 0)

    @Test fun `a long good road and a corrugated gravel road are quiet`() {
        assertTrue(drive(600.0, speed = at(100f)).isEmpty())
        assertEquals(0, drive(300.0, { t -> V3((.35 * sin(75 * t)).toFloat(), (.35 * sin(61 * t)).toFloat(), (.9 * sin(88 * t)).toFloat()) }, at(80f)).alarms())
    }
    @Test fun `deep potholes are bumps`() {
        val r = drive(60.0, { t -> val p = pulse(t % 12, 2.0, .05, 6f); V3(-p * .4f, 0f, p) }, at(90f)); assertEquals(0, r.alarms()); assertTrue(r[Kind.BUMP]!! >= 3)
    }
    @Test fun `a crash from the front, from the side, on slow or weak sensors, and without a gyroscope`() {
        val front = { t: Double -> V3(pulse(t, 20.0, .12, -14f), 0f, pulse(t, 20.0, .12, 3f)) }; val side = { t: Double -> V3(0f, pulse(t, 20.0, .13, 9f), 0f) }
        for (holder in listOf(0f, 35f, 80f)) for (gyro in listOf(true, false)) {
            assertEquals("front $holder $gyro", 1, drive(40.0, front, stopAt(20.0, 80f), holder = holder, gyro = gyro)[Kind.IMPACT])
            assertEquals("side $holder $gyro", 1, drive(40.0, side, stopAt(20.0, 60f), holder = holder, gyro = gyro)[Kind.IMPACT])
        }
        assertEquals(1, drive(40.0, front, stopAt(20.0, 80f), hz = 50)[Kind.IMPACT]); assertEquals(1, drive(40.0, front, stopAt(20.0, 80f), range = 4f)[Kind.IMPACT])
    }
    @Test fun `the GPS signal is lost in the crash, or was never there`() {
        val front = { t: Double -> V3(pulse(t, 20.0, .12, -14f), 0f, 0f) }
        assertEquals(1, drive(40.0, front, { t -> if (t < 20) 80f else null }, range = 16f)[Kind.IMPACT]); assertEquals(1, drive(40.0, front, { null }, range = 16f)[Kind.IMPACT])
    }
    @Test fun `a hard knock but the bus drives on is only a bump`() { val r = drive(60.0, { t -> V3(pulse(t, 20.0, .13, -9f), 0f, 0f) }, at(85f)); assertEquals(0, r.alarms()); assertEquals(1, r[Kind.BUMP]) }
    @Test fun `someone hits the phone while the bus is parked`() = assertEquals(0, drive(40.0, { t -> V3(pulse(t, 20.0, .12, 12f), 0f, 0f) }, at(0f)).alarms())

    private val falling = { t: Double -> t in 20.0..20.4 }
    private val tumble = { t: Double -> if (t in 20.0..20.4) V3(5f, 2f, 0f) else V3(0f, 0f, 0f) }
    private val floor = { t: Double -> V3(pulse(t, 20.4, .03, 7f), pulse(t, 20.4, .1, 8f), pulse(t, 20.4, .02, 7f)) }
    @Test fun `the phone falls out of its holder and the bus drives on`() = assertEquals(0, drive(60.0, floor, at(90f), tumble, free = falling).alarms())
    @Test fun `the phone falls and the driver brakes calmly to pick it up`() = assertEquals(0, drive(60.0, floor, stopAt(21.0, 60f, 11.0), tumble, free = falling).alarms())
    @Test fun `the driver parks and takes the phone in the hand`() = assertEquals(0, drive(60.0, speed = stopAt(10.0, 60f, 8.0), turn = { t -> if (t in 21.0..21.8) V3(0f, 2.2f, 0f) else V3(0f, 0f, 0f) }).alarms())
    @Test fun `the driver takes the phone while driving`() = assertEquals(0, drive(60.0, speed = at(80f), turn = { t -> if (t in 21.0..21.8) V3(2.2f, 0f, 0f) else V3(0f, 0f, 0f) }).alarms())

    @Test fun `the bus tips over`() {
        val roll = { t: Double -> if (t in 20.0..21.5) V3(1f, 0f, 0f) else V3(0f, 0f, 0f) }; val hit = { t: Double -> V3(0f, pulse(t, 21.4, .08, 3f), pulse(t, 21.4, .08, 3f)) }
        assertTrue(drive(40.0, hit, stopAt(20.0, 70f, 4.0), roll, holder = 0f).alarms() == 1); assertTrue(drive(40.0, hit, stopAt(20.0, 70f, 4.0), roll, holder = 0f, gyro = false).alarms() == 1)
    }
    @Test fun `an emergency stop is hard braking and nothing more`() {
        val r = drive(40.0, { t -> V3(if (t in 20.0..23.5) -.75f else 0f, 0f, 0f) }, stopAt(20.0, 95f, 3.6)); assertEquals(0, r.alarms()); assertEquals(1, r[Kind.BRAKE])
    }
    @Test fun `a sharp turn is seen by the gyroscope, a gentle curve is not`() {
        fun curve(w: Float) = drive(40.0, { t -> V3(0f, if (t in 20.0..23.0) w * 80 / 3.6f / 9.81f else 0f, 0f) }, at(80f), { t -> if (t in 20.0..23.0) V3(0f, 0f, w) else V3(0f, 0f, 0f) }, holder = 0f)
        assertEquals(1, curve(.25f)[Kind.TURN]); assertTrue(curve(.08f).isEmpty())
    }
}
